// What "Abrufen" on the orders page fetches for each pick.

import { describe, expect, it } from "vitest";
import { orderFetchTarget } from "./orders";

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
