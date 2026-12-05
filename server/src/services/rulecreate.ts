// The rule action "Gegenbuchung anlegen": whether a booking the rule wins gets a counter booking in
// the rule's account. Nothing here writes; the callers book (`createCounterByRule`).
//
// A booking takes part when it could be linked at all: booked, without a counter booking, an amount
// other than 0, neither a linked return nor given back by one. The account must accept counter
// bookings, be another account than the booking's, and not be closed on the booking's day. A counter
// booking the action made is linked, so it never takes part itself: no chains.

import type { RuleCreateSkip } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { acceptsCounters } from "./accounts.js";
import { NOT_RETURNED } from "./transactions.js";

/** SQL for the selects of the rules: 1 when booking `t` is a linked return or was given back by one. */
export const RETURNED = `NOT (${NOT_RETURNED})`;

/** What the action looks at in a booking. */
export interface CreateRow {
    account_id: number;
    booking_date: string;
    amount: number;
    status: "booked" | "pending";
    counter_id: number | null;
    returned: number;
}

export interface CreateTarget {
    id: number;
    connection_id: number | null;
    accepts_counters: number;
    closed_on: string | null;
}

/** The accounts a counter booking can go to, loaded once per operation. */
export function createTargets(db: Db): (id: number) => CreateTarget | undefined {
    const rows = db.prepare("SELECT id, connection_id, accepts_counters, closed_on FROM accounts").all() as CreateTarget[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return (id) => byId.get(id);
}

/** Why booking `row` gets no counter booking in `target`; null when it gets one. */
export function createSkip(row: CreateRow, target: CreateTarget | undefined): RuleCreateSkip | null {
    if (!target || !acceptsCounters(target)) return "not_allowed";
    if (row.counter_id !== null) return "has_counter";
    if (row.status !== "booked") return "pending";
    if (row.amount === 0) return "zero";
    if (row.returned === 1) return "returned";
    if (target.id === row.account_id) return "same_account";
    if (target.closed_on !== null && row.booking_date >= target.closed_on) return "closed";
    return null;
}
