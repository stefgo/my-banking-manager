// What a user reads when the database does not fit the version of the server: through the routes.

import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_FAILURES } from "./http/throttle.js";
import { migrations } from "./db/migrations/index.js";
import { SoftPasskey } from "./testing/passkey.js";
import { confirmCode, createTestApp, nextCode, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const PASSWORD = "sehr-geheimes-passwort";
let t: TestApp;
let signedIn: Awaited<ReturnType<typeof setUpSignedIn>>;

beforeEach(async () => {
    t = await createTestApp();
    signedIn = await setUpSignedIn(t);
});
afterEach(() => t.close());

const post = (url: string, payload?: object) => t.app.inject({ method: "POST", url, payload });
const signIn = () => post("/api/auth/login", { name: "Anna", password: PASSWORD });

describe("a database of a newer version", () => {
    it("stays closed for password, passkey and recovery key, and none of them counts as a wrong try", async () => {
        const { api, secret, recoveryKey } = signedIn;
        const pk = new SoftPasskey();
        const o = (await api<{ challenge: string; proveChallenge: string; prfSalt: string }>("POST", "/api/profile/passkeys/options", { password: PASSWORD, code: confirmCode(t, secret) })).body;
        expect((await api("POST", "/api/profile/passkeys", { name: "iPhone", registration: pk.register(o.challenge), assertion: pk.assert(o.proveChallenge), prf: pk.prf(o.prfSalt) })).status).toBe(200);
        const note = t.vault.database.prepare("INSERT INTO migrations (name, applied_at) VALUES ('9999-newer', 'x')");
        note.run();
        t.vault.lock();

        const newer = { error: "database_newer", message: expect.stringContaining("neueren Version") };
        for (let i = 0; i <= MAX_FAILURES; i++) {
            const res = await signIn();
            expect([res.statusCode, res.json()]).toEqual([409, newer]);
        }
        const c = (await post("/api/auth/passkey/options")).json() as { challenge: string; prfSalt: string };
        expect((await post("/api/auth/passkey/login", { assertion: pk.assert(c.challenge), prf: pk.prf(c.prfSalt) })).json()).toEqual(newer);
        expect((await post("/api/recover", { recoveryKey, name: "Anna", password: "ein-neues-passwort" })).json()).toEqual(newer);
        expect(t.vault.state()).toBe("locked");
    });
});

describe("an update that fails", () => {
    const name = `9999-${randomBytes(4).toString("hex")}`;
    afterEach(() => {
        const i = migrations.findIndex((m) => m.name === name);
        if (i >= 0) migrations.splice(i, 1);
    });

    it("says so and where the copy is; the version before opens the database again", async () => {
        t.vault.database.prepare("UPDATE users SET totp_last_step = NULL").run();
        t.vault.lock();
        migrations.push({
            name,
            up: () => {
                throw new Error("broken");
            },
        });
        const res = await signIn();
        expect([res.statusCode, res.json()]).toEqual([503, { error: "update_failed", message: expect.stringContaining("Die Kopie von vor dem Update liegt im Datenverzeichnis") }]);
        expect(t.vault.state()).toBe("locked");
        migrations.pop();
        expect((await post("/api/auth/login", { name: "Anna", password: PASSWORD, code: nextCode(signedIn.secret) })).json()).toMatchObject({ status: "ok" });
        expect(t.vault.state()).toBe("ready");
    });
});
