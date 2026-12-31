// Search syntax of the transaction list and of category rules: words, quoted phrases, wildcards
// (* ?), fields (gegenseite: zweck: umsatzart: iban: mandat: konto: kategorie: betrag: datum: ist:
// herkunft: regel:, also in English: counterparty: purpose: type: mandate: account: category: amount: date:
// is: origin: rule:), kategorie= for a category without its subcategories, regel= for the whole name of a rule, comparisons
// (> >= < <= =) for amounts (a sign or 0 tells credits from debits) and dates (absolute, partial or
// relative), UND / ODER / NICHT (or
// AND / OR / NOT, upper case only), "-" for NICHT and parentheses. Whitespace between terms means
// UND; UND binds stronger than ODER.
//
// The search for the other side of a pair ("counter" mode, the action "Mit Gegenbuchung verknüpfen")
// has terms relative to the booking a rule hits: betrag:gegen, abstand:5 (abstand>=-2 …),
// konto:gleich and konto:anders, iban:gegen, referenz:gegen, and {name} for a value the rule extracted.

import { addDaysIso, daysBetween, isValidIsoDate, todayIso } from "./dates.js";
import type { FundingSource } from "./funding.js";
import { formatCents, parseAmount } from "./money.js";

export const TXQUERY_MAX_TERMS = 50;
export const TXQUERY_MAX_DEPTH = 10;
export const TXQUERY_MAX_LENGTH = 200;

/** Lower case, without accents, ß as ss, whitespace runs as one space. */
export function foldText(s: string): string {
    return s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/ß/g, "ss")
        .replace(/\s+/g, " ");
}

/** A value in quotes for the search syntax, safe for any text: gegenseite:"Café \"Am Eck\"". */
export function quoteTxQueryValue(s: string): string {
    return `"${s.replace(/[\\"]/g, "\\$&")}"`;
}

/** "ownCategory": the booking's own category alone, without its parents (kategorie=). */
type TextField = "counterparty" | "remittance" | "bookingText" | "iban" | "mandate" | "account" | "category" | "ownCategory" | "amount";
type QueryField = TextField | "date" | "flag" | "origin" | "rule";
type Cmp = ">" | ">=" | "<" | "<=" | "=";

export type TxQueryNode =
    | { k: "and" | "or"; items: TxQueryNode[] }
    | { k: "not"; item: TxQueryNode }
    | { k: "text"; field: TextField | null; test: (s: string) => boolean; testCompact: (s: string) => boolean; /** The whole text without spaces, not a part of it. */ whole: (s: string) => boolean }
    | { k: "amount"; op: Cmp; cents: number; signed: boolean }
    | { k: "date"; op: Cmp | ":"; from: string; to: string }
    | { k: "nocat" }
    | { k: "unread" }
    | { k: "linked" }
    | { k: "autolinked" }
    | { k: "handlinked" }
    | { k: "created" }
    | { k: "settled" }
    | { k: "declined" }
    /** Not booked by the bank yet (ist:vorgemerkt). */
    | { k: "pending" }
    /** A counter booking and the payment it paid (ist:bezahlt). */
    | { k: "paid" }
    /** Decided by the matcher of the origin of payments with this source (herkunft:). */
    | { k: "origin"; source: FundingSource }
    /** In a pair a rule with this name linked or made (regel: a part of the name, regel= the whole). */
    | { k: "rule"; test: (s: string) => boolean }
    /** The matcher left its case open, or would decide it differently today (ist:herkunft-offen). */
    | { k: "fundingOpen" }
    /** Counter mode: the opposite amount of the booking the rule hit. */
    | { k: "opposite" }
    /** Counter mode: days from the booking the rule hit to this one; "~" means at most `days` either way. */
    | { k: "distance"; op: Cmp | "~"; days: number }
    /** Counter mode: on the account of the booking the rule hit, or on another. */
    | { k: "sameAccount"; same: boolean }
    /** Counter mode: one of the two names the IBAN of the other's account, and the other names no different one (iban:gegen). */
    | { k: "ibanOpposite" }
    /** Counter mode: both carry the same end-to-end reference (referenz:gegen). */
    | { k: "sameReference" }
    /** Counter mode: a value the rule extracted, searched as it is. */
    | { k: "part"; field: TextField | null; name: string };

export interface TxQueryOptions {
    /** The day relative dates count from; default: today in local time. */
    today?: string;
    /**
     * "rule": no kategorie:, no ist:, no relative dates, at least one term. "counter": the same, and
     * the terms relative to the booking a rule hit (the other side of a pair).
     */
    mode?: "search" | "rule" | "counter";
    /** Refuses ist: with this reason, where the flags mean nothing (import, pairs to link). */
    noFlags?: string;
}

export type TxQueryResult =
    | { ok: true; query: TxQueryNode | null; hasDate: boolean }
    | { ok: false; error: string; at: number };

/** A transaction prepared for matching: all texts already folded. */
export interface TxQueryTarget {
    counterparty: string;
    /** The counterparty shown instead of the bank's; "" without one. Rules never see it. */
    counterpartyEdited: string;
    remittance: string;
    /** The purpose shown instead of the bank's; "" without one. Rules never see it. */
    remittanceEdited: string;
    bookingText: string;
    iban: string;
    /** SEPA mandate of a direct debit, folded without spaces; only `mandat:` searches it. */
    mandate: string;
    amountText: string;
    amount: number;
    category: string;
    categoryPath: string[];
    uncategorized: boolean;
    accountPath: string[];
    /** The number the bank knows the account by: the IBAN, or what it has instead (a card number, an id). */
    accountNumber: string;
    /** The ident of the account; only written out in full it is found. "" where it is not known. */
    accountIdent: string;
    /** The IBAN of the account; only iban:gegen reads it. */
    accountIban: string;
    /** The end-to-end reference, "" without a real one; only referenz:gegen reads it. */
    reference: string;
    bookingDate: string;
    /** The bank's day, before any change by hand; what the distance of a pair counts by. */
    bankDate: string;
    /** null where it does not matter (an import line). */
    accountId: number | null;
    unread: boolean;
    linked: boolean;
    autoLinked: boolean;
    handLinked: boolean;
    counterCreated: boolean;
    settled: boolean;
    declined: boolean;
    /** Not booked by the bank yet. */
    pending: boolean;
    paid: boolean;
    /** The origin the matcher decided for the case of this booking; null without one. */
    origin: FundingSource | null;
    /** A counter booking paid this payment: whole, or part (the rest came from the balance); null: none. */
    paidShare: "whole" | "part" | null;
    fundingOpen: boolean;
    /** Name of the rule that linked or made the pair; "" without one. */
    counterRule: string;
    /** Further texts only a word without field searches (references of an import line). */
    extra: string[];
}

