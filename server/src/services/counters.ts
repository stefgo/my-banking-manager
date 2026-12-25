// Counter bookings: made by MBM, linked by hand or by rules, and those that paid a payment.

import type { RuleCreateSkip, Transaction } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { badRequest, conflict } from "../errors.js";
import { accountFilter, SYSTEM, type Viewer } from "./access.js";
import { accountClosed, requireAccount, requireCounterTarget } from "./accounts.js";
import { linkCandidate, recordDay } from "./bookingsql.js";
import { insertBooking, setBookingValues, type RecordSource } from "./bookingstore.js";
import { requireBooking, type Booking } from "./bookingview.js";
import { HAS_COUNTER, insertCounterLink, insertPaidLink, type CounterOrigin } from "./linkstore.js";
import { createSkip } from "./rulecreate.js";
import {
    deleteTransaction,
    getTransaction,
    readApiBookings,
    requireCategory,
    requireLive,
    separateCounter,
    setCategory,
    toTransactions,
    userDropsFundingEntry,
} from "./transactions.js";

// ---------- Counter bookings ----------

/**
 * Books the opposite amount of `b` in `target` and links the two: on the day of `b`, with the
 * name of its account as counterparty and its purpose (the bank's) as purpose. On an account with a
 * bank balance, the balance stays the bank's. Returns the id of the counter booking.
 */
export function insertCounter(
    db: Db,
    b: Booking,
    targetId: number,
    userId: number | null,
    origin: CounterOrigin,
    ruleId: number | null,
    texts?: { counterparty: string; bookingText: string },
): number {
    const account = requireAccount(db, b.accountId);
    const recordSource: RecordSource = origin === "matcher" ? "matcher" : "counter";
    return db.transaction(() => {
        const id = insertBooking(
            db,
            targetId,
            {
                source: recordSource,
                status: "booked",
                booking_date: b.bookingDate,
                value_date: b.bookingDate,
                amount: -b.amount,
                counterparty_name: texts?.counterparty ?? account.name,
                remittance: b.remittance || b.counterpartyName,
                booking_text: texts?.bookingText ?? "",
                first_seen_at: nowIso(),
            },
            { createdBy: userId },
        );
        insertCounterLink(db, { fromId: id, toId: b.id, created: true, origin, ruleId });
        db.prepare("UPDATE transactions SET counter_dropped_at = NULL, counter_dropped_account_id = NULL WHERE id = ?").run(b.id);
        return id;
    })();
}

/** Why a counter booking by hand is refused: the same reasons as for the rule action (`createSkip`). */
const CREATE_REFUSALS: Record<RuleCreateSkip, () => Error> = {
    has_counter: () => conflict(HAS_COUNTER, "has_counter"),
    pending: () => conflict("Vorgemerkte Umsätze bekommen erst eine Gegenbuchung, wenn sie gebucht sind.", "pending"),
    zero: () => badRequest("Ein Umsatz über 0,00 € bekommt keine Gegenbuchung.", "zero"),
    returned: () => conflict("Dieser Umsatz gehört zu einer Rückbuchung: Das Geld ist nie angekommen.", "returned"),
    same_account: () => badRequest("Die Gegenbuchung muss in einem anderen Konto liegen.", "same_account"),
    closed: () => accountClosed("Dieses Konto ist an diesem Tag schon aufgelöst."),
    not_allowed: () => badRequest("In diesem Konto lassen sich keine Gegenbuchungen anlegen.", "no_counters"),
};

/**
 * Books the opposite amount of `txId` in `targetId`, an account that accepts counter bookings
 * (e.g. a cash withdrawal from the current account → cash). Both get `categoryId`; without one the
 * booking keeps its own and the counter booking has none. Refused for the same bookings and accounts
 * as the rule action "Gegenbuchung anlegen".
 */
export function createCounter(db: Db, txId: number, targetId: number, userId: number | null, categoryId: number | null): Transaction {
    const b = requireBooking(db, txId);
    requireLive(b);
    const target = requireCounterTarget(db, targetId);
    const skip = createSkip(b, target);
    if (skip) throw CREATE_REFUSALS[skip]();
    if (categoryId) requireCategory(db, categoryId);
    const id = insertCounter(db, b, target.id, userId, "user", null);
    if (categoryId !== null) {
        setCategory(db, id, categoryId, "auto");
        setCategory(db, b.id, categoryId, "auto");
    }
    return getTransaction(db, id, SYSTEM);
}

/**
 * The action "Gegenbuchung anlegen" of rule `ruleId`: books the counter booking of `txId` in
 * `targetId` with the rule's category, which the booking has from the same rule already. The caller
 * has checked that the booking and the account fit (`rulecreate.ts`).
 */
export function createCounterByRule(db: Db, txId: number, targetId: number, ruleId: number, categoryId: number | null): number {
    const id = insertCounter(db, requireBooking(db, txId), targetId, null, "rule", ruleId);
    if (categoryId !== null)
        db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) SELECT id, ?, amount, 'rule', ? FROM transactions WHERE id = ?").run(categoryId, ruleId, id);
    return id;
}

