import { describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn } from "../testing/testApp.js";
import { SoftPasskey } from "../testing/passkey.js";
import { MAX_CHALLENGES_EACH, WebAuthn, type Expected } from "./webauthn.js";
import type { PasskeyInfo } from "./keystore.js";

const expected: Expected = { origins: ["http://localhost"], rpId: "localhost" };

/** Whether the challenge is still open: a passkey nobody knows gets past it, or finds it gone. */
async function open(w: WebAuthn, challenge: string, deviceId: number | null = null): Promise<boolean> {
    const pk = new SoftPasskey();
    const slot = { credentialId: "another", rpId: "localhost", publicKey: "" } as PasskeyInfo;
    const error = await w.assertion(pk.assert(challenge), slot, deviceId === null ? "login" : "confirm", deviceId, expected).catch((e: { code: string }) => e.code);
    return error === "wrong_passkey";
}

describe("open challenges", () => {
    it("of one address replace each other, never those of another address or of a session", async () => {
        const w = new WebAuthn();
        const other = w.loginChallenge("10.0.0.2");
        const session = w.challenge("confirm", 7);
        const first = w.loginChallenge("10.0.0.1");
        for (let i = 1; i < MAX_CHALLENGES_EACH; i++) w.loginChallenge("10.0.0.1");
        const second = w.loginChallenge("10.0.0.1");
        expect(await open(w, first)).toBe(false);
        expect(await open(w, second)).toBe(true);
        expect(await open(w, other)).toBe(true);
        expect(await open(w, session, 7)).toBe(true);
    });

    it("give way to new ones when all places are taken, those of sessions apart", async () => {
        const w = new WebAuthn(Date.now, 3);
        const session = w.challenge("confirm", 7);
        const list = ["a", "b", "c", "d"].map((address) => w.loginChallenge(address));
        expect(await Promise.all(list.map((c) => open(w, c)))).toEqual([false, true, true, true]);
        expect(await open(w, session, 7)).toBe(true);
    });

    it("are limited per session too", async () => {
        const w = new WebAuthn();
        const first = w.challenge("confirm", 7);
        const other = w.challenge("confirm", 8);
        for (let i = 0; i < MAX_CHALLENGES_EACH; i++) w.challenge("confirm", 7);
        expect(await open(w, first, 7)).toBe(false);
        expect(await open(w, other, 8)).toBe(true);
    });
});

it("nobody without a sign-in keeps the others from their passkeys", async () => {
    const t = await createTestApp();
    try {
        const { api } = await setUpSignedIn(t);
        const ask = (remoteAddress: string) => t.app.inject({ method: "POST", url: "/api/auth/passkey/options", remoteAddress });
        for (let i = 0; i < 10_001; i++) await ask("10.0.0.1");
        expect((await ask("10.0.0.2")).statusCode).toBe(200);
        expect((await ask("10.0.0.1")).statusCode).toBe(200);
        expect((await api("POST", "/api/auth/passkey/challenge")).status).toBe(200);
    } finally {
        await t.close();
    }
}, 60_000);
