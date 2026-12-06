import { describe, expect, it } from "vitest";
import { DEFAULT_FUNDING_SETTINGS, FUNDING_FEATURES, learnWeights, partySimilarity, partyWords, runFunding, type FundingBalance, type FundingBooking, type FundingInput } from "./funding.js";

const TODAY = "2026-12-06";
/** Day `n` after 2026-06-01. */
const d = (n: number) => new Date(Date.UTC(2026, 5, 1 + n)).toISOString().slice(0, 10);
let nextId = 1;
const b = (role: FundingBooking["role"], day: number, amount: number, counterparty: string, over: Partial<FundingBooking> = {}): FundingBooking => ({
    id: nextId++,
    date: d(day),
    amount,
    counterparty,
    text: "",
    role,
    declined: false,
    statusKnown: true,
    settledByHand: false,
    ...over,
});
const payment = (day: number, amount: number, party: string, over: Partial<FundingBooking> = {}) => b("payment", day, amount, party, over);
const refund = (day: number, amount: number, party: string) => b("refund", day, amount, party);
const repayment = (day: number, amount: number) => b("repayment", day, amount, "PayPal");
const run = (bookings: FundingBooking[], over: Partial<FundingInput> = {}) => runFunding({ bookings, balances: [], today: TODAY, ...over });
const caseOf = (r: ReturnType<typeof run>, paymentId: number) => r.cases.find((c) => c.paymentId === paymentId)!;

describe("start knowledge", () => {
    it("books what migration 0033 booked where no feature has data", () => {
        const bookings: FundingBooking[] = [];
        // Rejected payments, fully and partly refunded, a few without a refund; refunds without a payment
        for (let i = 0; i < 12; i++) {
            const name = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliett", "Kilo", "Lima"][i]!;
            const p = payment(i * 7, -(1000 + i * 100), `${name} Shop GmbH`, {
                declined: true,
            });
            bookings.push(p);
            if (i % 3 === 0) bookings.push(refund(i * 7 + 3, 1000 + i * 100, `${name} Shop GmbH`));
            if (i % 3 === 1) bookings.push(refund(i * 7 + 5, 400, `${name} Shop`));
        }
        bookings.push(refund(100, 777, "Nobody Ltd"));
        bookings.push(payment(50, -2500, "Booked Shop")); // booked, no mark: not a case
        const r = run(bookings);
        expect(r.cases.length).toBe(13);
        for (const c of r.cases) {
            expect(c.priorOnly).toBe(true);
            expect(c.source).toBe("settled");
            expect(c.entries).toEqual(c.before);
        }
        // Every rejected payment and every refund is settled, nothing else
        const settled = r.cases.flatMap((c) => c.entries.map((e) => e.forId)).sort((x, y) => x - y);
        const marked = bookings.filter((x) => x.declined || x.role === "refund").map((x) => x.id);
        expect(settled).toEqual(marked);
    });
});

describe("pay later", () => {
    it("books the credit on the day of a purchase its repayment pays", () => {
        const p = payment(0, -8000, "Shop");
        const r = repayment(30, -8000);
        const res = run([p, r]);
        const c = caseOf(res, p.id);
        expect(c.source).toBe("credit");
        expect(c.repaymentId).toBe(r.id);
        expect(c.level).toBe("sure");
        expect(c.assigned).toBe(true);
        expect(c.priorOnly).toBe(false);
        expect(c.entries).toEqual([{ forId: p.id, amount: 8000, kind: "credit" }]);
        expect(c.before).toEqual([]);
    });

    it("finds a partly refunded purchase by the rest and books as 0033 did, named as credit", () => {
        const p = payment(0, -50000, "Big Shop", { declined: true });
        const e = refund(10, 40000, "Big Shop");
        const r = repayment(30, -10000);
        const res = run([p, e, r]);
        const c = caseOf(res, p.id);
        expect(c.source).toBe("credit");
        expect(c.refundIds).toEqual([e.id]);
        expect(c.repaymentId).toBe(r.id);
        expect(c.assigned).toBe(true);
        expect(c.entries.map((x) => [x.forId, x.amount])).toEqual(c.before.map((x) => [x.forId, x.amount]));
        expect(c.entries[0]!.kind).toBe("credit");
        expect(c.level).toBe("sure");
    });

    it("takes along a refund stage 1 left open where the rest then fits", () => {
        const older = payment(0, -50000, "Big Shop", { declined: true });
        const p = payment(35, -50000, "Big Shop", { declined: true });
        const e = refund(45, 40000, "Big Shop");
        const r = repayment(65, -10000);
        const res = run([older, p, e, r]);
        expect(res.refunds[0]!.paymentId).toBe(p.id);
        const c = caseOf(res, p.id);
        expect(c.source).toBe("credit");
        expect(c.refundIds).toEqual([e.id]);
        expect(c.repaymentId).toBe(r.id);
        // The older one stays rejected without a refund: settled as before
        expect(caseOf(res, older.id).source).toBe("settled");
    });

    it("leaves a repayment open where two purchases fit as well", () => {
        const a = payment(0, -3000, "Shop A");
        const bb = payment(0, -3000, "Shop B");
        const r = repayment(30, -3000);
        const res = run([a, bb, r]);
        const pairing = res.repayments[0]!;
        expect(pairing.paymentId).toBeNull();
        expect(pairing.best?.probability).toBeGreaterThan(0.3);
        expect(pairing.best?.probability).toBeLessThan(0.7);
        expect(res.cases).toEqual([]);
    });

    it("does not take a purchase whose debit came from the current account", () => {
        const p = payment(0, -3000, "Fancy Shop GmbH");
        const debit = b("debitCounter", 2, 3000, "Girokonto", {
            text: "Ihr Einkauf bei Fancy Shop",
        });
        const r = repayment(30, -3000);
        const res = run([p, debit, r]);
        expect(res.repayments[0]!.paymentId).toBeNull();
        expect(res.cases).toEqual([]);
    });

    it("prefers the purchase about 30 days before", () => {
        const near = payment(18, -2000, "Shop A");
        const right = payment(1, -2000, "Shop B");
        const r = repayment(31, -2000);
        const res = run([near, right, r]);
        expect(res.repayments[0]!.paymentId).toBe(right.id);
        expect(caseOf(res, right.id).source).toBe("credit");
    });
});

