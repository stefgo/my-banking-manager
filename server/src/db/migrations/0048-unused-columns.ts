import type { Migration } from "./index.js";

// Step 8 of plans/objektmodell-bereinigung.md (E5 a, E1 a): what was written and never read goes.
// - sync_runs: every fetch is in the activity log already, with its result;
// - balance_points.currency, pending, available, credit_line: only the booked balance and its day
//   count (the balance of an account is the bank's plus the pending bookings MBM holds);
// - transaction_records.currency: a fetch leaves out bookings in another currency than the
//   account's, whose currency stays in accounts.currency; `raw` keeps what the bank sent;
// - accounts.bic: no transfer, list or view needs the BIC of an own account.
// The views over transaction_records name the column and are made again without it, as 0045 has
// them otherwise.
export const unusedColumns: Migration = {
    name: "0048-unused-columns",
    up: (db) => {
        db.exec(`
            DROP TABLE sync_runs;
            ALTER TABLE balance_points DROP COLUMN currency;
            ALTER TABLE balance_points DROP COLUMN pending;
            ALTER TABLE balance_points DROP COLUMN available;
            ALTER TABLE balance_points DROP COLUMN credit_line;
            ALTER TABLE accounts DROP COLUMN bic;
            DROP VIEW live_transactions;
            DROP VIEW transactions_full;
            ALTER TABLE transaction_records DROP COLUMN currency;
            CREATE VIEW transactions_full AS
                SELECT t.id, t.account_id, t.record_id, t.booking_date, t.amount, t.deleted_at, t.created_by, t.counter_dropped_at, t.counter_dropped_account_id,
                       r.source, r.import_id, r.fingerprint, r.status, r.booking_date AS record_date, r.value_date, r.amount AS record_amount,
                       r.counterparty_name, r.counterparty_iban, r.counterparty_bic, r.counterparty_account, r.counterparty_bank_code, r.ultimate_party, r.remittance,
                       r.booking_text, r.end_to_end_id, r.reference, r.mandate_id, r.creditor_id, r.customer_reference, r.bank_reference, r.is_return, r.return_reason,
                       r.declined, r.transfer, r.refund, r.raw, r.first_seen_at
                FROM transactions t JOIN transaction_records r ON r.id = t.record_id;
            CREATE VIEW live_transactions AS SELECT * FROM transactions_full WHERE deleted_at IS NULL;
        `);
    },
};
