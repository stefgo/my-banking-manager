import { describe, expect, it } from "vitest";
import { rangeBounds } from "./transactions.js";

describe("rangeBounds", () => {
    const today = "2026-03-15";

    it("bounds calendar months and years", () => {
        expect(rangeBounds("month", today)).toEqual({ from: "2026-03-01", to: null });
        expect(rangeBounds("last", today)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
        expect(rangeBounds("year", today)).toEqual({ from: "2026-01-01", to: null });
        expect(rangeBounds("lastYear", today)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    });

    it("counts days back from today", () => {
        expect(rangeBounds("30", today)).toEqual({ from: "2026-02-14", to: null });
        expect(rangeBounds("all", today)).toEqual({ from: null, to: null });
    });
});
