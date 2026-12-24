import type { Migration } from "./index.js";

// Several FinTS accesses to the same bank, each with its own login (e.g. private and business):
// fints_connections loses UNIQUE (blz, fints_url), so the table is rebuilt; a plain index takes its
// place. Nothing refers to the table, and it has no id of its own.
export const severalFints: Migration = {
    name: "0058-several-fints",
    up: (db) => {
        const all = "SELECT connection_id, blz, fints_url, bic FROM fints_connections ORDER BY connection_id";
        const before = JSON.stringify(db.prepare(all).all());
        db.exec(`
            CREATE TABLE fints_connections_new (
                connection_id INTEGER PRIMARY KEY REFERENCES bank_connections(id) ON DELETE CASCADE,
                blz TEXT NOT NULL CHECK (blz <> ''),
                fints_url TEXT NOT NULL CHECK (fints_url <> ''),
                bic TEXT
            );
            INSERT INTO fints_connections_new (connection_id, blz, fints_url, bic)
                SELECT connection_id, blz, fints_url, bic FROM fints_connections;
            DROP TABLE fints_connections;
            ALTER TABLE fints_connections_new RENAME TO fints_connections;
            CREATE INDEX fints_connections_blz ON fints_connections (blz);
        `);
        if (JSON.stringify(db.prepare(all).all()) !== before) throw new Error("Migration 0058-several-fints would lose bank accesses.");
    },
};
