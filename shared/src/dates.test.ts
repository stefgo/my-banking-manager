import { describe, expect, it } from "vitest";
import { formatIsoDay } from "./dates.js";

describe("formatIsoDay", () => {
    it("writes a day as Germans do", () => {
        expect(formatIsoDay("2026-12-01")).toBe("01.12.2026");
    });
});
