// Backups while the server runs: encrypted copies of key store
// and database below <dataDir>/backups/, by hand and every backupHours hours.

import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BackupSchedule } from "./backupschedule.js";
import { loadConfig, testConfig } from "./config.js";
import { FAST_KDF } from "./crypto/keystore.js";
import { insertBankAccount } from "./testing/accounts.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { Vault } from "./vault.js";

const PASSWORD = "sehr-geheimes-passwort";
const silent = pino({ level: "silent" });

let t: TestApp;
let restored: string[] = [];

beforeEach(async () => {
    t = await createTestApp();
});

afterEach(async () => {
    await t.close();
    for (const dir of restored) rmSync(dir, { recursive: true, force: true });
    restored = [];
});

const backupsDir = () => path.join(t.dataDir, "backups");

/** Opens a backup as its own data directory, with the password of its key store, and lists the account names. */
async function accountsIn(name: string, password = PASSWORD): Promise<string[]> {
    const dataDir = mkdtempSync(path.join(tmpdir(), "mbm-restore-"));
    restored.push(dataDir);
    cpSync(path.join(backupsDir(), name), dataDir, { recursive: true });
    const vault = new Vault(testConfig({ dataDir }), silent, FAST_KDF);
    try {
        return await vault.attempt({ name: "Anna" }, password, ({ db }) => ({
            keep: false,
            value: (db.prepare("SELECT name FROM accounts ORDER BY name").all() as { name: string }[]).map((r) => r.name),
        }));
    } finally {
        vault.close();
    }
}

describe("backup by hand", () => {
    it("copies key store and database, encrypted and for the owner only", async () => {
        const { api } = await setUpSignedIn(t);
        insertBankAccount(t.vault.database, { name: "Vorher" });
        const res = await api<{ hours: number; keep: number; backups: { name: string; at: string; bytes: number }[] }>("POST", "/api/system/backups");
        expect(res.status).toBe(200);
        insertBankAccount(t.vault.database, { name: "Nachher" });
        expect(res.body.hours).toBe(0);
        expect(res.body.keep).toBe(7);
        expect(res.body.backups).toHaveLength(1);
        const [made] = res.body.backups;
        expect(made!.name).toMatch(/^\d{4}-\d{2}-\d{2}-\d{6}$/);
        expect(made!.bytes).toBeGreaterThan(0);

        const dir = path.join(backupsDir(), made!.name);
        expect(readdirSync(dir).sort()).toEqual(["keystore.json", "mbm.db"]);
        expect(statSync(backupsDir()).mode & 0o777).toBe(0o700);
        expect(statSync(dir).mode & 0o777).toBe(0o700);
        for (const f of readdirSync(dir)) expect(statSync(path.join(dir, f)).mode & 0o777).toBe(0o600);
        expect(readFileSync(path.join(dir, "mbm.db")).subarray(0, 16).toString("latin1")).not.toContain("SQLite format 3");

        expect(await accountsIn(made!.name)).toEqual(["Vorher"]);
        const log = await api<{ action: string; target: string | null }[]>("GET", "/api/activity");
        expect(log.body.find((e) => e.action === "backup_created")?.target).toBe(made!.name);
        expect((await api("GET", "/api/system/backups")).body).toEqual(res.body);
    });

    it("needs a signed-in user", async () => {
        await setUpSignedIn(t);
        expect((await t.app.inject({ method: "POST", url: "/api/system/backups" })).statusCode).toBe(401);
        expect((await t.app.inject({ method: "GET", url: "/api/system/backups" })).statusCode).toBe(401);
        expect(existsSync(backupsDir())).toBe(false);
    });
});

