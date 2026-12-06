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
 * Rebuilds `table` from its own definition without the column definition `drop` (as it stands in
 * sqlite_master): rows, ids, the counter and the indexes stay, apart from those in `dropIndexes`.
 * For tables that grew by ALTER TABLE, whose definition is not written down in one place.
 */
export function rebuildWithout(db: Database.Database, table: string, drop: string, dropIndexes: readonly string[]): void {
    const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string };
    if (sql.split(drop).length !== 2) throw new Error(`Unexpected definition of ${table}.`);
    const body = sql.slice(sql.indexOf("(")).replace(drop, "");
    const indexes = (db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(table) as { name: string; sql: string }[]).filter(
        (i) => !dropIndexes.includes(i.name),
    );
    const seq = sequence(db, table);
    db.exec(`CREATE TABLE ${table}_new ${body}`);
    const columns = (db.pragma(`table_info(${table}_new)`) as { name: string }[]).map((c) => c.name).join(", ");
    db.exec(`
        INSERT INTO ${table}_new (${columns}) SELECT ${columns} FROM ${table};
        DROP TABLE ${table};
        ALTER TABLE ${table}_new RENAME TO ${table};
    `);
    for (const index of indexes) db.exec(index.sql);
    keepSequence(db, table, seq);
}
