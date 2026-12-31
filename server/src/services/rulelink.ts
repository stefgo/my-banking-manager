// The counter bookings of the rules: which bookings "Mit Gegenbuchung verknüpfen" links, and which get
// one from "Gegenbuchung anlegen". Nothing here writes; the fetch, a rule run, "Umsätze verknüpfen"
// and the sample of the rule form all take what `planCounters` decides.
//
// The rules go one after the other, topic by topic; each takes the bookings no rule above it settled.
// The other side always has the opposite amount, the rule's search decides everything else.
// - A search that finds nothing leaves the booking to the next rule.
// - One that finds several links nothing ("none"), or the booking on the nearest day ("nearest"). With
//   "none" nothing else may compete either: no other booking finds one of the two, and the other
//   side's own rule finds nothing but this booking.
// - What stays open that way is for the user to decide: no rule below links or makes anything there.
//
// Returns and balance adjustments are never linked by a rule.

import { addDaysIso, daysBetween, evaluateTopics, matchTxQuery, txQueryDays, type CompiledTopic, type RuleBooking, type RuleCounterSide, type RuleCounterStep, type RuleResult, type TxQueryRef } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { readBookings, type Booking } from "./bookingview.js";
import type { RuleBookingInput, StoredRule } from "./rules.js";
import { linkCandidate } from "./bookingsql.js";

/** What the planner reads of a booking. */
export type LinkRow = Pick<Booking, "id" | "accountId" | "amount" | "recordDate">;

/** The bookings that can be linked, prepared for the rules and the searches. */
export interface LinkPool<B extends LinkRow = Booking> {
    rows: ReadonlyMap<number, B>;
    bookings: ReadonlyMap<number, RuleBooking>;
    /** By signed amount, each list in the order of the bank's day. */
    byAmount: ReadonlyMap<number, B[]>;
}

export function poolOf<B extends LinkRow>(rows: readonly B[], book: (b: B) => RuleBooking): LinkPool<B> {
    const byAmount = new Map<number, B[]>();
    for (const r of rows) {
        const list = byAmount.get(r.amount);
        if (list) list.push(r);
        else byAmount.set(r.amount, [r]);
    }
    for (const list of byAmount.values()) list.sort((a, b) => (a.recordDate < b.recordDate ? -1 : a.recordDate > b.recordDate ? 1 : a.id - b.id));
    return { rows: new Map(rows.map((r) => [r.id, r])), bookings: new Map(rows.map((r) => [r.id, book(r)])), byAmount };
}

/** The bookings a rule can link; with `amounts` only those of these amounts, either sign. */
export function linkPool(db: Db, book: (b: RuleBookingInput) => RuleBooking, amounts?: readonly number[]): LinkPool {
    const where = `${linkCandidate("t")} AND t.is_return = 0 AND t.source <> 'adjustment'`;
    const rows = amounts ? readBookings(db, { where: `${where} AND abs(t.amount) IN (SELECT value FROM json_each(?))` }, JSON.stringify(amounts)) : readBookings(db, { where });
    return poolOf(rows, book);
}

/** The bookings of the pool the link of a rule finds for booking `b`: opposite amount, then its search. */
function findOthers(pool: LinkPool<LinkRow>, b: LinkRow, link: NonNullable<RuleResult["link"]>): number[] {
    const list = pool.byAmount.get(-b.amount) ?? [];
    const ref: TxQueryRef = { amount: b.amount, date: b.recordDate, accountId: b.accountId, values: link.values, self: pool.bookings.get(b.id)!.target };
    const { from, to } = txQueryDays(link.node);
    const last = to === null ? null : addDaysIso(b.recordDate, to);
    let i = 0;
    if (from !== null) {
        const first = addDaysIso(b.recordDate, from);
        let hi = list.length;
        while (i < hi) {
            const mid = (i + hi) >> 1;
            if (list[mid]!.recordDate < first) i = mid + 1;
            else hi = mid;
        }
    }
    const out: number[] = [];
    for (; i < list.length && (last === null || list[i]!.recordDate <= last); i++) {
        const c = list[i]!;
        if (c.id !== b.id && matchTxQuery(link.node, pool.bookings.get(c.id)!.target, ref)) out.push(c.id);
    }
    return out;
}

// ---------- The nearest day ----------

