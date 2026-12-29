import { describe, expect, it } from "vitest";
import { changeBaseDay, PERIOD_LABELS, PERIOD_RANGES, periodBounds, periodFlow, type Period } from "./period";
import { dateBounds, parseTxQuery } from "@mbm/shared";
import { RANGE_LABELS } from "../../lib/search";

describe("period of a card", () => {
    it("leads to the same period in the transaction list", () => {
        const label = (p: Period) => RANGE_LABELS[PERIOD_RANGES[p]];
        expect(label("month")).toBe(PERIOD_LABELS.month);
        expect(label("lastMonth")).toBe(PERIOD_LABELS.lastMonth);
        expect(PERIOD_LABELS["30"]).toBe(`Letzte ${label("30")}`);
        expect(PERIOD_LABELS["90"]).toBe(`Letzte ${label("90")}`);
        expect(PERIOD_LABELS["365"]).toBe(`Letzte ${label("365")}`);
    });
});

describe("income and expenses of a card", () => {
    const flow = { income: 5000, expenses: -3000, count: 4, pendingAhead: { income: 1000, expenses: -500, count: 2 } };

    it("leaves pending bookings after today out of the periods that look back", () => {
        for (const p of ["30", "90", "365"] as const) {
            const sums = periodFlow(p, flow);
            expect(sums).toMatchObject({ income: 4000, expenses: -2500 });
            const parsed = parseTxQuery(sums.query!, { today: "2026-12-29" });
            if (!parsed.ok) throw new Error(parsed.error);
            // The first day of the card, open at the end: booked ones the bank dates later stay
            expect(dateBounds(parsed.query)).toEqual({ from: periodBounds(p, "2026-12-29").from, to: undefined });
        }
    });

    it("keeps them this month, and needs no search without any", () => {
        expect(periodFlow("month", flow)).toEqual({ income: 5000, expenses: -3000 });
        expect(periodFlow("30", { ...flow, pendingAhead: { income: 0, expenses: 0, count: 0 } })).toEqual({ income: 5000, expenses: -3000 });
    });
});

describe("start of the change on the balance card", () => {
    it("is the day before the first day of the chart", () => {
        expect(changeBaseDay(30, "2026-12-18")).toBe("2026-11-18");
        expect(changeBaseDay(90, "2026-12-18")).toBe("2026-09-19");
    });

    it("crosses the end of February and of the year", () => {
        expect(changeBaseDay(30, "2028-03-10")).toBe("2028-02-09");
        expect(changeBaseDay(30, "2027-01-10")).toBe("2026-12-11");
    });
});
