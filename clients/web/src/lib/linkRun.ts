// The choice on the page "Umsätze verknüpfen": which pairs of a checked preview get linked. Only what
// differs from the preview's own choice is kept and sent. A booking is never in two chosen pairs.

import { toTxQueryTarget, type Account, type AccountGroup, type CounterLinkPair, type CounterLinkSide, type TxQueryTarget } from "@mbm/shared";
import { accountPathOf, categoryNames } from "./querytarget";
import type { CategoryIndex } from "./tree";

export type LinkFilter = "all" | "sure" | "open";
export type LinkChoice = ReadonlyMap<string, boolean>;

export const isChosen = (pair: CounterLinkPair, choice: LinkChoice): boolean => choice.get(pair.key) ?? pair.sure;

export const matchesFilter = (pair: CounterLinkPair, filter: LinkFilter): boolean => filter === "all" || pair.sure === (filter === "sure");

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
 */
const selectableOf = (shown: readonly CounterLinkPair[]): CounterLinkPair[] => shown.filter((p) => p.sure || !shown.some((x) => overlaps(x, p)));

export function shownState(shown: readonly CounterLinkPair[], choice: LinkChoice): { all: boolean; some: boolean; chosen: number; selectable: boolean; blocked: number } {
    const reach = selectableOf(shown);
    const on = reach.filter((p) => isChosen(p, choice)).length;
    const all = reach.length > 0 && on === reach.length;
    return { all, some: on > 0 && !all, chosen: shown.filter((p) => isChosen(p, choice)).length, selectable: reach.length > 0, blocked: shown.length - reach.length };
}

/** Chooses or clears all selectable shown pairs; chosen ones elsewhere that share a booking are cleared and named. */
export function toggleShown(pairs: readonly CounterLinkPair[], shown: readonly CounterLinkPair[], choice: LinkChoice): { choice: LinkChoice; dropped: CounterLinkPair[] } {
    const on = !shownState(shown, choice).all;
    const reach = selectableOf(shown);
    const dropped = on ? pairs.filter((p) => !reach.includes(p) && isChosen(p, choice) && reach.some((x) => overlaps(x, p))) : [];
    let next = reach.reduce((c, p) => set(p, on, c), choice);
    for (const p of dropped) next = set(p, false, next);
    return { choice: next, dropped };
}

export function linkCounts(pairs: readonly CounterLinkPair[]): Record<LinkFilter, number> {
    const sure = pairs.filter((p) => p.sure).length;
    return { all: pairs.length, sure, open: pairs.length - sure };
}

export const chosenCount = (pairs: readonly CounterLinkPair[], choice: LinkChoice): number => pairs.filter((p) => isChosen(p, choice)).length;

// ---------- Rivals of ambiguous pairs ----------

/** Days from `a` to `b`; negative when `b` is earlier. */
export const daysBetween = (a: string, b: string): number => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/** Another pair that shares a booking with one: which side they share, the booking that differs and how far it lies from the shared one. */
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
            ...byOut.get(p.out.transactionId)!.filter((x) => x.key !== p.key).map((x) => ({ pair: x, shared: "out" as const, other: x.in, days: daysBetween(p.out.bookingDate, x.in.bookingDate) })),
            ...byIn.get(p.in.transactionId)!.filter((x) => x.key !== p.key).map((x) => ({ pair: x, shared: "in" as const, other: x.out, days: daysBetween(p.in.bookingDate, x.out.bookingDate) })),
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