describe("Vault.backup", () => {
    it("works while locked as well", async () => {
        await setUpSignedIn(t);
        insertBankAccount(t.vault.database, { name: "Gesperrt" });
        t.vault.lock();
        const made = await t.vault.backup(7);
        expect(await accountsIn(made.name)).toEqual(["Gesperrt"]);
    });

    it("refuses before the set-up", async () => {
        await expect(t.vault.backup(7)).rejects.toMatchObject({ code: "not_set_up" });
        expect(existsSync(backupsDir())).toBe(false);
    });

    it("keeps the newest, also of several in one second", async () => {
        await setUpSignedIn(t);
        const at = (h: number) => new Date(Date.UTC(2026, 11, 22, h, 30, 0));
        await t.vault.backup(2, at(8));
        await t.vault.backup(2, at(9));
        const third = await t.vault.backup(2, at(10));
        const fourth = await t.vault.backup(2, at(10));
        expect(third.name).toBe("2026-12-22-103000");
        expect(fourth.name).toBe("2026-12-22-103000-2");
        expect(third.at).toBe("2026-12-22T10:30:00Z");
        expect(readdirSync(backupsDir()).sort()).toEqual(["2026-12-22-103000", "2026-12-22-103000-2"]);
    });

    it("makes two at the same time one after the other, both whole", async () => {
        await setUpSignedIn(t);
        insertBankAccount(t.vault.database, { name: "Beide" });
        const now = new Date(Date.UTC(2026, 11, 22, 12, 0, 0));
        const [a, b] = await Promise.all([t.vault.backup(7, now), t.vault.backup(7, now)]);
        expect(new Set([a.name, b.name]).size).toBe(2);
        expect(await accountsIn(a.name)).toEqual(["Beide"]);
        expect(await accountsIn(b.name)).toEqual(["Beide"]);
    });

    it("leaves no half copy behind", async () => {
        await setUpSignedIn(t);
        await t.vault.backup(7);
        expect(readdirSync(backupsDir()).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    });
});

describe("backups every backupHours hours", () => {
    it("makes one when due, open or locked, and while locked only after a change", async () => {
        await setUpSignedIn(t);
        // Times after the files were last written, so that "changed since" depends on the test alone
        let now = new Date(Date.UTC(2099, 11, 22, 8, 0, 0));
        const schedule = new BackupSchedule(t.vault, { dataDir: t.dataDir, backupHours: 24, backupKeep: 7 }, silent, () => now);
        expect(await schedule.tick()).toBe("2099-12-22-080000");
        now = new Date(Date.UTC(2099, 11, 23, 7, 59, 0));
        expect(await schedule.tick()).toBeNull();
        now = new Date(Date.UTC(2099, 11, 23, 8, 0, 0));
        expect(await schedule.tick()).toBe("2099-12-23-080000");

        // Locked, and nothing written since: no copy of the same state
        t.vault.lock();
        now = new Date(Date.UTC(2099, 11, 25, 8, 0, 0));
        expect(await schedule.tick()).toBeNull();
        expect(readdirSync(backupsDir())).toHaveLength(2);
        // Written meanwhile (a key store changed while locked: a passkey slot dropped)
        const later = new Date(Date.UTC(2099, 11, 24, 0, 0, 0));
        utimesSync(path.join(t.dataDir, "keystore.json"), later, later);
        expect(await schedule.tick()).toBe("2099-12-25-080000");
    });

    it("does nothing before the set-up", async () => {
        const schedule = new BackupSchedule(t.vault, { dataDir: t.dataDir, backupHours: 1, backupKeep: 7 }, silent);
        expect(await schedule.tick()).toBeNull();
    });

    it("is daily by default, set or turned off by the environment", () => {
        const cwd = mkdtempSync(path.join(tmpdir(), "mbm-config-"));
        restored.push(cwd);
        expect(loadConfig({}, cwd)).toMatchObject({ backupHours: 24, backupKeep: 7 });
        expect(loadConfig({ MBM_BACKUP_HOURS: "0" }, cwd)).toMatchObject({ backupHours: 0 });
        expect(loadConfig({ MBM_BACKUP_HOURS: "12", MBM_BACKUP_KEEP: "14" }, cwd)).toMatchObject({ backupHours: 12, backupKeep: 14 });
        expect(() => loadConfig({ MBM_BACKUP_KEEP: "0" }, cwd)).toThrow();
    });
});
