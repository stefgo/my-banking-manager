// The choice on the page "Umsätze verknüpfen": which pairs of a checked preview get linked. Only what
// differs from the preview's own choice is kept and sent. A booking is never in two chosen pairs.

import type { CounterLinkPair } from "@mbm/shared";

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
