// The choice on the page "Umsätze verknüpfen": which pairs of a checked preview get linked. Only what
// differs from the preview's own choice is kept and sent. A booking is never in two chosen pairs.

import { cleanIban, toTxQueryTarget, type Account, type AccountGroup, type CounterLinkPair, type CounterLinkSide, type TxQueryTarget } from "@mbm/shared";
import { accountPathOf, categoryNames } from "./querytarget";
import type { CategoryIndex } from "./tree";

export type LinkFilter = "all" | "sure" | "open" | "extended";
export type LinkChoice = ReadonlyMap<string, boolean>;

export const isChosen = (pair: CounterLinkPair, choice: LinkChoice): boolean => choice.get(pair.key) ?? pair.sure;

/** Found by the extended search: only amount and days fit. */
export const isExtended = (pair: CounterLinkPair): boolean => pair.feature === "amount";

const KIND: Record<LinkFilter, (pair: CounterLinkPair) => boolean> = {
    all: () => true,
    sure: (p) => p.sure,
    open: (p) => !p.sure && !isExtended(p),
    extended: isExtended,
};

export const matchesFilter = (pair: CounterLinkPair, filter: LinkFilter): boolean => KIND[filter](pair);

const set = (pair: CounterLinkPair, on: boolean, choice: LinkChoice): LinkChoice => {
    const next = new Map(choice);
    if (on === pair.sure) next.delete(pair.key);
    else next.set(pair.key, on);
    return next;
};

const overlaps = (a: CounterLinkPair, b: CounterLinkPair): boolean =>
    a.key !== b.key && (a.out.transactionId === b.out.transactionId || a.in.transactionId === b.in.transactionId);

/** Chooses or clears a pair; chosen ones that share a booking with it are cleared and named in `dropped`. */
export function choosePair(pairs: readonly CounterLinkPair[], pair: CounterLinkPair, on: boolean, choice: LinkChoice): { choice: LinkChoice; dropped: CounterLinkPair[] } {
    const dropped = on ? pairs.filter((p) => overlaps(p, pair) && isChosen(p, choice)) : [];
    let next = set(pair, on, choice);
    for (const p of dropped) next = set(p, false, next);
    return { choice: next, dropped };
}

/**
 * "Alle angezeigten" reaches every shown pair that shares no booking with another shown one: sure pairs, and
 * ambiguous ones the search has narrowed down to a single fit. Which of several fits is for the user to say.
 * Pairs of the extended search only with `extended` (the filter "Erweitert"): elsewhere they are chosen one by one.
 */
function selectableOf(shown: readonly CounterLinkPair[], extended: boolean): { considered: CounterLinkPair[]; reach: CounterLinkPair[] } {
    const considered = extended ? [...shown] : shown.filter((p) => !isExtended(p));
    return { considered, reach: considered.filter((p) => p.sure || !shown.some((x) => overlaps(x, p))) };
}

export function shownState(shown: readonly CounterLinkPair[], choice: LinkChoice, extended = false): { all: boolean; some: boolean; chosen: number; selectable: boolean; blocked: number } {
    const { considered, reach } = selectableOf(shown, extended);
    const on = reach.filter((p) => isChosen(p, choice)).length;
    const all = reach.length > 0 && on === reach.length;
    return { all, some: on > 0 && !all, chosen: shown.filter((p) => isChosen(p, choice)).length, selectable: reach.length > 0, blocked: considered.length - reach.length };
}

/** Chooses or clears all selectable shown pairs; chosen ones elsewhere that share a booking are cleared and named. */
export function toggleShown(pairs: readonly CounterLinkPair[], shown: readonly CounterLinkPair[], choice: LinkChoice, extended = false): { choice: LinkChoice; dropped: CounterLinkPair[] } {
    const on = !shownState(shown, choice, extended).all;
    const { reach } = selectableOf(shown, extended);
    const dropped = on ? pairs.filter((p) => !reach.includes(p) && isChosen(p, choice) && reach.some((x) => overlaps(x, p))) : [];
    let next = reach.reduce((c, p) => set(p, on, c), choice);
    for (const p of dropped) next = set(p, false, next);
    return { choice: next, dropped };
}

export function linkCounts(pairs: readonly CounterLinkPair[]): Record<LinkFilter, number> {
    const extended = pairs.filter(isExtended).length;
    const sure = pairs.filter((p) => p.sure).length;
    return { all: pairs.length, sure, open: pairs.length - sure - extended, extended };
}

export const chosenCount = (pairs: readonly CounterLinkPair[], choice: LinkChoice): number => pairs.filter((p) => isChosen(p, choice)).length;

// ---------- Rivals of ambiguous pairs ----------

