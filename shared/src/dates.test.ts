import { describe, expect, it } from "vitest";
import { clampIsoDay, dayNumber, daysBetween, formatIsoDay, isoOfDay } from "./dates.js";

describe("formatIsoDay", () => {
    it("writes a day as Germans do", () => {
        expect(formatIsoDay("2026-12-01")).toBe("01.12.2026");
    });
});

describe("clampIsoDay", () => {
    it("moves a day the calendar does not have to the last of its month, and refuses what is no day", () => {
        expect(["2026-02-30", "2028-02-30", "2026-04-31", "2026-12-31", "2026-02-01"].map(clampIsoDay)).toEqual(["2026-02-28", "2028-02-29", "2026-04-30", "2026-12-31", "2026-02-01"]);
        expect(["2026-13-01", "2026-00-10", "2026-01-32", "2026-01-00", "26-01-01", ""].map(clampIsoDay)).toEqual([null, null, null, null, null, null]);
    });
});

describe("day numbers", () => {
    it("count days across months, years and the change of the clocks", () => {
        expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
        expect(daysBetween("2028-03-01", "2028-02-28")).toBe(-2);
        expect(isoOfDay(dayNumber("2026-12-31") + 1)).toBe("2027-01-01");
    });
});
