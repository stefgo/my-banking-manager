import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// Step 6 of plans/datenbank-neuordnung.md: the bank's balance as points in time, no stored opening
// balance for bank accounts.
// - balance_points: the booked balance the bank sent, one per account and day (the bank's reference
//   day, else the day of the fetch), with pending, available and credit line where sent. The newest
//   fetch is the balance of today; balances and balance_history go.
// - accounts.opening_balance only for offline accounts, always there (CHECK). A bank account's
//   balance is read, not kept up to date: newest point plus the bank's pending bookings not deleted.
//   Without a point (the bank sends no balance), the sum of its bookings.
// - account_balances: per account the balance, the opening balance (worked out for bank accounts),
//   pending sum and count, bookings and whether it has a balance of the bank.
// Taken over: each day of balance_history and the entry of balances on its day (the bank's, else that
// of the same fetch in the history, else the UTC day of the fetch). Offline accounts and
// bank accounts without a balance keep their balance. That of a bank account with one follows the
// rule from now on; it differs only where a deleted pending booking or a fetch without a balance left
// the stored opening balance behind (plans/datenbank-neuordnung.md, Feinplan Schritt 6, D2).
export const balancePoints: Migration = {
    name: "0044-balance-points",
    foreignKeysOff: true,
    up: (db) => {
        // The balance as it was: opening balance plus the bookings that count
        const oldBalances = () =>
            db
                .prepare(
                    `SELECT a.id, a.connection_id IS NOT NULL AND EXISTS (SELECT 1 FROM balances b WHERE b.account_id = a.id) AS bank,
                            COALESCE(a.opening_balance, 0) + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.deleted_at IS NULL), 0) AS balance
                     FROM accounts a ORDER BY a.id`,
                )
                .all() as { id: number; bank: number; balance: number }[];
        const before = oldBalances();
        const days = (db.prepare("SELECT count(*) AS n FROM balance_history").get() as { n: number }).n;
        const latest = db.prepare("SELECT account_id, COALESCE(booked_at, (SELECT h.day FROM balance_history h WHERE h.account_id = b.account_id AND h.fetched_at = b.fetched_at), substr(fetched_at, 1, 10)) AS day FROM balances b ORDER BY account_id").all() as { account_id: number; day: string }[];
        const newDays = latest.filter((b) => !db.prepare("SELECT 1 FROM balance_history WHERE account_id = ? AND day = ?").get(b.account_id, b.day)).length;
        const historySeq = sequence(db, "balance_history");
        const accountSeq = sequence(db, "accounts");

        db.exec(`
            CREATE TABLE balance_points (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                day TEXT NOT NULL,              -- the bank's reference day, else the day of the fetch
                amount INTEGER NOT NULL,        -- booked balance
                currency TEXT NOT NULL,
                pending INTEGER,
                available INTEGER,
                credit_line INTEGER,
                fetched_at TEXT NOT NULL
            );
            INSERT INTO balance_points (id, account_id, day, amount, currency, fetched_at)
                SELECT h.id, h.account_id, h.day, h.amount, COALESCE((SELECT b.currency FROM balances b WHERE b.account_id = h.account_id), 'EUR'), h.fetched_at
                FROM balance_history h ORDER BY h.id;
            CREATE UNIQUE INDEX bp_account_day ON balance_points (account_id, day);
            CREATE INDEX bp_account_fetched ON balance_points (account_id, fetched_at);
            INSERT INTO balance_points (account_id, day, amount, currency, pending, available, credit_line, fetched_at)
                SELECT account_id, COALESCE(booked_at, (SELECT h.day FROM balance_history h WHERE h.account_id = b.account_id AND h.fetched_at = b.fetched_at), substr(fetched_at, 1, 10)), amount, currency, pending, available, credit_line, fetched_at FROM balances b WHERE true
                ON CONFLICT (account_id, day) DO UPDATE SET amount = excluded.amount, currency = excluded.currency, pending = excluded.pending,
                    available = excluded.available, credit_line = excluded.credit_line, fetched_at = excluded.fetched_at;
            DROP TABLE balances;
            DROP TABLE balance_history;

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
                opening_balance INTEGER,        -- offline accounts only: the balance before the first booking
                created_at TEXT NOT NULL,
                info_attributes TEXT NOT NULL DEFAULT '[]',  -- JSON: [{ key, value }]
                info_notes TEXT NOT NULL DEFAULT '',
                closed_on TEXT,
                info_dates TEXT NOT NULL DEFAULT '[]',
                accepts_counters INTEGER NOT NULL DEFAULT 0,
                CHECK ((connection_id IS NULL) = (external_id IS NULL)),
                CHECK ((connection_id IS NULL) = (opening_balance IS NOT NULL))
            );
            INSERT INTO accounts_new (id, connection_id, external_id, iban, bic, card_number, name, currency, kind, group_id, icon, color, position, hidden,
                                      opening_balance, created_at, info_attributes, info_notes, closed_on, info_dates, accepts_counters)
                SELECT id, connection_id, external_id, iban, bic, card_number, name, currency, kind, group_id, icon, color, position, hidden,
                       CASE WHEN connection_id IS NULL THEN COALESCE(opening_balance, 0) END, created_at, info_attributes, info_notes, closed_on, info_dates, accepts_counters
                FROM accounts ORDER BY id;
            DROP TABLE accounts;
            ALTER TABLE accounts_new RENAME TO accounts;
            CREATE UNIQUE INDEX accounts_external ON accounts (connection_id, external_id) WHERE connection_id IS NOT NULL;

            CREATE VIEW account_balances AS
                SELECT a.id AS account_id,
                       CASE WHEN a.connection_id IS NOT NULL AND p.amount IS NOT NULL
                            THEN p.amount + (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t JOIN transaction_records r ON r.id = t.record_id
                                             WHERE t.account_id = a.id AND t.deleted_at IS NULL AND r.source = 'bank' AND r.status = 'pending')
                            ELSE COALESCE(a.opening_balance, 0) + (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t WHERE t.account_id = a.id AND t.deleted_at IS NULL) END AS balance,
                       CASE WHEN a.connection_id IS NULL THEN a.opening_balance
                            WHEN p.amount IS NULL THEN NULL
                            ELSE p.amount + (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t JOIN transaction_records r ON r.id = t.record_id
                                             WHERE t.account_id = a.id AND t.deleted_at IS NULL AND r.source = 'bank' AND r.status = 'pending')
                                          - (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t WHERE t.account_id = a.id AND t.deleted_at IS NULL) END AS opening_balance,
                       (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t JOIN transaction_records r ON r.id = t.record_id
                        WHERE t.account_id = a.id AND t.deleted_at IS NULL AND r.status = 'pending') AS pending_sum,
                       (SELECT count(*) FROM transactions t JOIN transaction_records r ON r.id = t.record_id
                        WHERE t.account_id = a.id AND t.deleted_at IS NULL AND r.status = 'pending') AS pending_count,
                       (SELECT count(*) FROM transactions t WHERE t.account_id = a.id AND t.deleted_at IS NULL) AS transaction_count,
                       a.connection_id IS NOT NULL AND p.amount IS NOT NULL AS has_bank_balance
                FROM accounts a
                LEFT JOIN balance_points p ON p.id = (SELECT q.id FROM balance_points q WHERE q.account_id = a.id ORDER BY q.fetched_at DESC, q.day DESC LIMIT 1);
        `);
        keepSequence(db, "balance_points", historySeq);
        keepSequence(db, "accounts", accountSeq);

        const after = new Map((db.prepare("SELECT account_id AS id, balance FROM account_balances").all() as { id: number; balance: number }[]).map((r) => [r.id, r.balance]));
        const points = (db.prepare("SELECT count(*) AS n FROM balance_points").get() as { n: number }).n;
        const newest = db.prepare("SELECT day FROM balance_points WHERE account_id = ? ORDER BY fetched_at DESC, day DESC LIMIT 1");
        const latestKept = latest.every((b) => (newest.get(b.account_id) as { day: string } | undefined)?.day === b.day);
        // A bank account with a balance follows the rule now (D2); every other account keeps its balance
        const changed = before.filter((b) => !b.bank && after.get(b.id) !== b.balance);
        if (after.size !== before.length || points !== days + newDays || !latestKept || changed.length > 0) {
            throw new Error("Migration 0044-balance-points would change balances or lose accounts.");
        }
    },
};