describe("bookings with a mark outside the cases", () => {
    it("keeps the settlement of a refund the user gave, a rejected refund and a rejected repayment", () => {
        const given = b("refund", 3, -1500, "Buyer"); // the user refunded someone: money out
        const rejectedRefund = b("refund", 5, 900, "Shop", { declined: true });
        const purchase = payment(0, -2000, "Shop");
        const rejectedRepayment = repayment(30, -2000);
        rejectedRepayment.declined = true;
        const res = run([given, rejectedRefund, purchase, rejectedRepayment]);
        expect(res.repayments).toEqual([]);
        expect(res.refunds).toEqual([]);
        const entries = res.cases.flatMap((c) => c.entries).sort((x, y) => x.forId - y.forId);
        expect(entries).toEqual([
            { forId: given.id, amount: 1500, kind: "settle" },
            { forId: rejectedRefund.id, amount: -900, kind: "settle" },
            { forId: rejectedRepayment.id, amount: 2000, kind: "settle" },
        ]);
        for (const c of res.cases) expect(c.entries).toEqual(c.before);
    });
});

describe("evidence against settling", () => {
    it("takes the balance where it dropped by the payment", () => {
        const p = payment(10, -10000, "Shop", { declined: true });
        const e = refund(20, 3000, "Shop");
        const balances: FundingBalance[] = [
            { day: d(9), amount: 50000 },
            { day: d(11), amount: 40000 },
        ];
        const c = caseOf(run([p, e], { balances }), p.id);
        expect(c.values.M5).toBe("drop");
        expect(c.source).toBe("balance");
        expect(c.priorOnly).toBe(false);
        expect(c.entries).toEqual([]);
        expect(c.before.length).toBe(2);
    });

    it("ignores the balance where other bookings lie between the fetches", () => {
        const p = payment(10, -10000, "Shop", { declined: true });
        const other = b("other", 10, 2000, "Someone");
        const balances: FundingBalance[] = [
            { day: d(9), amount: 50000 },
            { day: d(11), amount: 42000 },
        ];
        const c = caseOf(run([p, other], { balances }), p.id);
        expect(c.values.M5).toBeUndefined();
        expect(c.source).toBe("settled");
    });

    it("takes a debit where the refund was forwarded to the card", () => {
        const p = payment(0, -6000, "Shop", { declined: true });
        const debit = b("debitCounter", 1, 6000, "Karte", {
            text: "PAYPAL *SHOP",
        });
        const e = refund(10, 6000, "Shop");
        const back = b("debitCounter", 12, -6000, "Karte", {
            text: "PAYPAL *SHOP",
        });
        const c = caseOf(run([p, debit, e, back]), p.id);
        expect(c.values.M3).toBe("shop");
        expect(c.values.M8).toBe("yes");
        expect(c.source).toBe("debit");
        expect(c.entries).toEqual([]);
    });
});

