import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { migrate } from "../db/database.js";
import { Vault, type Opened } from "../vault.js";

/** The raw key as SQLCipher takes it; test keys only (the server's own way is useKey in db/database.ts). */
const rawKey = (key: Buffer) => Buffer.from(`x'${key.toString("hex")}'`);
const TEMPLATE_KEY = rawKey(Buffer.alloc(32, 7));

function openTemplate(file: string): Database.Database {
    const db = new Database(file);
    db.pragma("cipher = 'sqlcipher'");
    db.pragma("legacy = 4");
    db.key(TEMPLATE_KEY);
    return db;
}

/** An empty database with every migration run, encrypted with TEMPLATE_KEY. No WAL: `rekey` refuses it. */
async function buildTemplate(): Promise<Buffer> {
    const dir = mkdtempSync(path.join(tmpdir(), "mbm-template-"));
    try {
        const file = path.join(dir, "template.db");
        const db = openTemplate(file);
        try {
            await migrate(db);
        } finally {
            db.close();
        }
        return readFileSync(file);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

/** Built once per test file, by the migrations of this checkout, so it can never be out of date. */
let template: Promise<Buffer> | undefined;

/**
 * The vault with one shortcut: a new database starts as a copy of a migrated one instead of running
 * every migration again, which took most of the set-up of a test. The copy gets the key of the
 * installation; everything after that is the real vault. The migrations themselves are tested in
 * db/migrations and with the plain Vault (vault.test.ts, backups.test.ts).
 */
export class TestVault extends Vault {
    protected override async openWith(dataKey: Buffer): Promise<Opened> {
        if (!existsSync(this.dbFile)) {
            template ??= buildTemplate();
            writeFileSync(this.dbFile, await template, { mode: 0o600 });
            const db = openTemplate(this.dbFile);
            try {
                db.rekey(rawKey(dataKey));
            } finally {
                db.close();
            }
        }
        return super.openWith(dataKey);
    }
}
