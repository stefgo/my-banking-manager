import type { Migration } from "./index.js";

// How a category counts in income and expenses (plans/kategorie-art.md, plans/kategorie-auswertung-menue.md):
// - categories.flow: sign (by the sign of each share), income, expense or none (not at all); NULL takes that
//   of the parent, at the top level by sign. A refund in an expense category lowers the expenses instead of
//   counting as income.
// - excluded_from_stats goes: it becomes flow none. It held for the category alone, flow is inherited: a
//   subcategory without a setting of its own below an excluded one counted by sign and gets that as its own,
//   so every figure stays as it was.
export const categoryFlow: Migration = {
    name: "0051-category-flow",
    up: (db) => {
        db.exec(`
            ALTER TABLE categories ADD COLUMN flow TEXT CHECK (flow IN ('sign', 'income', 'expense', 'none'));
            UPDATE categories SET flow = 'none' WHERE excluded_from_stats = 1;
            UPDATE categories SET flow = 'sign' WHERE flow IS NULL AND parent_id IN (SELECT id FROM categories WHERE flow = 'none');
            ALTER TABLE categories DROP COLUMN excluded_from_stats;
        `);
    },
};
