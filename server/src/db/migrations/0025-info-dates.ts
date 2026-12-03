import type { Migration } from "./index.js";

// Dates in the own information of accounts and groups (JSON, like the attributes).
export const infoDates: Migration = {
    name: "0025-info-dates",
    up: (db) => {
        db.exec(`
            ALTER TABLE accounts ADD COLUMN info_dates TEXT NOT NULL DEFAULT '[]';
            ALTER TABLE account_groups ADD COLUMN info_dates TEXT NOT NULL DEFAULT '[]';
        `);
    },
};
