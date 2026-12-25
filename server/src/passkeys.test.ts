import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openForUser, sealForUser, userKeyOfSession } from "./services/userkey.js";
import { resolveToken } from "./services/users.js";
import { SoftPasskey } from "./testing/passkey.js";
import { apiFor, confirmCode, createTestApp, nextCode, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";
import type { Config } from "./config.js";

const PASSWORD = "sehr-geheimes-passwort";
const BEN_PASSWORD = "noch-ein-passwort";

let t: TestApp;

async function start(overrides: Partial<Config> = {}) {
    t = await createTestApp(overrides);
    return setUpSignedIn(t);
}

afterEach(async () => {
    vi.restoreAllMocks();
    await t.close();
});

type Api = ReturnType<typeof apiFor>;
type Options = { challenge: string; proveChallenge: string; prfSalt: string; rp: { id: string }; excludeCredentials: string[] };

const db = () => t.vault.database;
const keystore = () => JSON.parse(readFileSync(path.join(t.dataDir, "keystore.json"), "utf8")) as { passkeys?: { credentialId: string; userId: number }[]; prfSalt?: string };
const rows = () => db().prepare("SELECT user_id, credential_id, name, sealed_user_key FROM passkeys ORDER BY id").all() as { user_id: number; credential_id: string; name: string; sealed_user_key: string | null }[];
const actions = () => db().prepare("SELECT action, target, details FROM activity_log ORDER BY id").all() as { action: string; target: string | null; details: string | null }[];
const cookieOf = (res: { headers: Record<string, unknown> }) => (res.headers["set-cookie"] as string | undefined)?.split(";")[0];

async function addPasskey(api: Api, secret: string, pk = new SoftPasskey(), name = "iPhone", userId = 1, password = PASSWORD) {
    const opts = await api<Options>("POST", "/api/profile/passkeys/options", { password, code: confirmCode(t, secret, userId) });
    expect(opts.status).toBe(200);
    const res = await api<{ id: number; name: string; userKey: boolean }>("POST", "/api/profile/passkeys", {
        name,
        registration: pk.register(opts.body.challenge),
        assertion: pk.assert(opts.body.proveChallenge),
        prf: pk.prf(opts.body.prfSalt),
    });
    return { ...res, pk };
}

async function passkeyLogin(pk: SoftPasskey, opts: { cookie?: string; remoteAddress?: string; tamper?: boolean; uv?: boolean; origin?: string; wrongPrf?: boolean } = {}) {
    const o = (await t.app.inject({ method: "POST", url: "/api/auth/passkey/options", remoteAddress: opts.remoteAddress })).json() as { challenge: string; prfSalt: string };
    const assertion = pk.assert(o.challenge, { tamper: opts.tamper, uv: opts.uv, origin: opts.origin });
    const prf = opts.wrongPrf ? new SoftPasskey().prf(o.prfSalt) : pk.prf(o.prfSalt);
    return t.app.inject({ method: "POST", url: "/api/auth/passkey/login", payload: { assertion, prf }, headers: opts.cookie ? { cookie: opts.cookie } : {}, remoteAddress: opts.remoteAddress });
}

/** A passkey answer to a confirmation challenge of this session. */
async function passkeyProof(api: Api, pk: SoftPasskey) {
    const c = await api<{ challenge: string }>("POST", "/api/auth/passkey/challenge");
    return { passkey: pk.assert(c.body.challenge) };
}

describe("adding a passkey", () => {
    it("needs password and code, and keeps its slot in the key store and its row in the database", async () => {
        const { api, secret } = await start();
        expect((await api("POST", "/api/profile/passkeys/options", { password: PASSWORD })).status).toBe(400);
        expect(await api("POST", "/api/profile/passkeys/options", { password: "falsch-falsch", code: confirmCode(t, secret) })).toMatchObject({ status: 401, body: { error: "wrong_password" } });

        const added = await addPasskey(api, secret);
        expect(added).toMatchObject({ status: 200, body: { name: "iPhone", userKey: true } });
        expect(keystore().passkeys).toEqual([expect.objectContaining({ credentialId: added.pk.id, userId: 1 })]);
        expect(keystore().prfSalt).toBeTruthy();
        expect(rows()).toEqual([expect.objectContaining({ user_id: 1, credential_id: added.pk.id, name: "iPhone" })]);
        expect((await api<unknown[]>("GET", "/api/profile/passkeys")).body).toHaveLength(1);
        expect(actions().at(-1)).toMatchObject({ action: "passkey_added", target: "iPhone" });
        expect((await t.app.inject({ url: "/api/status" })).json()).toMatchObject({ passkeys: true });
    });

    it("refuses a registration of another session, a used challenge and a sign-in that does not prove it", async () => {
        const { api, secret } = await start();
        const pk = new SoftPasskey();
        const opts = (await api<Options>("POST", "/api/profile/passkeys/options", { password: PASSWORD, code: confirmCode(t, secret) })).body;
        const other = (await addBen(api, secret)).api;
        // Another session cannot use the challenge
        expect((await other("POST", "/api/profile/passkeys", { name: "x", registration: pk.register(opts.challenge), assertion: pk.assert(opts.proveChallenge), prf: pk.prf(opts.prfSalt) })).body).toMatchObject({ error: "passkey_expired" });
        // The proof must be signed by the new passkey
        const opts2 = (await api<Options>("POST", "/api/profile/passkeys/options", { password: PASSWORD, code: confirmCode(t, secret) })).body;
        const res = await api("POST", "/api/profile/passkeys", { name: "x", registration: pk.register(opts2.challenge), assertion: new SoftPasskey().assert(opts2.proveChallenge), prf: pk.prf(opts2.prfSalt) });
        expect(res).toMatchObject({ status: 401, body: { error: "wrong_passkey" } });
        expect(rows()).toEqual([]);
        expect(keystore().passkeys ?? []).toEqual([]);
    });

    it("checks a registration with a certificate as format none, without loading anything", async () => {
        const { api, secret } = await start();
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        const pk = new SoftPasskey();
        const opts = (await api<Options>("POST", "/api/profile/passkeys/options", { password: PASSWORD, code: confirmCode(t, secret) })).body;
        const res = await api("POST", "/api/profile/passkeys", { name: "Key", registration: pk.register(opts.challenge, { fmt: "packed" }), assertion: pk.assert(opts.proveChallenge), prf: pk.prf(opts.prfSalt) });
        expect(res.status).toBe(200);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("refuses a registration from another origin", async () => {
        const { api, secret } = await start();
        const pk = new SoftPasskey();
        const opts = (await api<Options>("POST", "/api/profile/passkeys/options", { password: PASSWORD, code: confirmCode(t, secret) })).body;
        const res = await api("POST", "/api/profile/passkeys", { name: "x", registration: pk.register(opts.challenge, { origin: "https://evil.example" }), assertion: pk.assert(opts.proveChallenge), prf: pk.prf(opts.prfSalt) });
        expect(res).toMatchObject({ status: 401, body: { error: "wrong_passkey" } });
    });
});

/** A second user (Ben, id 2) with a session of his own. */
async function addBen(api: Api, secret: string): Promise<{ api: Api; secret: string }> {
    expect((await api("POST", "/api/users", { role: "admin", name: "Ben", password: BEN_PASSWORD, code: confirmCode(t, secret) })).status).toBe(200);
    return signInCreatedUser(t, "Ben", BEN_PASSWORD);
}

describe("signing in with a passkey", () => {
    it("opens a new session without a code, with the user key of the bank logins", async () => {
        const { api, secret, session } = await start();
        const { pk } = await addPasskey(api, secret);
        const res = await passkeyLogin(pk);
        expect(res.statusCode).toBe(200);
        expect(res.json()).toMatchObject({ status: "ok", user: { name: "Anna" } });
        const cookie = cookieOf(res)!;
        expect(cookie).toBeTruthy();
        expect(actions().find((a) => a.action === "login" && a.details === "Passkey")).toBeTruthy();

        // The new session opens what the password session sealed
        const token = (s: string) => s.split("=")[1]!;
        const own = resolveToken(db(), token(session), 30)!;
        const viaPasskey = resolveToken(db(), token(cookie), 30)!;
        const sealed = sealForUser(userKeyOfSession(db(), own.deviceId, token(session))!, "PIN", "aad");
        expect(openForUser(userKeyOfSession(db(), viaPasskey.deviceId, token(cookie))!, sealed, "aad")).toBe("PIN");
        // Counts as entering the password for the next transfer
        expect((db().prepare("SELECT password_at FROM devices WHERE id = ?").get(viaPasskey.deviceId) as { password_at: string | null }).password_at).toBeTruthy();
    });

    it("opens a locked server", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        t.vault.lock();
        expect(t.vault.state()).toBe("locked");
        expect((await t.app.inject({ url: "/api/status" })).json()).toMatchObject({ state: "locked", passkeys: true });
        const res = await passkeyLogin(pk);
        expect(res.json()).toMatchObject({ status: "ok" });
        expect(t.vault.state()).toBe("ready");
        expect(actions().find((a) => a.action === "unlock" && a.details === "Passkey")).toBeTruthy();
    });

    it("unlocks a locked session of the same user and keeps it", async () => {
        const { api, secret, session } = await start();
        const { pk } = await addPasskey(api, secret);
        const own = resolveToken(db(), session.split("=")[1]!, 30)!;
        t.ctx.autoLock.lockSession(own.deviceId);
        expect((await api("GET", "/api/accounts")).body).toMatchObject({ error: "session_locked" });
        const res = await passkeyLogin(pk, { cookie: session });
        expect(res.json()).toMatchObject({ status: "ok", user: { deviceId: own.deviceId } });
        expect(cookieOf(res)).toBeUndefined();
        expect((await api("GET", "/api/accounts")).status).toBe(200);
    });

    it("refuses a wrong signature, a missing verification, another origin and a wrong PRF output; the server stays locked", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        t.vault.lock();
        for (const opts of [{ tamper: true }, { uv: false }, { origin: "https://evil.example" }, { wrongPrf: true }]) {
            const res = await passkeyLogin(pk, opts);
            expect(res.json(), JSON.stringify(opts)).toMatchObject({ error: "wrong_passkey" });
        }
        expect(t.vault.state()).toBe("locked");
        expect((await passkeyLogin(new SoftPasskey())).json()).toMatchObject({ error: "wrong_passkey" });
    });

    it("uses a challenge once and only for signing in", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        const o = (await t.app.inject({ method: "POST", url: "/api/auth/passkey/options" })).json() as { challenge: string; prfSalt: string };
        const payload = { assertion: pk.assert(o.challenge), prf: pk.prf(o.prfSalt) };
        expect((await t.app.inject({ method: "POST", url: "/api/auth/passkey/login", payload })).statusCode).toBe(200);
        expect((await t.app.inject({ method: "POST", url: "/api/auth/passkey/login", payload })).json()).toMatchObject({ error: "passkey_expired" });
        // A confirmation challenge does not sign in
        const c = await api<{ challenge: string }>("POST", "/api/auth/passkey/challenge");
        expect((await t.app.inject({ method: "POST", url: "/api/auth/passkey/login", payload: { assertion: pk.assert(c.body.challenge), prf: pk.prf(o.prfSalt) } })).json()).toMatchObject({ error: "passkey_expired" });
    });

    it("lets a challenge run out after five minutes", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        const o = (await t.app.inject({ method: "POST", url: "/api/auth/passkey/options" })).json() as { challenge: string; prfSalt: string };
        const now = Date.now();
        vi.spyOn(Date, "now").mockReturnValue(now + 6 * 60_000);
        const res = await t.app.inject({ method: "POST", url: "/api/auth/passkey/login", payload: { assertion: pk.assert(o.challenge), prf: pk.prf(o.prfSalt) } });
        expect(res.json()).toMatchObject({ error: "passkey_expired" });
    });

    it("waits after five wrong tries from one address", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        for (let i = 0; i < 5; i++) expect((await passkeyLogin(pk, { tamper: true })).statusCode).toBe(401);
        expect((await passkeyLogin(pk)).statusCode).toBe(429);
    });

    it("refuses a removed passkey, and drops a slot whose row is gone", async () => {
        const { api, secret } = await start();
        const { pk, body } = await addPasskey(api, secret);
        const second = await addPasskey(api, secret, new SoftPasskey(), "Mac");
        expect((await api("DELETE", `/api/profile/passkeys/${body.id}`)).status).toBe(200);
        expect(keystore().passkeys!.map((p) => p.credentialId)).toEqual([second.pk.id]);
        expect((await passkeyLogin(pk)).json()).toMatchObject({ error: "wrong_passkey" });
        expect(actions().some((a) => a.action === "passkey_removed" && a.target === "iPhone")).toBe(true);

        db().prepare("DELETE FROM passkeys").run();
        t.vault.lock();
        expect((await passkeyLogin(second.pk)).json()).toMatchObject({ error: "passkey_unknown" });
        expect(t.vault.state()).toBe("locked");
        expect(keystore().passkeys).toEqual([]);
    });

    it("refuses another relying party", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        const o = (await t.app.inject({ method: "POST", url: "/api/auth/passkey/options", headers: { host: "mbm.example.org" } })).json() as { challenge: string; prfSalt: string; rpId: string };
        expect(o.rpId).toBe("mbm.example.org");
        const res = await t.app.inject({
            method: "POST",
            url: "/api/auth/passkey/login",
            headers: { host: "mbm.example.org" },
            payload: { assertion: pk.assert(o.challenge, { origin: "http://mbm.example.org", rpId: "mbm.example.org" }), prf: pk.prf(o.prfSalt) },
        });
        expect(res.json()).toMatchObject({ error: "wrong_passkey" });
    });

    it("deletes an account with an own passkey, not with that of another user", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        const ben = await addBen(api, secret);
        const { pk: bens } = await addPasskey(ben.api, ben.secret, new SoftPasskey(), "Bens Telefon", 2, BEN_PASSWORD);
        const url = `/api/accounts/${(await api<{ id: number }>("POST", "/api/accounts", { name: "Bar" })).body.id}`;
        expect(await api("DELETE", url, await passkeyProof(api, bens))).toMatchObject({ status: 401, body: { error: "wrong_passkey" } });
        expect((await api<unknown[]>("GET", "/api/accounts")).body).toHaveLength(1);
        expect((await api("DELETE", url, await passkeyProof(api, pk))).status).toBe(200);
        expect((await api<unknown[]>("GET", "/api/accounts")).body).toEqual([]);
    });

    it("renames only an own passkey", async () => {
        const { api, secret } = await start();
        const { body } = await addPasskey(api, secret);
        expect((await api("PATCH", `/api/profile/passkeys/${body.id}`, { name: "Telefon" })).body).toMatchObject({ name: "Telefon" });
        const ben = (await addBen(api, secret)).api;
        expect((await ben("PATCH", `/api/profile/passkeys/${body.id}`, { name: "x" })).status).toBe(404);
        expect((await ben("DELETE", `/api/profile/passkeys/${body.id}`)).status).toBe(404);
        expect((await ben<unknown[]>("GET", "/api/profile/passkeys")).body).toEqual([]);
    });
});

