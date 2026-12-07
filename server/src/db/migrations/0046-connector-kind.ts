import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// Step 4 of plans/objektmodell-bereinigung.md (E4): one word for the kind of a bank access.
// bank_connections.connector says 'fints' or 'psd2', as the API does; until now a PSD2 access said
// 'enablebanking', the name of the connector service that talks to Enable Banking (which keeps its
// name). The CHECK changes, so the table is rebuilt; ids and everything that names them stay.
export const connectorKind: Migration = {
    name: "0046-connector-kind",
    foreignKeysOff: true,
    up: (db) => {
        const count = (sql: string) => (db.prepare(`SELECT count(*) AS n FROM (${sql})`).get() as { n: number }).n;
        const before = { fints: count("SELECT 1 FROM bank_connections WHERE connector = 'fints'"), psd2: count("SELECT 1 FROM bank_connections WHERE connector = 'enablebanking'") };
        const seq = sequence(db, "bank_connections");
        db.exec(`
            CREATE TABLE bank_connections_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                connector TEXT NOT NULL CHECK (connector IN ('fints', 'psd2')),
                bank_name TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            INSERT INTO bank_connections_new (id, name, connector, bank_name, icon, color, created_at)
                SELECT id, name, CASE connector WHEN 'enablebanking' THEN 'psd2' ELSE connector END, bank_name, icon, color, created_at FROM bank_connections ORDER BY id;
            DROP TABLE bank_connections;
            ALTER TABLE bank_connections_new RENAME TO bank_connections;
        `);
        keepSequence(db, "bank_connections", seq);
        const after = { fints: count("SELECT 1 FROM bank_connections WHERE connector = 'fints'"), psd2: count("SELECT 1 FROM bank_connections WHERE connector = 'psd2'") };
        const oneEach = count(
            `SELECT 1 FROM bank_connections c
             WHERE (c.connector = 'fints') <> EXISTS (SELECT 1 FROM fints_connections f WHERE f.connection_id = c.id)
                OR (c.connector = 'psd2') <> EXISTS (SELECT 1 FROM psd2_connections p WHERE p.connection_id = c.id)`,
        );
        if (JSON.stringify(after) !== JSON.stringify(before) || oneEach > 0) throw new Error("Migration 0046-connector-kind would lose bank accesses.");
    },
};