/** Days from `a` to `b`; negative when `b` is earlier. */
export const daysBetween = (a: string, b: string): number => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/** Days from the debit to the credit of a pair, by the bank's day; negative when the credit is earlier. */
export const pairGap = (pair: CounterLinkPair): number => daysBetween(pair.out.bankDate, pair.in.bankDate);

/**
 * Another pair that shares a booking with one: which side they share, the booking that differs and how
 * far it lies from the shared one (bank's day). `shared: "in"` means it takes another debit instead of this one.
 */
export interface LinkRival {
    pair: CounterLinkPair;
    shared: "out" | "in";
    other: CounterLinkSide;
    days: number;
}

/** For every pair with rivals, the pairs it shares a booking with, nearest to the shared booking first; built once per preview. */
export function rivalsByKey(pairs: readonly CounterLinkPair[]): Map<string, LinkRival[]> {
    const byOut = new Map<number, CounterLinkPair[]>();
    const byIn = new Map<number, CounterLinkPair[]>();
    for (const p of pairs) {
        byOut.set(p.out.transactionId, [...(byOut.get(p.out.transactionId) ?? []), p]);
        byIn.set(p.in.transactionId, [...(byIn.get(p.in.transactionId) ?? []), p]);
    }
    const rivals = new Map<string, LinkRival[]>();
    for (const p of pairs) {
        const list: LinkRival[] = [
            ...byOut.get(p.out.transactionId)!.filter((x) => x.key !== p.key).map((x) => ({ pair: x, shared: "out" as const, other: x.in, days: daysBetween(p.out.bankDate, x.in.bankDate) })),
            ...byIn.get(p.in.transactionId)!.filter((x) => x.key !== p.key).map((x) => ({ pair: x, shared: "in" as const, other: x.out, days: daysBetween(p.in.bankDate, x.out.bankDate) })),
        ];
        if (list.length) rivals.set(p.key, list.sort((a, b) => Math.abs(a.days) - Math.abs(b.days) || a.days - b.days));
    }
    return rivals;
}

/** How far one booking lies from the other, as the details say it. */
export function gapText(days: number): string {
    if (days === 0) return "am selben Tag";
    const n = Math.abs(days);
    return `${n} ${n === 1 ? "Tag" : "Tage"} ${days > 0 ? "danach" : "davor"}`;
}

/** The other pairs, by the column of the booking they would take instead: other debits to the same credit, other credits to the same debit. */
export function alternativesOf(rivals: readonly LinkRival[]): { out: LinkRival[]; in: LinkRival[] } {
    return { out: rivals.filter((r) => r.shared === "in"), in: rivals.filter((r) => r.shared === "out") };
}

// ---------- Details ----------

/** What the details need to know about the accounts. */
export interface AccountLookup {
    name: (id: number) => string;
    accounts: readonly Pick<Account, "id" | "iban">[];
}

/** The own account whose IBAN the side names as its counterparty; null without one. */
export function namedAccount(side: CounterLinkSide, accounts: AccountLookup["accounts"]): number | null {
    const iban = side.iban ? cleanIban(side.iban) : "";
    if (!iban) return null;
    return accounts.find((a) => a.id !== side.accountId && a.iban && cleanIban(a.iban) === iban)?.id ?? null;
}

const roleNom = (s: CounterLinkSide) => (s.amount < 0 ? "die Abbuchung" : "die Gutschrift");
const roleDat = (s: CounterLinkSide) => (s.amount < 0 ? "der Abbuchung" : "der Gutschrift");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const days = (n: number) => `${n} ${n === 1 ? "Tag" : "Tage"}`;

/** When the credit comes, said from the debit: "am selben Tag", "1 Tag später", "2 Tage früher". */
function creditComes(gap: number): string {
    if (gap === 0) return "am selben Tag";
    return `${days(Math.abs(gap))} ${gap > 0 ? "später" : "früher"}`;
}

/** Who names whose IBAN, as part of a sentence; "" when neither does. */
function ibanClause(pair: CounterLinkPair, lookup: AccountLookup): string {
    const outNames = namedAccount(pair.out, lookup.accounts) === pair.in.accountId;
    const inNames = namedAccount(pair.in, lookup.accounts) === pair.out.accountId;
    if (outNames && inNames) return "beide nennen die IBAN des anderen Kontos";
    if (outNames) return `die Abbuchung nennt die IBAN von ${lookup.name(pair.in.accountId)}`;
    if (inNames) return `die Gutschrift nennt die IBAN von ${lookup.name(pair.out.accountId)}`;
    return "";
}

