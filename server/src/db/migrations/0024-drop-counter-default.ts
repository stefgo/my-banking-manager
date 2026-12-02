import type { Migration } from "./index.js";

// Categories come from rules alone; the preset category of counter bookings is gone.
export const dropCounterDefault: Migration = {
    name: "0024-drop-counter-default",
    up: (db) => {
        db.exec(`ALTER TABLE categories DROP COLUMN counter_default;`);
    },
};
