import { afterEach, describe, expect, it } from "vitest";
import { getUi, MAX_SEARCH, ui } from "./ui";

afterEach(() => ui.clearSearches());

describe("search text per view", () => {
    it("belongs to one view", () => {
        ui.setSearch("account:1", "rewe");
        ui.setSearch("category:7", "datum:3.2026");
        ui.setSearch("account:1", "");
        expect(getUi().searches["account:1"]).toBe("");
        expect(getUi().searches["category:7"]).toBe("datum:3.2026");
        expect(getUi().searches.all).toBeUndefined();
    });

    it("goes with its view", () => {
        ui.setSearch("account:1", "rewe");
        ui.setSearch("group:9", "miete");
        ui.setSearch("category:none", "bar");
        ui.pruneSearches({ accounts: new Set([1]), groups: new Set(), categories: new Set() });
        expect(getUi().searches).toEqual({ "account:1": "rewe", "category:none": "bar" });
    });

    it("is limited and gone after signing out", () => {
        ui.setSearch("all", "x".repeat(MAX_SEARCH + 1));
        expect(getUi().searches.all).toHaveLength(MAX_SEARCH);
        ui.clearSearches();
        expect(getUi().searches).toEqual({});
    });
});
