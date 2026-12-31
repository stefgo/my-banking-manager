// "Welche Regeln wirken?": the way of a booking through all topics, with what each rule that hits
// gives and what a rule further up had decided before. Worked out with the rules of today, in the
// details of a booking and in the sample of the rule form; nothing of it is stored. The steps come from
// `evaluateTopics` and `planCounters`, which decide for a fetch and a run as well.

import { evaluateTopics, type CompiledTopic, type RuleCounterSide, type RulePath, type RulePathCounter, type RuleStep } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { notFound } from "../errors.js";
import { readBookingsById, requireBooking, type Booking } from "./bookingview.js";
import { createSkip, createTargets } from "./rulecreate.js";
import { counterSide, counterSteps, linkPool, planCounters, type RulePair } from "./rulelink.js";
import { activeTopics, ruleBookings, type StoredRule } from "./rules.js";

/** The way of each of these bookings through `topics`, by id. A rule with id 0 is a draft and has none in the answer. */
export function rulePaths(db: Db, bookings: readonly Booking[], topics: readonly CompiledTopic<StoredRule>[]): Map<number, RulePath> {
    const out = new Map<number, RulePath>();
    if (!bookings.length) return out;
    const book = ruleBookings(db);
    const traces = new Map<number, RuleStep<StoredRule>[]>();
    // What competes for a pair has the same amount
    const pool = linkPool(db, book, [...new Set(bookings.map((b) => Math.abs(b.amount)))]);
    const steps = counterSteps(pool, topics);
    const rows = new Map(pool.rows);
    for (const b of bookings) {
        const trace: RuleStep<StoredRule>[] = [];
        const counters = evaluateTopics(topics, book(b), trace)?.counters;
        traces.set(b.id, trace);
        rows.set(b.id, b);
        if (counters?.length) steps.set(b.id, counters);
    }
    const target = createTargets(db);
    const plan = planCounters(pool, topics, steps, (id, step) => createSkip(rows.get(id)!, target(step.create.accountId)) === null);
    const rank = new Map(topics.flatMap((t) => t.rules).map((c, i) => [c.rule.id, i]));
    /** `own`: its own rule found the pair, not the one of the other side. */
    const pairs = new Map<number, RulePair & { own: boolean }>();
    for (const p of plan.pairs) pairs.set(p.id, { ...p, own: true }).set(p.other, { ...p, id: p.other, other: p.id, own: false });
    const side = (id: number): RuleCounterSide => counterSide(pool.rows.get(id)!);

    /** The rule of the other side: it finds this booking, or has linked it. */
    const foundBy = (b: Booking, trace: readonly RuleStep<StoredRule>[]): RulePath["foundBy"] => {
        const own = (ruleId: number) => trace.some((s) => s.rule.id === ruleId && s.counter);
        if (b.counter) {
            const other = b.counter.ruleId !== null && !own(b.counter.ruleId) ? readBookingsById(db, [b.counter.transactionId])[0] : undefined;
            return other ? { ruleId: b.counter.ruleId, other: counterSide(other) } : null;
        }
        const pair = pairs.get(b.id);
        return pair && !pair.own && !own(pair.ruleId) ? { ruleId: pair.ruleId || null, other: side(pair.other) } : null;
    };

    for (const b of bookings) {
        const trace = traces.get(b.id)!;
        const at = (rule: StoredRule | null): number | null => {
            const i = rule ? trace.findIndex((s) => s.rule.id === rule.id) : -1;
            return i < 0 ? null : i;
        };
        const pair = pairs.get(b.id);
        const open = plan.open.get(b.id);
        const decider = open?.ruleId ?? plan.settledBy.get(b.id);
        const counterOf = (s: RuleStep<StoredRule>): RulePathCounter | null => {
            if (!s.counter) return null;
            const { counter } = s;
            const base = { kind: counter.kind, matches: 0, other: null, accountId: counter.kind === "create" ? counter.create.accountId : null, skip: null, takenBy: null };
            if (b.counter) return { ...base, state: b.counter.ruleId === s.rule.id ? "stands" : "has_counter" };
            if (s.counterTakenBy) return { ...base, state: "taken", takenBy: at(s.counterTakenBy) };
            if (decider !== undefined && rank.get(s.rule.id)! > rank.get(decider)!) return { ...base, state: "taken", takenBy: at(trace.find((x) => x.rule.id === decider)?.rule ?? null) };
            if (counter.kind === "create") {
                const skip = createSkip(b, target(counter.create.accountId));
                return skip === null ? { ...base, state: "made" } : { ...base, state: "impossible", skip };
            }
            if (!pool.rows.has(b.id)) return { ...base, state: "impossible" };
            if (decider !== s.rule.id) return { ...base, state: "nothing" };
            return pair ? { ...base, state: "linked", matches: pair.own ? pair.matches : 1, other: side(pair.other) } : { ...base, state: "open", matches: open?.others.length ?? 0 };
        };
        out.set(b.id, {
            steps: trace.map((s) => ({
                topicId: s.topicId,
                ruleId: s.rule.id || null,
                skippedBy: at(s.skippedBy),
                category: s.category && { id: s.category.id, takenBy: at(s.category.takenBy) },
                counterparty: s.counterparty,
                remittance: s.remittance,
                counter: counterOf(s),
            })),
            foundBy: foundBy(b, trace),
        });
    }
    return out;
}

/** The way of a stored booking through the rules that are on. */
export function bookingRulePath(db: Db, id: number): RulePath {
    const b = requireBooking(db, id);
    if (b.deletedAt) throw notFound("Umsatz");
    return rulePaths(db, [b], activeTopics(db)).get(id)!;
}