/** Two bookings a search fits together. */
interface Edge {
    out: LinkRow;
    in: LinkRow;
    days: number;
}

/** The edges per booking. */
function perNode(edges: readonly Edge[]): Map<LinkRow, Edge[]> {
    const map = new Map<LinkRow, Edge[]>();
    for (const e of edges)
        for (const n of [e.out, e.in]) {
            const list = map.get(n);
            if (list) list.push(e);
            else map.set(n, [e]);
        }
    return map;
}

/** By distance: each side is the other's nearest, or all nearest ones of both sides are interchangeable. */
function nearestPairs(edges: readonly Edge[]): Edge[] {
    const nearest = new Map<LinkRow, Edge[]>();
    for (const [n, list] of perNode(edges)) {
        const min = Math.min(...list.map((e) => e.days));
        nearest.set(n, list.filter((e) => e.days === min));
    }
    const mutual = edges.filter((e) => nearest.get(e.out)!.includes(e) && nearest.get(e.in)!.includes(e));
    const partners = perNode(mutual);
    const found: Edge[] = [];
    const done = new Set<LinkRow>();
    for (const e of mutual) {
        if (done.has(e.out) || done.has(e.in)) continue;
        // Everything nearest to the two, on both sides
        const outs = [...new Set(nearest.get(e.in)!.map((x) => x.out))];
        const ins = [...new Set(nearest.get(e.out)!.map((x) => x.in))];
        const alike = (list: LinkRow[]) => list.every((n) => n.accountId === list[0]!.accountId && n.recordDate === list[0]!.recordDate);
        const complete = outs.every((o) => nearest.get(o)!.length === ins.length) && ins.every((i) => nearest.get(i)!.length === outs.length) && outs.every((o) => partners.get(o)?.length === ins.length);
        for (const n of [...outs, ...ins]) done.add(n);
        if (outs.length !== ins.length || !complete || !alike(outs) || !alike(ins)) continue;
        const byId = (a: LinkRow, b: LinkRow) => a.id - b.id;
        outs.sort(byId);
        ins.sort(byId);
        outs.forEach((o, i) => found.push(partners.get(o)!.find((x) => x.in === ins[i])!));
    }
    return found;
}

// ---------- The plan ----------

type Step = RuleCounterStep<StoredRule>;
export type CreateStep = Extract<Step, { kind: "create" }>;

export interface RulePair {
    /** The booking whose rule found the pair. */
    id: number;
    other: number;
    ruleId: number;
    /** How many bookings its search found. */
    matches: number;
}

export interface CounterPlan {
    /** Each booking is in one pair at most. */
    pairs: RulePair[];
    /** Bookings whose search found something but that stay open: the rule and what it found. */
    open: Map<number, { ruleId: number; others: number[] }>;
    /** Counter bookings to make. */
    creates: { id: number; step: CreateStep }[];
    /** Every booking that is settled, also one left to the user, with the rule at whose turn that was. */
    settledBy: Map<number, number>;
}

/**
 * Decides the counter bookings of the bookings in `steps` (RuleOutcome.counters by booking).
 * `topics`: the rules in their order. `creatable`: whether "Gegenbuchung anlegen" makes one for this
 * booking; where not, it stays free for the searches of others.
 */
