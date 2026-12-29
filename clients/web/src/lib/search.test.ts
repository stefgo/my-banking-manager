import { describe, expect, it } from "vitest";
import { catList, catParam, cleanFilter, compactTxSearch, filterOf, filterPatch, isCategoryView, isFreeView, liftsPin, MAX_KEPT_VIEWS, parseTxSearch, pinnedFilter, pruneFilters, pruneViews, txEntry, txHome, TxView, txViewOf, viewExists, viewKeyOf, viewKind, withFilter, withPin, type TxFilter, type TxFilters } from "./search";

describe("transaction filters in the URL", () => {
    it("falls back to defaults for anything unknown", () => {
        expect(parseTxSearch({ scope: "nonsense", cat: "x", dir: "sideways", stats: "maybe", range: "7" })).toEqual({
            scope: "all", cat: "all", dir: "all", stats: "all", range: undefined, ctx: "acc",
        });
    });

    it("keeps only what differs from the defaults", () => {
        const s = parseTxSearch({ scope: "group:3", cat: "12", q: "rewe", dir: "out", stats: "reportable", range: "month", ctx: "cat" });
        // The search text never goes into the URL, not even from an old link
        expect(compactTxSearch(s)).toEqual({ scope: "group:3", cat: "12", dir: "out", stats: "reportable", range: "month", ctx: "cat" });
        expect(compactTxSearch({ ...s, q: "DE89 3704" } as Parameters<typeof compactTxSearch>[0])).not.toHaveProperty("q");
        expect(compactTxSearch(parseTxSearch({}))).toEqual({});
        // Several accounts and groups, always written one way
        expect(parseTxSearch({ scope: "account:7,group:3,account:2" }).scope).toBe("group:3,account:2,account:7");
        expect(parseTxSearch({ scope: "all,account:2" }).scope).toBe("all");
    });

    it("takes several categories", () => {
        expect(parseTxSearch({ cat: "12,none,7" }).cat).toBe("12,none,7");
        for (const bad of ["12,,7", "12,x", ",12", "all,12"]) expect(parseTxSearch({ cat: bad }).cat).toBe("all");
        expect(catList("all")).toEqual([]);
        expect(catList("12,none")).toEqual(["12", "none"]);
        expect(catParam([])).toBeUndefined();
        expect(catParam(["12", "none", "12"])).toBe("12,none");
    });

    it("drops the filter for deleted bookings of earlier links: they live in the settings now", () => {
        const s = parseTxSearch({ scope: "account:2", deleted: "1", dir: "out" });
        expect(s).not.toHaveProperty("deleted");
        expect(compactTxSearch(s)).toEqual({ scope: "account:2", dir: "out" });
        expect(filterOf(s)).toEqual({ dir: "out" });
    });

    it("shows the view of one category only", () => {
        expect(isCategoryView(parseTxSearch({ cat: "12", ctx: "cat" }))).toBe(true);
        expect(isCategoryView(parseTxSearch({ cat: "none", ctx: "cat" }))).toBe(true);
        expect(isCategoryView(parseTxSearch({ cat: "12,7", ctx: "cat" }))).toBe(false);
        expect(isCategoryView(parseTxSearch({ cat: "12" }))).toBe(false);
    });
});

