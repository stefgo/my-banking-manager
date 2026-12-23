// The copy of the database before migrations: made before
// the first due migration of a database that holds data, encrypted like the database, and only the
// newest one stays.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrate, openDatabase, openDatabaseReadOnly, type Db } from "./database.js";
import { migrations, type Migration } from "./migrations/index.js";

let dir: string;
let key: Buffer;
let db: Db;
const file = () => path.join(dir, "mbm.db");
const copies = () => readdirSync(dir).filter((f) => f.includes(".before-") && !/-(wal|shm)$/.test(f)).sort();
const extra = (name: string): Migration => ({ name, up: (d) => d.exec(`CREATE TABLE "${name}" (x INTEGER)`) });

beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "mbm-backup-"));
    key = randomBytes(32);
    db = openDatabase(file(), key);
});

afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
});

const fails = (name: string): Migration => ({
    name,
    up: (d) => {
        d.exec("CREATE TABLE half (x)");
        throw new Error("broken");
    },
});
/** The migrations a file holds. */
function namesIn(target: string): string[] {
    const copy = openDatabaseReadOnly(target, key);
    try {
        return (copy.prepare("SELECT name FROM migrations ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    } finally {
        copy.close();
    }
}
const marker = () => db.pragma("user_version", { simple: true });
const reopen = () => {
    db.close();
    db = openDatabase(file(), key);
};

describe("an update that breaks off", () => {
    const [one, two] = ["9998-first", "9999-second"];
    const before = migrations.map((m) => m.name);

    it("keeps the copy from before it, however often it is tried again", async () => {
        await migrate(db);
        const heard: string[] = [];
        for (let i = 0; i < 3; i++) {
            await expect(migrate(db, [...migrations, extra(one!), fails(two!)], (c) => heard.push(c))).rejects.toMatchObject({ name: "UpdateFailedError", backup: `${file()}.before-${one}` });
            reopen();
            expect(copies()).toEqual([`mbm.db.before-${one}`]);
            expect(namesIn(`${file()}.before-${one}`)).toEqual(before);
        }
        expect(heard).toEqual(["made", "kept", "kept"]);
        expect(await migrate(db, [...migrations, extra(one!), extra(two!)])).toEqual({ applied: [two], backup: `${file()}.before-${one}` });
        expect(marker()).toBe(0);
        expect(namesIn(`${file()}.before-${one}`)).toEqual(before);
    });

    it("in its first migration changes nothing, so the next try copies what was entered since", async () => {
        await migrate(db);
        await expect(migrate(db, [...migrations, fails(one!)])).rejects.toThrow();
        expect(marker()).toBe(0);
        // Back with the version before, which writes
        await migrate(db);
        db.exec("CREATE TABLE entered_since (x)");
        await migrate(db, [...migrations, extra(one!)]);
        const copy = openDatabaseReadOnly(`${file()}.before-${one}`, key);
        expect(copy.prepare("SELECT 1 FROM sqlite_master WHERE name = 'entered_since'").get()).toBeDefined();
        copy.close();
    });

    it("copies afresh when its copy is gone", async () => {
        await migrate(db);
        await expect(migrate(db, [...migrations, extra(one!), fails(two!)])).rejects.toThrow();
        namesIn(`${file()}.before-${one}`);
        rmSync(`${file()}.before-${one}`);
        expect(readdirSync(dir)).toContain(`mbm.db.before-${one}-wal`);
        const heard: string[] = [];
        await migrate(db, [...migrations, extra(one!), extra(two!)], (c) => heard.push(c));
        expect(heard).toEqual(["missing"]);
        // Those of a copy somebody opened go with it
        expect(readdirSync(dir).filter((f) => f.includes(one!))).toEqual([]);
        expect(copies()).toEqual([`mbm.db.before-${two}`]);
    });

    it("never leaves a migration done but not noted", async () => {
        await migrate(db);
        db.exec(`CREATE TRIGGER no_note BEFORE INSERT ON migrations BEGIN SELECT RAISE(ABORT, 'power failure'); END`);
        await expect(migrate(db, [...migrations, extra(one!)])).rejects.toThrow();
        expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(one)).toBeUndefined();
    });
});

it("refuses a database with migrations of a newer version and writes nothing to it", async () => {
    await migrate(db);
    await migrate(db, [...migrations, extra("9999-newer")]);
    const changes = db.prepare("SELECT total_changes() AS n").get();
    const copied = copies();
    await expect(migrate(db)).rejects.toMatchObject({ name: "NewerDatabaseError", unknown: ["9999-newer"] });
    expect(db.prepare("SELECT total_changes() AS n").get()).toEqual(changes);
    expect(copies()).toEqual(copied);
});

it("keeps a stored change through a power failure (synchronous = FULL)", async () => {
    // SQLite falls back to NORMAL for a WAL database only once it is used
    await migrate(db);
    expect(db.pragma("synchronous", { simple: true })).toBe(2);
    reopen();
    await migrate(db);
    expect(db.pragma("synchronous", { simple: true })).toBe(2);
});

describe("copy before migrations", () => {
    it("makes none for a new database", async () => {
        expect(await migrate(db)).toEqual({ applied: migrations.map((m) => m.name), backup: null });
        expect(copies()).toEqual([]);
    });

    it("makes none when no migration is due", async () => {
        await migrate(db);
        expect(await migrate(db)).toEqual({ applied: [], backup: null });
        expect(copies()).toEqual([]);
    });

    it("copies the encrypted file before the first due migration, with what stood in the WAL", async () => {
        const last = migrations.at(-1)!;
        await migrate(db, migrations.slice(0, -1));
        const { applied, backup } = await migrate(db);
        expect(applied).toEqual([last.name]);
        expect(backup).toBe(path.join(dir, `mbm.db.before-${last.name}`));
        expect(copies()).toEqual([`mbm.db.before-${last.name}`]);
        // Encrypted: no SQLite header, readable with the data key only
        expect(readFileSync(backup!).subarray(0, 16).toString("latin1")).not.toBe("SQLite format 3\0");
        expect(statSync(backup!).mode & 0o777).toBe(0o600);
        const copy = openDatabaseReadOnly(backup!, key);
        try {
            const names = (copy.prepare("SELECT name FROM migrations ORDER BY name").all() as { name: string }[]).map((r) => r.name);
            expect(names).toEqual(migrations.slice(0, -1).map((m) => m.name));
        } finally {
            copy.close();
        }
        expect(() => openDatabaseReadOnly(backup!, randomBytes(32))).toThrow();
    });

    it("keeps only the newest copy", async () => {
        await migrate(db);
        await migrate(db, [...migrations, extra("9998-first")]);
        expect(copies()).toEqual(["mbm.db.before-9998-first"]);
        await migrate(db, [...migrations, extra("9998-first"), extra("9999-second")]);
        expect(copies()).toEqual(["mbm.db.before-9999-second"]);
        expect(existsSync(path.join(dir, "mbm.db.before-9999-second.tmp"))).toBe(false);
    });

    it("runs no migration when the copy fails", async () => {
        await migrate(db);
        // A directory in the way of the copy's temporary file makes the copy fail
        const name = "9999-blocked";
        const blocker = path.join(dir, `mbm.db.before-${name}.tmp`);
        mkdirSync(blocker);
        await expect(migrate(db, [...migrations, extra(name)])).rejects.toThrow();
        expect(db.prepare("SELECT 1 FROM migrations WHERE name = ?").get(name)).toBeUndefined();
    });
});
