import type { Transaction } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { canLinkPair, counterDeleteText, counterToDelete, deleteText, linkTitle } from "./counter";

const tx = (over: Partial<Transaction> = {}) =>
    ({ id: 1, accountId: 1, amount: -5000, status: "booked", source: "bank", deletedAt: null, counterTransactionId: null, counterRole: null, returnOfId: null, returnedById: null, categoryId: null, categorySource: null, ...over }) as Transaction;
const other = (over: Partial<Transaction> = {}) => tx({ id: 2, accountId: 2, amount: 5000, ...over });

describe("linking two bookings", () => {
    it("is offered for opposite amounts, on the same account as well", () => {
        expect(canLinkPair(tx(), other())).toBe(true);
        expect(canLinkPair(tx(), other({ accountId: 1 }))).toBe(true);
        expect(canLinkPair(tx(), tx({ amount: 5000 }))).toBe(false);
        for (const bad of [{ amount: 4999 }, { amount: -5000 }, { status: "pending" as const }, { deletedAt: "x" }, { counterTransactionId: 9 }, { returnOfId: 9 }, { returnedById: 9 }])
            expect(canLinkPair(tx(), other(bad))).toBe(false);
        expect(canLinkPair(tx({ amount: 0 }), other({ amount: 0 }))).toBe(false);
    });
});

describe("the link symbol", () => {
    it("says what kind of link it is and names the other account", () => {
        expect(linkTitle(tx({ counterRole: "linked" }), "Tagesgeld")).toBe("Verknüpft mit Tagesgeld");
        expect(linkTitle(tx({ counterRole: "linked", counterAuto: true }), "Tagesgeld")).toBe("Automatisch verknüpft mit Tagesgeld");
        expect(linkTitle(tx({ counterRole: "origin" }), "Bargeld")).toBe("Gegenbuchung in Bargeld");
        expect(linkTitle(tx({ counterRole: "created" }), "Giro")).toBe("Gegenbuchung zu Giro");
        expect(linkTitle(tx({ counterRole: "linked" }), undefined)).toBe("Verknüpft mit einem anderen Konto");
        expect(linkTitle(tx({ counterRole: "linked", counterAuto: true, counterAccountId: 3, counterRule: { id: 4, name: "Kreditkarte" } }), "Kreditkarte")).toBe("Durch Regel „Kreditkarte“ verknüpft mit Kreditkarte");
        expect(linkTitle(tx({ counterRole: "linked", counterAccountId: 1 }), "Girokonto")).toBe("Verknüpft im selben Konto");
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
        expect(counterDeleteText(other({}), tx())).toMatch(/^Du kannst sie unter Einstellungen → Gelöschte wiederherstellen, dann ohne Verknüpfung\.$/);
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
