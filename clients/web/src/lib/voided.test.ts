import { describe, expect, it } from "vitest";
import { matchTxQuery, parseTxQuery, toTxQueryTarget } from "@mbm/shared";
import { voidedSearch, voidedText } from "./voided";

describe("hint at a rejected payment", () => {
    it("searches payments of the opposite amount in the 45 days before, without a name", () => {
        const q = voidedSearch({ amount: 1650, bookingDate: "2026-10-28" });
        expect(q).toBe("betrag=-16,50 datum>=2026-09-13 datum<=2026-10-28");
        const parsed = parseTxQuery(q);
        if (!parsed.ok || !parsed.query) throw new Error("no query");
        const hits = (amount: number, bookingDate: string) =>
            matchTxQuery(parsed.query!, toTxQueryTarget({ counterparty: "Laden", remittance: "", iban: null, amount, category: "", categoryPath: [], uncategorized: true, accountPath: [], accountIban: null, bookingDate }));
        expect(hits(-1650, "2026-10-10")).toBe(true);
        expect(hits(-1650, "2026-09-13")).toBe(true);
        expect(hits(1650, "2026-10-28")).toBe(false);
        expect(hits(-1650, "2026-09-12")).toBe(false);
        expect(hits(-1651, "2026-10-10")).toBe(false);
        expect(voidedSearch({ amount: 123456, bookingDate: "2026-03-01" })).toBe("betrag=-1234,56 datum>=2026-01-15 datum<=2026-03-01");
    });

    it("names the bank, the day and what it reported, or that the day is unknown", () => {
        expect(voidedText({ date: "2026-10-24", status: "rejected" }, "PayPal")).toBe(
            "PayPal hat am 24.10.2026 eine Zahlung an diese Gegenseite über denselben Betrag als abgelehnt gemeldet. MBM hat sie nicht übernommen.",
        );
        expect(voidedText({ date: "2026-10-24", status: "cancelled" }, "PayPal")).toContain("als abgebrochen gemeldet");
        expect(voidedText({ date: null, status: null }, "PayPal")).toBe(
            "PayPal hat bis 45 Tage vorher eine Zahlung an diese Gegenseite über denselben Betrag als abgelehnt oder abgebrochen gemeldet. MBM hat sie nicht übernommen.",
        );
    });
});
