// "Zahlung suchen" at the rule action "Gegenbuchung anlegen" (plans/herkunft-schritt-4b-5-6.md, B;
// Baustein 2): the counter booking a rule made for a debit of the current
// account or card is given the payment it paid, in its own account, where the rule's search finds
// exactly one payment and no other counter booking finds the same one. It then stands on the day of
// the payment. Nothing here knows a bank.
//
// The search over the counter bookings of the rules is `linkPaidCounters` in rules.ts.
// - The search finds a payment of the opposite amount only, and a payment is paid by at most one
//   counter booking; only money going out is a payment (a card credit's counter booking finds none).
//   By hand the user may give a counter booking a larger payment: the rest came from the account's
//   own balance (plans/herkunft-guthaben-und-abbuchung.md).
// - The user takes a payment away in the details; that counter booking is never given one again.
//   One the user changed (transaction_links.edited) neither.
// - A link goes where the payment is deleted, changes its amount or becomes smaller than the
//   counter booking (checkPaid, and the changes in transactions.ts).

import { matchTxQuery, type RuleResult } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { notFound, badRequest } from "../http/errors.js";
import { readBookings, requireBooking } from "./bookingview.js";
import { queryTargets } from "./querytarget.js";
import { notEntry } from "./fundingstore.js";
import { paidBy } from "./linkstore.js";
import { unlinkPaid } from "./transactions.js";

/** How far back a fetch looks for counter bookings still without their payment. */
export const PAID_CATCH_UP_DAYS = 30;

/** Payments in an account of an amount that a counter booking may have paid: booked, live, from the bank or a file, not paid yet. */
const PAYMENTS = `t.account_id = ? AND t.amount = ? AND t.amount < 0 AND t.deleted_at IS NULL AND t.status = 'booked' AND t.source IN ('bank', 'import')
    AND ${notEntry("t")} AND ${paidBy("t")} IS NULL`;

/** The counter booking a search is relative to: its account, amount and the bank's day of what it counters. */
export interface PaidRef {
    accountId: number;
    amount: number;
    day: string;
}

/** The payments search `paid` finds for a counter booking: in its account, of the opposite amount, not paid by another one. */
export function paidFinds(db: Db, ref: PaidRef, paid: NonNullable<RuleResult["paid"]>, target = queryTargets(db)): number[] {
    const at = { amount: ref.amount, date: ref.day, accountId: ref.accountId, values: paid.values };
    // Only the texts take part: a search of a rule never reads stored results
    return readBookings(db, { where: PAYMENTS }, ref.accountId, -ref.amount)
        .filter((b) => matchTxQuery(paid.node, target({ ...b, counter: null, declined: null, paidId: null, paidById: null }), at))
        .map((b) => b.id);
}

/** Takes the payment away from counter bookings of the account whose payment is gone or smaller than they are; true where one changed. */
export function checkPaid(db: Db, accountId: number): boolean {
    const broken = db
        .prepare(
            `SELECT c.id FROM transaction_links pl JOIN transactions c ON c.id = pl.from_id LEFT JOIN transactions p ON p.id = pl.to_id
             WHERE pl.kind = 'paid' AND c.account_id = ? AND (p.id IS NULL OR p.deleted_at IS NOT NULL OR c.amount > -p.amount OR c.deleted_at IS NOT NULL)`,
        )
        .all(accountId) as { id: number }[];
    for (const b of broken) unlinkPaid(db, b.id, false);
    return broken.length > 0;
}

/** "Zuordnung lösen", from either side: the counter booking keeps no payment, for good. Returns its account. */
export function releasePaid(db: Db, txId: number): number {
    const b = requireBooking(db, txId);
    if (b.deletedAt) throw notFound("Umsatz");
    const counterId = b.paidId !== null ? b.id : b.paidById;
    if (counterId === null) throw badRequest("Dieser Umsatz ist keiner Zahlung zugeordnet.", "not_paid");
    unlinkPaid(db, counterId, true);
    return b.accountId;
}
