import { describe, expect, it } from "vitest";
import { checkBooking, checkTxEdit, emptyBooking, type BookingValues } from "./bookingForm";

const filled = (over: Partial<BookingValues> = {}): BookingValues => ({ ...emptyBooking(1, "2026-12-18"), amount: "12,50", name: "Wochenmarkt", ...over });
const problems = (errors: Record<string, string | undefined>) => Object.fromEntries(Object.entries(errors).filter(([, e]) => e));

describe("a booking by hand", () => {
    it("is fine with account, amount, date and counterparty", () => {
        expect(problems(checkBooking(filled(), false))).toEqual({});
    });

    it("names every missing field, in the order of the form", () => {
        const errors = problems(checkBooking(emptyBooking(undefined, ""), false));
        expect(Object.keys(errors)).toEqual(["bk-acc", "bk-amount", "bk-date", "bk-name"]);
        expect(errors["bk-amount"]).toBe("Bitte einen Betrag größer als 0 eingeben.");
        expect(errors["bk-name"]).toBe("Bitte eine Gegenseite angeben.");
    });

    it("needs more than 0 when new, allows 0 when changed", () => {
        expect(checkBooking(filled({ amount: "0" }), false)["bk-amount"]).toBe("Bitte einen Betrag größer als 0 eingeben.");
        expect(checkBooking(filled({ amount: "0" }), true)["bk-amount"]).toBeUndefined();
        expect(checkBooking(filled({ amount: "abc" }), true)["bk-amount"]).toBe("Bitte einen Betrag eingeben.");
    });

    it("counts the counterparty without spaces around it and limits the texts", () => {
        expect(checkBooking(filled({ name: "   " }), false)["bk-name"]).toBe("Bitte eine Gegenseite angeben.");
        expect(checkBooking(filled({ name: ` ${"x".repeat(140)} ` }), false)["bk-name"]).toBeUndefined();
        expect(checkBooking(filled({ name: "x".repeat(141) }), false)["bk-name"]).toBe("Höchstens 140 Zeichen.");
        expect(checkBooking(filled({ purpose: "x".repeat(401) }), false)["bk-purpose"]).toBe("Höchstens 400 Zeichen.");
    });
});

describe("the change of a booking from the bank or a file", () => {
    it("allows emptied texts and an amount of 0", () => {
        expect(problems(checkTxEdit({ dir: "out", amount: "0", date: "2026-12-18", name: "", purpose: "" }))).toEqual({});
    });

    it("needs an amount and a date", () => {
        expect(problems(checkTxEdit({ dir: "out", amount: "", date: "", name: "", purpose: "" }))).toEqual({
            "tx-amount": "Bitte einen Betrag eingeben.",
            "tx-date": "Bitte ein Datum wählen.",
        });
    });
});
