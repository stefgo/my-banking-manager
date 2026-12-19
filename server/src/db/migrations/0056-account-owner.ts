import type { Migration } from "./index.js";

// plans/transfer-umbuchung.md: the holder of an account as its bank reports it, so a transfer to an
// own account can name the payee. NULL: not known (offline account, or not fetched since).
export const accountOwner: Migration = {
    name: "0056-account-owner",
    up: (db) => {
        db.exec("ALTER TABLE accounts ADD COLUMN owner TEXT");
    },
};
