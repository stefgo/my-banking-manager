import { describe, expect, it } from "vitest";
import type { ForecastResponse } from "@mbm/shared";
import { fmt } from "../../lib/format";
import { forecastFlags, growthLabel, lowestAmount, lowestLabel } from "./forecast";

const base: ForecastResponse = {
    start: { date: "2026-11-17", balance: 214_012 },
    points: [{ date: "2026-11-18", balance: 87_432, low: 80_000, high: 95_000 }],
    items: [],
    rest: { perDay: -4000, mean: -4000, pastYear: -4120, pastYearPlain: -4000, total: -120_000, missing: [] },
    weekly: 35_000,
    lowest: { date: "2026-11-18", balance: 87_432 },
    asOf: null,
};

describe("forecast texts", () => {
    it("names the lowest balance, exactly only if it is today's", () => {
        expect([lowestLabel(base), lowestAmount(base)]).toEqual(["Tiefster Stand am 18.11. ca.", "870\u00a0€"]);
        const rising = { ...base, lowest: base.start };
        expect([lowestLabel(rising), lowestAmount(rising)]).toEqual(["Tiefster Stand heute,", fmt(214_012)]);
    });

    it("points out an old fetch, a missing rest and a missing tolerance", () => {
        expect(forecastFlags(base)).toEqual({ withoutRest: false, tolerance: true, stale: null });
        expect(forecastFlags({ ...base, asOf: "2026-11-14" }).stale).toBeNull();
        expect(forecastFlags({ ...base, asOf: "2026-11-13" }).stale).toBe("2026-11-13");
        const young = { ...base, rest: { ...base.rest, perDay: 0, mean: 0, missing: [1] }, points: [{ ...base.points[0]!, low: null, high: null }] };
        expect(forecastFlags(young)).toEqual({ withoutRest: true, tolerance: false, stale: null });
        expect(forecastFlags({ ...base, rest: { ...base.rest, missing: [2] } }).withoutRest).toBe(false);
    });

    it("shows the growth of a year in percent", () => {
        expect(growthLabel(base)).toBe("+3 %");
        expect(growthLabel({ ...base, rest: { ...base.rest, pastYear: -3200 } })).toBe("−20 %");
        expect(growthLabel({ ...base, rest: { ...base.rest, pastYear: -4000 } })).toBeNull();
        expect(growthLabel({ ...base, rest: { ...base.rest, pastYear: null, pastYearPlain: null } })).toBeNull();
    });
});