/** The booking a rule hit, for the terms of the search for its other side. */
export interface TxQueryRef {
    amount: number;
    /** The bank's day. */
    date: string;
    accountId: number;
    /** Values the rule extracted, by name. */
    values: Readonly<Record<string, string>>;
    /** The booking itself, for iban:gegen and referenz:gegen; without it they find nothing. */
    self?: TxQueryTarget;
}

export interface TxQueryInput {
    counterparty: string;
    /** Ultimate party (e.g. the shop of a card payment); `gegenseite:` finds either name. */
    ultimateParty?: string;
    /** Counterparty shown instead of the bank's; the search finds both. */
    counterpartyEdited?: string | null;
    remittance: string;
    /** Purpose shown instead of the bank's; the search finds both. */
    remittanceEdited?: string | null;
    /** Kind of booking the bank names ("Lastschrift" …); only `umsatzart:` searches it. */
    bookingText?: string;
    iban: string | null;
    /** SEPA mandate of a direct debit; only `mandat:` searches it. */
    mandateId?: string | null;
    /** Cents, signed. */
    amount: number;
    /** Name of the own category, "" without one. */
    category: string;
    /** Names of the own category and all its parents (for `kategorie:`). */
    categoryPath: string[];
    uncategorized: boolean;
    /** The names `konto:` finds the account by; none in stored searches, whose result must not depend on names. */
    accountPath: string[];
    accountNumber: string | null;
    /** Ten digits MBM gave the account (`Account.ident`). */
    accountIdent?: string | null;
    /** The IBAN of the account, for iban:gegen. */
    accountIban?: string | null;
    /** The end-to-end reference, for referenz:gegen. */
    reference?: string;
    bookingDate: string;
    /** The bank's day where the booking date was changed; default: the booking date. */
    bankDate?: string | null;
    accountId?: number | null;
    /** New for the user searching (for `ist:neu`); rules never see it. */
    unread?: boolean;
    /** Has a counter booking (for `ist:verknüpft`); rules never see it. */
    linked?: boolean;
    /** MBM linked the counter booking itself (for `ist:autoverknüpft`); rules never see it. */
    autoLinked?: boolean;
    /** Two bookings that were there, linked by hand (for `ist:handverknüpft`); rules never see it. */
    handLinked?: boolean;
    /** A counter booking created in another account, either side (for `ist:gegenbuchung`); rules never see it. */
    counterCreated?: boolean;
    /** Settled with an unknown booking, either side (for `ist:ausgeglichen`); rules never see it. */
    settled?: boolean;
    /** The bank reported this payment as rejected or cancelled (for `ist:abgelehnt`); rules never see it. */
    declined?: boolean;
    /** Not booked by the bank yet (for `ist:vorgemerkt`); rules never see it. */
    pending?: boolean;
    /** A counter booking that paid a payment, or that payment (for `ist:bezahlt`); rules never see it. */
    paid?: boolean;
    /** Where the money of the case of this booking came from, as the matcher decided (for `herkunft:`); rules never see it. */
    origin?: FundingSource | null;
    /** A counter booking paid this payment, whole or in part (for `herkunft:abbuchung` and `herkunft:guthaben`); rules never see it. */
    paidShare?: "whole" | "part" | null;
    /** The matcher left the case open or would decide it differently today (for `ist:herkunft-offen`); rules never see it. */
    fundingOpen?: boolean;
    /** Name of the rule that linked or made the pair (for `regel:`); rules never see it. */
    counterRule?: string | null;
    /** Further texts only a word without field searches (references of an import line). */
    extra?: string[];
}

/** An end-to-end reference; "" where the bank says there is none. */
export function knownReference(s: string): string {
    const t = s.trim();
    return t.toUpperCase() === "NOTPROVIDED" ? "" : t;
}

const compact = (s: string | null) => foldText(s ?? "").replace(/ /g, "");

export function toTxQueryTarget(t: TxQueryInput): TxQueryTarget {
    return {
        counterparty: foldText(t.ultimateParty ? `${t.ultimateParty} / ${t.counterparty}` : t.counterparty),
        counterpartyEdited: foldText(t.counterpartyEdited ?? ""),
        remittance: foldText(t.remittance),
        remittanceEdited: foldText(t.remittanceEdited ?? ""),
        bookingText: foldText(t.bookingText ?? ""),
        iban: compact(t.iban),
        mandate: compact(t.mandateId ?? null),
        amountText: foldText(formatCents(Math.abs(t.amount))),
        amount: t.amount,
        category: foldText(t.category),
        categoryPath: t.categoryPath.map(foldText),
        uncategorized: t.uncategorized,
        accountPath: t.accountPath.map(foldText),
        accountNumber: compact(t.accountNumber),
        accountIdent: t.accountIdent ?? "",
        accountIban: compact(t.accountIban ?? null),
        reference: knownReference(t.reference ?? ""),
        bookingDate: t.bookingDate,
        bankDate: t.bankDate || t.bookingDate,
        accountId: t.accountId ?? null,
        unread: t.unread ?? false,
        linked: t.linked ?? false,
        autoLinked: t.autoLinked ?? false,
        handLinked: t.handLinked ?? false,
        counterCreated: t.counterCreated ?? false,
        settled: t.settled ?? false,
        declined: t.declined ?? false,
        pending: t.pending ?? false,
        paid: t.paid ?? false,
        origin: t.origin ?? null,
        paidShare: t.paidShare ?? null,
        fundingOpen: t.fundingOpen ?? false,
        counterRule: foldText(t.counterRule ?? "").trim(),
        extra: (t.extra ?? []).filter(Boolean).map(foldText),
    };
}

/** Does a booking match? `ref`: the booking a rule hit, for a search in counter mode. */
export function matchTxQuery(node: TxQueryNode | null, t: TxQueryTarget, ref?: TxQueryRef): boolean {
    return matchTxQueryAny(node, [t], ref);
}

