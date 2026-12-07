import { chmodSync, copyFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { Umzug, type UmzugStorage } from "umzug";
import { applyMigration, migrations as allMigrations, type Migration } from "./migrations/index.js";

export type Db = Database.Database;

/**
 * Opens (or creates) the database, encrypted as a whole with the data key: SQLCipher-compatible
 * AES-256 with HMAC, WAL and journal included. A wrong key fails on the first read.
 */
export function openDatabase(file: string, dataKey: Buffer): Db {
    const db = new Database(file);
    try {
        db.pragma("cipher = 'sqlcipher'");
        db.pragma("legacy = 4");
        db.pragma(`key = "x'${dataKey.toString("hex")}'"`);
        db.prepare("SELECT count(*) FROM sqlite_master").get();
        db.pragma("journal_mode = WAL");
        db.pragma("foreign_keys = ON");
        db.pragma("busy_timeout = 5000");
        db.pragma("secure_delete = ON");
        return db;
    } catch (err) {
        db.close();
        throw err;
    }
}

/**
 * Opens an existing database read only, for tools that look and never write: no migration, no
 * change of the journal mode, and `query_only` on top. A wrong key fails on the first read.
 */
export function openDatabaseReadOnly(file: string, dataKey: Buffer): Db {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    try {
        db.pragma("cipher = 'sqlcipher'");
        db.pragma("legacy = 4");
        db.pragma(`key = "x'${dataKey.toString("hex")}'"`);
        db.prepare("SELECT count(*) FROM sqlite_master").get();
        db.pragma("query_only = ON");
        db.pragma("busy_timeout = 5000");
        return db;
    } catch (err) {
        db.close();
        throw err;
    }
}

function storage(db: Db): UmzugStorage<Db> {
    db.exec("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    return {
        async executed() {
            return (db.prepare("SELECT name FROM migrations ORDER BY name").all() as { name: string }[]).map((r) => r.name);
        },
        async logMigration({ name }) {
            db.prepare("INSERT INTO migrations (name, applied_at) VALUES (?, ?)").run(name, new Date().toISOString());
        },
        async unlogMigration({ name }) {
            db.prepare("DELETE FROM migrations WHERE name = ?").run(name);
        },
    };
}

export interface MigrateResult {
    /** The migrations that ran, in order. */
    applied: string[];
    /** The copy made before them; null for a new database or when none was due. */
    backup: string | null;
}

/**
 * Runs the migrations still due. Before the first of them runs on a database that already holds
 * data, the file is copied (`backupBeforeMigration`).
 */
export async function migrate(db: Db, list: readonly Migration[] = allMigrations): Promise<MigrateResult> {
    const store = storage(db);
    const done = new Set(await store.executed({ context: db }));
    const due = list.filter((m) => !done.has(m.name));
    const backup = done.size > 0 && due.length > 0 ? backupBeforeMigration(db, due[0]!.name) : null;
    const umzug = new Umzug<Db>({
        migrations: list.map((m) => ({
            name: m.name,
            up: async ({ context }) => {
                applyMigration(context, m);
            },
        })),
        context: db,
        storage: store,
        logger: undefined,
    });
    await umzug.up();
    return { applied: due.map((m) => m.name), backup };
}

/** Prefix of the copies `backupBeforeMigration` makes, after the name of the database file. */
const BACKUP_INFIX = ".before-";

/**
 * Copies the database file next to it as `<file>.before-<migration>`, after writing the WAL into
 * it. The copy is the encrypted file itself: nothing unencrypted reaches the disk. It is written
 * under a temporary name and renamed, so a broken copy never passes for a backup. Only the newest
 * copy stays. Throws if the copy fails: no migration runs without one.
 */
export function backupBeforeMigration(db: Db, migration: string): string | null {
    if (db.memory || !db.name) return null;
    db.pragma("wal_checkpoint(TRUNCATE)");
    const dir = path.dirname(db.name);
    const base = path.basename(db.name);
    const name = `${base}${BACKUP_INFIX}${migration}`;
    const target = path.join(dir, name);
    copyFileSync(db.name, `${target}.tmp`);
    chmodSync(`${target}.tmp`, 0o600);
    renameSync(`${target}.tmp`, target);
    for (const f of readdirSync(dir)) {
        if (f.startsWith(`${base}${BACKUP_INFIX}`) && f !== name) rmSync(path.join(dir, f), { force: true });
    }
    return target;
}

export const nowIso = (): string => new Date().toISOString();
