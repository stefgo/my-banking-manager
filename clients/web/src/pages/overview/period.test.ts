import { describe, expect, it } from "vitest";
import { PERIOD_LABELS, PERIOD_RANGES, type Period } from "./period";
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
