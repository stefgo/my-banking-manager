import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// Step 5 of plans/datenbank-neuordnung.md: what the source delivered and the booking that counts.
// - transaction_records: what the bank, a file or the user gave, one record per booking. The source
//   tells who: 'bank', 'import', 'manual' (by hand), 'counter' (the side MBM made of a pair),
//   'matcher' (credit or settlement of the matcher) or 'adjustment' (reconciling an offline account).
//   The fingerprint is unique per account here.
// - transactions keeps what counts and what the user does with it: day and amount that count,
//   deleted, who made it, the hint of a dropped counter booking. record_id names its record and has
//   no delete rule: a record goes only with its booking (server/src/services/bookingstore.ts, the
//   only code that writes records). original_amount and original_booking_date go: the source's
//   values are always in the record.
// - transactions_full: a booking with its record, the columns under their former names; `source` as
//   the API gives it (bank, import, manual), `record_source` the record's own; bank_amount and
//   bank_date the source's values. live_transactions: those not deleted.
// Taken over: each booking gets a record with its own id. The bookings and the balance of each
// account stay as they are.
export const transactionRecords: Migration = {
    name: "0043-transaction-records",
    foreignKeysOff: true,
    up: (db) => {
        const balances = () => JSON.stringify(db.prepare("SELECT account_id, count(*) AS n, SUM(amount) AS sum FROM transactions GROUP BY account_id ORDER BY account_id").all());
        const before = balances();
        const seq = sequence(db, "transactions");

        db.exec(`
            CREATE TABLE transaction_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                source TEXT NOT NULL CHECK (source IN ('bank', 'import', 'manual', 'counter', 'matcher', 'adjustment')),
                import_id INTEGER REFERENCES imports(id) ON DELETE SET NULL,
                fingerprint TEXT,
                status TEXT NOT NULL CHECK (status IN ('booked', 'pending')),
                booking_date TEXT NOT NULL,     -- the source's day
                value_date TEXT,
                amount INTEGER NOT NULL,        -- the source's amount
                currency TEXT NOT NULL DEFAULT 'EUR',
                counterparty_name TEXT NOT NULL DEFAULT '',
                counterparty_iban TEXT,
                counterparty_bic TEXT NOT NULL DEFAULT '',
                counterparty_account TEXT NOT NULL DEFAULT '',
                counterparty_bank_code TEXT NOT NULL DEFAULT '',
                ultimate_party TEXT NOT NULL DEFAULT '',
                remittance TEXT NOT NULL DEFAULT '',
                booking_text TEXT NOT NULL DEFAULT '',
                end_to_end_id TEXT,
                reference TEXT NOT NULL DEFAULT '',
                mandate_id TEXT NOT NULL DEFAULT '',
                creditor_id TEXT NOT NULL DEFAULT '',
                customer_reference TEXT NOT NULL DEFAULT '',
                bank_reference TEXT NOT NULL DEFAULT '',
                is_return INTEGER NOT NULL DEFAULT 0 CHECK (is_return IN (0, 1)),
                return_reason TEXT NOT NULL DEFAULT '',
                declined TEXT NOT NULL DEFAULT '' CHECK (declined IN ('', 'rejected', 'cancelled')),
                transfer TEXT NOT NULL DEFAULT '' CHECK (transfer IN ('', 'repayment', 'credit', 'payout')),
                refund INTEGER NOT NULL DEFAULT 0 CHECK (refund IN (0, 1)),
                raw TEXT,
                first_seen_at TEXT NOT NULL
            );
            INSERT INTO transaction_records (id, account_id, source, import_id, fingerprint, status, booking_date, value_date, amount, currency, counterparty_name, counterparty_iban,
                                             counterparty_bic, counterparty_account, counterparty_bank_code, ultimate_party, remittance, booking_text, end_to_end_id, reference,
                                             mandate_id, creditor_id, customer_reference, bank_reference, is_return, return_reason, declined, transfer, refund, raw, first_seen_at)
                SELECT t.id, t.account_id,
                       CASE WHEN t.source <> 'manual' THEN t.source
                            WHEN EXISTS (SELECT 1 FROM funding_decision_members m WHERE m.transaction_id = t.id AND m.role = 'entry') THEN 'matcher'
                            WHEN EXISTS (SELECT 1 FROM transaction_links l WHERE l.kind = 'counter' AND l.from_id = t.id AND l.created = 1) THEN 'counter'
                            WHEN t.counterparty_name = 'Saldo-Abgleich' THEN 'adjustment'
                            ELSE 'manual' END,
                       t.import_id, t.fingerprint, t.status, COALESCE(t.original_booking_date, t.booking_date), t.value_date, COALESCE(t.original_amount, t.amount), t.currency,
                       t.counterparty_name, t.counterparty_iban, t.counterparty_bic, t.counterparty_account, t.counterparty_bank_code, t.ultimate_party, t.remittance, t.booking_text,
                       t.end_to_end_id, t.reference, t.mandate_id, t.creditor_id, t.customer_reference, t.bank_reference, t.is_return, t.return_reason, t.declined, t.transfer,
                       t.refund, t.raw, t.first_seen_at
                FROM transactions t ORDER BY t.id;
            CREATE UNIQUE INDEX tr_fingerprint ON transaction_records (account_id, fingerprint) WHERE fingerprint IS NOT NULL;
            CREATE INDEX tr_import ON transaction_records (import_id);
            CREATE INDEX tr_account_source ON transaction_records (account_id, source, status);

            CREATE TABLE transactions_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                record_id INTEGER NOT NULL UNIQUE REFERENCES transaction_records(id),  -- no delete rule: the record goes with its booking
                booking_date TEXT NOT NULL,     -- the day that counts
                amount INTEGER NOT NULL,        -- the amount that counts
                deleted_at TEXT,
                created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                counter_dropped_at TEXT,
                counter_dropped_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL
            );
            INSERT INTO transactions_new (id, account_id, record_id, booking_date, amount, deleted_at, created_by, counter_dropped_at, counter_dropped_account_id)
                SELECT id, account_id, id, booking_date, amount, deleted_at, created_by, counter_dropped_at, counter_dropped_account_id FROM transactions ORDER BY id;
            DROP TABLE transactions;
            ALTER TABLE transactions_new RENAME TO transactions;
            CREATE INDEX transactions_account_date ON transactions (account_id, booking_date);
            CREATE INDEX transactions_date ON transactions (booking_date);
            CREATE INDEX transactions_deleted ON transactions (account_id, deleted_at);
            CREATE INDEX transactions_counter_dropped_account ON transactions (counter_dropped_account_id);

            CREATE VIEW transactions_full AS
                SELECT t.id, t.account_id, r.fingerprint, t.booking_date, r.value_date, t.amount, r.currency, r.counterparty_name, r.counterparty_iban, r.remittance,
                       r.end_to_end_id, r.status, r.raw, r.first_seen_at, CASE WHEN r.source IN ('bank', 'import') THEN r.source ELSE 'manual' END AS source,
                       r.import_id, t.created_by, r.booking_text, r.ultimate_party, r.reference, r.mandate_id, r.creditor_id, r.counterparty_bic, r.is_return, r.return_reason,
                       r.counterparty_account, r.counterparty_bank_code, r.customer_reference, r.bank_reference, t.deleted_at, t.counter_dropped_at,
                       t.counter_dropped_account_id, r.declined, r.transfer, r.refund, t.record_id, r.source AS record_source, r.amount AS bank_amount,
                       r.booking_date AS bank_date
                FROM transactions t JOIN transaction_records r ON r.id = t.record_id;
            CREATE VIEW live_transactions AS SELECT * FROM transactions_full WHERE deleted_at IS NULL;
        `);
        keepSequence(db, "transactions", seq);
        keepSequence(db, "transaction_records", seq);

        const lost = (db.prepare("SELECT count(*) AS n FROM transactions t JOIN transaction_records r ON r.id = t.record_id WHERE r.account_id <> t.account_id").get() as { n: number }).n;
        if (balances() !== before || lost > 0) throw new Error("Migration 0043-transaction-records would lose bookings.");
    },
};
