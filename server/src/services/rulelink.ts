// The rule action "Mit Gegenbuchung verknüpfen": which bookings the search for the other side finds,
// and which of them make a pair. Nothing here writes; the callers link.
//
// A booking takes part when it can be linked at all (linkCandidate). Of the rules that act on it and
// link, the first whose search finds anything counts. The other side always has the opposite amount; the
// rule's search decides everything else. A pair is made only where nothing else competes: the search
// finds exactly one booking, no other booking finds that one or this one, and the rule of the other
// side, if it links as well, finds nothing but this booking.

import { evaluateTopics, matchTxQuery, type CompiledTopic, type RuleBooking, type RuleCounterSide, type RuleResult, type TxQueryRef } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { readBookings, type Booking } from "./bookingview.js";
import type { RuleBookingInput, StoredOutcome, StoredRule } from "./rules.js";
import { linkCandidate } from "./bookingsql.js";

/** The bookings that can be linked, prepared for the rules and the searches. */
export interface LinkPool {
    rows: ReadonlyMap<number, Booking>;
    bookings: ReadonlyMap<number, RuleBooking>;
    /** By signed amount. */
    byAmount: ReadonlyMap<number, Booking[]>;
}

/** The bookings that can be linked; with `amounts` only those of these amounts, either sign; never those in `exclude`. */
export function linkPool(db: Db, book: (b: RuleBookingInput) => RuleBooking, amounts?: readonly number[], exclude: ReadonlySet<number> = new Set()): LinkPool {
    const rows = amounts
        ? readBookings(db, { where: `${linkCandidate("t")} AND abs(t.amount) IN (SELECT value FROM json_each(?))` }, JSON.stringify(amounts))
        : readBookings(db, { where: linkCandidate("t") });
    const byId = new Map<number, Booking>();
    const bookings = new Map<number, RuleBooking>();
    const byAmount = new Map<number, Booking[]>();
    for (const r of rows) {
        if (exclude.has(r.id)) continue;
        byId.set(r.id, r);
        bookings.set(r.id, book(r));
        const list = byAmount.get(r.amount);
        if (list) list.push(r);
        else byAmount.set(r.amount, [r]);
    }
    return { rows: byId, bookings, byAmount };
}

/** The bookings of the pool the link of `result` finds for booking `b`: opposite amount, then its search. */
export function findOthers(pool: LinkPool, b: Pick<Booking, "id" | "accountId" | "amount" | "recordDate">, link: NonNullable<RuleResult["link"]>): number[] {
    const ref: TxQueryRef = { amount: b.amount, date: b.recordDate, accountId: b.accountId, values: link.values };
    return (pool.byAmount.get(-b.amount) ?? []).filter((c) => c.id !== b.id && matchTxQuery(link.node, pool.bookings.get(c.id)!.target, ref)).map((c) => c.id);
}

type CreateStep = Extract<StoredOutcome["counters"][number], { kind: "create" }>;

/** What the links of a booking's rules find: the first search that finds anything. */
export interface RuleFind {
    ruleId: number;
    others: number[];
    /** No search found anything, and a rule further down makes the counter booking. */
    later?: { step: CreateStep; outcome: StoredOutcome };
}

/** For every booking of the pool whose rules link: what their searches find. */
export function ruleFinds(pool: LinkPool, topics: readonly CompiledTopic<StoredRule>[]): Map<number, RuleFind> {
    const out = new Map<number, RuleFind>();
    if (!topics.some((t) => t.rules.some((r) => r.link))) return out;
    for (const row of pool.rows.values()) {
        const outcome = evaluateTopics(topics, pool.bookings.get(row.id)!);
        if (outcome?.counters[0]?.kind !== "link") continue;
        const find: RuleFind = { ruleId: outcome.counters[0].rule.id, others: [] };
        for (const step of outcome.counters) {
            if (step.kind === "create") {
                find.later = { step, outcome };
                break;
            }
            const others = findOthers(pool, row, step.link);
            if (!others.length) continue;
            find.ruleId = step.rule.id;
            find.others = others;
            break;
        }
        out.set(row.id, find);
    }
    return out;
}

/** The counter bookings to make because no search found the other side, and no other booking found this one. */
export function laterCreates(finds: ReadonlyMap<number, RuleFind>): { id: number; step: CreateStep; outcome: StoredOutcome }[] {
    const found = new Set([...finds.values()].flatMap((f) => f.others));
    return [...finds].flatMap(([id, f]) => (f.later && !found.has(id) ? [{ id, ...f.later }] : []));
}

export interface RulePair {
    /** The booking whose rule found the pair. */
    id: number;
    other: number;
    ruleId: number;
}

/** The pairs nothing competes with; each booking is in one at most. */
export function surePairs(finds: ReadonlyMap<number, RuleFind>): RulePair[] {
    const finders = new Map<number, number[]>();
    for (const [id, f] of finds)
        for (const o of f.others) {
            const list = finders.get(o);
            if (list) list.push(id);
            else finders.set(o, [id]);
        }
    const out: RulePair[] = [];
    const done = new Set<number>();
    for (const [id, f] of finds) {
        if (f.others.length !== 1 || done.has(id)) continue;
        const other = f.others[0]!;
        // Another booking finds the other side as well, or this one
        if ((finders.get(other) ?? []).some((x) => x !== id)) continue;
        if ((finders.get(id) ?? []).some((x) => x !== other)) continue;
        // The other side's own rule links elsewhere
        const back = finds.get(other);
        if (back && back.others.some((x) => x !== id)) continue;
        done.add(id).add(other);
        out.push({ id, other, ruleId: f.ruleId });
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
