import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { confirmCode, createTestApp, lockAndUnlock, pairDevice, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const MINUTE = 60_000;
const PASSWORD = "sehr-geheimes-passwort";

let t: TestApp;
let now: number;
const clock = { now: () => now };

beforeEach(async () => {
    now = Date.now();
    t = await createTestApp({ sessionIdleMinutes: 10, autoLockMinutes: 10 }, { clock });
});
afterEach(async () => {
    await t.close();
});

/** Lets pending socket events (messages, pongs, close) arrive. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function connect(cookie: string) {
    const ws = await t.app.injectWS("/api/events", { headers: { cookie } });
    const messages: unknown[] = [];
    let closeCode: number | null = null;
    ws.on("message", (data) => messages.push(JSON.parse(String(data))));
    ws.on("close", (code) => (closeCode = code));
    return { ws, messages, closed: () => closeCode };
}

const active = async (ws: WebSocket) => {
    ws.send(JSON.stringify({ type: "active" }));
    await settle();
};

describe("session lock after inactivity", () => {
    it("locks a browser session without input and opens it with the password", async () => {
        const { api } = await setUpSignedIn(t);
        expect((await api("GET", "/api/accounts")).status).toBe(200);
        now += 11 * MINUTE + 1;
        const refused = await api<{ error: string }>("GET", "/api/accounts");
        expect(refused).toMatchObject({ status: 423, body: { error: "session_locked" } });
        expect((await api("GET", "/api/auth/me")).body).toMatchObject({ name: "Anna", sessionLocked: true, sessionIdleMinutes: 10 });

        expect((await api("POST", "/api/auth/login", { name: "Anna", password: "falsch-falsch" })).status).toBe(401);
        expect((await api("POST", "/api/auth/login", { name: "Anna", password: PASSWORD })).body).toMatchObject({ status: "ok" });
        expect((await api("GET", "/api/accounts")).status).toBe(200);
        expect((await api("GET", "/api/auth/me")).body).toMatchObject({ sessionLocked: false });
    });

    it("signs the session out after five wrong passwords", async () => {
        const { api } = await setUpSignedIn(t);
        expect((await api("POST", "/api/auth/session/lock")).status).toBe(200);
        for (let i = 1; i <= 4; i++) {
            expect((await api<{ error: string }>("POST", "/api/auth/login", { name: "Anna", password: "falsch-falsch" })).body.error).toBe("wrong_login");
        }
        const last = await api<{ error: string }>("POST", "/api/auth/login", { name: "Anna", password: "falsch-falsch" });
        expect(last).toMatchObject({ status: 401, body: { error: "signed_out" } });
        expect((await api("GET", "/api/auth/me")).status).toBe(401);
    });

    it("keeps a session open while its window reports input, locks it when the input stops", async () => {
        const { session } = await setUpSignedIn(t);
        const client = await connect(session);
        for (let i = 0; i < 3; i++) {
            now += 8 * MINUTE;
            await active(client.ws);
            t.ctx.autoLock.tick();
            await settle();
        }
        expect(client.closed()).toBeNull();

        now += 12 * MINUTE;
        t.ctx.autoLock.tick();
        await settle();
        expect(client.messages).toContainEqual({ type: "session_locked" });
        expect(client.closed()).toBe(4403);
        // A locked session cannot connect again
        const again = await connect(session);
        await settle();
        expect(again.closed()).toBe(4403);
    });

    it("locks a device token of the iOS app like a browser session and opens it with the password", async () => {
        const { secret } = await setUpSignedIn(t);
        const login = await t.app.inject({ method: "POST", url: "/api/auth/login", payload: { name: "Anna", password: PASSWORD, code: confirmCode(t, secret), client: "ios" } });
        const { token, user } = login.json() as { token: string; user: { deviceId: number } };
        expect(token).toBeTruthy();
        const device = t.vault.database.prepare("SELECT kind, name FROM devices WHERE id = ?").get(user.deviceId);
        expect(device).toEqual({ kind: "device", name: "iOS" });
        const bearer = async (method: "GET" | "POST", url: string, payload?: object) => {
            const res = await t.app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
            return { status: res.statusCode, body: res.json() as Record<string, unknown> };
        };
        expect((await bearer("GET", "/api/accounts")).status).toBe(200);
        now += 11 * MINUTE + 1;
        expect(await bearer("GET", "/api/accounts")).toMatchObject({ status: 423, body: { error: "session_locked" } });
        // The same token goes on with the password alone
        expect((await bearer("POST", "/api/auth/login", { name: "Anna", password: PASSWORD, client: "ios" })).body).toMatchObject({ status: "ok" });
        expect((await bearer("GET", "/api/accounts")).status).toBe(200);
    });

    it("does not lock sessions when the time is 0", async () => {
        await t.close();
        t = await createTestApp({ sessionIdleMinutes: 0 }, { clock });
        const { api } = await setUpSignedIn(t);
        expect((await api("GET", "/api/accounts")).status).toBe(200);
        now += 600 * MINUTE;
        expect((await api("GET", "/api/accounts")).status).toBe(200);
    });
});

describe("a session after the server was locked", () => {
    const bearer = async (token: string) => (await t.app.inject({ method: "GET", url: "/api/accounts", headers: { authorization: `Bearer ${token}` } })).statusCode;

    it("asks for the password when left alone too long, though another session opened the server", async () => {
        const { api, secret } = await setUpSignedIn(t);
        expect((await api("GET", "/api/accounts")).status).toBe(200);
        now += 11 * MINUTE + 1000;
        const other = await lockAndUnlock(t, secret);
        expect((await other("GET", "/api/accounts")).status).toBe(200);
        expect(await api("GET", "/api/accounts")).toMatchObject({ status: 423, body: { error: "session_locked" } });
        expect((await api("POST", "/api/auth/login", { name: "Anna", password: PASSWORD })).status).toBe(200);
        expect((await api("GET", "/api/accounts")).status).toBe(200);
    });

    it("goes on when it was used just before", async () => {
        const { api, secret } = await setUpSignedIn(t);
        now += 5 * MINUTE;
        await lockAndUnlock(t, secret);
        expect((await api("GET", "/api/accounts")).status).toBe(200);
    });

    it("is not kept open by a failed sign-in with its cookie", async () => {
        const { api, secret } = await setUpSignedIn(t);
        t.vault.database.prepare("UPDATE devices SET last_seen_at = ?").run(new Date(now - 60 * MINUTE).toISOString());
        await lockAndUnlock(t, secret);
        expect((await api("POST", "/api/auth/login", { name: "Anna", password: "falsch-falsch" })).status).toBe(401);
        expect((await api("GET", "/api/accounts")).status).toBe(423);
    });

    it("never asks when the time is 0", async () => {
        await t.close();
        t = await createTestApp({ sessionIdleMinutes: 0 }, { clock });
        const { api, secret } = await setUpSignedIn(t);
        now += 600 * MINUTE;
        await lockAndUnlock(t, secret);
        expect((await api("GET", "/api/accounts")).status).toBe(200);
    });

    it("locks a device token that is first used long after it was created", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const create = () => pairDevice(t, api, secret);
        const [early, late] = [await create(), await create()];
        expect(await bearer(early)).toBe(200);
        // Counted from the creation, which has the time of the system: on a busy machine that is well after `now`
        now = Date.now() + 11 * MINUTE + 1;
        expect(await bearer(late)).toBe(423);
    });
});

describe("server lock without active session", () => {
    it("stays unlocked while a window is open and locks after the last one closed", async () => {
        const { session } = await setUpSignedIn(t);
        const client = await connect(session);
        await settle();
        t.ctx.autoLock.tick();
        for (let i = 0; i < 4; i++) {
            now += 5 * MINUTE;
            await active(client.ws);
            t.ctx.autoLock.tick();
            await settle();
        }
        expect(t.vault.state()).toBe("ready");

        client.ws.terminate(); // the test socket finishes no close handshake; a closed tab ends like this
        await settle();
        expect(t.ctx.events.size).toBe(0);
        now += 9 * MINUTE;
        t.ctx.autoLock.tick();
        expect(t.vault.state()).toBe("ready");
        now += 2 * MINUTE;
        t.ctx.autoLock.tick();
        expect(t.vault.state()).toBe("locked");
    });

    it("counts a session locked after inactivity as not active", async () => {
        const { session } = await setUpSignedIn(t);
        const client = await connect(session);
        await settle();
        now += 12 * MINUTE;
        t.ctx.autoLock.tick(); // locks the session, the server's time starts
        await settle();
        expect(client.closed()).toBe(4403);
        now += 10 * MINUTE;
        t.ctx.autoLock.tick();
        expect(t.vault.state()).toBe("locked");
    });

    it("drops a connection that answers neither pings nor sends anything", async () => {
        const { session } = await setUpSignedIn(t);
        const client = await connect(session);
        await settle();
        // The client stops answering, as after closing the laptop lid
        client.ws.pong = () => undefined;
        t.ctx.autoLock.tick();
        t.ctx.autoLock.tick();
        expect(t.ctx.events.size).toBe(1);
        t.ctx.autoLock.tick();
        expect(t.ctx.events.size).toBe(0);
    });

    it("locks the server again when the window that unlocked it does not connect", async () => {
        const { session } = await setUpSignedIn(t);
        t.ctx.autoLock.tick();
        now += 10 * MINUTE;
        t.ctx.autoLock.tick();
        expect(t.vault.state()).toBe("locked");
        const back = await t.app.inject({ method: "POST", url: "/api/auth/login", payload: { name: "Anna", password: PASSWORD }, headers: { cookie: session } });
        expect(back.statusCode).toBe(200);
        t.ctx.autoLock.tick();
        now += 9 * MINUTE;
        t.ctx.autoLock.tick();
        expect(t.vault.state()).toBe("ready");
        now += 2 * MINUTE;
        t.ctx.autoLock.tick();
        expect(t.vault.state()).toBe("locked");
    });
});
