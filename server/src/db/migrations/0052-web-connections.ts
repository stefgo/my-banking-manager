import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// D2 of plans/vwbank-konnektor.md: a third kind of bank access, 'web': a bank's online banking,
// read only, for banks without FinTS or PSD2 (first the VW Bank). web_connections holds which
// online banking an access reads (`site`), one access per site; a further web connector needs no
// new kind. The CHECK of bank_connections.connector changes, so the table is rebuilt as in 0046;
// ids and everything that names them stay.
export const webConnections: Migration = {
    name: "0052-web-connections",
    foreignKeysOff: true,
    up: (db) => {
        const count = (sql: string) => (db.prepare(`SELECT count(*) AS n FROM (${sql})`).get() as { n: number }).n;
        const kinds = "SELECT connector, count(*) AS n FROM bank_connections GROUP BY connector ORDER BY connector";
        const before = JSON.stringify(db.prepare(kinds).all());
        const rows = count("SELECT 1 FROM bank_connections");
        const seq = sequence(db, "bank_connections");
        db.exec(`
            CREATE TABLE bank_connections_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                connector TEXT NOT NULL CHECK (connector IN ('fints', 'psd2', 'web')),
                bank_name TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            INSERT INTO bank_connections_new (id, name, connector, bank_name, icon, color, created_at)
                SELECT id, name, connector, bank_name, icon, color, created_at FROM bank_connections ORDER BY id;
            DROP TABLE bank_connections;
            ALTER TABLE bank_connections_new RENAME TO bank_connections;

            CREATE TABLE web_connections (
                connection_id INTEGER PRIMARY KEY REFERENCES bank_connections(id) ON DELETE CASCADE,
                site TEXT NOT NULL UNIQUE CHECK (site <> '')   -- the online banking, e.g. 'vwbank'
            );
        `);
        keepSequence(db, "bank_connections", seq);
        if (JSON.stringify(db.prepare(kinds).all()) !== before || count("SELECT 1 FROM bank_connections") !== rows) {
            throw new Error("Migration 0052-web-connections would lose bank accesses.");
        }
    },
};
