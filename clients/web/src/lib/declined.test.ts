import { describe, expect, it } from "vitest";
import { declinedText, declinedTitle } from "./declined";

describe("payment reported as rejected", () => {
    it("tells what the bank reported, rejected or cancelled, with the bank's name", () => {
        expect(declinedTitle("rejected")).toBe("Als abgelehnt gemeldet.");
        expect(declinedTitle("cancelled")).toBe("Als abgebrochen gemeldet.");
        expect(declinedText("rejected", "PayPal")).toBe(
            "PayPal hat diese Zahlung als abgelehnt gemeldet. Geld kann trotzdem geflossen sein: Banken melden so auch Zahlungen, die ganz oder teilweise erstattet wurden. MBM führt sie deshalb als Ausgabe. Gibt es eine Erstattung dazu, lass beide stehen. Lösche die Zahlung nur, wenn es keine Erstattung gibt und sie kein Geld bewegt hat.",
        );
        expect(declinedText("cancelled", "Die Bank")).toMatch(/^Die Bank hat diese Zahlung als abgebrochen gemeldet\./);
    });
});
