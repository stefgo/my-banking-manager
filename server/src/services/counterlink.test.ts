import { describe, expect, it } from "vitest";
import { findPairs, type LinkBooking } from "./counterlink.js";

const GIRO = "DE02370502990001234567";
const SAVINGS = "DE89370400440532013000";
const FOREIGN = "DE75512108001245126199";

let next = 1;
const tx = (over: Partial<LinkBooking>): LinkBooking => ({
    id: next++, accountId: 1, accountIban: GIRO, amount: -5000, date: "2026-11-10", counterparty: "", ultimateParty: "", remittance: "", iban: null, reference: "", ...over,
});
const giro = (over: Partial<LinkBooking> = {}) => tx(over);
const savings = (over: Partial<LinkBooking> = {}) => tx({ accountId: 2, accountIban: SAVINGS, amount: 5000, ...over });
const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
const run = (...list: LinkBooking[]) => findPairs(list);
const sure = (...list: LinkBooking[]) => run(...list).sure.map((p) => [p.outId, p.inId, p.feature]);
const open = (...list: LinkBooking[]) => run(...list).ambiguous.map((p) => [p.outId, p.inId]);

describe("IBAN", () => {
    it("pairs when either side names the other's account, however it is written", () => {
        const a = giro({ iban: "de89 3704 0044 0532 0130 00" });
        const b = savings();
        expect(sure(a, b)).toEqual([[a.id, b.id, "iban"]]);
        const c = giro();
        const d = savings({ iban: GIRO });
        expect(sure(c, d)).toEqual([[c.id, d.id, "iban"]]);
    });

    it("pairs up to 5 days apart, in both directions", () => {
        for (const n of [5, 15]) expect(sure(giro({ iban: SAVINGS }), savings({ date: day(n) }))).toHaveLength(1);
        for (const n of [4, 16]) expect(sure(giro({ iban: SAVINGS }), savings({ date: day(n) }))).toEqual([]);
    });

    it("pairs nothing the other side contradicts", () => {
        expect(sure(giro({ iban: SAVINGS }), savings({ iban: FOREIGN }))).toEqual([]);
        expect(sure(giro({ iban: FOREIGN }), savings({ iban: GIRO }))).toEqual([]);
        expect(sure(giro({ iban: SAVINGS }), savings({ iban: GIRO }))).toHaveLength(1);
        // Without an IBAN of its own the first account cannot be contradicted
        expect(sure(giro({ iban: SAVINGS, accountIban: null }), savings({ iban: FOREIGN }))).toHaveLength(1);
    });

    it("needs opposite amounts, two accounts and a feature", () => {
        expect(sure(giro({ iban: SAVINGS }), savings({ amount: 4999 }))).toEqual([]);
        expect(sure(giro({ iban: SAVINGS }), savings({ amount: -5000 }))).toEqual([]);
        expect(sure(giro({ iban: GIRO }), giro({ amount: 5000 }))).toEqual([]);
        expect(sure(giro({ iban: SAVINGS, amount: 0 }), savings({ amount: 0 }))).toEqual([]);
        expect(sure(giro({ counterparty: "Anna" }), savings({ counterparty: "Anna" }))).toEqual([]);
        expect(sure(giro({ reference: "R1" }), savings({ reference: "R1" }))).toEqual([]);
    });
});

describe("reference", () => {
    it("widens the days to 10 with the same reference and an IBAN", () => {
        const a = giro({ iban: SAVINGS, reference: "MBM-1" });
        const b = savings({ date: day(20), reference: "MBM-1" });
        expect(sure(a, b)).toEqual([[a.id, b.id, "reference"]]);
        expect(sure(a, savings({ date: day(21), reference: "MBM-1" }))).toEqual([]);
        expect(sure(a, savings({ date: day(20), reference: "MBM-2" }))).toEqual([]);
        for (const reference of ["", "NOTPROVIDED", "notprovided "]) expect(sure(giro({ iban: SAVINGS, reference }), savings({ date: day(20), reference }))).toEqual([]);
    });

    it("goes before a nearer booking with another reference", () => {
        const a = giro({ iban: SAVINGS, reference: "R1" });
        const near = savings({ reference: "R2" });
        const same = savings({ date: day(13), reference: "R1" });
        expect(sure(a, near, same)).toEqual([[a.id, same.id, "reference"]]);
    });
});

