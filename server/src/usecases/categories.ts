// Use cases of categories.

import * as categories from "../services/categories.js";
import type { Change } from "../services/change.js";

export function createCategory(c: Change, input: Parameters<typeof categories.createCategory>[1]) {
    c.touch("categories");
    return categories.createCategory(c.db, input);
}

export function updateCategory(c: Change, id: number, input: Parameters<typeof categories.updateCategory>[2]) {
    c.touch("categories", "transactions");
    return categories.updateCategory(c.db, id, input);
}

export function deleteCategory(c: Change, id: number, moveTo: number | undefined): void {
    const category = categories.deleteCategory(c.db, id, moveTo);
    c.log("category_deleted", category.name);
    c.touch("categories", "transactions", "rules");
}

export function moveCategory(c: Change, input: Parameters<typeof categories.moveCategory>[1]): void {
    categories.moveCategory(c.db, input);
    // Which bookings a subtree covers and which count in the figures may change
    c.touch("categories", "transactions");
}

export function moveUncategorized(c: Change, input: Parameters<typeof categories.moveUncategorized>[1]): void {
    categories.moveUncategorized(c.db, input);
    // Bookings without a category now belong elsewhere: lists and figures change
    c.touch("categories", "transactions");
}
