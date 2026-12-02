import type { Migration } from "./index.js";

// Two bookings that exist already can be linked by hand. counter_created tells them from a pair
// whose counter booking MBM made.
// - counter_created: 1 at a booking made as the counter booking of another one.
// All pairs stored so far were made that way; the counter booking is the younger of the two.
export const counterCreated: Migration = {
    name: "0022-counter-created",
    up: (db) => {
        db.exec(`
            ALTER TABLE transactions ADD COLUMN counter_created INTEGER NOT NULL DEFAULT 0;
            UPDATE transactions SET counter_created = 1 WHERE counter_transaction_id IS NOT NULL AND id > counter_transaction_id;
        `);
    },
};
