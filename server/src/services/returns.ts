// Links a return (return debit, cancellation) to the booking it gives back. A linked pair stays in
// the lists and in the balance, but no longer counts in income, expenses and category sums. A
// counter booking MBM made for the booking given back is wrong from then on: the money never moved.

import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { insertReturnLink, returnedBy, returnOf } from "./linkstore.js";
import { deleteTransaction } from "./transactions.js";

/** SEPA allows refunds of unauthorized debits for 13 months; a little more for late bookings. */
const MAX_DAYS = 400;

interface LinkRow {
    id: number;
    amount: number;
    booking_date: string;
    reference: string;
    mandate_id: string;
    creditor_id: string;
    counterparty_iban: string | null;
}

// Amount and day as the bank sent them: what the user changed does not part a return from its booking
const COLUMNS = "id, COALESCE(original_amount, amount) AS amount, COALESCE(original_booking_date, booking_date) AS booking_date, reference, mandate_id, creditor_id, counterparty_iban";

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
    const open = db
        .prepare(`SELECT ${COLUMNS} FROM transactions WHERE account_id = ? AND is_return = 1 AND ${returnOf("transactions")} IS NULL AND status = 'booked' AND amount != 0 AND deleted_at IS NULL ORDER BY booking_date, id`)
        .all(accountId) as LinkRow[];
    if (!open.length) return [];
    const own = cleanIban((db.prepare("SELECT iban FROM accounts WHERE id = ?").get(accountId) as { iban: string | null } | undefined)?.iban);
    const originals = db.prepare(
        `SELECT ${COLUMNS} FROM transactions o
         WHERE o.account_id = ? AND COALESCE(o.original_amount, o.amount) = ? AND o.status = 'booked' AND o.is_return = 0 AND o.source != 'manual' AND o.deleted_at IS NULL
           AND COALESCE(o.original_booking_date, o.booking_date) BETWEEN date(?, '-${MAX_DAYS} days') AND ?
           AND ${returnedBy("o")} IS NULL
         ORDER BY COALESCE(o.original_booking_date, o.booking_date) DESC, o.id DESC`,
    );
    const matches: ((r: LinkRow, o: LinkRow) => boolean)[] = [
        (r, o) => !!knownRef(r.reference) && knownRef(r.reference) === knownRef(o.reference),
        (r, o) => !!r.mandate_id && !!r.creditor_id && r.mandate_id === o.mandate_id && r.creditor_id === o.creditor_id,
        (r, o) => {
            const iban = cleanIban(r.counterparty_iban);
            return !!iban && iban !== own && iban === cleanIban(o.counterparty_iban);
        },
    ];
    const linked = new Set<number>();
    for (const same of matches) {
        for (const r of open) {
            if (linked.has(r.id)) continue;
            const original = (originals.all(accountId, -r.amount, r.booking_date, r.booking_date) as LinkRow[]).find((o) => same(r, o));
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
        deleteTransaction(db, row.counter_id);
        note.run(nowIso(), row.account_id, row.id);
        dropped++;
    }
    return dropped;
}
