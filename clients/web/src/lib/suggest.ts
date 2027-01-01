// Suggestions while typing a search or a rule: field names of the search syntax, and after
// "kategorie:", "kategorie=" or "konto:" the names of categories or accounts, after "ist:" and "herkunft:" their values. English
// field names (amount:, purpose: …) are offered only where no German name fits the typed word.
// The search for the other side of a rule's link adds abstand:, betrag:gegen, konto:gleich and
// konto:anders, and after "{" the values the rule extracts. After "mandat:" come the mandates of the
// bookings, each with a hint that tells two mandates of the same creditor apart.

import { foldText, quoteTxQueryValue, TX_QUERY_FIELDS, TX_QUERY_FIELDS_EN, TX_QUERY_FLAGS, TX_QUERY_ORIGINS, txQueryField } from "@mbm/shared";
import { queryAllows, type QueryMode } from "./queryMode";

export interface Suggestion {
    label: string;
    hint?: string;
    /** Text that replaces the word at the cursor. */
    insert: string;
}

export interface SuggestResult {
    /** The word at the cursor that a suggestion replaces. */
    from: number;
    to: number;
    items: Suggestion[];
}

export interface SuggestAccount {
    name: string;
    /** Another name it is found by. */
    alias?: string;
    /** The IBAN or what the bank has instead; typing it offers the account too. */
    number?: string | null;
    ident?: string;
    /** Goes into the search with its ident: a stored search does not find names. */
    byIdent?: boolean;
}

export interface SuggestContext {
    categories: readonly string[];
    accounts: readonly SuggestAccount[];
    /** Where the field sits: rules have no "kategorie:", only the transaction list has "ist:". */
    mode?: QueryMode;
    /** The values a rule extracts and the ones it always has, for {name} in counter mode. */
    parts?: readonly string[];
    /** The mandates of the bookings, most used first, with what tells them apart. */
    mandates?: readonly { value: string; hint: string }[];
}

const FIELD_HINTS: Record<string, string> = {
    gegenseite: "Name der Gegenseite",
    name: "wie gegenseite:",
    zweck: "Verwendungszweck",
    verwendungszweck: "wie zweck:",
    umsatzart: "z. B. Lastschrift",
    art: "wie umsatzart:",
    iban: "IBAN der Gegenseite",
    mandat: "Mandat einer Lastschrift",
    konto: "eigenes Konto",
    kategorie: "Kategorie",
    kat: "wie kategorie:",
    betrag: "z. B. betrag>50",
    datum: "z. B. datum:3.2026",
    ist: "z. B. ist:neu, ist:verknüpft",
    herkunft: "Herkunft einer Zahlung, z. B. herkunft:kredit",
    regel: "Regel, die die Gegenbuchung verknüpft hat",
    counterparty: "wie gegenseite:",
    purpose: "wie zweck:",
    type: "wie umsatzart:",
    mandate: "wie mandat:",
    account: "wie konto:",
    category: "wie kategorie:",
    cat: "wie kategorie:",
    amount: "wie betrag:",
    date: "wie datum:",
    is: "wie ist:",
    origin: "wie herkunft:",
    rule: "wie regel:",
};

/** Whether a field of the syntax can be used where the search sits. */
const fieldFits = (kind: string, mode: QueryMode): boolean => (kind === "category" || kind === "flag" || kind === "mandate" ? queryAllows(mode, kind) : kind === "origin" || kind === "rule" ? queryAllows(mode, "flag") : true);

const MAX = 8;

/** Values of the counter mode that come before names, with what they mean. */
const COUNTER_VALUES: Partial<Record<string, Readonly<Record<string, string>>>> = {
    amount: { gegen: "entgegengesetzter Betrag" },
    iban: { gegen: "einer nennt die IBAN des anderen Kontos" },
    account: { gleich: "dasselbe Konto", anders: "ein anderes Konto" },
};

