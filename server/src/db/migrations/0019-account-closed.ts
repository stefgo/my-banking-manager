import type { Migration } from "./index.js";

// A closed account keeps its bookings, but no fetch covers it and no balance shows or counts it.
// - closed_on: the day from which it no longer counts; NULL: open.
export const accountClosed: Migration = {
    name: "0019-account-closed",
    up: (db) => {
        db.exec(`ALTER TABLE accounts ADD COLUMN closed_on TEXT;`);
    },
};