describe("filters kept per view", () => {
    it("takes category, direction, statistics and range, never the search text", () => {
        expect(filterOf(parseTxSearch({ scope: "account:2", cat: "12,none", q: "rewe", dir: "out", stats: "internal", range: "month" }))).toEqual({ cat: "12,none", dir: "out", stats: "internal", range: "month" });
        expect(filterOf(parseTxSearch({ scope: "account:2", q: "rewe" }))).toBeUndefined();
    });

    it("knows the view a search belongs to", () => {
        expect(viewKeyOf(parseTxSearch({}))).toBe("all");
        expect(viewKeyOf(parseTxSearch({ scope: "group:1", cat: "12" }))).toBe("group:1");
        expect(viewKeyOf(parseTxSearch({ scope: "account:2", cat: "12", ctx: "cat" }))).toBe("category:12");
        expect(viewKeyOf(parseTxSearch({ cat: "none", ctx: "cat" }))).toBe("category:none");
        // Several categories are a filter of the account view
        expect(viewKeyOf(parseTxSearch({ scope: "account:2", cat: "12,13", ctx: "cat" }))).toBe("account:2");
    });

    it("leaves out what the view itself is", () => {
        expect(filterOf(parseTxSearch({ scope: "account:2" }))).toBeUndefined();
        expect(filterOf(parseTxSearch({ cat: "12", ctx: "cat" }))).toBeUndefined();
        expect(filterOf(parseTxSearch({ cat: "12", ctx: "cat", scope: "account:2", dir: "in" }))).toEqual({ scope: "account:2", dir: "in" });
    });

    it("replaces, removes and limits the entries", () => {
        const one: TxFilters = { "account:1": { dir: "in" } };
        expect(withFilter(one, "account:1", { dir: "in" })).toBe(one);
        expect(withFilter(one, "account:1", undefined)).toEqual({});
        expect(withFilter(one, "account:1", { dir: "in", stats: "reportable" })).toEqual({ "account:1": { dir: "in", stats: "reportable" } });
        expect(withFilter(one, "all", { range: "30" })).toEqual({ "account:1": { dir: "in" }, all: { range: "30" } });
        expect(Object.keys(withFilter({ "account:1": { dir: "in" }, all: { range: "30" } }, "account:1", { dir: "out" }))).toEqual(["all", "account:1"]);
        expect(withFilter({ "category:7": { scope: "account:1" } }, "category:7", { scope: "account:2" })).toEqual({ "category:7": { scope: "account:2" } });
        const full = Object.fromEntries(Array.from({ length: MAX_KEPT_VIEWS }, (_, i) => [`account:${i + 1}`, { dir: "in" as const }])) as TxFilters;
        const next = withFilter(full, "group:9", { dir: "out" });
        expect(Object.keys(next)).toHaveLength(MAX_KEPT_VIEWS);
        expect(next["account:1"]).toBeUndefined();
        expect(next["group:9"]).toEqual({ dir: "out" });
    });
});

describe("ways into the list", () => {
    const kept: TxFilters = { "account:1": { dir: "in", range: "30" }, all: { cat: "5" }, "category:12": { scope: "account:1", dir: "out" } };

    it("leaves every view its own search and filters in the sidebar", () => {
        expect(txEntry({ kind: "account", scope: "account:1" }, kept)).toEqual({ search: { scope: "account:1", dir: "in", range: "30" } });
        expect(txEntry({ kind: "account", scope: "all" }, kept)).toEqual({ search: { cat: "5" } });
        expect(txEntry({ kind: "account", scope: "group:2" }, kept)).toEqual({ search: { scope: "group:2" } });
        expect(txEntry({ kind: "category", cat: "12" }, kept)).toEqual({ search: { cat: "12", ctx: "cat", scope: "account:1", dir: "out" } });
        expect(txEntry({ kind: "category", cat: "13" }, kept)).toEqual({ search: { cat: "13", ctx: "cat" } });
    });

    it("clears the search when coming from outside; filters of its own win over the kept ones", () => {
        expect(txEntry({ kind: "show", search: { scope: "account:1" } }, kept)).toEqual({ search: { scope: "account:1", dir: "in", range: "30" }, q: "" });
        expect(txEntry({ kind: "show", search: { scope: "account:1", cat: "7", range: "all" } }, kept)).toEqual({ search: { scope: "account:1", cat: "7", range: "all" }, q: "" });
        expect(txEntry({ kind: "show", search: { cat: "7", ctx: "cat" } }, kept)).toEqual({ search: { cat: "7", ctx: "cat" }, q: "" });
        expect(txEntry({ kind: "show", search: { cat: "12", ctx: "cat" } }, kept)).toEqual({ search: { cat: "12", ctx: "cat", scope: "account:1", dir: "out" }, q: "" });
        // A card of the overview shows exactly what it adds up
        expect(txEntry({ kind: "show", search: { scope: "account:1", range: "last", stats: "reportable", dir: undefined } }, kept)).toEqual({ search: { scope: "account:1", range: "last", stats: "reportable" }, q: "" });
        expect(txEntry({ kind: "show" })).toEqual({ search: {}, q: "" });
    });

    it("shows a search of its own over all accounts and dates, without kept filters", () => {
        expect(txEntry({ kind: "query", q: "  rewe >50 " }, kept)).toEqual({ search: { range: "all" }, q: "rewe >50" });
    });
});

