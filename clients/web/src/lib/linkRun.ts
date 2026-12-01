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

/** "Alle angezeigten" reaches the sure pairs only: which of several fits is for the user to say. */
export function shownState(shown: readonly CounterLinkPair[], choice: LinkChoice): { all: boolean; some: boolean; chosen: number; selectable: boolean } {
    const sure = shown.filter((p) => p.sure);
    const on = sure.filter((p) => isChosen(p, choice)).length;
    const all = sure.length > 0 && on === sure.length;
    return { all, some: on > 0 && !all, chosen: shown.filter((p) => isChosen(p, choice)).length, selectable: sure.length > 0 };
}

export function toggleShown(shown: readonly CounterLinkPair[], choice: LinkChoice): LinkChoice {
    const on = !shownState(shown, choice).all;
    return shown.filter((p) => p.sure).reduce((c, p) => set(p, on, c), choice);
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