// ---------- Counter bookings that paid a payment ----------

/**
 * Counter booking `counterId` paid payment `paymentId`: it moves to the
 * payment's day, within its account; the balance stays as it is.
 */
export function linkPaid(db: Db, counterId: number, paymentId: number): void {
    insertPaidLink(db, counterId, paymentId);
    const { day } = db.prepare("SELECT booking_date AS day FROM transactions WHERE id = ?").get(paymentId) as { day: string };
    setBookingValues(db, counterId, { booking_date: day });
}

const cleanIbanSql = (column: string) => `UPPER(REPLACE(${column}, ' ', ''))`;

/**
 * Bookings `txId` can be linked to, on any account the viewer may edit including its own: opposite amount, booked,
 * without a counter booking, with `days` at most that many days before or after it by the bank's
 * day. First those where one side names the IBAN of the other's account, then by distance in days.
 */
export function counterCandidates(db: Db, txId: number, viewer: Viewer, days?: number): Transaction[] {
    const b = requireBooking(db, txId);
    requireLinkable(b);
    const day = b.recordDate;
    const rows = readApiBookings(
        db,
        {
            joins: "JOIN accounts other ON other.id = t.account_id JOIN accounts own ON own.id = ?",
            where: `t.id <> ? AND t.amount = ? AND ${linkCandidate("t")} AND ${accountFilter(viewer, "t.account_id", "edit")} AND (? IS NULL OR abs(julianday(${recordDay("t")}) - julianday(?)) <= ?)`,
            order: `COALESCE(${cleanIbanSql("t.counterparty_iban")} = ${cleanIbanSql("own.iban")}, 0) OR COALESCE(${cleanIbanSql("?")} = ${cleanIbanSql("other.iban")}, 0) DESC,
                    abs(julianday(${recordDay("t")}) - julianday(?)), t.booking_date DESC, t.id DESC`,
            limit: 50,
        },
        viewer.userId,
        b.accountId,
        b.id,
        -b.amount,
        days ?? null,
        day,
        days ?? null,
        b.counterpartyIban,
        day,
    );
    return toTransactions(db, viewer, rows);
}

/** Refuses a booking that cannot be linked to any other. */
function requireLinkable(b: Booking): void {
    requireLive(b);
    if (b.counter) throw conflict(HAS_COUNTER, "has_counter");
    if (b.status === "pending") throw conflict("Vorgemerkte Umsätze lassen sich erst verknüpfen, wenn sie gebucht sind.", "pending");
    if (b.amount === 0) throw badRequest("Ein Umsatz über 0,00 € lässt sich nicht verknüpfen.");
    if (b.returned) throw conflict("Dieser Umsatz gehört zu einer Rückbuchung.", "returned");
}

/**
 * Links two existing bookings with opposite amounts, on two accounts or on the same one. Their
 * categories stay: those are a matter of the rules. `origin`: by hand, found by MBM itself, or by
 * the action of rule `ruleId`.
 */
export function linkBookings(db: Db, txId: number, otherId: number, origin: Exclude<CounterOrigin, "matcher">, ruleId: number | null = null): void {
    if (txId === otherId) throw badRequest("Ein Umsatz lässt sich nicht mit sich selbst verknüpfen.");
    const [b, other] = [requireBooking(db, txId), requireBooking(db, otherId)];
    requireLinkable(b);
    requireLinkable(other);
    if (b.amount !== -other.amount) throw badRequest("Verknüpfen lassen sich nur Umsätze mit genau entgegengesetztem Betrag.");
    insertCounterLink(db, { fromId: Math.min(b.id, other.id), toId: Math.max(b.id, other.id), created: false, origin, ruleId });
}

/** Links two bookings by hand (`linkBookings`) and answers with the first. */
export function linkCounter(db: Db, txId: number, otherId: number): Transaction {
    linkBookings(db, txId, otherId, "user");
    return getTransaction(db, txId, SYSTEM);
}

/**
 * Separates a booking from its other side. `keep` leaves both as they are, also a counter booking
 * MBM made: it is an ordinary one by hand from then on. `delete` also deletes one of the two, as
 * `deleteTransaction` does, and returns it: the counter booking MBM made, whichever side is asked,
 * or the other side of bookings linked by hand.
 */
export function unlinkCounter(db: Db, txId: number, mode: "keep" | "delete"): Transaction | null {
    const b = requireBooking(db, txId);
    if (!b.counter) throw conflict("Dieser Umsatz hat keine Gegenbuchung.", "no_counter");
    const side = b.counter.made === "self" ? b.id : b.counter.transactionId;
    if (mode === "keep") {
        userDropsFundingEntry(db, side);
        separateCounter(db, b.id);
        return null;
    }
    return deleteTransaction(db, side);
}