/**
 * Matches several bookings as one (the two sides of a pair): each term holds when it fits one of
 * them, UND, ODER and NICHT join these results. `konto:a konto:b` finds a pair between a and b,
 * `-bargeld` none with "bargeld" on either side.
 */
export function matchTxQueryAny(node: TxQueryNode | null, targets: readonly TxQueryTarget[], ref?: TxQueryRef): boolean {
    if (!node) return true;
    switch (node.k) {
        case "and":
            return node.items.every((n) => matchTxQueryAny(n, targets, ref));
        case "or":
            return node.items.some((n) => matchTxQueryAny(n, targets, ref));
        case "not":
            return !matchTxQueryAny(node.item, targets, ref);
        default:
            return targets.some((t) => matchTerm(node, t, ref));
    }
}

/** One of the two names the IBAN of the other's account, and the other names no different one. */
function ibanOpposite(a: TxQueryTarget, b: TxQueryTarget): boolean {
    const names = (x: TxQueryTarget, y: TxQueryTarget) => x.iban !== "" && x.iban === y.accountIban;
    const contradicts = (x: TxQueryTarget, y: TxQueryTarget) => x.iban !== "" && y.accountIban !== "" && x.iban !== y.accountIban;
    return (names(a, b) && !contradicts(b, a)) || (names(b, a) && !contradicts(a, b));
}

function matchTerm(node: Exclude<TxQueryNode, { k: "and" | "or" | "not" }>, t: TxQueryTarget, ref?: TxQueryRef): boolean {
    switch (node.k) {
        case "opposite":
            return !!ref && t.amount === -ref.amount;
        case "distance": {
            if (!ref || !t.bankDate) return false;
            const d = daysBetween(ref.date, t.bankDate);
            return node.op === "~" ? Math.abs(d) <= node.days : compare(d, node.op, node.days);
        }
        case "sameAccount":
            return !!ref && t.accountId !== null && (t.accountId === ref.accountId) === node.same;
        case "ibanOpposite":
            return !!ref?.self && ibanOpposite(ref.self, t);
        case "sameReference":
            return !!ref?.self && t.reference !== "" && t.reference === ref.self.reference;
        case "part": {
            const value = ref && Object.hasOwn(ref.values, node.name) ? ref.values[node.name]! : "";
            const pattern = foldText(value).trim();
            if (!pattern) return false;
            const compact = pattern.replace(/ /g, "");
            return matchTerm({ k: "text", field: node.field, test: (s) => s.includes(pattern), testCompact: (s) => s.includes(compact), whole: (s) => s === compact }, t);
        }
        case "nocat":
            return t.uncategorized;
        case "unread":
            return t.unread;
        case "linked":
            return t.linked;
        case "autolinked":
            return t.autoLinked;
        case "handlinked":
            return t.handLinked;
        case "created":
            return t.counterCreated;
        case "settled":
            return t.settled;
        case "declined":
            return t.declined;
        case "pending":
            return t.pending;
        case "paid":
            return t.paid;
        case "origin":
            // A payment a counter booking paid came from a debit, the rest of a part from the balance
            return t.origin === node.source || (node.source === "debit" && t.paidShare !== null) || (node.source === "balance" && t.paidShare === "part");
        case "fundingOpen":
            return t.fundingOpen;
        case "rule":
            return t.counterRule !== "" && node.test(t.counterRule);
        case "amount": {
            const v = node.signed ? t.amount : Math.abs(t.amount);
            return compare(v, node.op, node.cents);
        }
        case "date":
            // Without a readable date (a line of an import) no date condition holds
            if (!t.bookingDate) return false;
            switch (node.op) {
                case ">":
                    return t.bookingDate > node.to;
                case ">=":
                    return t.bookingDate >= node.from;
                case "<":
                    return t.bookingDate < node.from;
                case "<=":
                    return t.bookingDate <= node.to;
                default:
                    return t.bookingDate >= node.from && t.bookingDate <= node.to;
            }
        case "text":
            switch (node.field) {
                case "counterparty":
                    return node.test(t.counterparty) || (!!t.counterpartyEdited && node.test(t.counterpartyEdited));
                case "remittance":
                    return node.test(t.remittance) || (!!t.remittanceEdited && node.test(t.remittanceEdited));
                case "bookingText":
                    return node.test(t.bookingText);
                case "iban":
                    return node.testCompact(t.iban);
                case "mandate":
                    return node.testCompact(t.mandate);
                case "account":
                    return t.accountPath.some(node.test) || (!!t.accountNumber && node.testCompact(t.accountNumber)) || (!!t.accountIdent && node.whole(t.accountIdent));
                case "category":
                    return t.categoryPath.some(node.test);
                case "ownCategory":
                    return node.test(t.category);
                case "amount":
                    return node.test(t.amountText);
                default:
                    return (
                        node.test(t.counterparty) ||
                        node.test(t.remittance) ||
                        (!!t.counterpartyEdited && node.test(t.counterpartyEdited)) ||
                        (!!t.remittanceEdited && node.test(t.remittanceEdited)) ||
                        node.testCompact(t.iban) ||
                        node.test(t.amountText) ||
                        node.test(t.category) ||
                        t.extra.some(node.test)
                    );
            }
    }
}

function compare(a: number, op: Cmp, b: number): boolean {
    switch (op) {
        case ">":
            return a > b;
        case ">=":
            return a >= b;
        case "<":
            return a < b;
        case "<=":
            return a <= b;
        case "=":
            return a === b;
    }
}

/** Days a query can match at most; missing ends are open. `from` > `to` means none. */
export interface TxDateBounds {
    from?: string;
    to?: string;
}

/** The smallest span of booking days that holds every match of the query. */
export function dateBounds(node: TxQueryNode | null): TxDateBounds {
    if (!node) return {};
    switch (node.k) {
        case "date":
            switch (node.op) {
                case ">":
                    return { from: addDaysIso(node.to, 1) };
                case ">=":
                    return { from: node.from };
                case "<":
                    return { to: addDaysIso(node.from, -1) };
                case "<=":
                    return { to: node.to };
                default:
                    return { from: node.from, to: node.to };
            }
        case "and": {
            const parts = node.items.map(dateBounds);
            const froms = parts.flatMap((p) => (p.from ? [p.from] : []));
            const tos = parts.flatMap((p) => (p.to ? [p.to] : []));
            return { from: froms.sort().at(-1), to: tos.sort()[0] };
        }
        case "or": {
            const parts = node.items.map(dateBounds);
            return {
                from: parts.every((p) => p.from) ? parts.map((p) => p.from!).sort()[0] : undefined,
                to: parts.every((p) => p.to) ? parts.map((p) => p.to!).sort().at(-1) : undefined,
            };
        }
        default:
            return {};
    }
}

