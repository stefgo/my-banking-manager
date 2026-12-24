import type { Account, Transaction, TxCounter } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { canLinkPair, canSetSource, counterDeleteText, counterTargets, counterToDelete, deleteText, hasLinkSymbol, linkTitle, originText, removeSettlementText, sourceChoice } from "./counter";

const tx = (over: Partial<Transaction> = {}) =>
    ({ id: 1, accountId: 1, bookingDate: "2026-11-10", amount: -5000, status: "booked", source: "bank", deletedAt: null, counter: null, returnOfId: null, returnedById: null, paidId: null, paidById: null, categoryId: null, categorySource: null, ...over }) as Transaction;
const other = (over: Partial<Transaction> = {}) => tx({ id: 2, accountId: 2, amount: 5000, ...over });
/** The pair of a booking: linked by the user with a booking on account 9, unless `over` says otherwise. */
const pair = (over: Partial<TxCounter> = {}): TxCounter => ({ transactionId: 9, accountId: 9, made: null, origin: "user", rule: null, edited: false, paidReleased: false, ...over });
/** A settlement in account 1: `self` the side MBM made, `other` the booking it settles. */
const settledBy = (made: "self" | "other", origin: TxCounter["origin"] = "user") => pair({ accountId: 1, made, origin });

describe("linking two bookings", () => {
    it("is offered for opposite amounts, on the same account as well", () => {
        expect(canLinkPair(tx(), other())).toBe(true);
        expect(canLinkPair(tx(), other({ accountId: 1 }))).toBe(true);
        expect(canLinkPair(tx(), tx({ amount: 5000 }))).toBe(false);
        for (const bad of [{ amount: 4999 }, { amount: -5000 }, { status: "pending" as const }, { deletedAt: "x" }, { counter: pair() }, { returnOfId: 9 }, { returnedById: 9 }])
            expect(canLinkPair(tx(), other(bad))).toBe(false);
        expect(canLinkPair(tx({ amount: 0 }), other({ amount: 0 }))).toBe(false);
    });
});

describe("making a counter booking by hand", () => {
    const acc = (id: number, over: Partial<Account> = {}) => ({ access: "manage", id, acceptsCounters: true, closedOn: null, ...over }) as Account;

    it("goes to another account that takes it, closed only for a booking before that day, as with a rule", () => {
        const accounts = [acc(1), acc(2), acc(3, { acceptsCounters: false }), acc(4, { closedOn: "2026-11-10" }), acc(5, { closedOn: "2026-11-11" })];
        expect(counterTargets(tx(), accounts).map((a) => a.id)).toEqual([2, 5]);
    });

    it("is not offered for a booking that cannot be linked: pending, 0, linked or part of a return", () => {
        for (const bad of [{ status: "pending" as const }, { amount: 0 }, { deletedAt: "x" }, { counter: pair() }, { returnOfId: 9 }, { returnedById: 9 }])
            expect(counterTargets(tx(bad), [acc(2)])).toEqual([]);
    });
});

describe("setting the origin of a payment", () => {
    const acc = (id: number, over: Partial<Account> = {}) => ({ access: "manage", id, connectionId: 7, closedOn: null, fundingActive: true, ...over }) as Account;
    const accounts = [acc(1), acc(2, { fundingActive: false })];
    const marks = (over: Partial<Transaction["marks"]>) => ({ marks: { declined: null, refund: false, transfer: null, ...over } });
    const pay = (over: Partial<Transaction> = {}) => tx({ ...marks({}), ...over });

    it("is offered for a payment on an account the matcher works on", () => {
        expect(canSetSource(pay(), accounts[0])).toBe(true);
        expect(canSetSource(pay({ counter: settledBy("other", "matcher") }), accounts[0])).toBe(true);
        expect(canSetSource(pay({ accountId: 2 }), accounts[1])).toBe(false);
        expect(canSetSource(pay(), undefined)).toBe(false);
        for (const bad of [{ amount: 0 }, { amount: 500 }, { status: "pending" as const }, { deletedAt: "x" }, { source: "manual" as const }, { counter: pair() }, marks({ refund: true }), marks({ transfer: "repayment" })])
            expect(canSetSource(pay(bad as Partial<Transaction>), accounts[0])).toBe(false);
    });

    it("of chosen bookings takes the payments that fit", () => {
        const choice = sourceChoice([pay({ id: 1 }), pay({ id: 2, amount: 1500 }), pay({ id: 3, accountId: 2 }), pay({ id: 4, amount: -200 })], accounts);
        expect(choice.ok.map((t) => t.id)).toEqual([1, 4]);
        expect(choice.skipped).toBe(2);
    });

    it("of chosen bookings skips a payment a counter booking pays: its proof stays", () => {
        const choice = sourceChoice([pay({ id: 1 }), pay({ id: 2, paidById: 7 })], accounts);
        expect(choice.ok.map((t) => t.id)).toEqual([1]);
        expect(choice.skipped).toBe(1);
    });
});

describe("a settlement by hand, from before „Andere Quelle“", () => {
    it("names both sides in the link symbol and when deleting", () => {
        expect(linkTitle(tx({ counter: settledBy("other") }), "Wallet")).toBe("Von dir im Saldo ausgeglichen");
        expect(linkTitle(tx({ counter: settledBy("self") }), "Wallet")).toBe("Von dir ausgeglichen");
        expect(deleteText(tx({ counter: settledBy("other") }))).toContain("Der Ausgleich dazu wird mit gelöscht.");
        expect(deleteText(tx({ source: "counter", counter: settledBy("self") }))).toContain("nicht mehr als ausgeglichen");
    });
});