export function planCounters(pool: LinkPool<LinkRow>, topics: readonly CompiledTopic<StoredRule>[], steps: ReadonlyMap<number, readonly Step[]>, creatable: (id: number, step: CreateStep) => boolean): CounterPlan {
    const plan: CounterPlan = { pairs: [], open: new Map(), creates: [], settledBy: new Map() };
    // Settled: in a pair, given a counter booking, or left to the user
    const done = plan.settledBy;
    const byRule = new Map<number, { id: number; step: Step }[]>();
    for (const [id, list] of steps)
        for (const step of list) {
            const entries = byRule.get(step.rule.id);
            if (entries) entries.push({ id, step });
            else byRule.set(step.rule.id, [{ id, step }]);
        }
    const searched = new Map<Step, number[]>();
    /** What the search of a step finds among the bookings still free. */
    const find = (id: number, step: Step): number[] => {
        const row = pool.rows.get(id);
        if (!row || step.kind !== "link") return [];
        let all = searched.get(step);
        if (!all) searched.set(step, (all = findOthers(pool, row, step.link)));
        return all.filter((o) => !done.has(o));
    };

    const nearest = (ruleId: number, entries: readonly { id: number; step: Step }[]) => {
        const matches = new Map<number, number>();
        const edges = new Map<string, Edge>();
        for (const { id, step } of entries) {
            const row = pool.rows.get(id);
            const others = find(id, step);
            if (!row || !others.length) continue;
            matches.set(id, others.length);
            for (const o of others) {
                const other = pool.rows.get(o)!;
                const [out, into] = row.amount < 0 ? [row, other] : [other, row];
                edges.set(`${out.id}-${into.id}`, { out, in: into, days: Math.abs(daysBetween(out.recordDate, into.recordDate)) });
            }
        }
        let left = [...edges.values()];
        // Settled in a round, a pair may leave others with one choice only
        for (let found = nearestPairs(left); found.length; found = nearestPairs(left)) {
            for (const e of found) {
                const id = matches.has(e.out.id) ? e.out.id : e.in.id;
                plan.pairs.push({ id, other: id === e.out.id ? e.in.id : e.out.id, ruleId, matches: matches.get(id)! });
                done.set(e.out.id, ruleId).set(e.in.id, ruleId);
            }
            left = left.filter((e) => !done.has(e.out.id) && !done.has(e.in.id));
        }
        for (const [n, list] of perNode(left)) if (matches.has(n.id)) plan.open.set(n.id, { ruleId, others: list.map((e) => (e.out === n ? e.in.id : e.out.id)) });
        for (const e of left) done.set(e.out.id, ruleId).set(e.in.id, ruleId);
    };

    const only = (ruleId: number, entries: readonly { id: number; step: Step }[]) => {
        if (!entries.some((e) => find(e.id, e.step).length)) return;
        // What every free booking would find, also by rules further down: they compete
        const finds = new Map<number, { ruleId: number; others: number[] }>();
        const linked = new Map<number, Set<number>>();
        const join = (a: number, b: number) => linked.set(a, (linked.get(a) ?? new Set()).add(b));
        for (const [id, list] of steps) {
            if (done.has(id)) continue;
            for (const step of list) {
                const others = find(id, step);
                if (!others.length) continue;
                finds.set(id, { ruleId: step.rule.id, others });
                for (const o of others) {
                    join(id, o);
                    join(o, id);
                }
                break;
            }
        }
        for (const { id } of entries) {
            if (done.has(id) || finds.get(id)?.ruleId !== ruleId) continue;
            // All bookings that hang together: exactly two make a pair
            const group = new Set([id]);
            for (const n of group) for (const o of linked.get(n) ?? []) group.add(o);
            if (group.size === 2) plan.pairs.push({ id, other: finds.get(id)!.others[0]!, ruleId, matches: 1 });
            for (const n of group) {
                done.set(n, ruleId);
                if (group.size > 2 && finds.has(n)) plan.open.set(n, finds.get(n)!);
            }
        }
    };

    for (const { rule } of topics.flatMap((t) => t.rules)) {
        const entries = (byRule.get(rule.id) ?? []).filter((e) => !done.has(e.id));
        if (!entries.length) continue;
        if (rule.create) {
            for (const { id, step } of entries)
                if (step.kind === "create" && creatable(id, step)) {
                    plan.creates.push({ id, step });
                    done.set(id, rule.id);
                }
        } else if (rule.link?.several === "nearest") nearest(rule.id, entries);
        else only(rule.id, entries);
    }
    return plan;
}

/** The counter steps the rules give each booking of the pool. */
export function counterSteps(pool: LinkPool, topics: readonly CompiledTopic<StoredRule>[]): Map<number, readonly Step[]> {
    const out = new Map<number, readonly Step[]>();
    for (const [id, booking] of pool.bookings) {
        const counters = evaluateTopics(topics, booking)?.counters;
        if (counters?.length) out.set(id, counters);
    }
    return out;
}

/** A booking as the rule form and a rule run show the other side. */
export function counterSide(b: Booking): RuleCounterSide {
    return {
        transactionId: b.id,
        accountId: b.accountId,
        bookingDate: b.bookingDate,
        amount: b.amount,
        counterparty: b.ultimateParty || b.counterpartyName,
        remittance: b.remittance,
    };
}
