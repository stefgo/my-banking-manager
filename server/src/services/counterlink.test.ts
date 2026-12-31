// The supplied rules on moves between own accounts, each case also compared with the fixed features
// they replaced (testing/fixedLinks.ts).

import { compileTopics, toTxQueryTarget, type RuleBooking, type SuppliedRuleKey, SUPPLIED_RULES } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { findPairs, type LinkBooking } from "../testing/fixedLinks.js";
import { counterSteps, planCounters, poolOf, type LinkPool } from "./rulelink.js";
import { SUPPLIED } from "./suppliedrules.js";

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

const TOPICS = compileTopics([{ id: 1, mode: "all", active: true }], SUPPLIED_RULES.map((supplied: SuppliedRuleKey, i) => ({ ...SUPPLIED[supplied], id: i + 1, topicId: 1, position: i, active: true, supplied })));
const FEATURE = ["", "reference", "iban"];

const booking = (b: LinkBooking): RuleBooking => ({
    accountId: b.accountId, counterpartyName: b.counterparty, ultimateParty: b.ultimateParty, remittance: b.remittance, bookingText: "", reference: b.reference, mandateId: "", creditorId: "",
    target: toTxQueryTarget({
        counterparty: b.counterparty, ultimateParty: b.ultimateParty, remittance: b.remittance, iban: b.iban, amount: b.amount, category: "", categoryPath: [], uncategorized: true, accountPath: [],
        accountNumber: b.accountIban, accountIban: b.accountIban, reference: b.reference, bookingDate: b.date, accountId: b.accountId,
    }),
});

type Pair = { outId: number; inId: number; feature: string };
/** The pairs of the rules, in the form of the fixed features. */
function run(...list: LinkBooking[]): { sure: Pair[]; ambiguous: Pair[] } {
    // A booking of 0 can never be linked and is not in the pool
    const pool = poolOf(list.filter((b) => b.amount !== 0).map((b) => ({ ...b, recordDate: b.date })), booking);
    const plan = planCounters(pool, TOPICS, counterSteps(pool as unknown as LinkPool, TOPICS), () => false);
    const result = {
        sure: plan.pairs.map((p) => ({ outId: p.id, inId: p.other, feature: FEATURE[p.ruleId]! })),
        ambiguous: [...plan.open].flatMap(([outId, o]) => o.others.map((inId) => ({ outId, inId, feature: FEATURE[o.ruleId]! }))),
    };
    const sorted = (pairs: Pair[]) => pairs.map((p) => `${p.outId}-${p.inId} ${p.feature}`).sort();
    const fixed = findPairs(list);
    expect({ sure: sorted(result.sure), ambiguous: sorted(result.ambiguous) }).toEqual({ sure: sorted(fixed.sure), ambiguous: sorted(fixed.ambiguous) });
    return result;
}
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

describe("compared with the fixed features", () => {
    it("finds the same pairs, sure and ambiguous, for random bookings", () => {
        // A fixed seed: a failure comes again
        let seed = 20261231;
        const random = (n: number) => {
            seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
            return (seed >> 8) % n;
        };
        const pick = <T,>(list: readonly T[]): T => list[random(list.length)]!;
        const accounts = [{ accountId: 1, accountIban: GIRO }, { accountId: 2, accountIban: SAVINGS }, { accountId: 3, accountIban: "DE12500105170648489890" }, { accountId: 4, accountIban: null }];
        let found = 0;
        let left = 0;
        for (let round = 0; round < 8000; round++) {
            const list = Array.from({ length: 2 + random(14) }, () =>
                tx({
                    ...pick(accounts),
                    amount: pick([-5000, 5000, -5000, 5000, -700, 700, 0]),
                    date: day(1 + random(pick([4, 12, 28]))),
                    iban: pick([null, null, GIRO, SAVINGS, SAVINGS.toLowerCase(), "DE12 5001 0517 0648 4898 90", FOREIGN, ""]),
                    reference: pick(["", "", "R1", "R2", "r1", " R1 ", "NOTPROVIDED"]),
                }),
            );
            const r = run(...list);
            found += r.sure.length;
            left += r.ambiguous.length;
        }
        expect(found).toBeGreaterThan(1000);
        expect(left).toBeGreaterThan(200);
    });
});
