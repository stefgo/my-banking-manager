import { describe, expect, it } from "vitest";
import { dayNumber, daysBetween, formatIsoDay, isoOfDay } from "./dates.js";

describe("formatIsoDay", () => {
    it("writes a day as Germans do", () => {
        expect(formatIsoDay("2026-12-01")).toBe("01.12.2026");
    });
});

describe("day numbers", () => {
    it("count days across months, years and the change of the clocks", () => {
        expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
        expect(daysBetween("2028-03-01", "2028-02-28")).toBe(-2);
        expect(isoOfDay(dayNumber("2026-12-31") + 1)).toBe("2027-01-01");
    });
});
