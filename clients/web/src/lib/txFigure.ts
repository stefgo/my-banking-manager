// The figure in the head of the transaction list follows search and filters: the balance, the
// balance at the end of a period, or the sum of the bookings found. A period that ends today ends
// now: like the list it holds the bookings the bank dated later, and its balance is that of the bank.
// Every balance here leaves out pending bookings, as the days of the list do; the head names them apart.

import { addDaysIso, isDateOnly, type TxDateBounds, type TxQueryNode, type TxRange } from "@mbm/shared";
import { isCategoryView, type TxSearch } from "./search";

/** What search and filters pick: a period, and whether they narrow the list in any other way. */
export interface TxSelection {
    /**
     * The first day, when one is known, and the last day with a balance: at most today. `open` when it ends
     * today or later: it runs on to the newest booking, which the bank may date after today.
     */
    period?: { from?: string; end: string; open?: true };
    /** More than a period: a search, a category, a direction or statistics; always in the view of a category. */
    narrowed: boolean;
}

/**
 * `query` is the search in effect with the days it can match (`span`); with dates in it
 * (`dateInSearch`) it replaces the `range` of the filter.
 */
export function txSelection(p: { search: TxSearch; query: TxQueryNode | null; dateInSearch: boolean; span?: TxDateBounds; range: TxRange; today: string }): TxSelection {
    const { search, query, dateInSearch, span, range, today } = p;
    const bounded = dateInSearch && !!(span?.from || span?.to);
    // A date without an end to either side ("NICHT datum:2026") is a search like any other
    const searched = query !== null && !(bounded && isDateOnly(query));
    const period = bounded
        ? { from: span!.from, end: span!.to && span!.to < today ? span!.to : today, ...((!span!.to || span!.to > today) && { open: true as const }) }
        : !dateInSearch && range !== "all"
          ? range === "last"
              ? { end: addDaysIso(`${today.slice(0, 8)}01`, -1) }
              : range === "lastYear"
                ? { end: `${Number(today.slice(0, 4)) - 1}-12-31` }
                : { end: today, open: true as const }
          : undefined;
    return { period, narrowed: searched || search.cat !== "all" || search.dir !== "all" || search.stats !== "all" || isCategoryView(search) };
}

/** `open`: the balance now, at the end of the newest booking, instead of at the end of `date`. */
type BalanceOn = { date: string; cents: number | undefined; open?: true };

export type TxFigure =
    /** Today's balance, also at the end of a period that ends now. */
    | { kind: "balance" }
    /** The balance at the end of a day; without `cents` while it loads or when there is none (closed accounts). */
    | ({ kind: "balanceOn" } & BalanceOn)
    /** The sum of the bookings found, `balance` at the end of the period with it. */
    | { kind: "sum"; cents: number; count: number; balance?: BalanceOn }
    | { kind: "none" };

/** `list` is the loaded list, `points` the daily balances of the period. */
export function txFigure(p: {
    selection: TxSelection;
    list?: { total: number; count: number };
    points?: readonly { date: string; booked: number }[];
    /** A category has no balance, nor has a group without accounts. */
    hasAccounts: boolean;
}): TxFigure {
    const { selection, list, points, hasAccounts } = p;
    const { period, narrowed } = selection;
    // A period that begins after today has no balance yet
    const future = !!period?.from && period.from > period.end;
    const last = points?.at(-1);
    // A series that ends earlier belongs to closed accounts; one that ends now may run past today
    const reached = !!last && (period?.open ? last.date >= period.end : last.date === period?.end);
    const balance: BalanceOn | undefined =
        period && hasAccounts && !future ? { date: period.end, cents: reached ? last.booked : undefined, ...(period.open && { open: true as const }) } : undefined;
    if (narrowed) return list ? { kind: "sum", cents: list.total, count: list.count, balance } : { kind: "none" };
    if (!period || (period.open && !future)) return { kind: "balance" };
    return balance ? { kind: "balanceOn", ...balance } : { kind: "none" };
}

/**
 * Whether the days of the list show their balance: not once search or filters pick bookings, which
 * do not add up to it. A period alone leaves every booking of its days in the list.
 */
export function showsDayBalances(figure: TxFigure): boolean {
    return figure.kind === "balance" || figure.kind === "balanceOn";
}
