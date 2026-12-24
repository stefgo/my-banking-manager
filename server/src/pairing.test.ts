// Pairing an app: the code from the web client works once, for five minutes, and ends with what
// let it in. Only the app gets to see the device token.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "./crypto/secrets.js";
import { userKeyOfSession } from "./services/userkey.js";
import { apiFor, confirmCode, createTestApp, lockAndUnlock, nextCode, pairDevice, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

let t: TestApp;
beforeEach(async () => {
    t = await createTestApp();
});
afterEach(async () => {
    vi.useRealTimers();
    await t.close();
});

const PASSWORD = "sehr-geheimes-passwort";
type Api = ReturnType<typeof apiFor>;
const db = () => t.vault.database;
const devices = () => db().prepare("SELECT id, user_id, name, kind, password_at FROM devices WHERE revoked_at IS NULL AND kind = 'device'").all() as { id: number; user_id: number; name: string; password_at: string | null }[];
const log = () => db().prepare("SELECT user_name, action, target, details FROM activity_log ORDER BY id").all() as { user_name: string | null; action: string; target: string | null; details: string | null }[];
const start = async (api: Api, secret: string, userId = 1) => (await api<{ code: string; validSeconds: number }>("POST", "/api/pairing", { name: "iPhone", code: confirmCode(t, secret, userId) })).body;
const pair = async (code: string, remoteAddress = "127.0.0.1") => {
    const res = await t.app.inject({ method: "POST", url: "/api/auth/pair", payload: { code }, remoteAddress });
    return { status: res.statusCode, body: res.json() as { token: string; user: { name: string; deviceId: number }; error: string } };
};
const expired = { status: 401, body: { error: "pairing_expired" } };

describe("a pairing code", () => {
    it("creates the device only when the app uses it, with the bank key and without a password entry", async () => {
        const { api, secret, session } = await setUpSignedIn(t);
        const { code, validSeconds } = await start(api, secret);
        expect(validSeconds).toBe(300);
        expect(devices()).toEqual([]);
        const { status, body } = await pair(code);
        expect(status).toBe(200);
        expect(body.user).toMatchObject({ name: "Anna" });
        expect(devices()).toMatchObject([{ id: body.user.deviceId, user_id: 1, name: "iPhone", password_at: null }]);
        const me = await t.app.inject({ url: "/api/auth/me", headers: { authorization: `Bearer ${body.token}` } });
        expect(me.json()).toMatchObject({ name: "Anna", deviceId: body.user.deviceId });
        const token = session.split("=")[1]!;
        const own = db().prepare("SELECT id FROM devices WHERE token_hash = ?").get(hashToken(token)) as { id: number };
        const key = userKeyOfSession(db(), body.user.deviceId, body.token);
        expect(key).toHaveLength(32);
        expect(key).toEqual(userKeyOfSession(db(), own.id, token));
        expect(log().at(-1)).toMatchObject({ user_name: "Anna", action: "device_created", target: "iPhone" });
    });

    it("works once, also when two use it at the same time, and says so", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const { code } = await start(api, secret);
        const both = await Promise.all([pair(code), pair(code)]);
        expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
        expect(await pair(code)).toMatchObject({ status: 401, body: { error: "pairing_used" } });
        expect(devices()).toHaveLength(1);
        expect(log().at(-1)).toMatchObject({ user_name: "Anna", action: "login_failed", target: "Kopplungscode", details: "schon verwendet" });
    });

    it("expires after five minutes", async () => {
        const { api, secret } = await setUpSignedIn(t);
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const [{ code: first }] = [await start(api, secret)];
        vi.advanceTimersByTime(299_000);
        expect((await pair(first)).status).toBe(200);
        const { code: second } = await start(api, secret);
        vi.advanceTimersByTime(300_000);
        expect(await pair(second)).toMatchObject(expired);
    });

    it("ends with a newer one of the same session", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const { code: first } = await start(api, secret);
        const { code: second } = await start(api, secret);
        expect(await pair(first)).toMatchObject(expired);
        expect((await pair(second)).status).toBe(200);
    });

    it("ends with the session that started it", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const { code } = await start(api, secret);
        await api("POST", "/api/auth/logout");
        expect(await pair(code)).toMatchObject(expired);
        expect(devices()).toEqual([]);
    });

    it("ends with a new password and with a new second factor", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const { code: first } = await start(api, secret);
        expect((await api("POST", "/api/auth/password", { current: PASSWORD, next: "ein-neues-langes-passwort", code: confirmCode(t, secret) })).status).toBe(200);
        expect(await pair(first)).toMatchObject(expired);
        const { code: second } = await start(api, secret);
        const change = (await api<{ setupToken: string; secret: string }>("POST", "/api/auth/totp/change", { password: "ein-neues-langes-passwort", code: confirmCode(t, secret) })).body;
        expect((await api("POST", "/api/auth/totp/change/confirm", { setupToken: change.setupToken, code: nextCode(change.secret) })).status).toBe(200);
        expect(await pair(second)).toMatchObject(expired);
    });

    it("ends when another user resets the second factor, sets the password or removes the user", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const ways: ((id: number) => Promise<{ status: number }>)[] = [
            (id) => api("POST", `/api/users/${id}/reset-totp`, { password: PASSWORD }),
            (id) => api("POST", `/api/users/${id}/password`, { password: "bens-neues-passwort", code: confirmCode(t, secret) }),
            (id) => api("DELETE", `/api/users/${id}`, { code: confirmCode(t, secret) }),
        ];
        for (const [i, way] of ways.entries()) {
            const name = `Ben ${i}`;
            const { body: user } = await api<{ id: number }>("POST", "/api/users", { role: "admin", name, password: "noch-ein-passwort", code: confirmCode(t, secret) });
            const ben = await signInCreatedUser(t, name, "noch-ein-passwort");
            const { code } = await start(ben.api, ben.secret, user.id);
            expect((await way(user.id)).status).toBe(200);
            expect(await pair(code)).toMatchObject(expired);
        }
        expect(devices()).toEqual([]);
    });

    it("ends when the server locks", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const { code } = await start(api, secret);
        t.vault.lock();
        expect((await pair(code)).status).toBe(423);
        expect((await t.app.inject({ method: "POST", url: "/api/auth/login", payload: { name: "Anna", password: PASSWORD, code: nextCode(secret, 1) } })).json()).toMatchObject({ status: "ok" });
        expect(await pair(code)).toMatchObject(expired);
    });

    it("cannot be guessed: wrong ones make the address wait, others go on", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const { code } = await start(api, secret);
        for (let i = 0; i < 5; i++) expect(await pair(`falsch-${i}`, "203.0.113.7")).toMatchObject(expired);
        expect((await pair(code, "203.0.113.7")).status).toBe(429);
        expect(log().filter((e) => e.action === "login_failed" && e.target === "Kopplungscode")).toHaveLength(5);
        expect((await pair(code)).status).toBe(200);
    });

    it("works from outside the password networks, like a passkey", async () => {
        await t.close();
        t = await createTestApp({ passwordNetworks: ["127.0.0.1"] });
        const { api, secret } = await setUpSignedIn(t);
        const { code } = await start(api, secret);
        expect((await pair(code, "203.0.113.7")).status).toBe(200);
    });

    it("leaves devices paired before as they are", async () => {
        const { api, secret } = await setUpSignedIn(t);
        const token = await pairDevice(t, api, secret);
        await lockAndUnlock(t, secret);
        expect((await t.app.inject({ url: "/api/auth/me", headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200);
    });
});