describe("passkeys when password or authenticator are set anew", () => {
    it("go when another user sets the password", async () => {
        const { api, secret } = await start();
        const ben = await addBen(api, secret);
        const { pk } = await addPasskey(ben.api, ben.secret, new SoftPasskey(), "Bens Telefon", 2, BEN_PASSWORD);
        expect(rows()).toHaveLength(1);
        expect((await api("POST", "/api/users/2/password", { password: "ganz-neues-passwort", code: confirmCode(t, secret) })).status).toBe(200);
        expect(rows()).toEqual([]);
        expect(keystore().passkeys).toEqual([]);
        expect((await passkeyLogin(pk)).json()).toMatchObject({ error: "wrong_passkey" });
    });

    it("go with the recovery key, and stay with an own new password", async () => {
        const { api, secret, recoveryKey } = await start();
        const { pk } = await addPasskey(api, secret);
        expect((await api("POST", "/api/auth/password", { current: PASSWORD, next: "ein-neues-langes-passwort", code: confirmCode(t, secret) })).status).toBe(200);
        expect((await passkeyLogin(pk)).json()).toMatchObject({ status: "ok" });
        t.vault.lock();
        const res = await t.app.inject({ method: "POST", url: "/api/recover", payload: { recoveryKey, name: "Anna", password: "noch-ein-neues-passwort" } });
        expect(res.statusCode).toBe(200);
        expect(keystore().passkeys).toEqual([]);
        expect(rows()).toEqual([]);
    });

    it("go when another user resets the authenticator, and only that user's", async () => {
        const { api, secret } = await start();
        const own = await addPasskey(api, secret, new SoftPasskey(), "Annas Telefon");
        const ben = await addBen(api, secret);
        const { pk } = await addPasskey(ben.api, ben.secret, new SoftPasskey(), "Bens Telefon", 2, BEN_PASSWORD);
        expect((await api("POST", "/api/users/2/reset-totp", { password: PASSWORD })).status).toBe(200);
        expect(rows().map((r) => r.name)).toEqual(["Annas Telefon"]);
        expect(keystore().passkeys?.map((p) => p.userId)).toEqual([1]);
        expect((await passkeyLogin(pk)).json()).toMatchObject({ error: "wrong_passkey" });
        expect((await passkeyLogin(own.pk)).json()).toMatchObject({ status: "ok" });
    });

    it("go with a lost phone, once the new authenticator is confirmed, and only that user's", async () => {
        const { api, secret, recoveryKey } = await start();
        const { pk } = await addPasskey(api, secret);
        const ben = await addBen(api, secret);
        await addPasskey(ben.api, ben.secret, new SoftPasskey(), "Bens Telefon", 2, BEN_PASSWORD);
        const setup = (await t.app.inject({ method: "POST", url: "/api/recover/totp", payload: { recoveryKey, name: "Anna", password: PASSWORD } })).json() as { setupToken: string; secret: string };
        const confirm = (code: string) => t.app.inject({ method: "POST", url: "/api/auth/totp", payload: { setupToken: setup.setupToken, code } });
        expect((await confirm("abcdef")).statusCode).toBe(400);
        expect((await passkeyLogin(pk)).json()).toMatchObject({ status: "ok" });
        // Sent twice, it counts once
        const twice = await Promise.all([confirm(nextCode(setup.secret)), confirm(nextCode(setup.secret))]);
        expect(twice.map((r) => r.statusCode).sort()).toEqual([200, 401]);
        expect(rows().map((r) => r.name)).toEqual(["Bens Telefon"]);
        expect(keystore().passkeys?.map((p) => p.userId)).toEqual([2]);
        expect((await passkeyLogin(pk)).json()).toMatchObject({ error: "wrong_passkey" });
    });

    it("go with their user", async () => {
        const { api, secret } = await start();
        const ben = await addBen(api, secret);
        await addPasskey(ben.api, ben.secret, new SoftPasskey(), "Ben", 2, BEN_PASSWORD);
        expect((await api("DELETE", "/api/users/2", { code: confirmCode(t, secret) })).status).toBe(200);
        expect(keystore().passkeys).toEqual([]);
        expect(rows()).toEqual([]);
    });
});

