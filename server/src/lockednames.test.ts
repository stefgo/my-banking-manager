import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { confirmCode, createTestApp, pairDevice, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

const PASSWORD = "sehr-geheimes-passwort";
const DAY = 86_400_000;

let t: TestApp;
let offset: number;
beforeEach(async () => {
    offset = 0;
    t = await createTestApp({}, { clock: { now: () => Date.now() + offset } });
});
afterEach(() => t.close());

const status = async (headers: Record<string, string> = {}) => (await t.app.inject({ url: "/api/status", headers })).json() as { state: string; lockedAs?: { name: string } };
const login = (payload: object, cookie?: string) => t.app.inject({ method: "POST", url: "/api/auth/login", payload, headers: cookie ? { cookie } : {} });

describe("the name of a session at the locked server", () => {
    it("goes only to the browser with the cookie of that session", async () => {
        const { api, secret, session } = await setUpSignedIn(t);
        await api("POST", "/api/users", { name: "Ben", password: "bens-passwort-123", role: "member", code: confirmCode(t, secret) });
        const ben = await signInCreatedUser(t, "Ben", "bens-passwort-123");
        const app = await pairDevice(t, api, secret);
        expect(await status({ cookie: session })).not.toHaveProperty("lockedAs");
        t.vault.lock();
        expect(await status({ cookie: session })).toMatchObject({ state: "locked", lockedAs: { name: "Anna" } });
        expect(await status({ cookie: ben.session })).toMatchObject({ lockedAs: { name: "Ben" } });
        const token = session.slice(session.indexOf("=") + 1);
        for (const headers of [{}, { cookie: "mbm_session=fremd" }, { authorization: `Bearer ${token}` }, { authorization: `Bearer ${app}` }, { cookie: `mbm_session=${app}` }] as Record<string, string>[]) {
            const answer = await status(headers);
            expect(answer.state).toBe("locked");
            expect(answer).not.toHaveProperty("lockedAs");
        }
    });

    it("stays through failed and unfinished sign-ins and is gone once open", async () => {
        const { session } = await setUpSignedIn(t);
        t.vault.lock();
        expect((await login({ name: "Anna", password: "falsch-falsch" })).statusCode).toBe(401);
        // The right password without the cookie: opens the database for a moment, then asks for the code
        expect((await login({ name: "Anna", password: PASSWORD })).json()).toEqual({ status: "code_required" });
        expect(await status({ cookie: session })).toMatchObject({ state: "locked", lockedAs: { name: "Anna" } });
        expect((await login({ name: "Anna", password: PASSWORD }, session)).json()).toMatchObject({ status: "ok" });
        const open = await status({ cookie: session });
        expect(open.state).toBe("ready");
        expect(open).not.toHaveProperty("lockedAs");
    });

    it("is not kept for a session signed out", async () => {
        const { api, session } = await setUpSignedIn(t);
        await api("POST", "/api/auth/logout");
        t.vault.lock();
        expect(await status({ cookie: session })).not.toHaveProperty("lockedAs");
    });

    it("ends with the session, also while locked", async () => {
        const { session } = await setUpSignedIn(t);
        t.vault.lock();
        offset = (t.ctx.config.sessionDays - 1) * DAY;
        expect(await status({ cookie: session })).toHaveProperty("lockedAs");
        offset = (t.ctx.config.sessionDays + 1) * DAY;
        expect(await status({ cookie: session })).not.toHaveProperty("lockedAs");
    });

    it("does not keep the server from locking when it cannot be read", async () => {
        await setUpSignedIn(t);
        t.vault.onBeforeLock(() => {
            throw new Error("broken");
        });
        t.vault.lock();
        expect(t.vault.state()).toBe("locked");
    });
});
