// The rule action "Mit Gegenbuchung verknüpfen": which bookings the search for the other side finds,
// and which of them make a pair. Nothing here writes; the callers link.
//
// A booking takes part when it can be linked at all (linkCandidate). Its rule is the first active
// rule that hits it, as for every other action. The other side always has the opposite amount; the
// rule's search decides everything else. A pair is made only where nothing else competes: the search
// finds exactly one booking, no other booking finds that one or this one, and the rule of the other
// side, if it links as well, finds nothing but this booking.

import { evaluateRules, matchTxQuery, type CompiledRule, type RuleBooking, type RuleCounterSide, type RuleResult, type TxQueryRef } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { readBookings, type Booking } from "./bookingview.js";
import type { RuleBookingInput } from "./rules.js";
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

/** What the link of a booking's rule finds. */
export interface RuleFind {
    ruleId: number;
    others: number[];
}

/** For every booking of the pool whose rule links: what its search finds. */
export function ruleFinds(pool: LinkPool, rules: readonly CompiledRule[]): Map<number, RuleFind> {
    const out = new Map<number, RuleFind>();
    if (!rules.some((r) => r.link)) return out;
    for (const row of pool.rows.values()) {
        const result = evaluateRules(rules, pool.bookings.get(row.id)!);
        if (result?.link) out.set(row.id, { ruleId: result.rule.id, others: findOthers(pool, row, result.link) });
    }
    return out;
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
