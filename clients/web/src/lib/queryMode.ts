// Where a search field of the syntax in `shared/src/txquery.ts` sits, and what it can use there:
// the transaction list all of it, rules no stored category, no ist: and no relative dates, the
// search for the other side of a rule's link that and its own terms (betrag:gegen, abstand:,
// konto:gleich, {name}), the review of an import and the pairs to link everything but ist:.

import { parseTxQuery, type TxQueryResult } from "@mbm/shared";

export type QueryMode = "search" | "rule" | "counter" | "import" | "pairs";

/** Parts of the syntax not every field has. */
export type QueryPart = "category" | "flag" | "relative" | "counter";

const PARTS: Record<QueryMode, ReadonlySet<QueryPart>> = {
    search: new Set(["category", "flag", "relative"]),
    rule: new Set(),
    counter: new Set(["counter"]),
    import: new Set(["category", "relative"]),
    pairs: new Set(["category", "relative"]),
};

export const queryAllows = (mode: QueryMode, part: QueryPart): boolean => PARTS[mode].has(part);

const NO_FLAGS: Partial<Record<QueryMode, string>> = {
    import: "ist: geht beim Import nicht, weil die Zeilen noch keine gespeicherten Umsätze sind",
    pairs: "ist: geht beim Verknüpfen nicht, weil die Paare noch keine Gegenbuchung haben",
};

/** Parses the search of a field as its place allows it. */
export function parseQueryFor(mode: QueryMode, input: string): TxQueryResult {
    const noFlags = NO_FLAGS[mode];
    return parseTxQuery(input.trim(), { ...((mode === "rule" || mode === "counter") && { mode }), ...(noFlags && { noFlags }) });
}