/** Whether a query holds nothing but dates, joined by UND or ODER: it then picks a period, no bookings within it. */
export function isDateOnly(node: TxQueryNode | null): boolean {
    if (!node) return false;
    return node.k === "and" || node.k === "or" ? node.items.every(isDateOnly) : node.k === "date";
}

// ---------- Dates ----------

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function lastDay(y: number, m: number): number {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** `months` months before or after a day; the day sticks to the end of shorter months. */
function addMonthsIso(day: string, months: number): string {
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    const total = y * 12 + (m - 1) + months;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return iso(ny, nm, Math.min(d, lastDay(ny, nm)));
}

function weekday(day: string): number {
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
}

function monthSpan(y: number, m: number): { from: string; to: string } {
    return { from: iso(y, m, 1), to: iso(y, m, lastDay(y, m)) };
}

/** English names of calendar periods and their German counterparts. */
const NAMED_EN: Readonly<Record<string, string>> = {
    today: "heute",
    yesterday: "gestern",
    week: "woche",
    lastweek: "vorwoche",
    month: "monat",
    lastmonth: "vormonat",
    quarter: "quartal",
    lastquarter: "vorquartal",
    year: "jahr",
    lastyear: "vorjahr",
};

/** Calendar periods by name (German or English), relative to `today`. */
function namedSpan(name: string, today: string): { from: string; to: string } | null {
    const word = Object.hasOwn(NAMED_EN, name) ? NAMED_EN[name]! : name;
    const [y, m] = today.split("-").map(Number) as [number, number];
    const q = Math.floor((m - 1) / 3);
    const monday = addDaysIso(today, -weekday(today));
    switch (word) {
        case "heute":
            return { from: today, to: today };
        case "gestern": {
            const d = addDaysIso(today, -1);
            return { from: d, to: d };
        }
        case "woche":
            return { from: monday, to: addDaysIso(monday, 6) };
        case "vorwoche":
            return { from: addDaysIso(monday, -7), to: addDaysIso(monday, -1) };
        case "monat":
            return monthSpan(y, m);
        case "vormonat":
            return m === 1 ? monthSpan(y - 1, 12) : monthSpan(y, m - 1);
        case "quartal":
            return { from: iso(y, q * 3 + 1, 1), to: monthSpan(y, q * 3 + 3).to };
        case "vorquartal":
            return q === 0 ? { from: iso(y - 1, 10, 1), to: iso(y - 1, 12, 31) } : { from: iso(y, q * 3 - 2, 1), to: monthSpan(y, q * 3).to };
        case "jahr":
            return { from: iso(y, 1, 1), to: iso(y, 12, 31) };
        case "vorjahr":
            return { from: iso(y - 1, 1, 1), to: iso(y - 1, 12, 31) };
        default:
            return null;
    }
}

/**
 * A date as a span of days: full or partial ("2026", "2026-03", "3.2026", "1.3.2026",
 * "2026-03-01"), the last N days, weeks, months or years up to today ("-30t", "-2w", "-3m", "-1j",
 * in English also "-30d" and "-1y") or a calendar period by name ("vormonat", "lastmonth").
 * `relative` tells whether it depends on today.
 */
export function parseDateSpec(s: string, today = todayIso()): { from: string; to: string; relative: boolean } | null {
    const word = s.trim().toLowerCase();
    const named = namedSpan(word, today);
    if (named) return { ...named, relative: true };
    let r = /^-(\d{1,4})([twmjdy])$/.exec(word);
    if (r) {
        const n = Number(r[1]);
        if (n < 1) return null;
        const unit = r[2] === "d" ? "t" : r[2] === "y" ? "j" : r[2]!;
        const from =
            unit === "t" ? addDaysIso(today, -(n - 1)) : unit === "w" ? addDaysIso(today, -(7 * n - 1)) : addDaysIso(addMonthsIso(today, -(unit === "m" ? n : 12 * n)), 1);
        return { from, to: today, relative: true };
    }
    let y: number;
    let m: number | null = null;
    let d: number | null = null;
    if ((r = /^(\d{4})$/.exec(word))) y = Number(r[1]);
    else if ((r = /^(\d{4})-(\d{1,2})$/.exec(word))) [y, m] = [Number(r[1]), Number(r[2])];
    else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(word))) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
    else if ((r = /^(\d{1,2})\.(\d{4})$/.exec(word))) [m, y] = [Number(r[1]), Number(r[2])];
    else if ((r = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(word))) [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
    else return null;
    if (y < 1900 || y > 2999) return null;
    if (m === null) return { from: iso(y, 1, 1), to: iso(y, 12, 31), relative: false };
    if (m < 1 || m > 12) return null;
    if (d === null) return { ...monthSpan(y, m), relative: false };
    const day = iso(y, m, d);
    return isValidIsoDate(day) ? { from: day, to: day, relative: false } : null;
}

// ---------- Parsing ----------

const FIELDS: Record<string, QueryField> = {
    gegenseite: "counterparty",
    name: "counterparty",
    zweck: "remittance",
    verwendungszweck: "remittance",
    umsatzart: "bookingText",
    art: "bookingText",
    iban: "iban",
    mandat: "mandate",
    konto: "account",
    kategorie: "category",
    kat: "category",
    betrag: "amount",
    datum: "date",
    ist: "flag",
    herkunft: "origin",
    regel: "rule",
};

/** English names of the fields; the parser reads them like the German ones. */
const FIELDS_EN: Record<string, QueryField> = {
    counterparty: "counterparty",
    purpose: "remittance",
    type: "bookingText",
    mandate: "mandate",
    account: "account",
    category: "category",
    cat: "category",
    amount: "amount",
    date: "date",
    is: "flag",
    origin: "origin",
    rule: "rule",
};

const ALL_FIELDS: Record<string, QueryField> = { ...FIELDS, ...FIELDS_EN };

