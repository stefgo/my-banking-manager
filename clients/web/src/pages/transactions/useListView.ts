// What the transaction list holds on to while a new list loads or the view changes.

import { useCallback, useEffect, useState } from "react";
import type { TransactionList } from "@mbm/shared";
import type { ChartPeriod } from "../../components/BalanceChart";
import type { TxFigure } from "../../lib/txFigure";
import { listHolds } from "../../lib/txJump";
import { getUi, ui } from "../../lib/ui";

/**
 * While a new search loads, the list shows the old one, and the head with it; not across views
 * (`view`: the account or category the head names).
 */
export function useHeldFigure(figure: TxFigure, view: string, loading: boolean): TxFigure {
    const [held, setHeld] = useState({ view, figure });
    if (!loading && (held.figure !== figure || held.view !== view)) setHeld({ view, figure });
    if (!loading) return figure;
    return held.view === view ? held.figure : { kind: "none" };
}

/**
 * Details are shown only for a booking of the list: once a loaded list lacks it (new view, filter
 * or search, or the booking left it by a change), they close. Jumps to another booking bring it
 * into the list (see `useShowTx`), which knows the bookings shown for that.
 */
export function useListedTx(list: { data?: TransactionList; isPlaceholderData: boolean }): void {
    useEffect(() => {
        if (!list.data || list.isPlaceholderData) {
            ui.setListedTx(null);
            return;
        }
        ui.setListedTx(new Set(list.data.items.map((t) => t.id)));
        if (!listHolds(getUi().drawerTx, list.data.items)) ui.openTx(null);
    }, [list.data, list.isPlaceholderData]);
    useEffect(() => () => ui.setListedTx(null), []);
}

/** A period clicked in the chart scrolls the list to its newest day; a new view (`listView`) does not scroll again. */
export function usePeriodJump(listView: string) {
    const [jump, setJump] = useState<{ to: string; n: number } | null>(null);
    const [jumpView, setJumpView] = useState(listView);
    if (jumpView !== listView) {
        setJumpView(listView);
        setJump(null);
    }
    const jumpToPeriod = useCallback((p: ChartPeriod) => setJump((j) => ({ to: p.to, n: (j?.n ?? 0) + 1 })), []);
    return { jump, jumpToPeriod };
}
