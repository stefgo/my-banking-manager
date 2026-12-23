import { describe, expect, it } from "vitest";
import { DEFAULT_FUNDING_SETTINGS, FUNDING_FEATURES, learnWeights, partySimilarity, partyWords, reassess, runFunding, startCases, type FundingSection, type FundingBooking, type FundingDecided, type FundingInput } from "./funding.js";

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
const run = (bookings: FundingBooking[], over: Partial<FundingInput> = {}) => runFunding({ bookings, today: TODAY, ...over });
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
    it("takes the balance where its section has nothing left over", () => {
        const p = payment(10, -10000, "Shop", { declined: true });
        const e = refund(20, 3000, "Shop");
        const sections: FundingSection[] = [{ from: d(9), to: d(11), rest: 0, status: "proven" }];
        const c = caseOf(run([p, e], { sections }), p.id);
        expect(c.values.M5).toBe("drop");
        expect(c.source).toBe("balance");
        expect(c.priorOnly).toBe(false);
        expect(c.entries).toEqual([]);
        expect(c.before.length).toBe(2);
    });

    it("ignores a section still pending, and a rest that is not the amount", () => {
        const p = payment(10, -10000, "Shop", { declined: true });
        for (const sec of [{ from: d(9), to: d(11), rest: 0, status: "pending" as const }, { from: d(9), to: d(11), rest: 4000, status: "unproven" as const }]) {
            const c = caseOf(run([p], { sections: [sec] }), p.id);
            expect(c.values.M5).toBeUndefined();
            expect(c.source).toBe("settled");
        }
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

describe("cases decided already", () => {
    it("takes a fixed case as it is, and its bookings pair with nothing else", () => {
        const k1 = payment(0, -8000, "Shop A");
        const k2 = payment(5, -8000, "Shop B");
        const r = repayment(30, -8000);
        const res = run([k1, k2, r], { fixed: [{ id: 7, paymentId: k2.id, refundIds: [], repaymentId: r.id, source: "credit" }] });
        expect(res.cases).toHaveLength(1);
        expect(res.cases[0]).toMatchObject({ paymentId: k2.id, repaymentId: r.id, source: "credit", assigned: true, fixedId: 7, entries: [{ forId: k2.id, amount: 8000, kind: "credit" }] });
        expect(res.repayments).toEqual([]);
    });

    it("books nothing for a repayment the user says has no purchase", () => {
        const k = payment(0, -8000, "Shop");
        const r = repayment(30, -8000);
        const res = run([k, r], { fixed: [{ id: 3, paymentId: null, refundIds: [], repaymentId: r.id, source: null }] });
        expect(res.cases).toEqual([expect.objectContaining({ paymentId: null, repaymentId: r.id, entries: [], fixedId: 3 })]);
    });

    it("leaves out bookings of a fixed case that are gone", () => {
        const k = payment(0, -8000, "Shop", { declined: true });
        const res = run([k], { fixed: [{ id: 1, paymentId: k.id, refundIds: [999], repaymentId: null, source: "settled" }] });
        expect(res.cases).toEqual([expect.objectContaining({ paymentId: k.id, refundIds: [], fixedId: 1 })]);
        expect(run([], { fixed: [{ id: 1, paymentId: k.id, refundIds: [], repaymentId: null, source: "settled" }] }).cases).toEqual([]);
    });

    it("never chooses a pairing or a source the user threw out", () => {
        const k1 = payment(0, -8000, "Shop A");
        const k2 = payment(2, -8000, "Shop B");
        const r = repayment(30, -8000);
        expect(caseOf(run([k1, k2, r], { exclude: { repaymentPairs: [[r.id, k2.id]] } }), k1.id).repaymentId).toBe(r.id);
        const res = run([k1, r], { exclude: { sources: [[k1.id, "credit"]] } });
        expect(res.cases).toEqual([]);
        expect(res.repayments[0]!.candidates).toBe(0);
        const k = payment(0, -3000, "Shop C", { declined: true });
        const e = refund(4, 3000, "Shop C");
        expect(caseOf(run([k, e], { exclude: { refundPairs: [[e.id, k.id]] } }), k.id).refundIds).toEqual([]);
    });

    it("starts with one case per marked booking, as 0033", () => {
        const k = payment(0, -3000, "Shop", { declined: true });
        const e = refund(4, 3000, "Shop");
        const plain = payment(5, -100, "Other");
        expect(startCases([k, e, plain]).map((c) => [c.paymentId, c.refundIds, c.entries])).toEqual([
            [k.id, [], [{ forId: k.id, amount: 3000, kind: "settle" }]],
            [null, [e.id], [{ forId: e.id, amount: -3000, kind: "settle" }]],
        ]);
    });
});

describe("assessing again", () => {
    const decided = (over: Partial<FundingDecided> & { id: number }): FundingDecided => ({ paymentId: null, refundIds: [], repaymentId: null, source: "settled", madeBy: "auto", priorOnly: false, open: false, ...over });

    it("changes decisions of the start knowledge freely: two settled bookings become one case", () => {
        const k = payment(0, -3000, "Shop", { declined: true });
        const e = refund(4, 3000, "Shop");
        const out = reassess({ bookings: [k, e], today: TODAY }, [decided({ id: 1, paymentId: k.id, priorOnly: true }), decided({ id: 2, refundIds: [e.id], priorOnly: true })]);
        expect(out.result.cases.map((c) => [c.paymentId, c.refundIds])).toEqual([[k.id, [e.id]]]);
        expect(out.kept).toEqual([null]);
        expect(out.stale).toEqual([]);
    });

    it("keeps an unchanged decision and what the user decided", () => {
        const k = payment(0, -3000, "Shop", { declined: true });
        const k2 = payment(3, -500, "Other", { declined: true });
        const out = reassess({ bookings: [k, k2], today: TODAY }, [decided({ id: 1, paymentId: k.id, priorOnly: true }), decided({ id: 2, paymentId: k2.id, source: "balance", madeBy: "user" })]);
        expect(out.kept.sort()).toEqual([1, 2]);
        expect(out.result.cases.find((c) => c.paymentId === k2.id)).toMatchObject({ source: "balance", entries: [] });
    });

    it("holds an own decision that is still possible and marks it stale", () => {
        // Day 3 fits the bell worse than day 0, yet still above "possible"; neither reaches the level
        const k1 = payment(3, -8000, "Shop A");
        const k2 = payment(0, -8000, "Shop B");
        const r = repayment(30, -8000);
        const out = reassess({ bookings: [k1, k2, r], today: TODAY }, [decided({ id: 5, paymentId: k1.id, repaymentId: r.id, source: "credit" })]);
        expect(run([k1, k2, r]).repayments[0]!.options.map((o) => o.paymentId)).toEqual([k2.id, k1.id]);
        expect(out.stale).toEqual([5]);
        expect(out.result.cases).toEqual([expect.objectContaining({ paymentId: k1.id, repaymentId: r.id, fixedId: 5 })]);
    });

    it("changes an own decision that fell below possible where the new one reaches the level", () => {
        // The purchase got fully refunded: the repayment can no longer pay it
        const k1 = payment(0, -8000, "Shop A", { declined: true });
        const e = refund(10, 8000, "Shop A");
        const k2 = payment(2, -8000, "Shop B");
        const r = repayment(32, -8000);
        const out = reassess({ bookings: [k1, e, k2, r], today: TODAY }, [decided({ id: 5, paymentId: k1.id, repaymentId: r.id, source: "credit" })]);
        expect(out.stale).toEqual([]);
        expect(caseOf(out.result, k2.id)).toMatchObject({ repaymentId: r.id, source: "credit" });
        expect(out.kept.every((k) => k === null)).toBe(true);
    });

    it("changes an own decision where only its name changes: settled becomes credit with the same bookings", () => {
        const k = payment(0, -50000, "Big Shop", { declined: true });
        const e = refund(10, 40000, "Big Shop");
        const r = repayment(30, -10000);
        const out = reassess({ bookings: [k, e, r], today: TODAY }, [decided({ id: 9, paymentId: k.id, refundIds: [e.id] })]);
        expect(out.stale).toEqual([]);
        expect(caseOf(out.result, k.id)).toMatchObject({ source: "credit", repaymentId: r.id });
        expect(out.kept).toEqual([null]);
    });
});

describe("never on credit", () => {
    const decided = (over: Partial<FundingDecided> & { id: number }): FundingDecided => ({ paymentId: null, refundIds: [], repaymentId: null, source: "settled", madeBy: "auto", priorOnly: false, open: false, ...over });

    it("gives no repayment to a payment the user's search names, another purchase may take it", () => {
        const game = payment(0, -8000, "Game Store");
        const shop = payment(2, -8000, "Shop");
        const r = repayment(31, -8000);
        const res = run([game, shop, r], { neverCredit: new Set([game.id]) });
        expect(res.repayments[0]).toMatchObject({ paymentId: shop.id });
        expect(caseOf(res, shop.id).source).toBe("credit");
        expect(res.cases.some((c) => c.paymentId === game.id)).toBe(false);
    });

    it("leaves a rejected payment it names settled, marked for why", () => {
        const k = payment(0, -50000, "Game Store", { declined: true });
        const e = refund(10, 40000, "Game Store");
        const r = repayment(30, -10000);
        const c = caseOf(run([k, e, r], { neverCredit: new Set([k.id]) }), k.id);
        expect(c).toMatchObject({ source: "settled", repaymentId: null, neverCredit: true });
    });

    it("replaces an own credit it now rules out, keeps the user's", () => {
        const k = payment(0, -8000, "Game Store");
        const r = repayment(30, -8000);
        const own = reassess({ bookings: [k, r], today: TODAY, neverCredit: new Set([k.id]) }, [decided({ id: 3, paymentId: k.id, repaymentId: r.id, source: "credit" })]);
        expect(own.stale).toEqual([]);
        expect(own.result.cases.some((c) => c.paymentId === k.id)).toBe(false);
        const user = reassess({ bookings: [k, r], today: TODAY, neverCredit: new Set([k.id]) }, [decided({ id: 4, paymentId: k.id, repaymentId: r.id, source: "credit", madeBy: "user" })]);
        expect(caseOf(user.result, k.id)).toMatchObject({ source: "credit", fixedId: 4 });
    });
});

describe("a gap in the balance (C3)", () => {
    // Day 170 is 2026-11-18: younger than the window of the repayment on TODAY
    const gap = (from: number, to: number, rest: number): FundingSection => ({ from: d(from), to: d(to), rest, status: "unproven" });
    const decided = (over: Partial<FundingDecided> & { id: number }): FundingDecided => ({ paymentId: null, refundIds: [], repaymentId: null, source: "credit", madeBy: "auto", priorOnly: false, open: false, ...over });

    it("makes a case of a payment without a mark whose section lacks exactly its amount; open, nothing booked", () => {
        const p = payment(170, -8000, "Shop");
        const other = payment(171, -1200, "Other");
        const c = caseOf(run([p, other], { sections: [gap(168, 172, 8000)] }), p.id);
        expect(c).toMatchObject({ source: "credit", repaymentId: null, assigned: false, entries: [], priorOnly: false });
        expect(c.values).toMatchObject({ M5: "nodrop", R: "pending" });
        expect(run([p, other], { sections: [gap(168, 172, 8000)] }).cases.find((x) => x.paymentId === other.id)).toBeUndefined();
    });

    it("books the credit on the day of the purchase where the balance may close it", () => {
        const p = payment(170, -8000, "Shop");
        const c = caseOf(run([p], { sections: [gap(168, 172, 8000)], settings: { ...DEFAULT_FUNDING_SETTINGS, creditFromGap: true } }), p.id);
        expect(c).toMatchObject({ source: "credit", assigned: true, entries: [{ forId: p.id, amount: 8000, kind: "credit" }] });
    });

    it("makes no case where another choice of payments fits the gap as well", () => {
        const p = payment(170, -8000, "Shop");
        const twin = payment(171, -8000, "Twin");
        expect(run([p, twin], { sections: [gap(168, 172, 8000)] }).cases).toEqual([]);
        const a = payment(170, -5000, "A");
        const b2 = payment(171, -3000, "B");
        expect(run([p, a, b2], { sections: [gap(168, 172, 8000)] }).cases).toEqual([]);
    });

    it("takes the repayment when it comes: the same credit, now with its repayment", () => {
        const p = payment(140, -8000, "Shop");
        const r = repayment(170, -8000);
        const c = caseOf(run([p, r], { sections: [gap(138, 142, 8000)], settings: { ...DEFAULT_FUNDING_SETTINGS, creditFromGap: true } }), p.id);
        expect(c).toMatchObject({ source: "credit", repaymentId: r.id, assigned: true, entries: [{ forId: p.id, amount: 8000, kind: "credit" }] });
    });

    it("counts a repayment that may still come as no evidence, a missing one after the window against credit", () => {
        expect(caseOf(run([payment(170, -500, "Shop", { declined: true })]), nextId - 1).values.R).toBe("pending");
        expect(caseOf(run([payment(10, -500, "Shop", { declined: true })]), nextId - 1).values.R).toBe("no");
    });

    it("never takes away a credit still waiting for its repayment, and does not mark it stale", () => {
        const p = payment(10, -8000, "Shop");
        const out = reassess({ bookings: [p], today: TODAY, sections: [gap(8, 12, 8000)] }, [decided({ id: 7, paymentId: p.id })]);
        expect(out.stale).toEqual([]);
        expect(out.kept).toEqual([7]);
        expect(caseOf(out.result, p.id)).toMatchObject({ source: "credit", fixedId: 7, entries: [{ forId: p.id, amount: 8000, kind: "credit" }] });
    });
});

describe("another source", () => {
    const gap = (from: number, to: number, rest: number): FundingSection => ({ from: d(from), to: d(to), rest, status: "unproven" });

    it("is the proposal where the window passed without a repayment and the balance lacks the amount; never booked by itself", () => {
        const p = payment(10, -8000, "Gutscheinladen");
        for (const settings of [DEFAULT_FUNDING_SETTINGS, { ...DEFAULT_FUNDING_SETTINGS, creditFromGap: true, levels: { sure: 0.01, likely: 0.01, possible: 0.01 } }]) {
            const c = caseOf(run([p], { sections: [gap(8, 12, 8000)], settings }), p.id);
            expect(c).toMatchObject({ source: "external", assigned: false, entries: [] });
            expect(c.values).toMatchObject({ R: "no", M5: "nodrop" });
        }
    });

    it("leaves the proposal pay later while the repayment may still come", () => {
        const p = payment(170, -8000, "Shop");
        const c = caseOf(run([p], { sections: [gap(168, 172, 8000)] }), p.id);
        expect(c.source).toBe("credit");
        expect(c.alternatives.map((a) => a.source)).not.toContain("external");
    });

    it("takes no part without a fact for it: the start knowledge of rejected payments stays", () => {
        const p = payment(10, -500, "Shop", { declined: true });
        const c = caseOf(run([p]), p.id);
        expect(c.source).toBe("settled");
        expect([c.source, ...c.alternatives.map((a) => a.source)]).not.toContain("external");
    });

    it("takes part where the user chose it for the counterparty before", () => {
        const p = payment(10, -500, "Gutscheinladen", { declined: true });
        const c = caseOf(run([p], { partyHistory: new Map([["gutscheinladen", "external"]]) }), p.id);
        expect([c.source, ...c.alternatives.map((a) => a.source)]).toContain("external");
        expect(c.values.M6).toBe("external");
    });

    it("books as settled where the user decided it: the payment and each refund", () => {
        const p = payment(10, -5000, "Gutscheinladen");
        const e = refund(20, 1000, "Gutscheinladen");
        const c = caseOf(run([p, e], { fixed: [{ id: 3, paymentId: p.id, refundIds: [e.id], repaymentId: null, source: "external" }] }), p.id);
        expect(c).toMatchObject({ source: "external", assigned: true, fixedId: 3 });
        expect(c.entries).toEqual([
            { forId: p.id, amount: 5000, kind: "settle" },
            { forId: e.id, amount: -1000, kind: "settle" },
        ]);
    });

    it("has start knowledge for every feature of the origin", () => {
        for (const f of FUNDING_FEATURES.filter((x) => x.task === "source")) {
            const dist = f.start.external!;
            expect(Object.keys(dist).sort()).toEqual([...f.values].sort());
            expect(Object.values(dist).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
        }
    });
});

describe("a debit that paid the payment", () => {
    const paidCase = (debitAmount: number) => {
        const p = payment(1, -10000, "Spielwerk", { declined: true });
        const e = refund(9, 10000, "Spielwerk");
        const counter = b("debitCounter", 3, debitAmount, "Girokonto", { paid: p.id });
        p.paid = counter.id;
        return { c: caseOf(run([p, e, counter]), p.id), counter };
    };

    it("proves the debit, books nothing, and names the part a smaller counter booking paid", () => {
        const { c, counter } = paidCase(7000);
        expect(c).toMatchObject({ source: "debit", probability: 1, assigned: true, paidBy: counter.id, paidAmount: 7000, entries: [] });
    });

    it("has no part where the counter booking paid the whole amount", () => {
        const { c } = paidCase(10000);
        expect(c.paidAmount).toBeUndefined();
        expect(c.source).toBe("debit");
    });
});

describe("every source thrown out", () => {
    it.each([true, false])("leaves the case open with another source as the proposal (declined: %s)", (declined) => {
        const p = payment(180, -5000, "Shop", { declined });
        const sections: FundingSection[] = declined ? [] : [{ from: d(170), to: d(182), rest: 5000, status: "unproven" }];
        const sources = (["credit", "balance", "debit", "settled"] as const).map((x) => [p.id, x] as const);
        const c = caseOf(run([p], { sections, exclude: { sources } }), p.id);
        expect(c).toMatchObject({ source: "external", assigned: false, priorOnly: false, probability: 0, level: "low", alternatives: [] });
        // Nothing new is booked for it
        expect(c.entries).toEqual(c.before);
    });
});
