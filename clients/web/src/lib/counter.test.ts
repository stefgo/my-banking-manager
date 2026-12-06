import type { Account, Transaction } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { canLinkPair, canSettle, counterDeleteText, counterToDelete, deleteText, linkTitle, originText, removeSettlementText, settleChoice } from "./counter";

const tx = (over: Partial<Transaction> = {}) =>
    ({ id: 1, accountId: 1, amount: -5000, status: "booked", source: "bank", deletedAt: null, counterTransactionId: null, counterRole: null, settlement: null, returnOfId: null, returnedById: null, categoryId: null, categorySource: null, ...over }) as Transaction;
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

describe("settling with an unknown booking", () => {
    const acc = (id: number, over: Partial<Account> = {}) => ({ id, connectionId: 7, closedOn: null, ...over }) as Account;
    const accounts = [acc(1), acc(2, { connectionId: null }), acc(3, { closedOn: "2026-11-30" })];

    it("is offered for a linkable booking on an open account with a bank balance", () => {
        expect(canSettle(tx(), accounts[0])).toBe(true);
        expect(canSettle(tx({ accountId: 2 }), accounts[1])).toBe(false);
        expect(canSettle(tx({ accountId: 3 }), accounts[2])).toBe(false);
        expect(canSettle(tx(), undefined)).toBe(false);
        for (const bad of [{ amount: 0 }, { status: "pending" as const }, { deletedAt: "x" }, { counterTransactionId: 9 }, { returnOfId: 9 }, { returnedById: 9 }]) expect(canSettle(tx(bad), accounts[0])).toBe(false);
    });

    it("of chosen bookings takes those that fit, with their sum", () => {
        const choice = settleChoice([tx({ id: 1 }), tx({ id: 2, amount: 1500 }), tx({ id: 3, accountId: 2 }), tx({ id: 4, counterTransactionId: 9 })], accounts);
        expect(choice.ok.map((t) => t.id)).toEqual([1, 2]);
        expect(choice).toMatchObject({ sum: -3500, skipped: 2 });
    });

    it("names both sides in the link symbol and when deleting", () => {
        expect(linkTitle(tx({ counterRole: "origin", settlement: "settled", counterAccountId: 1 }), "Wallet")).toBe("Mit unbekannter Buchung ausgeglichen");
        expect(linkTitle(tx({ counterRole: "created", settlement: "entry", counterAccountId: 1 }), "Wallet")).toBe("Von dir ausgeglichen");
        expect(deleteText(tx({ counterRole: "origin", settlement: "settled" }))).toContain("Der Ausgleich dazu wird mit gelöscht.");
        expect(deleteText(tx({ source: "manual", counterRole: "created", settlement: "entry" }))).toContain("nicht mehr als ausgeglichen");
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

describe("settled by MBM: a payment reported as rejected, or a refund", () => {
    it("tells MBM made the settlement, in the link symbol, the origin and when removing it", () => {
        const settled = tx({ counterRole: "origin", settlement: "settled", counterAccountId: 1, autoSettled: true, declined: "rejected" });
        const entry = tx({ id: 2, amount: 5000, source: "manual", counterRole: "created", settlement: "entry", counterAccountId: 1, autoSettled: true });
        expect(linkTitle(settled, "PayPal")).toBe("Von MBM im Saldo ausgeglichen");
        expect(linkTitle(entry, "PayPal")).toBe("Von MBM ausgeglichen");
        expect(originText(entry)).toBe("von MBM ausgeglichen");
        expect(originText(tx({ settlement: "entry", source: "manual" }))).toBe("von dir ausgeglichen");
        expect(originText(settled)).toBe("Abruf von der Bank");
        expect(removeSettlementText(settled, entry)).toMatch(/^Der Ausgleich über \+50,00\s€ wird gelöscht und kommt auch beim nächsten Abruf nicht wieder\. Der Umsatz zählt danach wieder im Saldo; der Kontostand bleibt der der Bank\.$/);
        expect(removeSettlementText(tx({ settlement: "settled" }), undefined)).toMatch(/^Die Buchung „Unbekannt“ wird gelöscht\./);
    });
});
