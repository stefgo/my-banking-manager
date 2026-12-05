import type { Migration } from "./index.js";

// The bank's balance per account and day (plans/salden-historie.md). balances keeps only the last one;
// this keeps each day's, for a later reconciliation of balance and bookings (plans/paypal-baustein3.md).
// - One row per account and day: the last fetch of a day wins. The day is the bank's date of the
//   balance, else the day of the fetch (local time, as todayIso in the server).
// - The unique index also serves the foreign key.
// - Starts with the balance held now.
export const balanceHistory: Migration = {
    name: "0029-balance-history",
    up: (db) => {
        db.exec(`
            CREATE TABLE balance_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                day TEXT NOT NULL,
                amount INTEGER NOT NULL,
                fetched_at TEXT NOT NULL
            );
            CREATE UNIQUE INDEX balance_history_account_day ON balance_history (account_id, day);

            INSERT INTO balance_history (account_id, day, amount, fetched_at)
            SELECT account_id, COALESCE(booked_at, date(fetched_at, 'localtime')), amount, fetched_at FROM balances;
        `);
    },
};
