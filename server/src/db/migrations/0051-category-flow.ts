import type { Migration } from "./index.js";

// The side a category's shares count on in income and expenses (plans/kategorie-art.md):
// - categories.flow: sign (by the sign of each share), income or expense; NULL takes the side of the
//   parent, at the top level by sign. A refund in an expense category lowers the expenses instead
//   of counting as income. Nothing is set, so the figures stay as they were.
export const categoryFlow: Migration = {
    name: "0051-category-flow",
    up: (db) => {
        db.exec("ALTER TABLE categories ADD COLUMN flow TEXT CHECK (flow IN ('sign', 'income', 'expense'))");
    },
};
