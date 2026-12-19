import type { Migration } from "./index.js";

// plans/alle-abrufen-freigabe.md: a login can stay out of "Alle abrufen" (a fetch without a target),
// e.g. one whose bank wants an approval in its app at every fetch. Per user, as each user has an own
// login; every login stays in at first.
export const loginFetchAll: Migration = {
    name: "0053-login-fetch-all",
    up: (db) => {
        db.exec("ALTER TABLE bank_logins ADD COLUMN in_fetch_all INTEGER NOT NULL DEFAULT 1 CHECK (in_fetch_all IN (0, 1))");
    },
};
