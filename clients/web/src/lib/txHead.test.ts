import { describe, expect, it } from "vitest";
import { MAX_KEPT_VIEWS } from "./search";
import { DEFAULT_TX_HEAD, headOf, TxHeads, withHead } from "./txHead";

describe("head per view", () => {
    it("starts with the defaults and changes one view only", () => {
        expect(headOf({}, "account:1")).toEqual(DEFAULT_TX_HEAD);
        const all = withHead(withHead({}, "account:1", { chart: true, chartGroup: "month" }), "category:7", { info: true });
        expect(headOf(all, "account:1")).toEqual({ chart: true, chartGroup: "month", chartStyle: "bar", info: false });
        expect(headOf(all, "category:7")).toEqual({ ...DEFAULT_TX_HEAD, info: true });
        expect(headOf(all, "group:1")).toEqual(DEFAULT_TX_HEAD);
    });

    it("keeps only what differs from the defaults", () => {
        const all = withHead({}, "all", { chart: true, chartStyle: "line" });
        expect(all).toEqual({ all: { chart: true, chartStyle: "line" } });
        expect(withHead(all, "all", { chart: false })).toEqual({ all: { chartStyle: "line" } });
        expect(withHead(all, "all", { chart: false, chartStyle: "bar" })).toEqual({});
    });

    it("drops the oldest views beyond the limit", () => {
        const full = Object.fromEntries(Array.from({ length: MAX_KEPT_VIEWS }, (_, i) => [`account:${i + 1}`, { chart: true }])) as TxHeads;
        const next = withHead(full, "category:none", { info: true });
        expect(Object.keys(next)).toHaveLength(MAX_KEPT_VIEWS);
        expect(next["account:1"]).toBeUndefined();
        expect(TxHeads.safeParse(next).success).toBe(true);
    });
});
