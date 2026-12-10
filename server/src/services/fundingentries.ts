// Bookings the matcher of the origin of payments books (plans/herkunft-zuordner.md): a credit at a
// purchase paid later, a settlement at rejected payments and refunds.

import type { Db } from "../db/database.js";
import { deleteBookings } from "./bookingstore.js";
import { readBookingsById, type Booking } from "./bookingview.js";
import { insertCounter } from "./counters.js";
import { entryOf, setEntry } from "./fundingstore.js";
import { separateCounter } from "./transactions.js";

// ---------- Bookings of the matcher ----------

/** Kind of booking of a settlement the matcher books. */
export const SETTLE_TEXT = "Ausgleich";

/**
 * Whether booking `b` can get a booking of the matcher: live, booked, not 0, without a counter
 * booking and not part of a return, in an open account with a bank balance (which stays the bank's).
 */
function canGetEntry(db: Db, b: Booking): boolean {
    if (b.deletedAt || b.status === "pending" || b.amount === 0 || b.counter || b.returned) return false;
    const account = db.prepare("SELECT a.closed_on, b.has_bank_balance AS bank FROM accounts a JOIN account_balances b ON b.account_id = a.id WHERE a.id = ?").get(b.accountId) as
        | { closed_on: string | null; bank: number }
        | undefined;
    return !!account?.bank && account.closed_on === null;
}

/** Kind of booking of a credit the matcher books (plans/herkunft-zuordner.md, F1 a). */
export const CREDIT_TEXT = "Kredit";

/**
 * Books what the matcher decided for booking `txId`: the opposite amount in the same account, on its
 * day, linked, with its counterparty, the kind "Kredit" or "Ausgleich" and decision `decisionId`,
 * without a category: it never counts in figures (plans/herkunft-andere-quelle.md, F4, F7). Returns
 * its id; null where the booking cannot get one (pending, linked already …).
 */
export function insertFundingEntry(db: Db, txId: number, kind: "credit" | "settle", decisionId: number): number | null {
    const b = readBookingsById(db, [txId])[0];
    if (!b || !canGetEntry(db, b)) return null;
    const entry = insertCounter(db, b, b.accountId, null, "matcher", null, { counterparty: b.counterpartyName, bookingText: kind === "credit" ? CREDIT_TEXT : SETTLE_TEXT });
    setEntry(db, entry, decisionId);
    return entry;
}

/** Takes away a booking of the matcher that no longer follows from its decisions; the balance stays the bank's. */
export function removeFundingEntry(db: Db, entryId: number): void {
    if (!db.prepare(`SELECT 1 FROM transactions t WHERE t.id = ? AND ${entryOf("t")} IS NOT NULL`).get(entryId)) return;
    separateCounter(db, entryId);
    deleteBookings(db, [entryId]);
}