describe("confirming with a passkey", () => {
    it("stands in for the code and the password", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        expect((await api("POST", "/api/pairing", { name: "Mac", ...(await passkeyProof(api, pk)) })).status).toBe(200);
        expect((await api("POST", "/api/system/recovery-key", await passkeyProof(api, pk))).status).toBe(200);
        expect((await api("POST", "/api/session/password", await passkeyProof(api, pk))).status).toBe(200);
        expect((await api("PUT", "/api/activity/settings", { retention: null, ...(await passkeyProof(api, pk)) })).status).toBe(200);
    });

    it("counts a wrong passkey like a wrong code and refuses a challenge of another session", async () => {
        const { api, secret } = await start();
        const { pk } = await addPasskey(api, secret);
        const stranger = new SoftPasskey();
        const res = await api("POST", "/api/pairing", { name: "Mac", ...(await passkeyProof(api, stranger)) });
        expect(res).toMatchObject({ status: 401, body: { error: "wrong_passkey" } });
        expect(actions().some((a) => a.action === "reauth_failed" && a.target === "Passkey")).toBe(true);

        const other = apiFor(t, cookieOf(await passkeyLogin(pk))!);
        const foreign = await passkeyProof(other, pk);
        expect((await api("POST", "/api/pairing", { name: "Mac", ...foreign })).body).toMatchObject({ error: "passkey_expired" });
    });
});