/** How far an alternative lies from the booking it shares: "3 Tage vor der Gutschrift", "am selben Tag wie die Abbuchung". */
export function gapToShared(r: LinkRival): string {
    const shared = r.shared === "out" ? r.pair.out : r.pair.in;
    const n = Math.abs(r.days);
    return n === 0 ? `am selben Tag wie ${roleNom(shared)}` : `${days(n)} ${r.days < 0 ? "vor" : "nach"} ${roleDat(shared)}`;
}

/** The days between the two of a pair, for comparing it with an alternative: "1 Tag", "am selben Tag". */
export function thisPairGap(pair: CounterLinkPair): string {
    const n = Math.abs(pairGap(pair));
    return n === 0 ? "am selben Tag" : days(n);
}

/** Why the two are suggested, in one or two sentences from what they carry. */
export function reasonOf(pair: CounterLinkPair, lookup: AccountLookup): string {
    const gap = pairGap(pair);
    const iban = ibanClause(pair, lookup);
    switch (pair.feature) {
        case "reference":
            return `Beide tragen dieselbe Referenz${iban ? `, ${iban}` : ""}. Die Gutschrift kommt ${creditComes(gap)}.`;
        case "iban":
            // "Die Gutschrift nennt … und kommt …" rather than naming the credit twice
            return iban.startsWith("die Gutschrift")
                ? `${cap(iban)} und kommt ${creditComes(gap)}.`
                : `${cap(iban || "einer nennt die IBAN des anderen Kontos")}, die Gutschrift kommt ${creditComes(gap)}.`;
        case "paypal": {
            const [p, o] = pair.paypal?.side === "in" ? [pair.in, pair.out] : [pair.out, pair.in];
            const after = Math.abs(gap);
            const when = after === 0 ? `am selben Tag wie ${roleNom(p)}` : `${days(after)} nach ${roleDat(p)}`;
            const shop = pair.paypal?.merchant ? ` Sie nennt auch den Händler „${pair.paypal.merchant}“.` : "";
            return `${cap(roleNom(o))} auf ${lookup.name(o.accountId)} nennt PayPal und kommt ${when} auf ${lookup.name(p.accountId)}.${shop}`;
        }
        case "amount": {
            const n = Math.abs(gap);
            const apart = n === 0 ? "am selben Tag" : `${days(n)} auseinander`;
            return `Nur Betrag und Abstand passen (${apart}). Kein weiteres Merkmal: Prüfe Gegenseite und Zweck selbst.`;
        }
    }
}

/** The choice as the server takes it: only pairs that differ from the preview's. */
export const deviationsOf = (pairs: readonly CounterLinkPair[], choice: LinkChoice): { key: string; selected: boolean }[] =>
    pairs.flatMap((p) => (isChosen(p, choice) === p.sure ? [] : [{ key: p.key, selected: !p.sure }]));

/** After a new check the choice stays for every pair that is still there, unless it overlaps with another one now. */
export function carryChoice(after: readonly CounterLinkPair[], choice: LinkChoice): LinkChoice {
    let next: LinkChoice = new Map();
    for (const p of after) if (choice.get(p.key) === false) next = set(p, false, next);
    for (const p of after) {
        if (choice.get(p.key) !== true || after.some((x) => overlaps(x, p) && isChosen(x, next))) continue;
        next = set(p, true, next);
    }
    return next;
}

// ---------- Search ----------

/** What the search needs to know beyond the pairs: categories, accounts and their groups. */
export interface PairTargetContext {
    index: CategoryIndex;
    accounts: readonly Account[];
    groups: readonly AccountGroup[];
}

/** One side of a pair as the search sees it (`shared/src/txquery.ts`), with the texts the list shows. */
export function sideTarget(side: CounterLinkSide, ctx: PairTargetContext): TxQueryTarget {
    const account = accountPathOf(side.accountId, ctx.accounts, ctx.groups);
    const category = side.categoryId === null ? undefined : ctx.index.byId.get(side.categoryId);
    return toTxQueryTarget({
        counterparty: side.counterparty,
        remittance: side.remittance,
        bookingText: side.bookingText,
        iban: side.iban,
        amount: side.amount,
        category: category?.name ?? "",
        categoryPath: categoryNames(ctx.index, category ? category.id : null),
        uncategorized: !category,
        accountPath: account.path,
        accountIban: account.iban,
        bookingDate: side.bookingDate,
    });
}

/** Both sides of each pair, by its key; built once per preview, not on every key. */
export const pairTargets = (pairs: readonly CounterLinkPair[], ctx: PairTargetContext): Map<string, TxQueryTarget[]> =>
    new Map(pairs.map((p) => [p.key, [sideTarget(p.out, ctx), sideTarget(p.in, ctx)]]));
