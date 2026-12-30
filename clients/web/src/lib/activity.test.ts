import { describe, expect, it } from "vitest";
import { changeLine, isCreation, shownValue } from "./activity";

describe("values of the activity log", () => {
    it("shows raw values as the list does", () => {
        expect(shownValue("amount", -1250)).toEqual({ cents: -1250 });
        expect(shownValue("bookingDate", "2026-10-02")).toEqual({ text: "02.10.2026" });
        expect(shownValue("status", "pending")).toEqual({ text: "vorgemerkt" });
        expect(shownValue("category", null)).toEqual({ none: true });
        expect(shownValue("remittanceEdit", false)).toEqual({ text: "Wert der Bank" });
        expect(shownValue("remittance", "")).toEqual({ text: "leer" });
        expect(shownValue("counter", { ident: "4830175926", name: "Giro" })).toEqual({ text: "Giro (4830175926)" });
        expect(shownValue("counter", { ident: null, name: "Konto ohne Zugriff" })).toEqual({ text: "Konto ohne Zugriff" });
    });

    it("names the origin of a payment and its role", () => {
        expect(shownValue("funding", "payment:credit")).toEqual({ text: "Später bezahlen" });
        expect(shownValue("funding", "payment:balance:open")).toEqual({ text: "Guthaben, Vorschlag" });
        expect(shownValue("funding", "refund:none")).toEqual({ text: "Erstattung" });
        expect(shownValue("funding", "repayment:credit")).toEqual({ text: "Rückzahlung (Später bezahlen)" });
    });

    it("says what happened to the booking itself in words", () => {
        expect(changeLine({ field: "deleted", before: false, after: true })).toEqual({ label: "Zustand", statement: "gelöscht" });
        expect(changeLine({ field: "deleted", before: true, after: false })).toEqual({ label: "Zustand", statement: "wiederhergestellt" });
        expect(changeLine({ field: "purged", before: false, after: true })).toEqual({ label: "Zustand", statement: "endgültig gelöscht" });
        expect(changeLine({ field: "amount", before: -100, after: -200 })).toEqual({ label: "Betrag", before: { cents: -100 }, after: { cents: -200 } });
    });

    it("knows a new booking by its changes", () => {
        expect(isCreation([{ field: "bookingDate", before: null, after: "2026-10-02" }, { field: "amount", before: null, after: -100 }])).toBe(true);
        // A category given for the first time is a change, not a new booking
        expect(isCreation([{ field: "category", before: null, after: "Essen" }])).toBe(false);
        expect(isCreation([{ field: "amount", before: -50, after: -100 }])).toBe(false);
        expect(isCreation([])).toBe(false);
    });
});
