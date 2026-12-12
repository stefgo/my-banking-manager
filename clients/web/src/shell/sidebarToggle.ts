import { flushSync } from "react-dom";
import { readLocalSetting, writeLocalSetting } from "../lib/localSettings";
import { NARROW_QUERY } from "../lib/media";

/** The toggle exists once: in the head of the sidebar or at the top of the symbol column. */
export const SIDEBAR_TOGGLE_ID = "sb-toggle";

/**
 * Shows or hides the sidebar (wide layout only). The button moves between the two layouts, so
 * the focus follows it when it was on the button or `focus` asks for it. Where the browser has
 * view transitions and motion is welcome, the sidebar narrows to the symbol column and the page
 * slides along (`view-transition-name` in app.css); otherwise it switches at once.
 */
export function toggleSidebar(focus = false): void {
    if (matchMedia(NARROW_QUERY).matches) return;
    const refocus = focus || document.activeElement?.id === SIDEBAR_TOGGLE_ID;
    const change = () => {
        // The transition takes its picture of the new state right after this: React must have rendered it
        flushSync(() => writeLocalSetting("sidebarCollapsed", !readLocalSetting("sidebarCollapsed")));
        if (refocus) document.getElementById(SIDEBAR_TOGGLE_ID)?.focus();
    };
    if ("startViewTransition" in document && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(change);
    else change();
}