describe("the link symbol", () => {
    it("says what kind of link it is and names the other account", () => {
        expect(linkTitle(tx({ counter: pair() }), "Tagesgeld")).toBe("Verknüpft mit Tagesgeld");
        expect(linkTitle(tx({ counter: pair({ origin: "auto" }) }), "Tagesgeld")).toBe("Automatisch verknüpft mit Tagesgeld");
        expect(linkTitle(tx({ counter: pair({ made: "other" }) }), "Bargeld")).toBe("Gegenbuchung in Bargeld");
        expect(linkTitle(tx({ counter: pair({ made: "self" }) }), "Giro")).toBe("Gegenbuchung zu Giro");
        expect(linkTitle(tx({ counter: pair() }), undefined)).toBe("Verknüpft mit einem anderen Konto");
        expect(linkTitle(tx({ counter: pair({ accountId: 3, origin: "rule", rule: { id: 4, name: "Kreditkarte" } }) }), "Kreditkarte")).toBe("Durch Regel „Kreditkarte“ verknüpft mit Kreditkarte");
        expect(linkTitle(tx({ counter: pair({ accountId: 1 }) }), "Girokonto")).toBe("Verknüpft im selben Konto");
    });

    it("marks „Bezahlt mit“ and „Bezahlt“ too, alone or after the counter booking", () => {
        expect(hasLinkSymbol(tx())).toBe(false);
        expect(hasLinkSymbol(tx({ paidById: 7 }))).toBe(true);
        expect(hasLinkSymbol(tx({ paidId: 7 }))).toBe(true);
        expect(linkTitle(tx({ paidById: 7 }), undefined)).toBe("Bezahlt mit einer Abbuchung");
        expect(linkTitle(tx({ paidId: 7, counter: pair({ made: "self" }) }), "Giro")).toBe("Gegenbuchung zu Giro; bezahlt eine Zahlung");
    });
});

describe("separating", () => {
    it("deletes the booking MBM made, whichever side is open, and of linked ones the other", () => {
        const origin = tx({ counter: pair({ made: "other" }) });
        const made = other({ counter: pair({ made: "self" }) });
        expect(counterToDelete(origin, made)).toBe(made);
        expect(counterToDelete(made, origin)).toBe(made);
        const [a, b] = [tx({ counter: pair() }), other({ counter: pair() })];
        expect(counterToDelete(a, b)).toBe(b);
        expect(counterToDelete(b, a)).toBe(a);
    });

    it("says whether it can be undone and what goes along", () => {
        expect(counterDeleteText(other({ source: "counter" }), tx())).toBe("Sie ist danach endgültig weg.");
        expect(counterDeleteText(other({}), tx())).toMatch(/^Du kannst sie unter Einstellungen → Gelöschte wiederherstellen, dann ohne Verknüpfung\.$/);
        const auto = { categoryId: 1, categorySource: "auto" as const };
        expect(counterDeleteText(other({ source: "counter", counter: pair({ made: "self" }), ...auto }), tx({ counter: pair({ made: "other" }), ...auto }))).toContain("verliert die Kategorie");
        expect(counterDeleteText(other({ source: "counter", counter: pair({ made: "self" }), ...auto }), tx({ counter: pair({ made: "other" }), categoryId: 1, categorySource: "manual" }))).not.toContain("verliert");
    });
});

describe("the question before deleting", () => {
    it("names what happens to the other side", () => {
        expect(deleteText(tx({ counter: pair({ made: "other" }) }))).toContain("wird mit gelöscht");
        expect(deleteText(tx({ counter: pair() }))).toContain("der andere Umsatz bleibt");
        expect(deleteText(tx({ source: "counter", counter: pair({ made: "self" }) }))).toMatch(/der andere Umsatz bleibt.*nicht rückgängig/);
        expect(deleteText(tx())).not.toContain("Verknüpfung");
    });
});

describe("settled by MBM: a payment reported as rejected, or a refund", () => {
    it("tells MBM made the settlement, in the link symbol, the origin and when removing it", () => {
        const settled = tx({ counter: settledBy("other", "matcher"), marks: { declined: "rejected", refund: false, transfer: null } });
        const entry = tx({ id: 2, amount: 5000, source: "matcher", counter: settledBy("self", "matcher") });
        expect(linkTitle(settled, "PayPal")).toBe("Von MBM im Saldo ausgeglichen");
        expect(linkTitle(entry, "PayPal")).toBe("Von MBM ausgeglichen");
        expect(originText(entry)).toBe("von MBM ausgeglichen");
        expect(originText(tx({ source: "counter", counter: settledBy("self") }))).toBe("von dir ausgeglichen");
        expect(originText(settled)).toBe("Abruf von der Bank");
        expect(originText(tx({ source: "counter", counter: pair({ made: "self" }) }))).toBe("als Gegenbuchung angelegt");
        expect(originText(tx({ source: "adjustment" }))).toBe("Saldo-Abgleich");
        expect(removeSettlementText(settled, entry)).toMatch(/^Der Ausgleich über \+50,00\s€ wird gelöscht und kommt auch beim nächsten Abruf nicht wieder\. Der Umsatz zählt danach wieder im Saldo; der Kontostand bleibt der der Bank\.$/);
        expect(removeSettlementText(tx({ counter: settledBy("other") }), undefined)).toMatch(/^Die Buchung „Unbekannt“ wird gelöscht\./);
    });
});
