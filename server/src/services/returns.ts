// Links a return (return debit, cancellation) to the booking it gives back. A linked pair stays in
// the lists and in the balance, but no longer counts in income, expenses and category sums. A
// counter booking MBM made for the booking given back is wrong from then on: the money never moved.

import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { readBookings, type Booking } from "./bookingview.js";
import { insertReturnLink, returnedBy, returnOf } from "./linkstore.js";
import { deleteBooking } from "./transactions.js";

/** SEPA allows refunds of unauthorized debits for 13 months; a little more for late bookings. */
const MAX_DAYS = 400;

export const cleanIban = (iban: string | null | undefined): string => (iban ?? "").replace(/\s/g, "").toUpperCase();

const knownRef = (s: string): string => {
    const t = s.trim();
    return t.toUpperCase() === "NOTPROVIDED" ? "" : t;
};

/**
 * Links the open returns of an account and returns their ids. Sure matches go first, so that a
 * weaker one cannot take the booking a stronger one belongs to. Among equal bookings the latest
 * wins. Without a match the return stays open and counts like any booking. Deleted bookings take
 * no part.
 */
export function linkReturns(db: Db, accountId: number): number[] {
    const open = readBookings(
        db,
        { where: `t.account_id = ? AND t.is_return = 1 AND ${returnOf("t")} IS NULL AND t.status = 'booked' AND t.amount != 0 AND t.deleted_at IS NULL`, order: "t.record_date, t.id" },
        accountId,
    );
    if (!open.length) return [];
    const own = cleanIban((db.prepare("SELECT iban FROM accounts WHERE id = ?").get(accountId) as { iban: string | null } | undefined)?.iban);
    // Amount and day as the source delivered them: what the user changed does not part a return from its booking
    const originals = (r: Booking): Booking[] =>
        readBookings(
            db,
            {
                where: `t.account_id = ? AND t.record_amount = ? AND t.status = 'booked' AND t.is_return = 0 AND t.source IN ('bank', 'import') AND t.deleted_at IS NULL
                    AND t.record_date BETWEEN date(?, '-${MAX_DAYS} days') AND ? AND ${returnedBy("t")} IS NULL`,
                order: "t.record_date DESC, t.id DESC",
            },
            accountId,
            -r.recordAmount,
            r.recordDate,
            r.recordDate,
        );
    const matches: ((r: Booking, o: Booking) => boolean)[] = [
        (r, o) => !!knownRef(r.reference) && knownRef(r.reference) === knownRef(o.reference),
        (r, o) => !!r.mandateId && !!r.creditorId && r.mandateId === o.mandateId && r.creditorId === o.creditorId,
        (r, o) => {
            const iban = cleanIban(r.counterpartyIban);
            return !!iban && iban !== own && iban === cleanIban(o.counterpartyIban);
        },
    ];
    const linked = new Set<number>();
    for (const same of matches) {
        for (const r of open) {
            if (linked.has(r.id)) continue;
            const original = originals(r).find((o) => same(r, o));
            if (!original) continue;
            insertReturnLink(db, r.id, original.id);
            linked.add(r.id);
        }
    }
    return [...linked];
}

/** Linked returns without a category take the one of their booking, split parts included. */
export function inheritReturnCategories(db: Db, returnIds: readonly number[]): void {
    const inherit = db.prepare(
        `INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id)
         SELECT r.id, c.category_id, -c.amount, 'auto', NULL
         FROM transactions r JOIN transaction_categories c ON c.transaction_id = ${returnOf("r")}
         WHERE r.id = ? AND NOT EXISTS (SELECT 1 FROM transaction_categories x WHERE x.transaction_id = r.id)`,
    );
    for (const id of returnIds) inherit.run(id);
}

/**
 * For each of these returns, now linked: the counter booking MBM made for the booking it gives back
 * (by a rule or by hand) is deleted, and the booking notes when and where. One the user changed
 * since stays; the details of the booking then offer to delete it. Returns the number deleted.
 */
export function dropCountersOfReturns(db: Db, returnIds: readonly number[]): number {
    const find = db.prepare(
        `SELECT o.id, c.id AS counter_id, c.account_id, cl.edited AS counter_edited
         FROM transaction_links rl JOIN transactions r ON r.id = rl.from_id JOIN transactions o ON o.id = rl.to_id
         JOIN transaction_links cl ON cl.kind = 'counter' AND cl.to_id = o.id AND cl.created = 1
         JOIN transactions c ON c.id = cl.from_id
         WHERE rl.kind = 'return' AND r.id = ? AND r.deleted_at IS NULL AND o.deleted_at IS NULL AND c.deleted_at IS NULL`,
    );
    const note = db.prepare("UPDATE transactions SET counter_dropped_at = ?, counter_dropped_account_id = ? WHERE id = ?");
    let dropped = 0;
    for (const id of returnIds) {
        const row = find.get(id) as { id: number; counter_id: number; account_id: number; counter_edited: number } | undefined;
        if (!row || row.counter_edited === 1) continue;
        deleteBooking(db, row.counter_id);
        note.run(nowIso(), row.account_id, row.id);
        dropped++;
    }
    return dropped;
}
