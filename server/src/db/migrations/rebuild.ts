// Helpers for migrations that rebuild a table (docs/development.md, Datenbank): SQLite drops a
// column with a foreign key or an index only that way.

import type Database from "better-sqlite3-multiple-ciphers";

/** The AUTOINCREMENT counter of a table: dropping the table drops it. */
export function sequence(db: Database.Database, table: string): number {
    return (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(table) as { seq: number } | undefined)?.seq ?? 0;
}

/** Sets the counter of a rebuilt table back to at least `seq`: an id of a deleted row never comes back. */
export function keepSequence(db: Database.Database, table: string, seq: number): void {
    const now = (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(table) as { seq: number } | undefined)?.seq;
    if (now === undefined && seq > 0) db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)").run(table, seq);
    else if (now !== undefined && now < seq) db.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = ?").run(seq, table);
}

/**
 * The parts of a table definition: its column definitions and constraints, split at the commas
 * outside parentheses, quotes and comments; comments are left out.
 */
function definitionParts(body: string): string[] {
    const parts: string[] = [];
    let part = "";
    let depth = 0;
    for (let i = 0; i < body.length; i++) {
        const c = body[i]!;
        if (c === "-" && body[i + 1] === "-") {
            const end = body.indexOf("\n", i);
            i = end < 0 ? body.length : end - 1;
            continue;
        }
        if (c === "'" || c === '"') {
            const end = body.indexOf(c, i + 1);
            part += body.slice(i, end + 1);
            i = end;
            continue;
        }
        if (c === "(") depth++;
        if (c === ")") depth--;
        if (c === "," && depth === 0) {
            parts.push(part.trim());
            part = "";
            continue;
        }
        part += c;
    }
    parts.push(part.trim());
    return parts;
}

/**
 * Rebuilds `table` from its own definition in sqlite_master without the columns `drop`: rows, ids,
 * the counter and the indexes stay, apart from those in `dropIndexes` (an index on a dropped column
 * must be among them); the columns `add` (definitions) follow the others, filled by their default,
 * which may be an expression here. For tables that grew by ALTER TABLE, whose definition is not written down in
 * one place.
 */
export function rebuildWithout(db: Database.Database, table: string, drop: readonly string[], dropIndexes: readonly string[], add: readonly string[] = []): void {
    const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string };
    const parts = definitionParts(sql.slice(sql.indexOf("(") + 1, sql.lastIndexOf(")")));
    const name = (part: string) => /^"?([A-Za-z0-9_]+)"?\s/.exec(part)?.[1];
    const missing = drop.filter((column) => !parts.some((p) => name(p) === column));
    if (missing.length) throw new Error(`${table} has no column ${missing.join(", ")}.`);
    const kept = parts.filter((p) => !drop.includes(name(p) ?? ""));
    // Constraints of the table stand after its columns
    const constraint = kept.findIndex((p) => /^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY)\b/i.test(p));
    kept.splice(constraint < 0 ? kept.length : constraint, 0, ...add);
    const body = kept.join(",\n    ");
    const indexes = (db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(table) as { name: string; sql: string }[]).filter(
        (i) => !dropIndexes.includes(i.name),
    );
    const seq = sequence(db, table);
    db.exec(`CREATE TABLE ${table}_new (\n    ${body}\n)`);
    const columns = (db.pragma(`table_info(${table}_new)`) as { name: string }[]).map((c) => c.name).filter((c) => !add.some((a) => name(a) === c)).join(", ");
    db.exec(`
        INSERT INTO ${table}_new (${columns}) SELECT ${columns} FROM ${table};
        DROP TABLE ${table};
        ALTER TABLE ${table}_new RENAME TO ${table};
    `);
    for (const index of indexes) db.exec(index.sql);
    keepSequence(db, table, seq);
}
