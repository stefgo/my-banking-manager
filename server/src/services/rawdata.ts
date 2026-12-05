// What the bank or the file sent for a booking, kept in transactions.raw as it came
// (plans/rohdaten-umsaetze.md). The server stores it and never reads it; the booking details show it.

import type { ConnectorRaw, ConnectorTransaction } from "@mbm/shared";

/** One row of a CSV file: its number as in the import preview, header and value as pairs. */
export interface CsvRaw {
    format: "csv";
    data: { line: number; cells: [string, string][] };
}

/** The most raw keeps of one booking, as JSON. */
export const RAW_LIMIT = 64 * 1024;

/** The value for the column raw: the data as JSON, or only its format with a mark when it is too large; null without data. */
export function rawText(raw: ConnectorRaw | CsvRaw | null | undefined): string | null {
    if (!raw) return null;
    const text = JSON.stringify(raw);
    return Buffer.byteLength(text, "utf8") <= RAW_LIMIT ? text : JSON.stringify({ format: raw.format, omitted: "too_large" });
}

/** A CSV row as raw data; cells beyond the header get the name "Spalte n". */
export function csvRaw(line: number, header: string[], cells: string[]): CsvRaw {
    return { format: "csv", data: { line, cells: cells.map((value, i): [string, string] => [header[i] ?? `Spalte ${i + 1}`, value]) } };
}

/** The connector's mark of a move between own pockets as stored; "" for none ("refund" of older connectors counts as none). */
export const transferMark = (t: Pick<ConnectorTransaction, "transfer">): string => (t.transfer === "repayment" || t.transfer === "credit" || t.transfer === "payout" ? t.transfer : "");

/** The connector's mark `declined` as stored; "" for none. */
export const declinedMark = (t: Pick<ConnectorTransaction, "declined">): string => t.declined ?? "";
