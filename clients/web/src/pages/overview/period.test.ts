import { describe, expect, it } from "vitest";
import { changeBaseDay, PERIOD_LABELS, PERIOD_RANGES, type Period } from "./period";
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
