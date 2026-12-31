import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pino } from "pino";
import { afterEach, expect, it } from "vitest";
import { testConfig } from "../config.js";
import { FAST_KDF } from "../crypto/keystore.js";
import { openDatabase, type Db } from "../db/database.js";
import { Vault } from "../vault.js";
import { TestVault } from "./testVault.js";

const dirs: string[] = [];
afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const firstUser = (db: Db) => Number(db.prepare("INSERT INTO users (name, created_at) VALUES ('Anna', '2026-01-01T00:00:00.000Z')").run().lastInsertRowid);

/** Everything a new installation holds, but for the times the migrations ran (the supplied rules are of 0064). */
async function contentsOf(Kind: typeof Vault) {
    const dataDir = mkdtempSync(path.join(tmpdir(), "mbm-testvault-"));
    dirs.push(dataDir);
    const vault = new Kind(testConfig({ dataDir }), pino({ level: "silent" }), FAST_KDF);
    await vault.setup("Anna", "sehr-geheimes-passwort", { categories: true, accountGroups: true }, firstUser);
    const db = vault.database;
    const schema = db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name").all() as { type: string; name: string }[];
    const rows = Object.fromEntries(schema.filter((o) => o.type === "table").map(({ name }) => [name, db.prepare(`SELECT ${name === "migrations" ? "name" : "*"} FROM "${name}"`).all()]));
    for (const r of rows.rules as Record<string, unknown>[]) r.created_at = r.updated_at = null;
    const pragmas = ["user_version", "journal_mode", "synchronous", "foreign_keys", "page_size", "auto_vacuum", "encoding"].map((p) => [p, db.pragma(p, { simple: true })]);
    vault.close();
    return { file: path.join(dataDir, "mbm.db"), contents: { schema, rows, pragmas } };
}

it("starts with the same database as the real vault, under a key of its own", async () => {
    const real = await contentsOf(Vault);
    const test = await contentsOf(TestVault);
    expect(test.contents).toEqual(real.contents);
    expect(() => openDatabase(test.file, Buffer.alloc(32, 7))).toThrow();
});
