// Backups while the server runs: the encrypted database and the
// key store that opens it, copied together into <dataDir>/backups/<JJJJ-MM-TT-hhmmss>/. Nothing
// unencrypted reaches the disk: as backupBeforeMigration, the WAL goes into the database file first and
// that file is copied. Not db.backup(): it would create the target without the key.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { renameDurably, syncDir, syncFile } from "../durable.js";
import type { Db } from "./database.js";

export const BACKUP_DIR = "backups";
/** What a backup holds, as in the data directory. A WAL left over from a crash goes along. */
const FILES = ["keystore.json", "mbm.db", "mbm.db-wal"] as const;
const NAME = /^\d{4}-\d{2}-\d{2}-\d{6}(-\d+)?$/;

export interface BackupInfo {
    /** Name of its directory below backups/. */
    name: string;
    /** When it was made (from the name, UTC). */
    at: string;
    /** Size of its files. */
    bytes: number;
}

/** `2026-12-22T15:30:00.123Z` → `2026-12-22-153000` (UTC, sorts by time). */
const nameOf = (now: Date): string => now.toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");

const atOf = (name: string): string => `${name.slice(0, 10)}T${name.slice(11, 13)}:${name.slice(13, 15)}:${name.slice(15, 17)}Z`;

function info(root: string, name: string): BackupInfo {
    const dir = path.join(root, name);
    const bytes = readdirSync(dir).reduce((sum, f) => sum + statSync(path.join(dir, f)).size, 0);
    return { name, at: atOf(name), bytes };
}

/** The backups in `dataDir`, newest first. */
export function listBackups(dataDir: string): BackupInfo[] {
    const root = path.join(dataDir, BACKUP_DIR);
    if (!existsSync(root)) return [];
    return readdirSync(root)
        .filter((n) => NAME.test(n))
        .sort()
        .reverse()
        .map((n) => info(root, n));
}

export interface BackupOptions {
    dataDir: string;
    /** The open database, null while the server is locked (its files then do not change). */
    db: Db | null;
    /** How many backups stay; the oldest beyond go. */
    keep: number;
    now: Date;
}

/**
 * Copies key store and database into a new directory below backups/, which only its owner may read,
 * written under a temporary name and renamed: a broken copy never passes for a backup. Synchronous
 * from the checkpoint to the last copy, so nothing writes in between; the caller makes sure the key
 * store does not change meanwhile (Vault.backup).
 */
export function createBackup({ dataDir, db, keep, now }: BackupOptions): BackupInfo {
    const root = path.join(dataDir, BACKUP_DIR);
    mkdirSync(root, { recursive: true, mode: 0o700 });
    chmodSync(root, 0o700);
    // Left over from a copy that broke off
    for (const n of readdirSync(root)) if (n.endsWith(".tmp")) rmSync(path.join(root, n), { recursive: true, force: true });
    let name = nameOf(now);
    for (let i = 2; existsSync(path.join(root, name)); i++) name = `${nameOf(now)}-${i}`;
    const tmp = path.join(root, `${name}.tmp`);
    mkdirSync(tmp, { mode: 0o700 });
    try {
        if (db) {
            const [result] = db.pragma("wal_checkpoint(TRUNCATE)") as { busy: number }[];
            if (result?.busy) throw new Error("the database is busy, the WAL could not be written into it");
        }
        for (const f of FILES) {
            const from = path.join(dataDir, f);
            if (!existsSync(from) || (f === "mbm.db-wal" && statSync(from).size === 0)) continue;
            copyFileSync(from, path.join(tmp, f));
            chmodSync(path.join(tmp, f), 0o600);
            syncFile(path.join(tmp, f));
        }
        if (!existsSync(path.join(tmp, "keystore.json")) || !existsSync(path.join(tmp, "mbm.db"))) throw new Error("key store or database missing");
        // On the disk before an older backup goes
        syncDir(tmp);
        renameDurably(tmp, path.join(root, name));
    } catch (err) {
        rmSync(tmp, { recursive: true, force: true });
        throw err;
    }
    const all = readdirSync(root).filter((n) => NAME.test(n)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - Math.max(1, keep)))) rmSync(path.join(root, old), { recursive: true, force: true });
    return info(root, name);
}

/** Whether key store or database changed since `at` (an ISO time). */
export function changedSince(dataDir: string, at: string): boolean {
    const since = Date.parse(at);
    return FILES.some((f) => {
        const file = path.join(dataDir, f);
        return existsSync(file) && statSync(file).mtimeMs >= since;
    });
}
