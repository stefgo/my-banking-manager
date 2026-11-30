import type { Migration } from "./index.js";

// AUTOINCREMENT, as transactions and import_formats have it: the id of a deleted row never names
// another one. Clients hold ids (open dialogs, bookmarks, kept views), and so do places no foreign
// key covers (transfers.order_id, the cards of the overview, the key store, sessions in memory).
// SQLite cannot add it to a table, so each is rebuilt from its own definition: the rest of it
// (columns, checks, foreign keys) stays as it is by construction. Not here: activity_log, whose
// rows never go, and uncategorized_slot with its one fixed id.
const TABLES = [
    "users",
    "devices",
    "dashboard_cards",
    "bank_connections",
    "bank_logins",
    "sync_runs",
    "account_groups",
    "accounts",
    "imports",
    "categories",
    "rules",
    "standing_orders",
    "scheduled_transfers",
    "transfers",
    "payees",
];

const ID = /\bid INTEGER PRIMARY KEY,/;

export const stableIds: Migration = {
    name: "0020-stable-ids",
    foreignKeysOff: true,
    up: (db) => {
        for (const table of TABLES) {
            const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string };
            // Those of a UNIQUE constraint have no definition; they come with the table
            const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(table) as { sql: string }[];
            const body = sql.indexOf("(");
            if (body < 0 || !ID.test(sql)) throw new Error(`Unexpected definition of ${table}.`);
            db.exec(`
                CREATE TABLE ${table}_new ${sql.slice(body).replace(ID, "id INTEGER PRIMARY KEY AUTOINCREMENT,")};
                INSERT INTO ${table}_new SELECT * FROM ${table};
                DROP TABLE ${table};
                ALTER TABLE ${table}_new RENAME TO ${table};
            `);
            for (const index of indexes) db.exec(index.sql);
        }
    },
};
