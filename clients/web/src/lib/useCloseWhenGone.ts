// A dialog or details panel whose subject is gone for sure (deleted on another device, or opened
// with an id that no longer exists) closes itself and says why. Left open, it would render nothing
// while `ui` still counts it as open, and the keyboard shortcuts would stay off.

import { useEffect, useEffectEvent, useState } from "react";
import { currentDialog, ui } from "./ui";

/**
 * Closes a window once `gone` is true, with `text` as a note; only while `stillOpen` says it is
 * still the window shown (an action of its own may have closed it, or another one replaced it).
 */
export function useCloseWhenGone(gone: boolean, text: string, stillOpen: () => boolean, close: () => void): void {
    const run = useEffectEvent(() => {
        if (!stillOpen()) return;
        close();
        ui.toast(text, "info");
    });
    useEffect(() => {
        if (gone) run();
    }, [gone]);
}

/** The same for a dialog of `ui.dialog`: only the dialog that was open when it mounted closes. */
export function useCloseDialogWhenGone(gone: boolean, text: string): void {
    const [mine] = useState(currentDialog);
    useCloseWhenGone(gone, text, () => mine !== null && currentDialog() === mine, () => ui.close());
}

/** The notes, one per kind of subject. */
export const GONE = {
    account: "Das Konto gibt es nicht mehr.",
    group: "Die Kontogruppe gibt es nicht mehr.",
    category: "Die Kategorie gibt es nicht mehr.",
    card: "Die Karte gibt es nicht mehr.",
    tx: "Den Umsatz gibt es nicht mehr.",
    link: "Die Verknüpfung besteht nicht mehr.",
    order: "Den Auftrag gibt es nicht mehr.",
    transfer: "Den Eintrag gibt es nicht mehr.",
    ruleTopic: "Das Thema gibt es nicht mehr.",
} as const;
