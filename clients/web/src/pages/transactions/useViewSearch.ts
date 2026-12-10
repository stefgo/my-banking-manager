// The search text of the transaction list, one per view (or the pinned one for all views): typed
// into the field, stored after a pause, and the last valid one in effect.

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { parseTxQuery } from "@mbm/shared";
import type { TxViewKey } from "../../lib/search";
import { ui, useUi } from "../../lib/ui";

/** Typing waits this long before it becomes a request. */
const TYPING_PAUSE_MS = 220;

export function useViewSearch(viewKey: TxViewKey, pinned: boolean) {
    // The search text lives in memory, never in the URL (see `ui.searches`)
    const searchText = useUi((s) => (pinned ? s.pinnedSearch : (s.searches[viewKey] ?? "")));
    const [q, setQ] = useState(searchText);
    const [seenQ, setSeenQ] = useState({ viewKey, searchText });
    const viewChanged = seenQ.viewKey !== viewKey;
    // Another view, or set from elsewhere (palette, rules): take it into the field
    if (viewChanged || seenQ.searchText !== searchText) {
        setSeenQ({ viewKey, searchText });
        setQ(searchText);
    }

    /** Stores the search text: the pinned one, or that of the view. */
    const storeSearch = (text: string) => (pinned ? ui.setPinnedSearch(text) : ui.setSearch(viewKey, text));
    /** Replaces the search at once, without waiting for the typing pause. */
    const replaceSearch = (text: string) => {
        setQ(text);
        storeSearch(text);
    };

    // Typing waits a moment before it becomes a request. Another view or the pin drops what waits.
    const store = useEffectEvent((text: string) => storeSearch(text));
    useEffect(() => {
        if (q === searchText) return;
        const t = setTimeout(() => store(q), TYPING_PAUSE_MS);
        return () => clearTimeout(t);
    }, [q, searchText, viewKey, pinned]);

    // An invalid search is not sent; the last valid one stays in effect
    const parsed = useMemo(() => parseTxQuery(searchText), [searchText]);
    const [validQ, setValidQ] = useState(parsed.ok ? searchText : "");
    if (parsed.ok && validQ !== searchText) setValidQ(searchText);
    // An invalid search the view came with has no last valid one
    else if (!parsed.ok && viewChanged && validQ !== "") setValidQ("");
    const valid = useMemo(() => parseTxQuery(validQ), [validQ]);

    return {
        /** What the field shows. */
        q,
        setQ,
        /** What is stored for the view, after the typing pause. */
        searchText,
        replaceSearch,
        /** The stored text, read; its error shows at the field. */
        parsed,
        /** The last valid search, the one the list shows. */
        validQ,
        valid,
    };
}
