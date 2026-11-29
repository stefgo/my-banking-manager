import { describe, expect, it } from "vitest";
import type { Transaction } from "@mbm/shared";
import { listFlows } from "./listFlows";

const tx = (bookingDate: string, amount: number, more: Partial<Transaction> = {}) => ({ bookingDate, amount, isReturn: false, returnedById: null, ...more }) as Transaction;

describe("listFlows", () => {
    it("sums income and expenses per day and fills the days between", () => {
        expect(listFlows([tx("2026-03-03", -200), tx("2026-03-01", 500), tx("2026-03-01", -50), tx("2026-03-01", -25)], { from: "2026-03-01", to: "2026-03-04" }, true)).toEqual([
            { date: "2026-03-01", income: 500, expenses: -75 },
            { date: "2026-03-02", income: 0, expenses: 0 },
            { date: "2026-03-03", income: 0, expenses: -200 },
            { date: "2026-03-04", income: 0, expenses: 0 },
        ]);
    });

    it("widens the days to every booking, so that the values add up to the sum of the list", () => {
        const days = listFlows([tx("2026-03-05", -1), tx("2026-02-28", 2)], { from: "2026-03-01", to: "2026-03-02" }, true);
        expect([days[0]!.date, days.at(-1)!.date]).toEqual(["2026-02-28", "2026-03-05"]);
        expect(days.reduce((s, d) => s + d.income + d.expenses, 0)).toBe(1);
    });

    it("takes the days from the bookings alone, and has none without both", () => {
        expect(listFlows([tx("2026-03-05", -1)], {}, true)).toEqual([{ date: "2026-03-05", income: 0, expenses: -1 }]);
        expect(listFlows([], {}, true)).toEqual([]);
    });

    it("leaves out returned bookings and their returns on request", () => {
        const items = [tx("2026-03-01", -100, { returnedById: 2 }), tx("2026-03-01", 100, { isReturn: true }), tx("2026-03-01", -7)];
        expect(listFlows(items, {}, false)).toEqual([{ date: "2026-03-01", income: 0, expenses: -7 }]);
        expect(listFlows(items, {}, true)).toEqual([{ date: "2026-03-01", income: 100, expenses: -107 }]);
    });
});
