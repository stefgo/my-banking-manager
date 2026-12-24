import { describe, expect, it } from "vitest";
import type { Transaction } from "@mbm/shared";
import { buildDayRows, buildRows, dayRowAtOrBefore, listOrder } from "./rows";

const tx = (id: number, date: string, amount: number, status: "booked" | "pending" = "booked"): Transaction => ({
    id, accountId: 1, bookingDate: date, valueDate: date, amount, counterpartyName: `T${id}`, ultimateParty: "", counterpartyIban: null, bookingText: "", reference: "", customerReference: "", bankReference: "", mandateId: "", creditorId: "", counterpartyBic: "", counterpartyAccount: "", counterpartyBankCode: "",
    remittance: "", status, source: "manual", importId: null, marks: { declined: null, refund: false, transfer: null }, counter: null, funding: null, paidId: null, paidById: null, counterDropped: null, isReturn: false, returnReason: "", returnOfId: null, returnedById: null, categoryId: null, categorySource: null, firstSeenAt: "", unread: false, edits: { counterparty: null, remittance: null }, original: null, deletedAt: null,
});

describe("buildDayRows", () => {
    it("names each day once and sums only days with several bookings, on their last one", () => {
        const rows = buildDayRows([tx(1, "2026-11-10", -100), tx(2, "2026-11-10", -50, "pending"), tx(3, "2026-11-10", 30), tx(4, "2026-11-08", -5)]);
        expect(rows.map((r) => [r.tx.id, r.day, r.daySum, r.inPending, r.booked])).toEqual([
            [2, "2026-11-10", undefined, true, false],
            [1, "2026-11-10", undefined, false, true],
            [3, undefined, -70, false, false],
            [4, "2026-11-08", undefined, false, false],
        ]);
    });
});

describe("buildRows", () => {
    it("bundles pending bookings on top and groups booked ones by month", () => {
        const rows = buildRows([tx(1, "2026-11-10", -100), tx(2, "2026-11-10", -50, "pending"), tx(3, "2026-11-10", 30), tx(4, "2026-11-08", -5), tx(5, "2026-10-31", -7), tx(6, "2025-10-31", -7)]);
        expect(rows.map((r) => (r.type === "head" ? `${r.label}${r.first ? ":first" : ""}` : `t${r.tx.id}`))).toEqual([
            "Vorgemerkt:first",
            "t2",
            "November 2026",
            "t1",
            "t3",
            "t4",
            "Oktober 2026",
            "t5",
            "Oktober 2025",
            "t6",
        ]);
    });

    it("names each day on its first booking and sums days with several on the last", () => {
        const rows = buildRows([tx(1, "2026-11-10", -100), tx(2, "2026-11-10", -50, "pending"), tx(3, "2026-11-10", 30), tx(4, "2026-11-08", -5)]);
        expect(rows.flatMap((r) => (r.type === "tx" ? [[r.tx.id, r.day, r.daySum]] : []))).toEqual([
            [2, "2026-11-10", undefined],
            [1, "2026-11-10", undefined],
            [3, undefined, -70],
            [4, "2026-11-08", undefined],
        ]);
    });

    it("sums several pending bookings in their head, one alone says it itself", () => {
        const head = (...items: Transaction[]) => buildRows(items)[0];
        expect(head(tx(1, "2026-11-10", -50, "pending"), tx(2, "2026-11-09", -20, "pending"))).toMatchObject({ label: "Vorgemerkt", sum: -70 });
        expect(head(tx(1, "2026-11-10", -50, "pending"))).not.toHaveProperty("sum");
    });

    it("gives a day its balance at the end of the day on its first booking, not a pending one", () => {
        const rows = buildRows([tx(1, "2026-11-10", -100), tx(3, "2026-11-10", -1), tx(2, "2026-11-10", -50, "pending"), tx(4, "2026-11-08", -5)], new Map([["2026-11-10", 900]]));
        expect(rows.flatMap((r) => (r.type === "tx" ? [[r.tx.id, r.balance]] : []))).toEqual([[2, undefined], [1, 900], [3, undefined], [4, undefined]]);
    });

    it("orders bookings for the keyboard like the list", () => {
        const items = [tx(1, "2026-11-10", 1), tx(2, "2026-11-09", 1, "pending")];
        expect(listOrder(items).map((t) => t.id)).toEqual([2, 1]);
        expect(buildRows(items).flatMap((r) => (r.type === "tx" ? [r.tx.id] : []))).toEqual([2, 1]);
    });
});

describe("dayRowAtOrBefore", () => {
    const rows = buildRows([tx(1, "2026-11-10", -1, "pending"), tx(2, "2026-11-10", -1), tx(6, "2026-11-10", -1), tx(7, "2026-11-04", -1), tx(3, "2026-10-31", -1), tx(4, "2026-10-02", -1), tx(5, "2026-09-15", -1)]);
    const at = (to: string) => rows[dayRowAtOrBefore(rows, to)]!.key;

    it("finds the newest day of the period, with the head of its month where it opens one", () => {
        expect(at("2026-11-30")).toBe("h2026-11");
        expect(at("2026-11-09")).toBe("t7");
        expect(at("2026-10-31")).toBe("h2026-10");
    });

    it("falls back to the next older day when the period has no bookings", () => {
        expect(at("2026-09-30")).toBe("h2026-09");
        expect(at("2026-10-30")).toBe("t4");
    });

    it("gives a period before every booking the oldest day", () => {
        expect(at("2026-09-14")).toBe("h2026-09");
    });

    it("finds nothing without booked days", () => {
        expect(dayRowAtOrBefore(buildRows([tx(1, "2026-11-10", -1, "pending")]), "2026-11-30")).toBe(-1);
    });
});
