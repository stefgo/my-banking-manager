import type { Migration } from "./index.js";

// The origin of payments (plans/herkunft-schritt-4b-5-6.md, C3): a gap in the bank's balance over a
// payment's amount may close as "pay later" without a repayment.
// - funding_settings.credit_from_gap: 1: the matcher books the credit on its own; 0: such a case stays
//   open with the proposal.
export const fundingCreditFromGap: Migration = {
    name: "0037-funding-credit-from-gap",
    up: (db) => {
        db.exec("ALTER TABLE funding_settings ADD COLUMN credit_from_gap INTEGER NOT NULL DEFAULT 0 CHECK (credit_from_gap IN (0, 1))");
    },
};
