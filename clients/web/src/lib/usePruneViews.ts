import { useEffect, useMemo } from "react";
import { readLocalSetting, writeLocalSetting } from "./localSettings";
import { useAccounts, useCategories, useGroups } from "./queries";
import { cleanFilter, pruneFilters, pruneViews, type AllNodes } from "./search";
import { ui } from "./ui";

/** All accounts, groups and categories; undefined until each list is loaded and up to date. */
export function useAllNodes(): AllNodes | undefined {
    const accounts = useAccounts();
    const groups = useGroups();
    const categories = useCategories();
    const ready = [accounts, groups, categories].every((l) => l.isSuccess && !l.isFetching);
    return useMemo(
        () =>
            ready && accounts.data && groups.data && categories.data
                ? {
                      accounts: new Set(accounts.data.map((a) => a.id)),
                      groups: new Set(groups.data.map((g) => g.id)),
                      categories: new Set(categories.data.items.map((c) => c.id)),
                  }
                : undefined,
        [ready, accounts.data, groups.data, categories.data],
    );
}

/** Forgets the filters (also pinned ones), heads and search texts of accounts, groups and categories that are gone. */
export function usePruneViews(): void {
    const known = useAllNodes();
    useEffect(() => {
        if (!known) return;
        const filters = readLocalSetting("txFilters");
        const keptFilters = pruneFilters(filters, known);
        if (keptFilters !== filters) writeLocalSetting("txFilters", keptFilters);
        const pin = readLocalSetting("txPin");
        const keptPin = pin && cleanFilter(pin, known);
        if (keptPin !== pin) writeLocalSetting("txPin", keptPin);
        const heads = readLocalSetting("txHeads");
        const keptHeads = pruneViews(heads, known);
        if (keptHeads !== heads) writeLocalSetting("txHeads", keptHeads);
        ui.pruneSearches(known);
    }, [known]);
}