/** German values of `ist:`; for suggestions while typing. */
export const TX_QUERY_FLAGS = ["neu", "verknüpft", "autoverknüpft", "handverknüpft", "gegenbuchung", "ausgeglichen", "abgelehnt", "vorgemerkt", "bezahlt", "herkunft-offen"] as const;
/** All values of `ist:`, folded, in every spelling and in English. */
const FLAG_VALUES = new Map<string, "unread" | "linked" | "autolinked" | "handlinked" | "created" | "settled" | "declined" | "pending" | "paid" | "fundingOpen">([
    ["neu", "unread"],
    ["new", "unread"],
    ["verknupft", "linked"],
    ["verknuepft", "linked"],
    ["linked", "linked"],
    ["autoverknupft", "autolinked"],
    ["autoverknuepft", "autolinked"],
    ["autolinked", "autolinked"],
    ["handverknupft", "handlinked"],
    ["handverknuepft", "handlinked"],
    ["handlinked", "handlinked"],
    ["gegenbuchung", "created"],
    ["created", "created"],
    ["ausgeglichen", "settled"],
    ["settled", "settled"],
    ["abgelehnt", "declined"],
    ["declined", "declined"],
    ["vorgemerkt", "pending"],
    ["pending", "pending"],
    ["bezahlt", "paid"],
    ["paid", "paid"],
    ["herkunft-offen", "fundingOpen"],
    ["origin-open", "fundingOpen"],
]);
/** German values of `herkunft:`; for suggestions while typing. */
export const TX_QUERY_ORIGINS = ["kredit", "guthaben", "abbuchung", "erstattet"] as const;
/** All values of `herkunft:`, folded, also in English. */
const ORIGIN_VALUES = new Map<string, FundingSource>([
    ["kredit", "credit"],
    ["credit", "credit"],
    ["guthaben", "balance"],
    ["balance", "balance"],
    ["abbuchung", "debit"],
    ["debit", "debit"],
    ["erstattet", "settled"],
    ["refunded", "settled"],
]);
const ORIGIN_LIST = TX_QUERY_ORIGINS.map((f) => `herkunft:${f}`).join(", ").replace(/, ([^,]*)$/, " und $1");
const FLAG_LIST = TX_QUERY_FLAGS.map((f) => `ist:${f}`).join(", ").replace(/, ([^,]*)$/, " und $1");

/** German field names of the search syntax and what they search; for suggestions while typing. */
export const TX_QUERY_FIELDS: Readonly<Record<string, QueryField>> = FIELDS;

/** English field names (counterparty:, purpose:, amount: …) and what they search. */
export const TX_QUERY_FIELDS_EN: Readonly<Record<string, QueryField>> = FIELDS_EN;

/** What a field name of either language searches, case-insensitive; undefined if it is none. */
export function txQueryField(name: string): QueryField | undefined {
    const key = name.toLowerCase();
    return Object.hasOwn(ALL_FIELDS, key) ? ALL_FIELDS[key] : undefined;
}

const OPERATORS: Record<string, "and" | "or" | "not"> = { UND: "and", AND: "and", ODER: "or", OR: "or", NICHT: "not", NOT: "not" };

type Token = { t: "lp"; at: number } | { t: "rp"; at: number } | { t: "and" | "or" | "not"; at: number; word: string } | { t: "term"; at: number; end?: number; node: TxQueryNode };

class QueryError extends Error {
    constructor(
        message: string,
        readonly at: number,
    ) {
        super(message);
    }
}

/** Where a piece of a wildcard pattern first fits from `from` on; `?` stands for any one character. */
function findPiece(s: string, piece: string, from: number): number {
    if (!piece.includes("?")) return s.indexOf(piece, from);
    for (let at = from; at + piece.length <= s.length; at++) {
        let i = 0;
        while (i < piece.length && (piece[i] === "?" || piece[i] === s[at + i])) i++;
        if (i === piece.length) return at;
    }
    return -1;
}

/**
 * Matcher for a folded pattern with * and ?. Taking each piece between the stars at its first fit
 * finds a match whenever there is one and never backtracks, so stored rules and foreign booking
 * texts cannot stall the server the way a regular expression could.
 */
function matcher(pattern: string): (s: string) => boolean {
    if (!/[*?]/.test(pattern)) return (s) => s.includes(pattern);
    const pieces = pattern.split("*").filter(Boolean);
    return (s) => {
        let from = 0;
        for (const piece of pieces) {
            const at = findPiece(s, piece, from);
            if (at < 0) return false;
            from = at + piece.length;
        }
        return true;
    };
}

function textNode(field: TextField | null, raw: string): TxQueryNode {
    const pattern = foldText(raw).trim();
    const compact = pattern.replace(/ /g, "");
    return { k: "text", field, test: matcher(pattern), testCompact: matcher(compact), whole: (s) => s === compact };
}

function amountNode(op: Cmp, value: string, at: number): TxQueryNode {
    const cents = parseAmount(value);
    if (cents === null) {
        const hint = parseDateSpec(value) ? ` – für ein Datum: datum${op}${value}` : "";
        throw new QueryError(`„${value}“ ist kein gültiger Betrag${hint}`, at);
    }
    // Without a sign both directions count. 0 is where they part: <0 are the debits, >0 the credits
    const signed = /^[+\-−–]/.test(value.trim()) || cents <= 0;
    return { k: "amount", op, cents: signed ? cents : Math.abs(cents), signed };
}

const CMP_PREFIX = /^(>=|<=|>|<|=)/;

/** Field names only the search for the other side of a pair knows. */
const DISTANCE_NAMES = new Set(["abstand", "distance"]);
const REFERENCE_NAMES = new Set(["referenz", "reference"]);
/** `betrag:gegen`: the opposite amount; also `iban:gegen` and `referenz:gegen`. */
const OPPOSITE_VALUES = new Set(["gegen", "opposite"]);
/** `konto:gleich` and `konto:anders`. */
const ACCOUNT_VALUES = new Map<string, boolean>([
    ["gleich", true],
    ["same", true],
    ["anders", false],
    ["other", false],
]);
const MAX_DISTANCE = 3660;
/** The name of an extracted value, as rules name their pieces. */
const PART_NAME = /^[A-Za-z][A-Za-z0-9_]{0,23}$/;
const COUNTER_ONLY = "gibt es nur in der Suche der Gegenseite einer Regel";

