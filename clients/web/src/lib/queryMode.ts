// Where a search field of the syntax in `shared/src/txquery.ts` sits, and what it can use there:
// the transaction list all of it, rules no stored category, no ist: and no relative dates, the
// search for the other side of a rule's link that and its own terms (betrag:gegen, abstand:,
// konto:gleich, {name}), the review of an import and the pairs to link everything but ist:, the history
// of transfers neither ist: nor what only bookings have (category, mandate).

import { parseTxQuery, txQueryTerms, type TxQueryResult } from "@mbm/shared";

export type QueryMode = "search" | "rule" | "counter" | "import" | "pairs" | "transfers";

/** Parts of the syntax not every field has. */
export type QueryPart = "category" | "flag" | "relative" | "counter" | "mandate";

const PARTS: Record<QueryMode, ReadonlySet<QueryPart>> = {
    search: new Set(["category", "flag", "relative", "mandate"]),
    rule: new Set(["mandate"]),
    counter: new Set(["counter", "mandate"]),
    import: new Set(["category", "relative", "mandate"]),
    pairs: new Set(["category", "relative", "mandate"]),
    transfers: new Set(["relative"]),
};

export const queryAllows = (mode: QueryMode, part: QueryPart): boolean => PARTS[mode].has(part);

const NO_FLAGS: Partial<Record<QueryMode, string>> = {
    import: "ist: geht beim Import nicht, weil die Zeilen noch keine gespeicherten Umsätze sind",
    pairs: "ist: geht beim Verknüpfen nicht, weil die Paare noch keine Gegenbuchung haben",
    transfers: "ist: geht bei Überweisungen nicht, nur bei Umsätzen",
};

/** Parses the search of a field as its place allows it. */
export function parseQueryFor(mode: QueryMode, input: string): TxQueryResult {
    const noFlags = NO_FLAGS[mode];
    const result = parseTxQuery(input.trim(), { ...((mode === "rule" || mode === "counter") && { mode }), ...(noFlags && { noFlags }) });
    if (mode !== "transfers" || !result.ok) return result;
    for (const { from, node } of txQueryTerms(input.trim())) {
        const category = node.k === "nocat" || (node.k === "text" && (node.field === "category" || node.field === "ownCategory"));
        if (category || (node.k === "text" && node.field === "mandate")) return { ok: false, error: `${category ? "kategorie:" : "mandat:"} geht bei Überweisungen nicht, nur bei Umsätzen`, at: from };
    }
    return result;
}
