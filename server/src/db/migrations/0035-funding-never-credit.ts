import type { Migration } from "./index.js";

// The origin of payments (plans/herkunft-schritt-4b-5-6.md, A): payments that never run on credit.
// - funding_settings.never_credit_query: a search; payments it finds get no repayment and never the
//   origin "credit". NULL: none.
export const fundingNeverCredit: Migration = {
    name: "0035-funding-never-credit",
    up: (db) => {
        db.exec("ALTER TABLE funding_settings ADD COLUMN never_credit_query TEXT");
    },
};
