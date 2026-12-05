import type { Migration } from "./index.js";

// The rule action "Gegenbuchung anlegen" and what a return does to a counter booking MBM made.
// - accounts.accepts_counters: a bank account MBM may book counter bookings in (offline accounts
//   always may, whatever it says).
// - rules.create_account_id: the account the action books the counter booking in; NULL: none.
// - transactions.counter_edited: a counter booking MBM made that the user changed since.
// - transactions.counter_dropped_at / counter_dropped_account_id: at a booking the bank gave back,
//   when and where MBM deleted the counter booking it had made for it.
export const ruleCreate: Migration = {
    name: "0027-rule-create",
    up: (db) => {
        db.exec(`
            ALTER TABLE accounts ADD COLUMN accepts_counters INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE rules ADD COLUMN create_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL;
            CREATE INDEX rules_create_account ON rules (create_account_id);
            ALTER TABLE transactions ADD COLUMN counter_edited INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE transactions ADD COLUMN counter_dropped_at TEXT;
            ALTER TABLE transactions ADD COLUMN counter_dropped_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL;
            CREATE INDEX transactions_counter_dropped_account ON transactions (counter_dropped_account_id);
        `);
    },
};