export function suggest(text: string, caret: number, ctx: SuggestContext): SuggestResult | null {
    const word = /[^\s()]*$/.exec(text.slice(0, caret))![0];
    const rest = /^[^\s()]*/.exec(text.slice(caret))![0];
    if (!word) return null;
    const from = caret - word.length;
    const to = caret + rest.length;
    // kategorie=…: one category without its subcategories, with the same names as kategorie:
    const eq = word.includes(":") ? null : /^[a-zA-ZäöüÄÖÜ]+=/.exec(word);
    const colon = eq && txQueryField(word.slice(0, eq[0].length - 1)) === "category" ? eq[0].length - 1 : word.indexOf(":");

    const mode = ctx.mode ?? "search";
    const counter = queryAllows(mode, "counter");
    // A value the rule extracted: {name}, alone or after a field
    const brace = word.lastIndexOf("{");
    if (counter && brace >= 0 && (brace === 0 || word[brace - 1] === ":")) {
        const typed = word.slice(brace + 1).replace(/}$/, "");
        const items = [...new Set(ctx.parts ?? [])]
            .filter((n) => n.startsWith(typed))
            .slice(0, MAX)
            .map((n) => ({ label: `{${n}}`, insert: `${word.slice(0, brace)}{${n}} ` }));
        if (items.length === 1 && items[0]!.label === `{${typed}}`) return null;
        return items.length ? { from, to, items } : null;
    }
    if (colon < 0) {
        // Only plain lower-case words: "UND", "ODER", "NICHT" and amounts stay quiet
        if (!/^[a-zäöü]+$/.test(word)) return null;
        const fields = (names: Readonly<Record<string, string>>) =>
            Object.keys(names).filter((f) => f.startsWith(word) && fieldFits(names[f]!, mode));
        const german = fields(TX_QUERY_FIELDS);
        const extra = !counter
            ? []
            : [
                  { label: "abstand:", hint: "Tage zum Umsatz, z. B. abstand:3", insert: "abstand:" },
                  { label: "referenz:gegen", hint: "beide tragen dieselbe Referenz", insert: "referenz:gegen " },
              ].filter((x) => x.label.startsWith(word));
        const items = [...(german.length || extra.length ? german : fields(TX_QUERY_FIELDS_EN)).map((f) => ({ label: `${f}:`, hint: FIELD_HINTS[f], insert: `${f}:` })), ...extra];
        return items.length ? { from, to, items } : null;
    }

    const kind = txQueryField(word.slice(0, colon));
    // The field with ":" or "=" as typed
    const field = word.slice(0, colon + 1);
    const typed = foldText(word.slice(colon + 1).replace(/^"/, ""));
    if (kind === "mandate") {
        // Spaces do not count in a mandate, neither in the search nor here
        const bare = typed.replace(/ /g, "");
        const fold = (v: string) => foldText(v).replace(/ /g, "");
        const list = ctx.mandates ?? [];
        const items = [...list.filter((m) => fold(m.value).startsWith(bare)), ...list.filter((m) => !fold(m.value).startsWith(bare) && fold(m.value).includes(bare))]
            .slice(0, MAX)
            .map((m) => ({ label: m.value, hint: m.hint, insert: `${field}${/^[^\s"()]+$/.test(m.value) ? m.value : quoteTxQueryValue(m.value)} ` }));
        if (items.length === 1 && fold(items[0]!.label) === bare) return null;
        return items.length ? { from, to, items } : null;
    }
    const special = counter && kind ? Object.entries(COUNTER_VALUES[kind] ?? {}).filter(([v]) => v.startsWith(typed)) : [];
    const names = !kind || !fieldFits(kind, mode) ? null : kind === "category" ? ctx.categories : kind === "flag" ? TX_QUERY_FLAGS : kind === "origin" ? TX_QUERY_ORIGINS : null;
    if (kind === "account") return accountItems(typed, field, ctx.accounts, special, { from, to });
    if (!names && !special.length) return null;
    const unique = [...new Set(names ?? [])];
    const starts = unique.filter((n) => foldText(n).startsWith(typed));
    const contains = unique.filter((n) => !foldText(n).startsWith(typed) && foldText(n).includes(typed));
    const items = [
        ...special.map(([v, hint]) => ({ label: v, hint, insert: `${field}${v} ` })),
        ...[...starts, ...contains].map((n) => ({
            label: n,
            insert: `${field}${/^[^\s"()]+$/.test(n) ? n : quoteTxQueryValue(n)} `,
        })),
        // The values of ist: are few and fixed: all of them, the list scrolls
    ].slice(0, kind === "flag" ? undefined : MAX);
    // Nothing to offer once the value is written out in full
    if (items.length === 1 && foldText(items[0]!.label) === typed) return null;
    return items.length ? { from, to, items } : null;
}

/** A value as the search takes it. */
const written = (v: string): string => (/^[^\s"()]+$/.test(v) ? v : quoteTxQueryValue(v));

/** Accounts by their names, their number or their ident; `special` are the values that come first. */
function accountItems(typed: string, field: string, accounts: readonly SuggestAccount[], special: readonly (readonly [string, string])[], at: { from: number; to: number }): SuggestResult | null {
    const bare = typed.replace(/ /g, "");
    const digits = (a: SuggestAccount) => [a.number, a.ident].flatMap((n) => (n ? [foldText(n).replace(/ /g, "")] : []));
    // The number or ident written out in full is a search of its own
    if (accounts.some((a) => digits(a).includes(bare))) return null;
    const names = (a: SuggestAccount) => [a.name, ...(a.alias ? [a.alias] : [])].map(foldText);
    const starts = accounts.filter((a) => names(a).some((n) => n.startsWith(typed)));
    const contains = accounts.filter((a) => !starts.includes(a) && (names(a).some((n) => n.includes(typed)) || (bare.length > 2 && digits(a).some((n) => n.includes(bare)))));
    const items = new Map<string, Suggestion>();
    for (const a of [...starts, ...contains]) {
        const value = a.byIdent && a.ident ? a.ident : a.name;
        const hint = [a.alias !== a.name && a.alias, a.number, value === a.ident && `Ident ${value}`].filter(Boolean).join(" · ");
        if (!items.has(value)) items.set(value, { label: a.name, ...(hint && { hint }), insert: `${field}${written(value)} ` });
    }
    const all = [...special.map(([v, hint]) => ({ label: v, hint, insert: `${field}${v} ` })), ...items.values()].slice(0, MAX);
    // Nothing to offer once the value is written out in full
    if (all.length === 1 && [...items.keys(), ...special.map(([v]) => v)].some((v) => foldText(v) === typed)) return null;
    return all.length ? { ...at, items: all } : null;
}

/** The text after taking a suggestion, and where the cursor goes. */
export function applySuggestion(text: string, result: SuggestResult, s: Suggestion): { text: string; caret: number } {
    const next = text.slice(0, result.from) + s.insert + text.slice(result.to);
    return { text: next, caret: result.from + s.insert.length };
}
