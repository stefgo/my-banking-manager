import { readLocalSetting, writeLocalSetting } from "./localSettings";
import { ui } from "./ui";

/**
 * Ends a pin that an entry with a search or filters of its own replaces: every view shows its own
 * search and filters again. Says so, as the change was not asked for in the filter bar.
 */
export function releasePin(): void {
    if (readLocalSetting("txPin") === null) return;
    writeLocalSetting("txPin", null);
    ui.setPinnedSearch("");
    ui.toast("Suche und Filter sind nicht mehr angepinnt.");
}
