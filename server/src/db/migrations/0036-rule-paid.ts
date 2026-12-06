import type { Migration } from "./index.js";

// The counter booking of a debit to the payment it paid (plans/herkunft-schritt-4b-5-6.md, B;
// plans/paypal-baustein2.md):
// - rules.create_match_query: with the action "Gegenbuchung anlegen", a search for the payment in
//   the target account the counter booking paid for; NULL: none.
// - transactions.paid_tx_id: at such a counter booking, the payment it paid. SET NULL: deleting the
//   payment leaves the counter booking.
// - transactions.paid_released: 1 at a counter booking whose payment the user took away; it is
//   never given one again by the search.
export const rulePaid: Migration = {
    name: "0036-rule-paid",
    up: (db) => {
        db.exec(`
            ALTER TABLE rules ADD COLUMN create_match_query TEXT;
            ALTER TABLE transactions ADD COLUMN paid_tx_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL;
            ALTER TABLE transactions ADD COLUMN paid_released INTEGER NOT NULL DEFAULT 0 CHECK (paid_released IN (0, 1));
            CREATE INDEX transactions_paid ON transactions (paid_tx_id);
        `);
    },
};
