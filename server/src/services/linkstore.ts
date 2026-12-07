// Links between bookings (transaction_links), migration 0041: pairs ('counter'), returns and the
// bookings they gave back ('return'), counter bookings and the payments they paid ('paid'). Only
// this module writes them: a booking is in one pair at most, which no index can say, so
// `insertCounterLink` checks it before every pair (plans/datenbank-neuordnung.md, E4). A test looks
// for writes elsewhere. Deleting a booking takes its links along (ON DELETE CASCADE).

import type { Db } from "../db/database.js";
import { conflict } from "../http/errors.js";

/** How a pair came about: by hand, found by MBM, by a rule, or booked by the matcher. */
export type CounterOrigin = "user" | "auto" | "rule" | "matcher";

export const HAS_COUNTER = "Dieser Umsatz hat schon eine Gegenbuchung.";

/** SQL: link `l` is the pair of booking `alias`. */
const pairOf = (l: string, alias: string) => `${l}.kind = 'counter' AND (${l}.from_id = ${alias}.id OR ${l}.to_id = ${alias}.id)`;

/** SQL: joins the pair of booking `alias` as `l`, where it has one (at most one row). */
export const counterJoin = (alias: string, l: string): string => `LEFT JOIN transaction_links ${l} ON ${pairOf(l, alias)}`;

/** SQL: the other side of booking `alias` in pair `l` from `counterJoin`; null without one. */
export const partnerIn = (alias: string, l: string): string => `CASE WHEN ${l}.from_id = ${alias}.id THEN ${l}.to_id ELSE ${l}.from_id END`;

/**
 * SQL: the columns transactions had for a pair, for booking `alias` with its pair joined as `l`:
 * counter_transaction_id, counter_created (MBM made this side), counter_auto (MBM or a rule linked
 * two bookings that were there), counter_rule_id, counter_edited and partner_created.
 */
export const counterColumns = (alias: string, l: string): string =>
    `${partnerIn(alias, l)} AS counter_transaction_id, COALESCE(${l}.created = 1 AND ${l}.from_id = ${alias}.id, 0) AS counter_created,
     COALESCE(${l}.origin = 'auto' OR (${l}.origin = 'rule' AND ${l}.created = 0), 0) AS counter_auto, ${l}.rule_id AS counter_rule_id, COALESCE(${l}.edited, 0) AS counter_edited,
     CASE WHEN ${l}.id IS NULL THEN NULL ELSE ${l}.created = 1 AND ${l}.to_id = ${alias}.id END AS partner_created`;

/** SQL: the other side of the pair of booking `alias`; null without one. */
export const counterOf = (alias: string): string => `(SELECT ${partnerIn(alias, "l_c")} FROM transaction_links l_c WHERE ${pairOf("l_c", alias)})`;

/** SQL: booking `alias` is in no pair. */
export const noCounter = (alias: string): string => `NOT EXISTS (SELECT 1 FROM transaction_links l_c WHERE ${pairOf("l_c", alias)})`;

/** SQL: booking `alias` is the side of its pair that MBM made. */
export const madeByMbm = (alias: string): string => `EXISTS (SELECT 1 FROM transaction_links l_m WHERE l_m.kind = 'counter' AND l_m.from_id = ${alias}.id AND l_m.created = 1)`;

/** SQL: the booking return `alias` gave back; null for any other booking. */
export const returnOf = (alias: string): string => `(SELECT l_r.to_id FROM transaction_links l_r WHERE l_r.kind = 'return' AND l_r.from_id = ${alias}.id)`;

/** SQL: the return, not deleted, that gave booking `alias` back; null without one. */
export const returnedBy = (alias: string): string =>
    `(SELECT l_r.from_id FROM transaction_links l_r JOIN transactions l_rb ON l_rb.id = l_r.from_id WHERE l_r.kind = 'return' AND l_r.to_id = ${alias}.id AND l_rb.deleted_at IS NULL)`;

/** SQL: the payment counter booking `alias` paid; null without one. */
export const paidOf = (alias: string): string => `(SELECT l_p.to_id FROM transaction_links l_p WHERE l_p.kind = 'paid' AND l_p.from_id = ${alias}.id)`;

/** SQL: the counter booking, not deleted, that paid payment `alias`; null without one. */
export const paidBy = (alias: string): string =>
    `(SELECT l_p.from_id FROM transaction_links l_p JOIN transactions l_pb ON l_pb.id = l_p.from_id WHERE l_p.kind = 'paid' AND l_p.to_id = ${alias}.id AND l_pb.deleted_at IS NULL LIMIT 1)`;

/**
 * Links two bookings as a pair, the only way to. `fromId` is the side MBM made (`created`), or
 * else either side. Refuses where one of the two is in a pair already.
 */
export function insertCounterLink(db: Db, link: { fromId: number; toId: number; created: boolean; origin: CounterOrigin; ruleId: number | null }): void {
    const taken = db.prepare("SELECT 1 FROM transaction_links WHERE kind = 'counter' AND (from_id IN (?, ?) OR to_id IN (?, ?))").get(link.fromId, link.toId, link.fromId, link.toId);
    if (taken) throw conflict(HAS_COUNTER, "has_counter");
    db.prepare("INSERT INTO transaction_links (kind, from_id, to_id, created, origin, rule_id, created_at) VALUES ('counter', ?, ?, ?, ?, ?, ?)").run(
        link.fromId,
        link.toId,
        link.created ? 1 : 0,
        link.origin,
        link.ruleId,
        new Date().toISOString(),
    );
}

/** Takes away the pair of booking `txId`; both bookings stay. */
export function removeCounterLink(db: Db, txId: number): void {
    db.prepare("DELETE FROM transaction_links WHERE kind = 'counter' AND (from_id = ? OR to_id = ?)").run(txId, txId);
}

/** A counter booking MBM made counts as changed by hand from now on; any other booking stays as it is. */
export function markCounterEdited(db: Db, txId: number): void {
    db.prepare("UPDATE transaction_links SET edited = 1 WHERE kind = 'counter' AND from_id = ? AND created = 1").run(txId);
}

/** Return `returnId` gave booking `ofId` back. */
export function insertReturnLink(db: Db, returnId: number, ofId: number): void {
    db.prepare("INSERT INTO transaction_links (kind, from_id, to_id, created_at) VALUES ('return', ?, ?, ?)").run(returnId, ofId, new Date().toISOString());
}

/** Counter booking `counterId` paid payment `paymentId`. */
export function insertPaidLink(db: Db, counterId: number, paymentId: number): void {
    db.prepare("INSERT INTO transaction_links (kind, from_id, to_id, created_at) VALUES ('paid', ?, ?, ?)").run(counterId, paymentId, new Date().toISOString());
}

/**
 * Takes the payment of counter booking `counterId` away; false where it had none. `released`: the
 * user took it away, and the search never gives the counter booking one again.
 */
export function removePaidLink(db: Db, counterId: number, released: boolean): boolean {
    if (db.prepare("DELETE FROM transaction_links WHERE kind = 'paid' AND from_id = ?").run(counterId).changes === 0) return false;
    if (released) db.prepare("UPDATE transaction_links SET paid_released = 1 WHERE kind = 'counter' AND from_id = ? AND created = 1").run(counterId);
    return true;
}
