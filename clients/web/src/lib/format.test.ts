import { describe, expect, it } from "vitest";
import { roughly } from "./format";

describe("roughly", () => {
    it("rounds to ten euros, small amounts to one", () => {
        expect(roughly(87_432)).toBe("870 €");
        expect(roughly(-123_567)).toBe("−1.240 €");
        expect(roughly(4_260)).toBe("43 €");
        expect(roughly(-4_260)).toBe("−43 €");
    });

    it("has no negative zero", () => {
        expect(roughly(0)).toBe("0 €");
        expect(roughly(-20)).toBe("0 €");
    });
});
