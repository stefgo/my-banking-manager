import { describe, expect, it } from "vitest";
import { fundingOrder, minimalStart, runFunding } from "./balanceRun.js";

describe("runFunding", () => {
    it("takes the balance first and fetches the rest from outside", () => {
        const items = [
            { amount: 1000, date: "2026-10-01" },
            { amount: -400, date: "2026-10-02" },
            { amount: -900, date: "2026-10-03" },
            { amount: -500, date: "2026-10-04" },
        ];
        expect(runFunding(items, 0)).toEqual({ end: 0, outside: [0, 0, 300, 500] });
    });

    it("leaves purchases on credit alone and never funds a payout", () => {
        const items = [
            { amount: -2000, date: "2026-10-01", onCredit: true },
            { amount: 500, date: "2026-10-02" },
            { amount: -800, date: "2026-10-03", noFunding: true },
        ];
        expect(runFunding(items, 0)).toEqual({ end: -300, outside: [0, 0, 0] });
    });
});

describe("minimalStart", () => {
    const items = [
        { amount: -1000, date: "2026-10-01" },
        { amount: -400, date: "2026-10-02" },
    ];

    it("finds the smallest start that ends at the balance", () => {
        expect(minimalStart(items, 0)).toBe(0);
        expect(minimalStart(items, 600)).toBe(2000);
    });

    it("is null when even a start of 0 ends above the balance", () => {
        expect(minimalStart([{ amount: 500, date: "2026-10-01" }], 100)).toBeNull();
    });
});

describe("fundingOrder", () => {
    it("sorts by date and puts credits first on a day", () => {
        const items = [
            { amount: -1, date: "2026-10-02", n: 1 },
            { amount: -1, date: "2026-10-01", n: 2 },
            { amount: 1, date: "2026-10-01", n: 3 },
            { amount: -1, date: "2026-10-01", n: 4 },
        ];
        expect(fundingOrder(items).map((i) => i.n)).toEqual([3, 2, 4, 1]);
    });
});