describe("pinned search and filters", () => {
    const kept: TxFilters = { "account:1": { dir: "in", range: "30" }, "category:12": { scope: "account:1", dir: "out" } };
    const pin: TxFilter = { cat: "5", scope: "account:2", stats: "reportable", range: "month" };

    it("shows the pinned filters instead of the kept ones in every view", () => {
        expect(txEntry({ kind: "account", scope: "account:1" }, kept, pin)).toEqual({ search: { scope: "account:1", cat: "5", stats: "reportable", range: "month" } });
        expect(txEntry({ kind: "account", scope: "group:3" }, kept, pin)).toEqual({ search: { scope: "group:3", cat: "5", stats: "reportable", range: "month" } });
        // A category view shows the account filter of the pin, not its category filter
        expect(txEntry({ kind: "category", cat: "12" }, kept, pin)).toEqual({ search: { cat: "12", ctx: "cat", scope: "account:2", stats: "reportable", range: "month" } });
        expect(txEntry({ kind: "show", search: { scope: "account:1" } }, kept, pin)).toEqual({ search: { scope: "account:1", cat: "5", stats: "reportable", range: "month" }, q: "" });
        // An empty pin shows every view without filters
        expect(txEntry({ kind: "account", scope: "account:1" }, kept, {})).toEqual({ search: { scope: "account:1" } });
        expect(txHome("account:1", {}, kept, pin)).toEqual({ scope: "account:1", cat: "5", stats: "reportable", range: "month" });
    });

    it("keeps the filter of the other kind of view when one view changes the pin", () => {
        const accountView = parseTxSearch({ scope: "account:1", dir: "in" });
        expect(withPin(pin, accountView)).toEqual({ dir: "in", scope: "account:2" });
        const categoryView = parseTxSearch({ cat: "12", ctx: "cat", range: "all" });
        expect(withPin(pin, categoryView)).toEqual({ range: "all", cat: "5" });
        expect(pinnedFilter({ cat: "5" }, "category")).toBeUndefined();
        expect(pinnedFilter({ scope: "account:2" }, "account")).toBeUndefined();
    });

    it("puts exactly the pinned filters into the URL, clearing the others", () => {
        expect(filterPatch({ cat: "5", dir: "out" }, "account")).toEqual({ cat: "5", ctx: undefined, dir: "out", stats: undefined, range: undefined });
        expect(filterPatch(undefined, "category")).toEqual({ scope: undefined, dir: undefined, stats: undefined, range: undefined });
    });

    it("ends with an entry that brings a search or filters of its own", () => {
        expect(liftsPin({ kind: "query", q: "rewe" })).toBe(true);
        expect(liftsPin({ kind: "show", search: { scope: "account:1", range: "last" } })).toBe(true);
        expect(liftsPin({ kind: "show", search: { scope: "account:1" } })).toBe(false);
        expect(liftsPin({ kind: "show", search: { cat: "7", ctx: "cat" } })).toBe(false);
        expect(liftsPin({ kind: "account", scope: "account:1" })).toBe(false);
        expect(liftsPin({ kind: "category", cat: "7" })).toBe(false);
    });
});

