import type { Migration } from "./index.js";

// MBM links the two bookings of a move between own accounts itself.
// - counter_auto: 1 at both sides of a pair MBM linked. Pairs stored so far were linked or made by hand.
export const counterAuto: Migration = {
    name: "0023-counter-auto",
    up: (db) => {
        db.exec(`ALTER TABLE transactions ADD COLUMN counter_auto INTEGER NOT NULL DEFAULT 0;`);
    },
};
