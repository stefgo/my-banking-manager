import { describe, expect, it } from "vitest";
import type { ForecastResponse } from "@mbm/shared";
import { fmt } from "../../lib/format";
import { forecastFlags, growthLabel, lowestAmount, lowestLabel, oneOffOf } from "./forecast";

const base: ForecastResponse = {
    start: { date: "2026-11-17", balance: 214_012 },
    points: [{ date: "2026-11-18", balance: 87_432 }],
    items: [],
    rest: { perDay: -4000, mean: -4000, pastYear: -4120, pastYearPlain: -4000, pastYearOneOff: 0, total: -120_000, missing: [] },
    lowest: { date: "2026-11-18", balance: 87_432 },
    asOf: null,
};

describe("forecast texts", () => {
    it("names the lowest balance, exactly only if it is today's", () => {
        expect([lowestLabel(base), lowestAmount(base)]).toEqual(["Tiefster Stand am 18.11. ca.", "870\u00a0€"]);
        const rising = { ...base, lowest: base.start };
        expect([lowestLabel(rising), lowestAmount(rising)]).toEqual(["Tiefster Stand heute,", fmt(214_012)]);
    });

    it("points out an old fetch and a missing rest", () => {
        expect(forecastFlags(base)).toEqual({ withoutRest: false, stale: null });
        expect(forecastFlags({ ...base, asOf: "2026-11-14" }).stale).toBeNull();
        expect(forecastFlags({ ...base, asOf: "2026-11-13" }).stale).toBe("2026-11-13");
        const young = { ...base, rest: { ...base.rest, perDay: 0, mean: 0, missing: [1] } };
        expect(forecastFlags(young)).toEqual({ withoutRest: true, stale: null });
        expect(forecastFlags({ ...base, rest: { ...base.rest, missing: [2] } }).withoutRest).toBe(false);
    });

    it("names what was left out of the past year from a euro on", () => {
        expect(oneOffOf(base)).toBeNull();
        expect(oneOffOf({ ...base, rest: { ...base.rest, pastYearOneOff: null } })).toBeNull();
        expect(oneOffOf({ ...base, rest: { ...base.rest, pastYearOneOff: -49 } })).toBeNull();
        expect(oneOffOf({ ...base, rest: { ...base.rest, pastYearOneOff: -4300 } })).toBe(-4300);
        expect(oneOffOf({ ...base, rest: { ...base.rest, pastYearOneOff: 120 } })).toBe(120);
    });

    it("shows the growth of a year in percent", () => {
        expect(growthLabel(base)).toBe("+3 %");
        expect(growthLabel({ ...base, rest: { ...base.rest, pastYear: -3200 } })).toBe("−20 %");
        expect(growthLabel({ ...base, rest: { ...base.rest, pastYear: -4000 } })).toBeNull();
        expect(growthLabel({ ...base, rest: { ...base.rest, pastYear: null, pastYearPlain: null } })).toBeNull();
    });
});
