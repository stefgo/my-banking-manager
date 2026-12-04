import { compactTxSearch, type TxSearch } from "./search";

/** A booking to show; without its account (not loaded yet) the list of all accounts holds it. */
export interface TxTarget {
    id: number;
    accountId?: number;
}

/**
 * Where a booking is shown with its details: undefined when the shown list holds it, so only it is
 * selected; otherwise the URL of its account's whole list, without filters (the search text is
 * emptied by the caller).
 */
export function txJump(target: TxTarget, listed: ReadonlySet<number> | null): Partial<TxSearch> | undefined {
    if (listed?.has(target.id)) return undefined;
    return compactTxSearch({ scope: target.accountId !== undefined ? `account:${target.accountId}` : "all", range: "all" });
}

/** Whether the details of `open` belong to a loaded list: only while the list holds the booking. */
export const listHolds = (open: number | null, items: readonly { id: number }[]): boolean => open === null || items.some((t) => t.id === open);
