// "Zahlung suchen" at the rule action "Gegenbuchung anlegen" (plans/herkunft-schritt-4b-5-6.md, B;
// Baustein 2): the counter booking a rule made for a debit of the current
// account or card is given the payment it paid, in its own account, where the rule's search finds
// exactly one payment and no other counter booking finds the same one. It then stands on the day of
// the payment. Nothing here knows a bank.
//
// The search over the counter bookings of the rules is `linkPaidCounters` in rules.ts.
// - A payment always has the opposite amount of the counter booking and is paid by at most one;
//   only money going out is a payment (a card credit's counter booking finds none).
// - The user takes a payment away in the details; that counter booking is never given one again.
//   One the user changed (transaction_links.edited) neither.
// - A link goes where the payment is deleted or changes its amount (checkPaid, and the changes in
//   transactions.ts).

import { matchTxQuery, type RuleResult } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { notFound, badRequest } from "../http/errors.js";
import { queryTargets, type QueryRow } from "./querytarget.js";
import { notEntry } from "./fundingstore.js";
import { paidBy, paidOf } from "./linkstore.js";
import { BANK_DAY, unlinkPaid } from "./transactions.js";

/** How far back a fetch looks for counter bookings still without their payment. */
export const PAID_CATCH_UP_DAYS = 30;

interface PaymentRow extends QueryRow {
    id: number;
}

const PAYMENTS = `SELECT t.id, t.account_id, t.booking_date, ${BANK_DAY} AS bank_date, t.amount, t.counterparty_name, t.ultimate_party, t.counterparty_iban,
        t.remittance, t.booking_text, t.mandate_id, NULL AS category_id
    FROM transactions_full t
    WHERE t.account_id = ? AND t.amount = ? AND t.amount < 0 AND t.deleted_at IS NULL AND t.status = 'booked' AND t.source <> 'manual' AND ${notEntry("t")}
        AND ${paidBy("t")} IS NULL`;

/** The counter booking a search is relative to: its account, amount and the bank's day of what it counters. */
export interface PaidRef {
    accountId: number;
    amount: number;
    day: string;
}

/** The payments search `paid` finds for a counter booking: in its account, of the opposite amount, not paid by another one. */
export function paidFinds(db: Db, ref: PaidRef, paid: NonNullable<RuleResult["paid"]>, target = queryTargets(db)): number[] {
    const rows = db.prepare(PAYMENTS).all(ref.accountId, -ref.amount) as PaymentRow[];
    const at = { amount: ref.amount, date: ref.day, accountId: ref.accountId, values: paid.values };
    return rows.filter((r) => matchTxQuery(paid.node, target(r), at)).map((r) => r.id);
}

/** Takes the payment away from counter bookings of the account whose payment is gone or of another amount; true where one changed. */
export function checkPaid(db: Db, accountId: number): boolean {
    const broken = db
        .prepare(
            `SELECT c.id FROM transaction_links pl JOIN transactions c ON c.id = pl.from_id LEFT JOIN transactions p ON p.id = pl.to_id
             WHERE pl.kind = 'paid' AND c.account_id = ? AND (p.id IS NULL OR p.deleted_at IS NOT NULL OR p.amount <> -c.amount OR c.deleted_at IS NOT NULL)`,
        )
        .all(accountId) as { id: number }[];
    for (const b of broken) unlinkPaid(db, b.id, false);
    return broken.length > 0;
}

/** "Zuordnung lösen", from either side: the counter booking keeps no payment, for good. Returns its account. */
export function releasePaid(db: Db, txId: number): number {
    const row = db.prepare(`SELECT t.id, t.account_id, ${paidOf("t")} AS paid_tx_id, ${paidBy("t")} AS paid_by FROM transactions t WHERE t.id = ? AND t.deleted_at IS NULL`).get(txId) as
        | { id: number; account_id: number; paid_tx_id: number | null; paid_by: number | null }
        | undefined;
    if (!row) throw notFound("Umsatz");
    const counterId = row.paid_tx_id !== null ? row.id : row.paid_by;
    if (counterId === null) throw badRequest("Dieser Umsatz ist keiner Zahlung zugeordnet.", "not_paid");
    unlinkPaid(db, counterId, true);
    return row.account_id;
}
