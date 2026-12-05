import type { Migration } from "./index.js";

// The marks of the connector get columns of their own and raw holds what the bank or the file sent
// for the booking (plans/rohdaten-umsaetze.md).
// - transactions.declined: the bank reported the payment as rejected or cancelled; '' for none.
// - transactions.transfer: a move between own pockets (PayPal: repayment, credit, payout); '' for none.
// - Both taken from raw, only valid values. Then raw is emptied: the rest of it were copies of
//   columns. The next fetch fills it with the bank's data where the bank still sends the booking.
export const transactionMarks: Migration = {
    name: "0032-transaction-marks",
    up: (db) => {
        db.exec(`
            ALTER TABLE transactions ADD COLUMN declined TEXT NOT NULL DEFAULT '' CHECK (declined IN ('', 'rejected', 'cancelled'));
            ALTER TABLE transactions ADD COLUMN transfer TEXT NOT NULL DEFAULT '' CHECK (transfer IN ('', 'repayment', 'credit', 'payout'));
            UPDATE transactions SET declined = json_extract(raw, '$.declined')
            WHERE json_valid(raw) AND json_extract(raw, '$.declined') IN ('rejected', 'cancelled');
            UPDATE transactions SET transfer = json_extract(raw, '$.transfer')
            WHERE json_valid(raw) AND json_extract(raw, '$.transfer') IN ('repayment', 'credit', 'payout');
            UPDATE transactions SET raw = NULL WHERE raw IS NOT NULL;
        `);
    },
};
