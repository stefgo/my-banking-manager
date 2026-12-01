import type { Category, Transaction } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { canLinkPair, counterDeleteText, counterToDelete, deleteText, linkPreset } from "./counter";

const tx = (over: Partial<Transaction> = {}) =>
    ({ id: 1, accountId: 1, amount: -5000, status: "booked", source: "bank", deletedAt: null, counterTransactionId: null, counterRole: null, returnOfId: null, returnedById: null, fundedById: null, categoryId: null, categorySource: null, ...over }) as Transaction;
const other = (over: Partial<Transaction> = {}) => tx({ id: 2, accountId: 2, amount: 5000, ...over });
const categories = (...cs: Partial<Category>[]) => new Map(cs.map((c) => [c.id!, { excludedFromStats: false, counterDefault: false, ...c } as Category]));

describe("linking two bookings", () => {
    it("is offered for opposite amounts on two accounts only", () => {
        expect(canLinkPair(tx(), other())).toBe(true);
        for (const bad of [{ accountId: 1 }, { amount: 4999 }, { amount: -5000 }, { status: "pending" as const }, { deletedAt: "x" }, { counterTransactionId: 9 }, { returnOfId: 9 }, { returnedById: 9 }])
            expect(canLinkPair(tx(), other(bad))).toBe(false);
        expect(canLinkPair(tx({ amount: 0 }), other({ amount: 0 }))).toBe(false);
    });

    it("starts with the preset, or unchanged when both already count in no figures", () => {
        const cats = categories({ id: 1, counterDefault: true, excludedFromStats: true }, { id: 2, excludedFromStats: true }, { id: 3 });
        expect(linkPreset(tx(), other(), cats)).toBe(1);
        expect(linkPreset(tx({ categoryId: 2 }), other({ categoryId: 1 }), cats)).toBeNull();
        expect(linkPreset(tx({ categoryId: 2 }), other({ categoryId: 3 }), cats)).toBe(1);
        expect(linkPreset(tx({ categoryId: 2 }), undefined, cats)).toBe(1);
        expect(linkPreset(tx(), other(), categories({ id: 3 }))).toBeNull();
    });
});

describe("separating", () => {
    it("deletes the booking MBM made, whichever side is open, and of linked ones the other", () => {
        const origin = tx({ counterRole: "origin" });
        const made = other({ counterRole: "created" });
        expect(counterToDelete(origin, made)).toBe(made);
        expect(counterToDelete(made, origin)).toBe(made);
        const [a, b] = [tx({ counterRole: "linked" }), other({ counterRole: "linked" })];
        expect(counterToDelete(a, b)).toBe(b);
        expect(counterToDelete(b, a)).toBe(a);
    });

    it("says whether it can be undone and what goes along", () => {
        expect(counterDeleteText(other({ source: "manual" }), tx())).toBe("Sie ist danach endgültig weg.");
        expect(counterDeleteText(other({ fundedById: 4 }), tx())).toMatch(/Gelöschte wiederherstellen.*ergänzte Buchung/);
        const auto = { categoryId: 1, categorySource: "auto" as const };
        expect(counterDeleteText(other({ source: "manual", counterRole: "created", ...auto }), tx({ counterRole: "origin", ...auto }))).toContain("verliert die Kategorie");
        expect(counterDeleteText(other({ source: "manual", counterRole: "created", ...auto }), tx({ counterRole: "origin", categoryId: 1, categorySource: "manual" }))).not.toContain("verliert");
    });
});

describe("the question before deleting", () => {
    it("names what happens to the other side", () => {
        expect(deleteText(tx({ counterRole: "origin" }))).toContain("wird mit gelöscht");
        expect(deleteText(tx({ counterRole: "linked" }))).toContain("der andere Umsatz bleibt");
        expect(deleteText(tx({ source: "manual", counterRole: "created" }))).toMatch(/der andere Umsatz bleibt.*nicht rückgängig/);
        expect(deleteText(tx())).not.toContain("Verknüpfung");
    });
});