describe("free list", () => {
    const free = parseTxSearch({ scope: "account:1", cat: "5", ctx: "all", dir: "in" });

    it("is every list opened by neither an account nor a category", () => {
        expect(isFreeView(parseTxSearch({}))).toBe(true);
        expect(isFreeView(parseTxSearch({ cat: "5" }))).toBe(true);
        expect(viewKind(free)).toBe("free");
        // Bookmarks from before stay the view of their account
        expect(viewKind(parseTxSearch({ scope: "account:1", cat: "5" }))).toBe("account");
        expect(viewKind(parseTxSearch({ scope: "account:1", cat: "5", ctx: "cat" }))).toBe("category");
    });

    it("has both filters and is one view, whatever they are", () => {
        expect(filterOf(free)).toEqual({ scope: "account:1", cat: "5", dir: "in" });
        expect(viewKeyOf(free)).toBe("all");
        expect(txViewOf(free)).toBeUndefined();
    });

    it("is marked in the URL only with an account filter", () => {
        expect(compactTxSearch(free)).toEqual({ scope: "account:1", cat: "5", ctx: "all", dir: "in" });
        expect(compactTxSearch({ ...free, scope: "all" })).toEqual({ cat: "5", dir: "in" });
    });

    it("brings back both kept filters", () => {
        const kept: TxFilters = { all: { scope: "account:1", cat: "5" }, "account:1": { dir: "out" } };
        expect(txEntry({ kind: "account", scope: "all" }, kept)).toEqual({ search: { scope: "account:1", cat: "5", ctx: "all" } });
        expect(txEntry({ kind: "account", scope: "account:1" }, kept)).toEqual({ search: { scope: "account:1", dir: "out" } });
    });

    it("takes the account of a search or a card as its filter", () => {
        expect(txEntry({ kind: "query", q: "rewe", scope: "account:1" })).toEqual({ search: { range: "all", scope: "account:1", ctx: "all" }, q: "rewe" });
        expect(txEntry({ kind: "query", q: "rewe", scope: "all" })).toEqual({ search: { range: "all" }, q: "rewe" });
        const card = { kind: "show" as const, search: { scope: "account:1" as const, ctx: "all" as const } };
        expect(txEntry(card, { all: { dir: "in" } })).toEqual({ search: { scope: "account:1", ctx: "all" }, q: "" });
        expect(liftsPin(card)).toBe(true);
    });

    it("shows and changes both pinned filters", () => {
        const pin: TxFilter = { cat: "7", scope: "account:2" };
        expect(txEntry({ kind: "account", scope: "all" }, {}, pin)).toEqual({ search: { scope: "account:2", cat: "7", ctx: "all" } });
        expect(withPin(pin, free)).toEqual({ scope: "account:1", cat: "5", dir: "in" });
        expect(withPin(pin, parseTxSearch({}))).toEqual({});
    });
});

