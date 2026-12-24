// What "Abrufen" on the orders page fetches for each pick.

import { describe, expect, it } from "vitest";
import { dueText, orderFetchTarget } from "./orders";

describe("orderFetchTarget", () => {
    it("fetches all accounts with nothing picked", () => {
        expect(orderFetchTarget("all", [1, 2])).toEqual({});
    });

    it("fetches one account by itself", () => {
        expect(orderFetchTarget("account:2", [2])).toEqual({ accountId: 2 });
    });

    it("fetches one group with its subgroups", () => {
        expect(orderFetchTarget("group:1", [1, 2])).toEqual({ groupId: 1 });
    });

    it("fetches the accounts of several picks that offer orders", () => {
        expect(orderFetchTarget("group:3,account:2", [2, 5, 6])).toEqual({ accountIds: [2, 5, 6] });
    });
});

describe("dueText", () => {
    it("counts the days up to two weeks, also across a month and the end of summer time", () => {
        const from = (iso: string) => dueText(iso, "2026-10-20");
        expect(["2026-10-20", "2026-10-21", "2026-10-22", "2026-10-26", "2026-11-03"].map(from)).toEqual(["heute", "morgen", "in 2 Tagen", "in 6 Tagen", "in 14 Tagen"]);
    });

    it("says nothing beyond two weeks or for a past day", () => {
        expect(dueText("2026-11-04", "2026-10-20")).toBeNull();
        expect(dueText("2026-10-19", "2026-10-20")).toBeNull();
    });
});
