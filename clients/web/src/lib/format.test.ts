import { describe, expect, it } from "vitest";
import { dayLabel, roughly, shortDay, truncatedText } from "./format";

describe("roughly", () => {
    it("rounds to ten euros, small amounts to one", () => {
        expect(roughly(87_432)).toBe("870\u00a0€");
        expect(roughly(-123_567)).toBe("−1.240\u00a0€");
        expect(roughly(4_260)).toBe("43\u00a0€");
        expect(roughly(-4_260)).toBe("−43\u00a0€");
    });

    it("has no negative zero", () => {
        expect(roughly(0)).toBe("0\u00a0€");
        expect(roughly(-20)).toBe("0\u00a0€");
    });
});

describe("shortDay", () => {
    it("leaves out the year only in the year of today", () => {
        expect(shortDay("2026-11-18", "2026-12-10")).toBe("18.11.");
        expect(shortDay("2025-11-18", "2026-12-10")).toBe("18.11.2025");
        expect(shortDay("2027-01-04", "2026-12-10")).toBe("04.01.2027");
    });
});

describe("truncatedText", () => {
    it("names how many of how many bookings show, grouped by thousands", () => {
        expect(truncatedText(20000, 23412)).toBe("Gezeigt werden die neuesten 20.000 von 23.412 Umsätzen.");
    });

    it("takes another word for what is listed", () => {
        expect(truncatedText(20000, 20001, "gelöschten Umsätzen")).toBe("Gezeigt werden die neuesten 20.000 von 20.001 gelöschten Umsätzen.");
    });
});

describe("dayLabel", () => {
    it("names today and yesterday", () => {
        expect(dayLabel("2030-06-01", "2030-06-01")).toBe("Heute");
        expect(dayLabel("2030-05-31", "2030-06-01")).toBe("Gestern");
    });

    it("adds the year when the day is not in the year of today", () => {
        expect(dayLabel("2030-03-04", "2030-06-01")).not.toContain("2030");
        expect(dayLabel("2026-03-04", "2030-06-01")).toContain("2026");
    });
});
