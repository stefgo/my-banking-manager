import { describe, expect, it } from "vitest";
import { listHolds, txJump } from "./txJump";

describe("showing a booking", () => {
    it("stays in the shown list when it holds the booking", () => {
        expect(txJump({ id: 7, accountId: 2 }, new Set([5, 7]))).toBeUndefined();
    });

    it("goes to the whole list of its account otherwise", () => {
        expect(txJump({ id: 7, accountId: 2 }, new Set([5]))).toEqual({ scope: "account:2", range: "all" });
        expect(txJump({ id: 7, accountId: 2 }, null)).toEqual({ scope: "account:2", range: "all" });
    });

    it("goes to the list of all accounts while its account is unknown", () => {
        expect(txJump({ id: 7 }, null)).toEqual({ range: "all" });
    });
});

describe("details of a booking", () => {
    it("belong to a list only while it holds the booking", () => {
        expect(listHolds(7, [{ id: 5 }, { id: 7 }])).toBe(true);
        expect(listHolds(7, [{ id: 5 }])).toBe(false);
        expect(listHolds(null, [])).toBe(true);
    });
});
