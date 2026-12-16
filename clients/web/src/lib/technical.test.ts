import { describe, expect, it } from "vitest";
import { rawView, storedValue, technicalJson } from "./technical";

describe("technical values", () => {
    it("names NULL and the empty text, keeps everything else", () => {
        expect(storedValue(null)).toEqual({ text: "NULL", empty: true });
        expect(storedValue("")).toEqual({ text: "leer", empty: true });
        expect(storedValue(0)).toEqual({ text: "0", empty: false });
        expect(storedValue("NOTPROVIDED")).toEqual({ text: "NOTPROVIDED", empty: false });
    });

    it("shows raw of older versions as indented JSON and keeps a text that is no JSON", () => {
        expect(rawView(null)).toBeNull();
        expect(rawView("kein JSON")).toEqual({ format: null, text: "kein JSON" });
        expect(rawView({ declined: "rejected" })).toEqual({ format: null, text: '{\n  "declined": "rejected"\n}' });
        expect(rawView({ format: "unbekannt", data: 1 })).toEqual({ format: null, text: '{\n  "format": "unbekannt",\n  "data": 1\n}' });
    });

    it("shows what the bank sent under its format: text as it is, other data as indented JSON", () => {
        expect(rawView({ format: "mt940", data: ":61:2602010201D5,00NMSCNONREF\n:86:005?00Lastschrift" })).toEqual({ format: "MT940", text: ":61:2602010201D5,00NMSCNONREF\n:86:005?00Lastschrift" });
        expect(rawView({ format: "enablebanking", data: { status: "BOOK" } })).toEqual({ format: "PSD2 (Enable Banking)", text: '{\n  "status": "BOOK"\n}' });
        expect(rawView({ format: "vwbank", data: { Id: "1" } })).toEqual({ format: "VW Bank (Online-Banking)", text: '{\n  "Id": "1"\n}' });
        expect(rawView({ format: "camt", omitted: "too_large" })).toEqual({ format: "camt", text: "Nicht gespeichert: größer als 64 KiB." });
    });

    it("shows a row of a CSV file as its cells under their header", () => {
        const raw = { format: "csv", data: { line: 2, cells: [["Datum", "01.02.2026"], ["Betrag", "-5,00"]] } };
        expect(rawView(raw)).toEqual({ format: "CSV-Datei", text: "Zeile 2\nDatum: 01.02.2026\nBetrag: -5,00" });
    });

    it("copies the row with raw and the rows of the other tables", () => {
        const json = JSON.parse(
            technicalJson({
                booking: { id: 7, amount: -1250 },
                record: { id: 7, amount: -1250, source: "bank" },
                raw: { bookingText: "Lastschrift" },
                createdByName: null,
                links: [{ id: 1, kind: "counter", from_id: 8, to_id: 7 }],
                fundingMembers: [],
                categories: [{ category_id: 3 }],
                edits: [],
            }),
        );
        expect(json).toEqual({
            transactions: { id: 7, amount: -1250 },
            transaction_records: { id: 7, amount: -1250, source: "bank", raw: { bookingText: "Lastschrift" } },
            transaction_links: [{ id: 1, kind: "counter", from_id: 8, to_id: 7 }],
            funding_decision_members: [],
            transaction_categories: [{ category_id: 3 }],
            transaction_edits: [],
        });
    });
});