class Lexer {
    private i = 0;
    readonly tokens: Token[] = [];

    constructor(
        private readonly s: string,
        private readonly today: string,
        private readonly rule: boolean,
        private readonly counter: boolean,
        private readonly noFlags?: string,
    ) {}

    run(): Token[] {
        while (this.skipSpace()) {
            const c = this.s[this.i]!;
            const at = this.i;
            if (c === "(" || c === ")") {
                this.tokens.push(c === "(" ? { t: "lp", at } : { t: "rp", at });
                this.i++;
            } else if (c === "-" && this.i + 1 < this.s.length && /[^\s\d-]/.test(this.s[this.i + 1]!)) {
                this.tokens.push({ t: "not", at, word: "-" });
                this.i++;
            } else if (c === '"') {
                this.tokens.push({ t: "term", at, node: this.textTerm(null, this.quoted(), at, true) });
            } else {
                this.word(at);
            }
            const last = this.tokens.at(-1);
            if (last?.t === "term") last.end = this.i;
        }
        return this.tokens;
    }

    /** Skips whitespace; false at the end. */
    private skipSpace(): boolean {
        while (this.i < this.s.length && /\s/.test(this.s[this.i]!)) this.i++;
        return this.i < this.s.length;
    }

    /** A quoted value; \" stands for a quote and \\ for a backslash. */
    private quoted(): string {
        const start = this.i;
        let out = "";
        for (let j = start + 1; j < this.s.length; j++) {
            const c = this.s[j]!;
            if (c === "\\" && (this.s[j + 1] === '"' || this.s[j + 1] === "\\")) {
                out += this.s[++j];
            } else if (c === '"') {
                this.i = j + 1;
                return out;
            } else out += c;
        }
        throw new QueryError("Anführungszeichen nicht geschlossen", start);
    }