describe("last view", () => {
    it("knows the view the sidebar marks", () => {
        expect(txViewOf(parseTxSearch({ scope: "account:3", range: "month" }))).toBe("account:3");
        expect(txViewOf(parseTxSearch({ scope: "group:2" }))).toBe("group:2");
        expect(txViewOf(parseTxSearch({ cat: "7", ctx: "cat", scope: "account:3" }))).toBe("category:7");
        expect(txViewOf(parseTxSearch({ cat: "none", ctx: "cat" }))).toBe("category:none");
        // "Alle Konten" has no node in the sidebar, a category filter is no view of its own
        expect(txViewOf(parseTxSearch({}))).toBeUndefined();
        expect(txViewOf(parseTxSearch({ cat: "7" }))).toBeUndefined();
        expect(txViewOf(parseTxSearch({ cat: "7,8", ctx: "cat" }))).toBeUndefined();
        expect(txViewOf(parseTxSearch({ view: "none" }))).toBeUndefined();
    });

    it("keeps the hint to pick a view in the URL", () => {
        expect(parseTxSearch({ view: "none" }).view).toBe("none");
        expect(parseTxSearch({ view: "other" }).view).toBeUndefined();
        expect(compactTxSearch(parseTxSearch({ view: "none" }))).toEqual({ view: "none" });
    });

    it("stores only ids of accounts, groups and categories", () => {
        for (const ok of ["account:3", "group:12", "category:7", "category:none"]) expect(TxView.safeParse(ok).success).toBe(true);
        for (const bad of ["all", "account:none", "group:x", "category:", "Girokonto"]) expect(TxView.safeParse(bad).success).toBe(false);
    });

    it("leads to the last view, entered as from the sidebar", () => {
        const known = { accounts: new Set([3]), groups: new Set([2]), categories: new Set([7]) };
        const kept: TxFilters = { "account:3": { dir: "out", range: "month" }, "category:none": { range: "30" } };
        expect(txHome("account:3", known, kept)).toEqual({ scope: "account:3", dir: "out", range: "month" });
        expect(txHome("group:2", known, kept)).toEqual({ scope: "group:2" });
        expect(txHome("category:7", known, kept)).toEqual({ cat: "7", ctx: "cat" });
        expect(txHome("category:none", known, kept)).toEqual({ cat: "none", ctx: "cat", range: "30" });
    });

    it("asks to pick a view when there is none or it is gone", () => {
        const known = { accounts: new Set([3]), groups: new Set<number>(), categories: new Set<number>() };
        expect(txHome(null, known)).toEqual({ view: "none" });
        expect(txHome("account:4", known)).toEqual({ view: "none" });
        expect(txHome("group:2", known)).toEqual({ view: "none" });
        expect(txHome("category:7", known)).toEqual({ view: "none" });
    });

    it("trusts the last view while the lists still load", () => {
        expect(txHome("account:4", {})).toEqual({ scope: "account:4" });
    });
});

describe("what no longer exists", () => {
    const known = { accounts: new Set([1]), groups: new Set([2]), categories: new Set([3, 4]) };

    it("knows which views are still there", () => {
        for (const there of ["all", "account:1", "group:2", "group:2,account:1", "category:3", "category:none"]) expect(viewExists(there, known)).toBe(true);
        // The id of one kind says nothing about another; of several, each must be there
        for (const gone of ["account:2", "group:1", "category:1", "group:2,account:2"]) expect(viewExists(gone, known)).toBe(false);
    });

    it("drops the views that are gone and touches nothing otherwise", () => {
        const all = { all: 1, "account:1": 2, "category:none": 3 };
        expect(pruneViews(all, known)).toBe(all);
        expect(pruneViews({ ...all, "account:9": 4, "category:9": 5 }, known)).toEqual(all);
    });

    it("drops single categories and accounts from a filter", () => {
        const kept = { cat: "3,none", dir: "in" as const };
        expect(cleanFilter(kept, known)).toBe(kept);
        expect(cleanFilter({ cat: "3,9,none", range: "30" }, known)).toEqual({ cat: "3,none", range: "30" });
        expect(cleanFilter({ cat: "9", dir: "in" }, known)).toEqual({ dir: "in" });
        expect(cleanFilter({ scope: "account:9", dir: "out" }, known)).toEqual({ dir: "out" });
        expect(cleanFilter({ scope: "group:2" }, known)).toEqual({ scope: "group:2" });
    });

    it("prunes the kept filters", () => {
        const all: TxFilters = { "account:1": { cat: "3" }, "category:3": { scope: "account:1" } };
        expect(pruneFilters(all, known)).toBe(all);
        expect(pruneFilters({ ...all, "group:9": { dir: "in" }, "group:2": { cat: "9" }, "category:4": { scope: "account:9", dir: "in" } }, known)).toEqual({ ...all, "category:4": { dir: "in" } });
    });
});
