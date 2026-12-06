import type { Migration } from "./index.js";

// Step 1 of plans/datenbank-neuordnung.md: the state of fetching an account gets a table of its own.
// - account_sync_state: one row per account that was fetched or is to be fetched again; without a
//   row, never fetched and nothing pending. refetch: 'all' (once as far back as the bank allows) or
//   a day (once back to it); NULL: as always.
// - accounts loses transactions_fetched_at, orders_fetched_at, refetch_all, refetch_from and the
//   unused reference_account_id. SQLite drops a column with a foreign key only by a rebuild; the
//   rest of the table (columns, checks, foreign keys, index, ids) stays as it is.
// refetch_all wins over refetch_from: "all" reaches back further than any day.
export const accountSyncState: Migration = {
    name: "0038-account-sync-state",
    foreignKeysOff: true,
    up: (db) => {
        const count = () => (db.prepare("SELECT count(*) AS n FROM accounts").get() as { n: number }).n;
        const accounts = count();
        const pending = (db.prepare(
            "SELECT count(*) AS n FROM accounts WHERE transactions_fetched_at IS NOT NULL OR orders_fetched_at IS NOT NULL OR refetch_all = 1 OR refetch_from IS NOT NULL",
        ).get() as { n: number }).n;
        // Dropping the table drops its counter: an id of a deleted account must not come back
        const seq = (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'accounts'").get() as { seq: number } | undefined)?.seq ?? 0;

        db.exec(`
            CREATE TABLE account_sync_state (
                account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
                transactions_fetched_at TEXT,   -- last successful fetch of the bookings, the next starts there; NULL: never
                orders_fetched_at TEXT,         -- last successful fetch of the orders; NULL: never
                refetch TEXT CHECK (refetch IS NULL OR refetch = 'all' OR refetch GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
            );
            INSERT INTO account_sync_state (account_id, transactions_fetched_at, orders_fetched_at, refetch)
                SELECT id, transactions_fetched_at, orders_fetched_at, CASE WHEN refetch_all = 1 THEN 'all' ELSE refetch_from END
                FROM accounts
                WHERE transactions_fetched_at IS NOT NULL OR orders_fetched_at IS NOT NULL OR refetch_all = 1 OR refetch_from IS NOT NULL;

            CREATE TABLE accounts_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                connection_id INTEGER REFERENCES bank_connections(id),  -- bank access; empty for offline accounts
                external_id TEXT,
                iban TEXT,
                bic TEXT,
                card_number TEXT,               -- credit cards: full card number, shown instead of the IBAN
                name TEXT NOT NULL,
                currency TEXT NOT NULL DEFAULT 'EUR',
                kind TEXT NOT NULL CHECK (kind IN ('giro', 'savings', 'credit_card', 'loan', 'other')),
                group_id INTEGER REFERENCES account_groups(id) ON DELETE SET NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                position INTEGER NOT NULL,
                hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
                opening_balance INTEGER,
                created_at TEXT NOT NULL,
                info_attributes TEXT NOT NULL DEFAULT '[]',  -- JSON: [{ key, value }]
                info_notes TEXT NOT NULL DEFAULT '',
                closed_on TEXT,
                info_dates TEXT NOT NULL DEFAULT '[]',
                accepts_counters INTEGER NOT NULL DEFAULT 0,
                CHECK ((connection_id IS NULL) = (external_id IS NULL))
            );
            INSERT INTO accounts_new (id, connection_id, external_id, iban, bic, card_number, name, currency, kind, group_id, icon, color, position, hidden,
                                      opening_balance, created_at, info_attributes, info_notes, closed_on, info_dates, accepts_counters)
                SELECT id, connection_id, external_id, iban, bic, card_number, name, currency, kind, group_id, icon, color, position, hidden,
                       opening_balance, created_at, info_attributes, info_notes, closed_on, info_dates, accepts_counters
                FROM accounts;
            DROP TABLE accounts;
            ALTER TABLE accounts_new RENAME TO accounts;
            CREATE UNIQUE INDEX accounts_external ON accounts (connection_id, external_id) WHERE connection_id IS NOT NULL;
        `);
        // Without a row copied, the new table has no counter yet
        const now = (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'accounts'").get() as { seq: number } | undefined)?.seq;
        if (now === undefined && seq > 0) db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('accounts', ?)").run(seq);
        else if (now !== undefined && now < seq) db.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = 'accounts'").run(seq);

        const kept = (db.prepare("SELECT count(*) AS n FROM account_sync_state").get() as { n: number }).n;
        if (count() !== accounts || kept !== pending) throw new Error("Migration 0038-account-sync-state would lose accounts or their fetch state.");
    },
};
