import { describe, expect, it } from "vitest";
import { monthBaseDay, PERIOD_LABELS, PERIOD_RANGES, type Period } from "./period";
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

describe("start of the change since the month began", () => {
    it("is the last day of the month before", () => {
        expect(monthBaseDay("2026-12-18")).toBe("2026-11-30");
        expect(monthBaseDay("2026-12-01")).toBe("2026-11-30");
        expect(monthBaseDay("2026-12-31")).toBe("2026-11-30");
    });

    it("knows the end of February and of the year before", () => {
        expect(monthBaseDay("2026-03-05")).toBe("2026-02-28");
        expect(monthBaseDay("2028-03-01")).toBe("2028-02-29");
        expect(monthBaseDay("2027-01-10")).toBe("2026-12-31");
    });
});
