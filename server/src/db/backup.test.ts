// The copy of the database before migrations (plans/datenbank-neuordnung.md, step 0a): made before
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
const copies = () => readdirSync(dir).filter((f) => f.includes(".before-")).sort();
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
