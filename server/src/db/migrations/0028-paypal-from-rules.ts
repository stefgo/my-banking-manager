import type { Migration } from "./index.js";

// PayPal from facts only (plans/paypal-belege.md, E6): the bookings MBM worked out for PayPal ("Abbuchung"
// from "Bankkonto oder Karte", the credit "Später bezahlen") go. Rules the user sets up make what can
// be proven instead (the action "Gegenbuchung anlegen").
// - Accounts of a PayPal access accept counter bookings; PayPal never sends the debits it fetches.
// - The worked-out bookings, deleted ones included, lose their links first, then go. Each account's
//   opening balance takes what the live ones added, so its balance stays until the next fetch aligns it.
// - transactions.funding_of_id stays, unused and empty: a column with a foreign key goes only with a
//   rebuild of the table. So does its index, which spares a pass through the table at every delete.
export const paypalFromRules: Migration = {
    name: "0028-paypal-from-rules",
    up: (db) => {
        db.exec(`
            UPDATE accounts SET accepts_counters = 1
             WHERE connection_id IN (SELECT id FROM bank_connections WHERE connector = 'enablebanking' AND lower(aspsp) = 'paypal');

            UPDATE accounts SET opening_balance = COALESCE(opening_balance, 0)
                   + (SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = accounts.id AND t.funding_of_id IS NOT NULL AND t.deleted_at IS NULL)
             WHERE id IN (SELECT account_id FROM transactions WHERE funding_of_id IS NOT NULL AND deleted_at IS NULL);

            UPDATE transactions SET counter_transaction_id = NULL, counter_created = 0, counter_auto = 0, counter_rule_id = NULL
             WHERE counter_transaction_id IN (SELECT id FROM transactions WHERE funding_of_id IS NOT NULL);

            DELETE FROM transactions WHERE funding_of_id IS NOT NULL;
        `);
    },
};