describe("refunds", () => {
    it("does not give a refund to a booked payment of the same amount", () => {
        const p = payment(0, -4000, "Shop");
        const e = refund(5, 4000, "Shop");
        const res = run([p, e]);
        expect(res.refunds[0]!.paymentId).toBeNull();
        expect(res.refunds[0]!.best?.paymentId).toBe(p.id);
        const alone = res.cases.find((c) => c.paymentId === null)!;
        expect(alone.entries).toEqual([{ forId: e.id, amount: -4000, kind: "settle" }]);
    });

    it("gives a refund to an imported payment and settles both", () => {
        const p = payment(0, -4000, "Shop GmbH", { statusKnown: false });
        const e = refund(5, 4000, "Shop");
        const res = run([p, e]);
        expect(res.refunds[0]!.paymentId).toBe(p.id);
        const c = caseOf(res, p.id);
        expect(c.source).toBe("settled");
        expect(c.assigned).toBe(true);
        expect(c.entries.map((x) => x.forId).sort()).toEqual([p.id, e.id].sort());
        expect(c.before.map((x) => x.forId)).toEqual([e.id]);
    });

    it("never gives a payment more refunds than its amount", () => {
        const p = payment(0, -4000, "Shop", { declined: true });
        const e1 = refund(5, 3000, "Shop");
        const e2 = refund(6, 3000, "Shop");
        const res = run([p, e1, e2]);
        expect(res.refunds.filter((x) => x.paymentId === p.id).length).toBe(1);
    });

    it("leaves out a payment the user settled by hand", () => {
        const p = payment(0, -4000, "Shop", {
            declined: true,
            settledByHand: true,
        });
        const e = refund(5, 4000, "Shop");
        const c = caseOf(run([p, e]), p.id);
        expect(c.entries.map((x) => x.forId)).toEqual([e.id]);
    });
});

describe("learnWeights", () => {
    it("is the start knowledge without examples", () => {
        const w = learnWeights([]);
        const p1 = FUNDING_FEATURES.find((f) => f.key === "P1")!;
        expect(w.dist.refundPair.P1!.yes!.same).toBeCloseTo(p1.start.yes!.same!);
        expect(w.examples.source).toBe(0);
    });

    it("moves the distribution towards the examples, corrections more than quiet decisions", () => {
        const at33 = (weight: number, n: number) =>
            Array.from({ length: n }, () => ({
                task: "repaymentPair" as const,
                label: "yes",
                values: { M2: "33" },
                weight,
            }));
        const start = learnWeights([]).dist.repaymentPair.M2!.yes!["33"]!;
        const quiet = learnWeights(at33(0.25, 5)).dist.repaymentPair.M2!.yes!["33"]!;
        const corrected = learnWeights(at33(1, 5)).dist.repaymentPair.M2!.yes!["33"]!;
        expect(quiet).toBeGreaterThan(start);
        expect(corrected).toBeGreaterThan(quiet);
    });

    it("changes the decision once the user corrected enough", () => {
        // The user says three times: rejected and refunded, but the money came from the balance
        const examples = Array.from({ length: 6 }, () => ({
            task: "source" as const,
            label: "balance",
            values: {
                M4: "full",
                M7: "declined",
                M3: "none",
                M8: "no",
                R: "no",
            },
            weight: 1,
        }));
        const p = payment(0, -4000, "Shop", { declined: true });
        const e = refund(5, 4000, "Shop");
        expect(caseOf(run([p, e]), p.id).source).toBe("settled");
        expect(caseOf(run([p, e], { weights: learnWeights(examples) }), p.id).source).toBe("balance");
    });
});

describe("names", () => {
    it("compares names without legal forms", () => {
        expect(partyWords("Amazon EU S.à r.l.")).toEqual(["amazon"]);
        expect(partySimilarity("Amazon EU S.a.r.l.", "amazon")).toBe("same");
        expect(partySimilarity("Zalando SE", "Zalando Payments GmbH")).toBe("similar");
        expect(partySimilarity("Zalando", "Otto")).toBe("other");
        expect(partySimilarity("", "Otto")).toBe("other");
        expect(partySimilarity("Shop A", "Shop B")).toBe("similar");
        expect(partyWords("Shop A GmbH")).toEqual(["shop", "a"]);
    });
});

describe("determinism", () => {
    it("gives the same result for the same input", () => {
        const bookings = [payment(0, -3000, "A"), payment(0, -3000, "B"), repayment(30, -3000), payment(2, -5000, "C", { declined: true }), refund(9, 2000, "C")];
        expect(run(bookings)).toEqual(run(bookings));
        expect(DEFAULT_FUNDING_SETTINGS.assignLevel).toBe("likely");
    });
});