describe("password only from internal networks", () => {
    const INSIDE = "192.168.178.20";
    const OUTSIDE = "203.0.113.7";

    it("changes nothing without passwordNetworks", async () => {
        await start();
        const res = await t.app.inject({ method: "POST", url: "/api/auth/login", payload: { name: "Anna", password: PASSWORD }, remoteAddress: OUTSIDE });
        expect(res.json()).toMatchObject({ status: "code_required" });
        expect((await t.app.inject({ url: "/api/status", remoteAddress: OUTSIDE })).json()).toMatchObject({ passwordAllowed: true });
    });

    it("refuses password, TOTP set-up, recovery key and set-up from outside, before any key is derived", async () => {
        t = await createTestApp({ passwordNetworks: ["192.168.178.0/24", "127.0.0.1"] });
        const outside = { remoteAddress: OUTSIDE };
        expect((await t.app.inject({ method: "POST", url: "/api/setup", payload: { name: "Anna", password: PASSWORD }, ...outside })).json()).toMatchObject({ error: "password_not_allowed" });
        const { recoveryKey } = await setUpSignedIn(t);
        const attempt = vi.spyOn(t.vault, "attempt");
        const recover = vi.spyOn(t.vault, "recover");
        for (const [url, payload] of [
            ["/api/auth/login", { name: "Anna", password: PASSWORD }],
            ["/api/auth/totp", { setupToken: "x", code: "123456" }],
            ["/api/recover", { recoveryKey, name: "Anna", password: "ganz-neues-passwort" }],
            ["/api/recover/totp", { recoveryKey, name: "Anna", password: PASSWORD }],
        ] as const) {
            const res = await t.app.inject({ method: "POST", url, payload, ...outside });
            expect(res.statusCode, url).toBe(403);
            expect(res.json(), url).toMatchObject({ error: "password_not_allowed" });
        }
        expect(attempt).not.toHaveBeenCalled();
        expect(recover).not.toHaveBeenCalled();
        expect(actions().some((a) => a.action === "login_failed" && a.target === "Passwort von außerhalb")).toBe(true);
        expect((await t.app.inject({ url: "/api/status", ...outside })).json()).toMatchObject({ passwordAllowed: false });

        const inside = await t.app.inject({ method: "POST", url: "/api/auth/login", payload: { name: "Anna", password: PASSWORD }, remoteAddress: INSIDE });
        expect(inside.json()).toMatchObject({ status: "code_required" });
        expect((await t.app.inject({ url: "/api/status", remoteAddress: `::ffff:${INSIDE}` })).json()).toMatchObject({ passwordAllowed: true });
    });

    it("lets a passkey sign in from outside, and confirmations in its session", async () => {
        t = await createTestApp({ passwordNetworks: ["127.0.0.1"] });
        const { api, secret } = await setUpSignedIn(t);
        const { pk } = await addPasskey(api, secret);
        const res = await passkeyLogin(pk, { remoteAddress: OUTSIDE });
        expect(res.json()).toMatchObject({ status: "ok" });
        const session = cookieOf(res)!;
        const conn = await t.app.inject({ url: "/api/system/connection", headers: { cookie: session }, remoteAddress: OUTSIDE });
        expect(conn.json()).toEqual({ restricted: true, internal: false, address: OUTSIDE });
        const c = (await t.app.inject({ method: "POST", url: "/api/auth/passkey/challenge", headers: { cookie: session }, remoteAddress: OUTSIDE })).json() as { challenge: string };
        const device = await t.app.inject({ method: "POST", url: "/api/pairing", headers: { cookie: session }, remoteAddress: OUTSIDE, payload: { name: "Mac", passkey: pk.assert(c.challenge) } });
        expect(device.statusCode).toBe(200);
    });

    it("ignores X-Forwarded-For without trustProxy, and trusts it behind a trusted proxy", async () => {
        t = await createTestApp({ passwordNetworks: ["192.168.178.0/24"] });
        const forged = await t.app.inject({ url: "/api/status", remoteAddress: OUTSIDE, headers: { "x-forwarded-for": INSIDE } });
        expect(forged.json()).toMatchObject({ passwordAllowed: false });
        await t.close();

        t = await createTestApp({ passwordNetworks: ["192.168.178.0/24"], trustProxy: "10.0.0.2" });
        const viaProxy = await t.app.inject({ url: "/api/status", remoteAddress: "10.0.0.2", headers: { "x-forwarded-for": INSIDE } });
        expect(viaProxy.json()).toMatchObject({ passwordAllowed: true });
    });

    it("knows IPv6 networks", async () => {
        t = await createTestApp({ passwordNetworks: ["fd00::/8"] });
        expect((await t.app.inject({ url: "/api/status", remoteAddress: "fd12:3456::1" })).json()).toMatchObject({ passwordAllowed: true });
        expect((await t.app.inject({ url: "/api/status", remoteAddress: "2001:db8::1" })).json()).toMatchObject({ passwordAllowed: false });
    });
});
