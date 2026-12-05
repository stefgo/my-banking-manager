import { describe, expect, it } from "vitest";
import { rawText, storedValue, technicalJson } from "./technical";

describe("technical values", () => {
    it("names NULL and the empty text, keeps everything else", () => {
        expect(storedValue(null)).toEqual({ text: "NULL", empty: true });
        expect(storedValue("")).toEqual({ text: "leer", empty: true });
        expect(storedValue(0)).toEqual({ text: "0", empty: false });
        expect(storedValue("NOTPROVIDED")).toEqual({ text: "NOTPROVIDED", empty: false });
    });

    it("indents raw JSON and keeps a text that is no JSON", () => {
        expect(rawText(null)).toBeNull();
        expect(rawText("kein JSON")).toBe("kein JSON");
        expect(rawText({ declined: "rejected" })).toBe('{\n  "declined": "rejected"\n}');
    });

    it("copies the row with raw and the rows of the other tables", () => {
        const json = JSON.parse(technicalJson({ columns: { id: 7, amount: -1250 }, raw: { bookingText: "Lastschrift" }, createdByName: null, categories: [{ category_id: 3 }], edits: [] }));
        expect(json).toEqual({
            transactions: { id: 7, amount: -1250, raw: { bookingText: "Lastschrift" } },
            transaction_categories: [{ category_id: 3 }],
            transaction_edits: [],
        });
    });
});
