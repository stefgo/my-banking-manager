// Focus and picked rows of the transaction list: mouse, touch and keyboard.

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Transaction } from "@mbm/shared";
import { INSPECTOR_QUERY, useMedia } from "../../lib/media";
import { ui, useUi } from "../../lib/ui";
import { isTyping, overlayOpen } from "../../shell/shortcuts";

export interface SelectionActions {
    /** C with rows picked: a category for all of them. */
    onPickedCategory: () => void;
    /** C on the focused row alone. */
    onRowCategory: (id: number) => void;
}

/**
 * The focused row (also of the booking whose details are open), the picked rows and how they are
 * picked: Ctrl/⌘+click and X one by one, Shift+click a range, a long press by touch; J/K move.
 */
export function useListSelection(order: readonly Transaction[], actions: SelectionActions) {
    const picked = useUi((s) => s.picked);
    const drawer = useUi((s) => s.drawerTx);
    const panel = useMedia(INSPECTOR_QUERY);
    const [focus, setFocus] = useState<number | null>(null);
    const anchor = useRef<number | null>(null);

    // The row of the open booking is the focused one, also after the details close
    const [seenDrawer, setSeenDrawer] = useState(drawer);
    if (drawer !== seenDrawer) {
        setSeenDrawer(drawer);
        if (drawer !== null) setFocus(drawer);
    }

    // Picking by touch: a long press starts it, then a tap picks or unpicks; it ends with nothing picked
    const [selecting, setSelecting] = useState(false);
    if (selecting && picked.size === 0) setSelecting(false);
    const onLongPress = (tx: Transaction) => {
        if (!picked.has(tx.id)) ui.togglePick(tx.id);
        setSelecting(true);
        navigator.vibrate?.(10);
    };

    const onRowClick = (e: React.MouseEvent, tx: Transaction) => {
        if (selecting && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
            ui.togglePick(tx.id);
            return;
        }
        if (e.shiftKey && anchor.current !== null) {
            const a = order.findIndex((t) => t.id === anchor.current);
            const b = order.findIndex((t) => t.id === tx.id);
            const [from, to] = a < b ? [a, b] : [b, a];
            ui.pick([...picked, ...order.slice(from, to + 1).map((t) => t.id)]);
            return;
        }
        if (e.metaKey || e.ctrlKey) {
            ui.togglePick(tx.id);
            anchor.current = tx.id;
            return;
        }
        anchor.current = tx.id;
        setFocus(tx.id);
        ui.openTx(tx.id);
    };

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        // As an overlay the details own the keyboard; as a panel J/K switch the booking shown
        const inPanel = drawer !== null && panel;
        // Keys a tree or another control already handled are not the list's
        if (e.defaultPrevented || (e.target as Element | null)?.closest?.('[role="tree"]')) return;
        if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e) || overlayOpen() || (drawer !== null && !panel)) return;
        const at = focus === null ? -1 : order.findIndex((t) => t.id === focus);
        const k = e.key.toLowerCase();
        const moveTo = (t: Transaction | undefined) => {
            if (!t) return;
            setFocus(t.id);
            if (inPanel) ui.openTx(t.id);
            // A virtual list follows the focus itself
            document.querySelector(`main .txlist:not(.vlist) .tx[data-tx="${t.id}"]`)?.scrollIntoView({ block: "nearest" });
        };
        if (k === "j" || e.key === "ArrowDown") {
            e.preventDefault();
            moveTo(order[Math.min(order.length - 1, at + 1)]);
        } else if (k === "k" || e.key === "ArrowUp") {
            e.preventDefault();
            moveTo(order[Math.max(0, at - 1)]);
        } else if (e.key === "Enter" && focus !== null) {
            // Opens the booking; when it is open in the panel already, Enter moves into the panel
            if (inPanel && drawer === focus) document.querySelector<HTMLElement>(".drawer.panel")?.focus();
            else ui.openTx(focus);
        } else if (k === "x" && focus !== null) {
            ui.togglePick(focus);
            anchor.current = focus;
        } else if (k === "c") {
            e.preventDefault();
            if (picked.size) actions.onPickedCategory();
            else if (focus !== null) actions.onRowCategory(focus);
        } else if (e.key === "Escape" && picked.size && !inPanel) {
            ui.clearPick();
        }
    });
    // Registered once, after the app's shortcuts (see shell/shortcuts.ts): keys they handled are not the list's
    useEffect(() => {
        const listener = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, []);

    return { picked, drawer, focus, selecting, onRowClick, onLongPress };
}
