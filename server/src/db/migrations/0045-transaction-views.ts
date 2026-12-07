import type { Migration } from "./index.js";

// Step 3 of plans/objektmodell-bereinigung.md: transactions_full and live_transactions without old
// names and without folding. A booking with its record, the columns as the tables name them: first
// those of transactions, then those of transaction_records. `source` is the record's own (bank,
// import, manual, counter, matcher, adjustment); the record's day and amount are record_date and
// record_amount (the source can be a file, not only the bank). record_source, bank_amount and
// bank_date go. Only the views change; no data moves.
export const transactionViews: Migration = {
    name: "0045-transaction-views",
    up: (db) => {
        db.exec(`
            DROP VIEW live_transactions;
            DROP VIEW transactions_full;
            CREATE VIEW transactions_full AS
                SELECT t.id, t.account_id, t.record_id, t.booking_date, t.amount, t.deleted_at, t.created_by, t.counter_dropped_at, t.counter_dropped_account_id,
                       r.source, r.import_id, r.fingerprint, r.status, r.booking_date AS record_date, r.value_date, r.amount AS record_amount, r.currency,
                       r.counterparty_name, r.counterparty_iban, r.counterparty_bic, r.counterparty_account, r.counterparty_bank_code, r.ultimate_party, r.remittance,
                       r.booking_text, r.end_to_end_id, r.reference, r.mandate_id, r.creditor_id, r.customer_reference, r.bank_reference, r.is_return, r.return_reason,
                       r.declined, r.transfer, r.refund, r.raw, r.first_seen_at
                FROM transactions t JOIN transaction_records r ON r.id = t.record_id;
            CREATE VIEW live_transactions AS SELECT * FROM transactions_full WHERE deleted_at IS NULL;
        `);
    },
};
