import type { TxTechnical } from "@mbm/shared";

/** Columns that hold an amount in cents: blurred like any amount while amounts are hidden. */
export const AMOUNT_COLUMNS = new Set(["amount"]);

/** How a stored value reads: null and the empty text named as such, everything else as it is. */
export function storedValue(value: string | number | null): { text: string; empty: boolean } {
    if (value === null) return { text: "NULL", empty: true };
    if (value === "") return { text: "leer", empty: true };
    return { text: String(value), empty: false };
}

/** Names of the formats raw comes in (plans/rohdaten-umsaetze.md). */
const RAW_FORMATS: Record<string, string> = {
    enablebanking: "PSD2 (Enable Banking)",
    vwbank: "VW Bank (Online-Banking)",
    mt940: "MT940",
    camt: "camt",
    kku: "Kreditkarte (FinTS)",
    csv: "CSV-Datei",
};

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * raw as it is shown: what the bank or the file sent, under the name of its format. A text (MT940)
 * as it is, a CSV row as its cells under their header, other data as indented JSON. raw without a
 * known format (older versions) as indented JSON, a text that is no JSON as it is. Null without raw.
 */
export function rawView(raw: unknown): { format: string | null; text: string } | null {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "string") return { format: null, text: raw };
    const r = record(raw);
    const format = r && typeof r.format === "string" ? r.format : null;
    if (!r || format === null || !(format in RAW_FORMATS)) return { format: null, text: JSON.stringify(raw, null, 2) };
    const name = RAW_FORMATS[format]!;
    if (r.omitted === "too_large") return { format: name, text: "Nicht gespeichert: größer als 64 KiB." };
    const csv = format === "csv" ? record(r.data) : null;
    if (csv && Array.isArray(csv.cells)) {
        const cells = (csv.cells as unknown[]).filter((c): c is [string, string] => Array.isArray(c) && c.length === 2);
        return { format: name, text: [`Zeile ${String(csv.line)}`, ...cells.map(([head, value]) => `${head}: ${value}`)].join("\n") };
    }
    return { format: name, text: typeof r.data === "string" ? r.data : JSON.stringify(r.data, null, 2) };
}

/** All stored values of a booking as one JSON text, for the clipboard. */
export function technicalJson(t: TxTechnical): string {
    return JSON.stringify(
        {
            transactions: t.booking,
            transaction_records: { ...t.record, raw: t.raw },
            transaction_links: t.links,
            funding_decision_members: t.fundingMembers,
            transaction_categories: t.categories,
            transaction_edits: t.edits,
        },
        null,
        2,
    );
}
