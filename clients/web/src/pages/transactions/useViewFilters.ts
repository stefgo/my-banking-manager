// The filters of the transaction list. They live in the URL; this browser keeps the ones changed in
// the filter bar per view (`txFilters`), or for every view while they are pinned (`txPin`).

import { useEffect, useEffectEvent, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { readLocalSetting, useLocalSetting, writeLocalSetting } from "../../lib/localSettings";
import { cleanFilter, filterOf, filterPatch, isFreeView, parseTxSearch, pinnedFilter, sameFilter, viewKeyOf, viewKind, withFilter, withPin, type TxSearch, type TxViewKey } from "../../lib/search";
import { ui } from "../../lib/ui";
import { useAllNodes } from "../../lib/usePruneViews";

export function useViewFilters(search: TxSearch, viewKey: TxViewKey) {
    const navigate = useNavigate();
    // Pinned, search and filters hold in every view (see `pinnedFilter`)
    const pin = useLocalSetting("txPin");

    // Only a change in the filter bar is kept, never the filters an entry (rule, overview, link)
    // brings along. Pinned, the change goes to the pin and no view keeps it.
    const setFilters = (change: Partial<TxSearch>) => {
        // The free list stays one with an account filter, instead of turning into the view of that account
        const patch: Partial<TxSearch> = isFreeView(search) ? { ...change, ctx: "all" } : change;
        const next = parseTxSearch({ ...search, ...patch } as Record<string, unknown>);
        if (pin) {
            writeLocalSetting("txPin", withPin(pin, next));
        } else {
            const kept = readLocalSetting("txFilters");
            const merged = withFilter(kept, viewKeyOf(next), filterOf(next));
            if (merged !== kept) writeLocalSetting("txFilters", merged);
        }
        void navigate({ to: "/transactions", search: (s) => ({ ...s, ...patch }) });
    };

    // Coming to a view without filters in the URL (bookmark, back, palette) brings back the ones
    // this browser kept for it; the ways into the list bring them along already. Pinned, every view
    // shows the pinned filters, whatever the URL brings.
    const keptView = useRef<string | null>(null);
    const restore = useEffectEvent((key: TxViewKey) => {
        if (key === keptView.current) return;
        keptView.current = key;
        const kind = viewKind(search);
        if (pin) {
            const f = pinnedFilter(pin, kind);
            if (!sameFilter(filterOf(search), f)) void navigate({ to: "/transactions", search: (s) => ({ ...s, ...filterPatch(f, kind) }), replace: true });
            return;
        }
        const stored = readLocalSetting("txFilters")[key];
        if (!filterOf(search) && stored) void navigate({ to: "/transactions", search: (s) => ({ ...s, ...filterPatch(stored, kind) }), replace: true });
    });
    useEffect(() => restore(viewKey), [viewKey]);

    // A filter in the URL (bookmark, back, deleted meanwhile) loses accounts and categories that are gone
    const known = useAllNodes();
    const filter = filterOf(search);
    const clean = known && filter ? cleanFilter(filter, known) : null;
    const gone = !!clean && !!filter && (clean.cat !== filter.cat || clean.scope !== filter.scope);
    const dropGone = useEffectEvent(() => {
        if (!clean) return;
        void navigate({ to: "/transactions", search: (s) => ({ ...s, ...filterPatch(clean, viewKind(search)) }), replace: true });
    });
    useEffect(() => {
        if (gone) dropGone();
    }, [gone]);

    // Pinning takes what the view shows into every view. Loosening it, the view keeps it as its
    // own; the other views show their own search and filters again, as before.
    const togglePin = (q: string) => {
        if (pin) {
            const kept = readLocalSetting("txFilters");
            const merged = withFilter(kept, viewKey, filterOf(search));
            if (merged !== kept) writeLocalSetting("txFilters", merged);
            ui.setSearch(viewKey, q);
            writeLocalSetting("txPin", null);
            ui.setPinnedSearch("");
        } else {
            ui.setPinnedSearch(q);
            writeLocalSetting("txPin", filterOf(search) ?? {});
        }
    };

    return { pinned: pin !== null, setFilters, togglePin };
}
