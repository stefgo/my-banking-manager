import { describe, expect, it } from "vitest";
import { declinedText, declinedTitle, REFUND_TITLE, refundText } from "./declined";

describe("payment reported as rejected", () => {
    it("tells what the bank reported, rejected or cancelled, with the bank's name", () => {
        expect(declinedTitle("rejected")).toBe("Als abgelehnt gemeldet.");
        expect(declinedTitle("cancelled")).toBe("Als abgebrochen gemeldet.");
        expect(declinedText("rejected", "PayPal")).toBe(
            "PayPal meldet eine Zahlung so, wenn sie ganz oder teilweise erstattet wurde, und hat diese als abgelehnt gemeldet. MBM gleicht sie und ihre Erstattung im Saldo aus. In Auswertungen zählen beide mit ihrer Kategorie.",
        );
        expect(declinedText("cancelled", "Die Bank")).toMatch(/^Die Bank meldet .* und hat diese als abgebrochen gemeldet\./);
    });

    it("tells that a refund is settled", () => {
        expect(REFUND_TITLE).toBe("Als Erstattung gemeldet.");
        expect(refundText("PayPal")).toBe(
            "PayPal hat diese Gutschrift als Erstattung einer Zahlung gemeldet. MBM gleicht sie im Saldo aus, ebenso die Zahlung, die PayPal seither als abgelehnt meldet. In Auswertungen zählen beide mit ihrer Kategorie.",
        );
    });
});
