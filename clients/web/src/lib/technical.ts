import type { TxTechnical } from "@mbm/shared";

/** Columns that hold an amount in cents: blurred like any amount while amounts are hidden. */
export const AMOUNT_COLUMNS = new Set(["amount", "original_amount"]);

/** How a stored value reads: null and the empty text named as such, everything else as it is. */
export function storedValue(value: string | number | null): { text: string; empty: boolean } {
    if (value === null) return { text: "NULL", empty: true };
    if (value === "") return { text: "leer", empty: true };
    return { text: String(value), empty: false };
}

/** raw as it is shown: JSON indented, a text that is no JSON as it is; null without raw. */
export function rawText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    return typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
}

/** All stored values of a booking as one JSON text, for the clipboard. */
export function technicalJson(t: TxTechnical): string {
    return JSON.stringify({ transactions: { ...t.columns, raw: t.raw }, transaction_categories: t.categories, transaction_edits: t.edits }, null, 2);
}