    private bare(): string {
        const start = this.i;
        while (this.i < this.s.length && !/[\s()"]/.test(this.s[this.i]!)) this.i++;
        return this.s.slice(start, this.i);
    }

    /** The value after a field or comparison sign: right behind it, after spaces, or quoted. */
    private value(rest: string, label: string, at: number): string {
        if (rest) return rest;
        if (this.skipSpace()) {
            const c = this.s[this.i]!;
            if (c === '"') return this.quoted();
            if (c !== "(" && c !== ")") {
                const w = this.bare();
                if (!OPERATORS[w]) return w;
                this.i -= w.length;
            }
        }
        throw new QueryError(`Nach „${label}“ fehlt ein Wert`, at);
    }

    private dateNode(op: Cmp | ":", value: string, at: number): TxQueryNode {
        const spec = parseDateSpec(value, this.today);
        if (!spec) throw new QueryError(`„${value}“ ist kein gültiges Datum (z. B. 2026, 3.2026, 1.3.2026, -30t oder vormonat)`, at);
        if (spec.relative && this.rule) throw new QueryError("Relative Datumsangaben gehen in Regeln nicht, weil sich ihre Bedeutung täglich ändert", at);
        return { k: "date", op, from: spec.from, to: spec.to };
    }

    /**
     * `{name}` as a whole value: a value the rule extracted, in counter mode; null for any other text.
     * Quoted text is never one.
     */
    private part(value: string, at: number): string | null {
        if (!this.counter) return null;
        const m = /^\{([^{}]*)\}$/.exec(value);
        if (!m) return null;
        const name = m[1]!.trim();
        if (name.includes(":")) throw new QueryError(`Schreibweisen wie „{${name}}“ gehen in der Suche nicht, sie unterscheidet Groß- und Kleinschreibung nicht. Schreibe {${name.split(":")[0]!.trim()}}.`, at);
        if (!PART_NAME.test(name)) throw new QueryError(`„{${name}}“ ist kein gültiger Name eines Ausschnitts`, at);
        return name;
    }

    private textTerm(field: TextField | null, value: string, at: number, quoted: boolean): TxQueryNode {
        const name = quoted ? null : this.part(value, at);
        return name ? { k: "part", field, name } : textNode(field, value);
    }

    private distanceNode(op: Cmp | ":", value: string, at: number): TxQueryNode {
        if (/^\{.*\}$/.test(value)) throw new QueryError("Ausschnitte gehen bei betrag, datum und abstand nicht", at);
        const m = /^([+\-−–]?)(\d{1,4})$/.exec(value.trim());
        const days = m ? (m[1] && m[1] !== "+" ? -1 : 1) * Number(m[2]) : NaN;
        if (!m || Math.abs(days) > MAX_DISTANCE) throw new QueryError(`„${value}“ ist kein gültiger Abstand in Tagen (z. B. abstand:3 oder abstand>=-2)`, at);
        if (op === ":") {
            if (days < 0) throw new QueryError("abstand:… zählt in beide Richtungen und braucht eine Zahl ohne Vorzeichen; für eine Richtung: abstand>=-2 oder abstand<=5", at);
            return { k: "distance", op: "~", days };
        }
        return { k: "distance", op, days };
    }

    private word(at: number): void {
        const w = this.bare();
        // A quote right behind the word belongs to it: gegenseite:"rewe markt", >"50"
        const glued = this.s[this.i] === '"' && /(:|[<>=])$/.test(w);
        if (OPERATORS[w] && !glued) {
            this.tokens.push({ t: OPERATORS[w], at, word: w });
            return;
        }
        const cmp = CMP_PREFIX.exec(w);
        if (cmp) {
            const op = cmp[1] as Cmp;
            const value = this.value(glued ? "" : w.slice(op.length), op, at);
            this.tokens.push({ t: "term", at, node: amountNode(op, value, at) });
            return;
        }
        const f = /^([a-zA-ZäöüÄÖÜ]+)(:|>=|<=|>|<|=)(.*)$/.exec(w);
        if (f && DISTANCE_NAMES.has(f[1]!.toLowerCase())) {
            const name = f[1]!.toLowerCase();
            if (!this.counter) throw new QueryError(`${name} ${COUNTER_ONLY}`, at);
            let op = f[2] as Cmp | ":";
            let rest = glued ? "" : f[3]!;
            const inner = op === ":" ? CMP_PREFIX.exec(rest) : null;
            if (inner) {
                op = inner[1] as Cmp;
                rest = rest.slice(op.length);
            }
            this.tokens.push({ t: "term", at, node: this.distanceNode(op, this.value(rest, `${name}${op}`, at), at) });
            return;
        }
        // Any other value is a word as before: purposes do say "Referenz:4711"
        if (f && !glued && f[2] === ":" && REFERENCE_NAMES.has(f[1]!.toLowerCase()) && OPPOSITE_VALUES.has(foldText(f[3]!))) {
            if (!this.counter) throw new QueryError(`${w} ${COUNTER_ONLY}`, at);
            this.tokens.push({ t: "term", at, node: { k: "sameReference" } });
            return;
        }
        const field = f ? txQueryField(f[1]!) : undefined;
        if (!f || !field) {
            this.tokens.push({ t: "term", at, node: this.textTerm(null, w, at, false) });
            return;
        }
        const name = f[1]!.toLowerCase();
        if (field === "category" && this.rule) throw new QueryError("kategorie: geht in Regeln nicht, weil Regeln gespeicherte Kategorien nicht sehen", at);
        if (field === "flag" && this.rule) throw new QueryError("ist: geht in Regeln nicht, weil Regeln nur die Werte der Bank sehen", at);
        if (field === "flag" && this.noFlags) throw new QueryError(this.noFlags, at);
        if (field === "origin" && this.rule) throw new QueryError("herkunft: geht in Regeln nicht, weil Regeln nur die Werte der Bank sehen", at);
        if (field === "origin" && this.noFlags) throw new QueryError(this.noFlags.replace("ist:", "herkunft:"), at);
        if (field === "rule" && this.rule) throw new QueryError("regel: geht in Regeln nicht, weil Regeln nur die Werte der Bank sehen", at);
        if (field === "rule" && this.noFlags) throw new QueryError(this.noFlags.replace("ist:", "regel:"), at);
        let op = f[2] as Cmp | ":";
        let rest = glued ? "" : f[3]!;
        // betrag:>50 is the same as betrag>50
        if (op === ":" && (field === "amount" || field === "date")) {
            const inner = CMP_PREFIX.exec(rest);
            if (inner) {
                op = inner[1] as Cmp;
                rest = rest.slice(op.length);
            }
        }
        // kategorie=Haushalt: only the category itself, without its subcategories
        if (op === "=" && field === "category") {
            const value = this.value(rest, `${name}${op}`, at);
            if (value.trim() === "-" || foldText(value).trim() === "ohne kategorie") this.tokens.push({ t: "term", at, node: { k: "nocat" } });
            else this.tokens.push({ t: "term", at, node: textNode("ownCategory", value) });
            return;
        }
        // regel=Name: the whole name, every character as it is
        if (field === "rule") {
            if (op !== "=" && op !== ":") throw new QueryError(`Vergleiche gehen nur bei betrag und datum, nicht bei ${name}; nur die Regel mit genau diesem Namen: ${name}=…`, at);
            const pattern = foldText(this.value(rest, `${name}${op}`, at)).trim();
            this.tokens.push({ t: "term", at, node: { k: "rule", test: op === "=" ? (s) => s === pattern : matcher(pattern) } });
            return;
        }
        if (op !== ":" && field === "category") throw new QueryError(`Vergleiche gehen nur bei betrag und datum, nicht bei ${name}; nur die Kategorie ohne Unterkategorien: ${name}=…`, at);
        if (op !== ":" && field !== "amount" && field !== "date") throw new QueryError(`Vergleiche gehen nur bei betrag und datum, nicht bei ${name}`, at);
        const before = this.i;
        const value = this.value(rest, `${name}${op}`, at);
        // Whether the value was in quotes: then it is text as it is, never a value of the rule
        const quoted = glued || (!rest && this.s[this.skipFrom(before)] === '"');
        if (field === "amount" && op === ":" && OPPOSITE_VALUES.has(foldText(value).trim())) {
            if (!this.counter) throw new QueryError(`${name}:${value} ${COUNTER_ONLY}`, at);
            this.tokens.push({ t: "term", at, node: { k: "opposite" } });
            return;
        }
        if (field === "iban" && !quoted && OPPOSITE_VALUES.has(foldText(value).trim())) {
            if (!this.counter) throw new QueryError(`${name}:${value} ${COUNTER_ONLY}`, at);
            this.tokens.push({ t: "term", at, node: { k: "ibanOpposite" } });
            return;
        }
        if ((field === "amount" || field === "date") && !quoted && /^\{.*\}$/.test(value.trim()) && this.counter) throw new QueryError("Ausschnitte gehen bei betrag, datum und abstand nicht", at);
        if (field === "account" && this.counter && !quoted && ACCOUNT_VALUES.has(foldText(value).trim())) {
            this.tokens.push({ t: "term", at, node: { k: "sameAccount", same: ACCOUNT_VALUES.get(foldText(value).trim())! } });
            return;
        }
        if (field === "flag") {
            const flag = FLAG_VALUES.get(foldText(value).trim());
            if (!flag) throw new QueryError(`„${value}“ gibt es bei ist: nicht – möglich sind ${FLAG_LIST}`, at);
            this.tokens.push({ t: "term", at, node: { k: flag } });
        } else if (field === "origin") {
            const source = ORIGIN_VALUES.get(foldText(value).trim());
            if (!source) throw new QueryError(`„${value}“ gibt es bei herkunft: nicht – möglich sind ${ORIGIN_LIST}`, at);
            this.tokens.push({ t: "term", at, node: { k: "origin", source } });
        } else if (field === "date") this.tokens.push({ t: "term", at, node: this.dateNode(op, value, at) });
        else if (field === "amount" && op !== ":") this.tokens.push({ t: "term", at, node: amountNode(op, value, at) });
        else if (field === "category" && (value.trim() === "-" || foldText(value).trim() === "ohne kategorie")) this.tokens.push({ t: "term", at, node: { k: "nocat" } });
        else this.tokens.push({ t: "term", at, node: this.textTerm(field, value, at, quoted) });
    }

    /** The first position at or after `i` that is not whitespace. */
    private skipFrom(i: number): number {
        while (i < this.s.length && /\s/.test(this.s[i]!)) i++;
        return i;
    }
}

class Parser {
    private i = 0;
    private depth = 0;
    terms = 0;
    hasDate = false;

    constructor(
        private readonly tokens: Token[],
        private readonly end: number,
    ) {}

    run(): TxQueryNode | null {
        if (!this.tokens.length) return null;
        const node = this.or();
        const t = this.tokens[this.i];
        if (t) {
            if (t.t === "rp") throw new QueryError("Öffnende Klammer fehlt", t.at);
            throw new QueryError("Unerwartetes Zeichen", t.at);
        }
        return node;
    }

    private peek(): Token | undefined {
        return this.tokens[this.i];
    }

    private or(): TxQueryNode {
        const items = [this.and()];
        while (this.peek()?.t === "or") {
            this.i++;
            items.push(this.and());
        }
        return items.length === 1 ? items[0]! : { k: "or", items };
    }

    private and(): TxQueryNode {
        const items = [this.unary()];
        for (;;) {
            const t = this.peek();
            if (!t || t.t === "or" || t.t === "rp") break;
            if (t.t === "and") this.i++;
            items.push(this.unary());
        }
        return items.length === 1 ? items[0]! : { k: "and", items };
    }

    private unary(): TxQueryNode {
        const t = this.peek();
        if (t?.t === "not") {
            this.i++;
            return { k: "not", item: this.unary() };
        }
        return this.primary();
    }

    private primary(): TxQueryNode {
        const t = this.peek();
        const prev = this.tokens[this.i - 1];
        const after = prev && (prev.t === "and" || prev.t === "or" || prev.t === "not") ? prev : undefined;
        if (!t) {
            if (after) throw new QueryError(`Nach „${after.word}“ fehlt ein Suchbegriff`, after.at);
            throw new QueryError("Suchbegriff fehlt", this.end);
        }
        if (t.t === "term") {
            this.i++;
            if (++this.terms > TXQUERY_MAX_TERMS) throw new QueryError(`Zu viele Suchbegriffe (höchstens ${TXQUERY_MAX_TERMS})`, t.at);
            if (t.node.k === "date") this.hasDate = true;
            return t.node;
        }
        if (t.t === "lp") {
            this.i++;
            if (++this.depth > TXQUERY_MAX_DEPTH) throw new QueryError(`Zu viele verschachtelte Klammern (höchstens ${TXQUERY_MAX_DEPTH})`, t.at);
            if (this.peek()?.t === "rp") throw new QueryError("Leere Klammer", t.at);
            const node = this.or();
            if (this.peek()?.t !== "rp") throw new QueryError("Schließende Klammer fehlt", t.at);
            this.i++;
            this.depth--;
            return node;
        }
        if (t.t === "rp") {
            if (after) throw new QueryError(`Nach „${after.word}“ fehlt ein Suchbegriff`, after.at);
            throw new QueryError("Öffnende Klammer fehlt", t.at);
        }
        // An operator where a term belongs: at the start or twice in a row
        if (after) throw new QueryError(`Nach „${after.word}“ fehlt ein Suchbegriff`, after.at);
        throw new QueryError(`Vor „${t.word}“ fehlt ein Suchbegriff`, t.at);
    }
}

/** Parses a search text; an empty search matches everything (`query: null`), an empty rule is an error. */
export function parseTxQuery(input: string, options: TxQueryOptions = {}): TxQueryResult {
    const counter = options.mode === "counter";
    const rule = options.mode === "rule" || counter;
    const what = counter ? "Die Suche der Gegenseite" : rule ? "Die Regel" : "Die Suche";
    if (input.length > TXQUERY_MAX_LENGTH) return { ok: false, error: `${what} ist zu lang (höchstens ${TXQUERY_MAX_LENGTH} Zeichen)`, at: TXQUERY_MAX_LENGTH };
    try {
        const tokens = new Lexer(input, options.today ?? todayIso(), rule, counter, options.noFlags).run();
        const parser = new Parser(tokens, input.length);
        const query = parser.run();
        if (!query && rule) return { ok: false, error: `${what} braucht mindestens einen Suchbegriff`, at: 0 };
        return { ok: true, query, hasDate: parser.hasDate };
    } catch (e) {
        if (e instanceof QueryError) return { ok: false, error: e.message, at: e.at };
        throw e;
    }
}

/** A term of a search with its place in the text, for replacing it. */
export interface TxQueryTerm {
    from: number;
    to: number;
    node: TxQueryNode;
}

/** The terms of a search in the order of the text; none for a text that is no valid search. */
export function txQueryTerms(input: string, options: TxQueryOptions = {}): TxQueryTerm[] {
    if (!parseTxQuery(input, options).ok) return [];
    const counter = options.mode === "counter";
    return new Lexer(input, options.today ?? todayIso(), options.mode === "rule" || counter, counter, options.noFlags).run().flatMap((t) => (t.t === "term" ? [{ from: t.at, to: t.end!, node: t.node }] : []));
}

/** Whether the search has a term of one of these kinds. */
export function txQueryHas(node: TxQueryNode | null, kinds: readonly TxQueryNode["k"][]): boolean {
    const walk = (n: TxQueryNode): boolean => kinds.includes(n.k) || (n.k === "and" || n.k === "or" ? n.items.some(walk) : n.k === "not" ? walk(n.item) : false);
    return node !== null && walk(node);
}

/**
 * The days from the booking a rule hit within which a search for the other side can find anything,
 * read from its distances: null where a side is open. Only narrows down what to look at.
 */
export function txQueryDays(node: TxQueryNode | null): { from: number | null; to: number | null } {
    let from = -Infinity;
    let to = Infinity;
    for (const n of node?.k === "and" ? node.items : node ? [node] : []) {
        if (n.k !== "distance") continue;
        if (n.op === "~" || n.op === ">=" || n.op === ">" || n.op === "=") from = Math.max(from, n.op === "~" ? -n.days : n.days);
        if (n.op === "~" || n.op === "<=" || n.op === "<" || n.op === "=") to = Math.min(to, n.days);
    }
    return { from: from === -Infinity ? null : from, to: to === Infinity ? null : to };
}

/** The names of the values a search for the other side reads ({name}), each once. */
export function txQueryParts(node: TxQueryNode | null): string[] {
    const out = new Set<string>();
    const walk = (n: TxQueryNode): void => {
        if (n.k === "and" || n.k === "or") n.items.forEach(walk);
        else if (n.k === "not") walk(n.item);
        else if (n.k === "part") out.add(n.name);
    };
    if (node) walk(node);
    return [...out];
}
