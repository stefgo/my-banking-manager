import { describe, expect, it } from "vitest";
import { declinedText, declinedTitle, REFUND_TITLE, refundText } from "./declined";

describe("payment reported as rejected", () => {
    it("tells what the bank reported, rejected or cancelled, with the bank's name", () => {
        expect(declinedTitle("rejected")).toBe("Als abgelehnt gemeldet.");
        expect(declinedTitle("cancelled")).toBe("Als abgebrochen gemeldet.");
        expect(declinedText("rejected", "PayPal", true)).toBe(
            "PayPal meldet eine Zahlung so, wenn sie ganz oder teilweise erstattet wurde, und hat diese als abgelehnt gemeldet. In Auswertungen zählt sie mit ihrer Kategorie. Was MBM dazu bucht, steht unter „Herkunft“.",
        );
        expect(declinedText("cancelled", "Die Bank", false)).toMatch(/^Die Bank meldet .* und hat diese als abgebrochen gemeldet\. In Auswertungen zählt sie mit ihrer Kategorie\.$/);
    });

    it("tells that a refund was reported, and where to see what MBM booked", () => {
        expect(REFUND_TITLE).toBe("Als Erstattung gemeldet.");
        expect(refundText("PayPal", true)).toBe(
            "PayPal hat diese Gutschrift als Erstattung einer Zahlung gemeldet. In Auswertungen zählt sie mit ihrer Kategorie. Was MBM dazu bucht, steht unter „Herkunft“.",
        );
        expect(refundText("PayPal", false)).not.toMatch(/Herkunft/);
    });
});