describe("several that fit", () => {
    it("takes the nearest day, seen from both sides", () => {
        const [a1, a2] = [giro({ iban: SAVINGS, date: day(1) }), giro({ iban: SAVINGS, date: day(4) })];
        const [b1, b2] = [savings({ date: day(2) }), savings({ date: day(5) })];
        expect(sure(a1, a2, b1, b2).sort()).toEqual([[a1.id, b1.id, "iban"], [a2.id, b2.id, "iban"]]);
        // b is nearest to a1, but a2 is nearer to b
        const b = savings({ date: day(3) });
        expect(sure(a1, a2, b)).toEqual([[a2.id, b.id, "iban"]]);
        expect(open(a1, a2, b)).toEqual([]);
    });

    it("leaves equally near ones open", () => {
        const [a1, a2] = [giro({ iban: SAVINGS, date: day(1) }), giro({ iban: SAVINGS, date: day(3) })];
        const b = savings({ date: day(2) });
        expect(sure(a1, a2, b)).toEqual([]);
        expect(open(a1, a2, b)).toEqual([[a1.id, b.id], [a2.id, b.id]]);
        // Two on one day, one on the other
        const twins = [giro({ iban: SAVINGS }), giro({ iban: SAVINGS }), savings()];
        expect(sure(...twins)).toEqual([]);
        expect(open(...twins)).toHaveLength(2);
    });

    it("pairs interchangeable ones by id, and only those", () => {
        const [a1, a2, b1, b2] = [giro({ iban: SAVINGS }), giro({ iban: SAVINGS }), savings({ date: day(11) }), savings({ date: day(11) })];
        expect(sure(a2, b2, a1, b1).sort()).toEqual([[a1.id, b1.id, "iban"], [a2.id, b2.id, "iban"]]);
        const other = savings({ date: day(11), accountId: 3 });
        expect(sure(a1, a2, b1, other)).toEqual([]);
        expect(open(a1, a2, b1, other)).toHaveLength(4);
    });

    it("settles what a pair leaves over", () => {
        const [a1, a2] = [giro({ iban: SAVINGS, date: day(1) }), giro({ iban: SAVINGS, date: day(3) })];
        const [b2, b3] = [savings({ date: day(3) }), savings({ date: day(5) })];
        expect(sure(a1, a2, b2, b3).sort()).toEqual([[a1.id, b3.id, "iban"], [a2.id, b2.id, "iban"]]);
    });
});

describe("without an IBAN", () => {
    it("pairs nothing: amount, day and texts alone are no feature", () => {
        const d = giro({ amount: -3000, date: day(12), counterparty: "PayPal Europe S.a.r.l. et Cie S.C.A", iban: "LU89751000135104200E" });
        expect(sure(tx({ accountId: 9, accountIban: null, amount: 3000, counterparty: "Girokonto" }), d)).toEqual([]);
    });
});

describe("many bookings", () => {
    it("stays fast with 10,000, also of one amount", () => {
        const list: LinkBooking[] = [];
        for (let i = 0; i < 5000; i++) {
            const date = new Date(Date.UTC(2015, 0, 1 + Math.floor(i / 2))).toISOString().slice(0, 10);
            list.push(giro({ date, iban: SAVINGS }), savings({ date }));
        }
        const start = performance.now();
        const result = run(...list);
        expect(result.sure).toHaveLength(5000);
        expect(performance.now() - start).toBeLessThan(2000);
    });
});
