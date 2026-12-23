import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { Umzug, type UmzugStorage } from "umzug";
import { copyDurably } from "../durable.js";
import { applyMigration, migrations as allMigrations, type Migration } from "./migrations/index.js";

export type Db = Database.Database;

/**
 * Upper bound of the decrypted pages SQLite keeps in memory, in KiB. Beyond the default (16 MB) every heavy query
 * would decrypt most of the file anew. It fills with what is read, so a small database never gets near it, and
 * goes with the connection when the server locks.
 */
const CACHE_KIB = 128 * 1024;

const HEX = Buffer.from("0123456789abcdef");

/**
 * Hands the raw data key over as x'<hex>', which skips SQLCipher's own key derivation. As bytes, not
 * in a PRAGMA: text cannot be overwritten and would stay in memory after the server locks.
 */
function useKey(db: Db, dataKey: Buffer): void {
    const raw = Buffer.alloc(3 + 2 * dataKey.length);
    raw.write("x'");
    dataKey.forEach((byte, i) => {
        raw[2 + 2 * i] = HEX[byte >> 4]!;
        raw[3 + 2 * i] = HEX[byte & 15]!;
    });
    raw.write("'", raw.length - 1);
    try {
        db.key(raw);
    } finally {
        raw.fill(0);
    }
}

/**
 * Opens (or creates) the database, encrypted as a whole with the data key: SQLCipher-compatible
 * AES-256 with HMAC, WAL and journal included. A wrong key fails on the first read.
 */
export function openDatabase(file: string, dataKey: Buffer): Db {
    const db = new Database(file);
    try {
        db.pragma("cipher = 'sqlcipher'");
        db.pragma("legacy = 4");
        useKey(db, dataKey);
        db.prepare("SELECT count(*) FROM sqlite_master").get();
        db.pragma("journal_mode = WAL");
        // A stored change survives a power failure: a transfer sent to the bank must not vanish from the history
        db.pragma("synchronous = FULL");
        db.pragma("foreign_keys = ON");
        db.pragma("busy_timeout = 5000");
        db.pragma(`cache_size = -${CACHE_KIB}`);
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
        useKey(db, dataKey);
        db.prepare("SELECT count(*) FROM sqlite_master").get();
        db.pragma("query_only = ON");
        db.pragma("busy_timeout = 5000");
        db.pragma(`cache_size = -${CACHE_KIB}`);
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
        async logMigration() {
            // noted by the migration itself, in its transaction (migrate)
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

/** The database holds migrations this version does not know: a newer version of MBM opened it. */
export class NewerDatabaseError extends Error {
    constructor(readonly unknown: string[]) {
        super(`The database holds migrations this version does not know: ${unknown.join(", ")}`);
        this.name = "NewerDatabaseError";
    }
}

/** An update of a database with data failed: while copying it (`backup` null, nothing changed), or in a migration. */
export class UpdateFailedError extends Error {
    constructor(
        readonly backup: string | null,
        cause: unknown,
    ) {
        super("The database could not be updated", { cause });
        this.name = "UpdateFailedError";
    }
}

/**
 * `PRAGMA user_version` while an update has run some of its migrations but not all: the copy made
 * before it is then the way back and stays. It is set in the transaction of each migration, so a copy
 * itself, and a database whose first migration failed, never carry it.
 */
const UNFINISHED = 1;

/** Refuses a database of a newer version, before anything is written to it. */
function requireKnown(db: Db, list: readonly Migration[]): void {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migrations'").get()) return;
    const known = new Set(list.map((m) => m.name));
    const unknown = (db.prepare("SELECT name FROM migrations ORDER BY name").all() as { name: string }[]).map((r) => r.name).filter((n) => !known.has(n));
    if (unknown.length) throw new NewerDatabaseError(unknown);
}

/**
 * Runs the migrations still due. Before the first of them runs on a database that already holds
 * data, the file is copied (`backupBeforeMigration`); a further try of an update that broke off keeps
 * the copy from before it. `report` hears of the copy at once, also when a migration fails then.
 */
export async function migrate(db: Db, list: readonly Migration[] = allMigrations, report?: (copy: "made" | "kept" | "missing", file: string | null) => void): Promise<MigrateResult> {
    requireKnown(db, list);
    const store = storage(db);
    const done = new Set(await store.executed({ context: db }));
    const due = list.filter((m) => !done.has(m.name));
    const holdsData = done.size > 0 && due.length > 0;
    let backup: string | null = null;
    if (holdsData) {
        const unfinished = db.pragma("user_version", { simple: true }) === UNFINISHED;
        const kept = unfinished ? copyBefore(db) : null;
        try {
            backup = kept ?? backupBeforeMigration(db, due[0]!.name);
        } catch (err) {
            throw new UpdateFailedError(null, err);
        }
        report?.(kept ? "kept" : unfinished ? "missing" : "made", backup);
    }
    const last = due.at(-1)?.name;
    const umzug = new Umzug<Db>({
        migrations: list.map((m) => ({
            name: m.name,
            up: async ({ context }) => {
                applyMigration(context, m, () => {
                    context.prepare("INSERT INTO migrations (name, applied_at) VALUES (?, ?)").run(m.name, new Date().toISOString());
                    context.pragma(`user_version = ${m.name === last ? 0 : UNFINISHED}`);
                });
            },
        })),
        context: db,
        storage: store,
        logger: undefined,
    });
    try {
        await umzug.up();
    } catch (err) {
        throw holdsData ? new UpdateFailedError(backup, err) : err;
    }
    return { applied: due.map((m) => m.name), backup };
}

/** Prefix of the copies `backupBeforeMigration` makes, after the name of the database file. */
const BACKUP_INFIX = ".before-";

/** The files of the copies next to the database, with the -wal and -shm of one somebody opened. */
function copiesOf(db: Db): string[] {
    const prefix = `${path.basename(db.name)}${BACKUP_INFIX}`;
    return readdirSync(path.dirname(db.name)).filter((f) => f.startsWith(prefix) && !f.endsWith(".tmp"));
}

/** The copy made before an update that broke off. There is only ever one (`backupBeforeMigration`). */
function copyBefore(db: Db): string | null {
    if (db.memory || !db.name) return null;
    const name = copiesOf(db).find((f) => !/-(wal|shm)$/.test(f));
    return name === undefined ? null : path.join(path.dirname(db.name), name);
}

/**
 * Copies the database file next to it as `<file>.before-<migration>`, after writing the WAL into
 * it. The copy is the encrypted file itself: nothing unencrypted reaches the disk. It is written
 * under a temporary name, forced to the disk and renamed, so a broken copy never passes for a backup;
 * only then the older one goes. Throws if the copy fails: no migration runs without one.
 */
export function backupBeforeMigration(db: Db, migration: string): string | null {
    if (db.memory || !db.name) return null;
    db.pragma("wal_checkpoint(TRUNCATE)");
    const dir = path.dirname(db.name);
    const name = `${path.basename(db.name)}${BACKUP_INFIX}${migration}`;
    const target = path.join(dir, name);
    copyDurably(db.name, target);
    for (const f of copiesOf(db)) if (f !== name) rmSync(path.join(dir, f), { force: true });
    return target;
}

export const nowIso = (): string => new Date().toISOString();
