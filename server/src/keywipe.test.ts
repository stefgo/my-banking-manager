// After a lock, a sign-in or a failed opening no key stays in memory: every buffer that held one is
// overwritten with zeros.

import Database from "better-sqlite3-multiple-ciphers";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FieldCipher } from "./crypto/secrets.js";
import { openDatabase } from "./db/database.js";
import { confirmCode, createTestApp, nextCode, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const seen = vi.hoisted(() => ({ userKeys: [] as Buffer[], dataKeys: [] as Buffer[], derived: [] as Buffer[], failOpen: false }));

vi.mock("./services/userkey.js", async (original) => {
    const mod = await original<typeof import("./services/userkey.js")>();
    return {
        ...mod,
        userKeyAtLogin: async (...args: Parameters<typeof mod.userKeyAtLogin>) => {
            const key = await mod.userKeyAtLogin(...args);
            seen.userKeys.push(key);
            return key;
        },
    };
});
vi.mock("./db/database.js", async (original) => {
    const mod = await original<typeof import("./db/database.js")>();
    return {
        ...mod,
        openDatabase: (file: string, key: Buffer) => {
            seen.dataKeys.push(key);
            if (seen.failOpen) throw new Error("does not open");
            return mod.openDatabase(file, key);
        },
    };
});
vi.mock("node:crypto", async (original) => {
    const mod = await original<typeof import("node:crypto")>();
    return {
        ...mod,
        scrypt: (secret: string, salt: Buffer, length: number, options: object, done: (err: Error | null, key: Buffer) => void) =>
            mod.scrypt(secret, salt, length, options, (err, key) => {
                if (key) seen.derived.push(key);
                done(err, key);
            }),
    };
});

const PASSWORD = "sehr-geheimes-passwort";
const zeroed = (key: Buffer) => key.every((b) => b === 0);
let t: TestApp;

beforeEach(async () => {
    Object.assign(seen, { userKeys: [], dataKeys: [], derived: [], failOpen: false });
    t = await createTestApp();
});
afterEach(async () => {
    vi.useRealTimers();
    await t.close();
});

const login = (code?: string) => t.app.inject({ method: "POST", url: "/api/auth/login", payload: { name: "Anna", password: PASSWORD, ...(code ? { code } : {}) } });

describe("keys in memory", () => {
    it("are gone after set-up, sign-in and lock", async () => {
        const { secret } = await setUpSignedIn(t);
        expect(seen.userKeys).toHaveLength(1);
        expect(seen.userKeys.every(zeroed)).toBe(true);
        const code = confirmCode(t, secret);
        const cipher = t.vault.fields as unknown as { key: Buffer };
        t.vault.lock();
        expect(zeroed(cipher.key)).toBe(true);
        expect((await login(code)).json()).toMatchObject({ status: "ok" });
        expect(seen.userKeys).toHaveLength(2);
        expect(seen.userKeys.every(zeroed)).toBe(true);
        t.vault.lock();
        expect(seen.dataKeys.length).toBeGreaterThanOrEqual(2);
        expect(seen.dataKeys.every(zeroed)).toBe(true);
        expect(seen.derived.length).toBeGreaterThan(3);
        expect(seen.derived.every(zeroed)).toBe(true);
    });

    it("are gone when the database does not open", async () => {
        const { secret } = await setUpSignedIn(t);
        const code = nextCode(secret);
        t.vault.lock();
        seen.dataKeys.length = 0;
        seen.failOpen = true;
        expect((await login(code)).statusCode).toBe(500);
        expect(seen.dataKeys).toHaveLength(1);
        expect(zeroed(seen.dataKeys[0]!)).toBe(true);
    });

    it("are gone when nobody confirms the second factor in time", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const setup = await t.app.inject({ method: "POST", url: "/api/setup", payload: { name: "Anna", password: PASSWORD } });
        expect(setup.statusCode).toBe(200);
        expect(zeroed(seen.userKeys[0]!)).toBe(false);
        vi.advanceTimersByTime(10 * 60_000);
        expect(zeroed(seen.userKeys[0]!)).toBe(true);
    });
});

it("a wiped field cipher refuses instead of using zeros", () => {
    const cipher = new FieldCipher(randomBytes(32));
    const sealed = cipher.seal("Wert");
    cipher.wipe();
    expect(() => cipher.seal("Wert")).toThrow("wiped");
    expect(() => cipher.open(sealed)).toThrow("wiped");
});

it("opens a database made with the key as text, and the other way round", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mbm-key-"));
    try {
        const file = path.join(dir, "mbm.db");
        const key = randomBytes(32);
        const asText = () => {
            const db = new Database(file);
            db.pragma("cipher = 'sqlcipher'");
            db.pragma("legacy = 4");
            db.pragma(`key = "x'${key.toString("hex")}'"`);
            return db;
        };
        const before = asText();
        before.exec("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
        before.close();
        const now = openDatabase(file, key);
        now.exec("INSERT INTO t VALUES (2)");
        now.close();
        const after = asText();
        expect(after.prepare("SELECT a FROM t").pluck().all()).toEqual([1, 2]);
        after.close();
        expect(() => openDatabase(file, randomBytes(32))).toThrow();
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
