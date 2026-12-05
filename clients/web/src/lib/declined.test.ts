import { describe, expect, it } from "vitest";
import { declinedText, declinedTitle } from "./declined";

describe("payment reported as rejected", () => {
    it("tells what the bank reported, rejected or cancelled, with the bank's name", () => {
        expect(declinedTitle("rejected")).toBe("Als abgelehnt gemeldet.");
        expect(declinedTitle("cancelled")).toBe("Als abgebrochen gemeldet.");
        expect(declinedText("rejected", "PayPal")).toBe(
            "PayPal hat diese Zahlung als abgelehnt gemeldet. MBM führt sie trotzdem als Ausgabe, wie die Bank sie geschickt hat. Hat sie kein Geld bewegt, lösche sie.",
        );
        expect(declinedText("cancelled", "Die Bank")).toMatch(/^Die Bank hat diese Zahlung als abgebrochen gemeldet\./);
    });
});
