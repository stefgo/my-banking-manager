// Who takes part in a decision of the matcher (funding_decision_members) and what the user threw out
// of it (funding_rejections), migration 0040. Only this module writes both tables and the state of a
// decision: `active` of the members copies the state, for the index that keeps a booking in one
// active decision at most (plans/datenbank-neuordnung.md, E4). A test looks for writes elsewhere.

import type { Db } from "../db/database.js";

export type DecisionState = "active" | "rejected" | "replaced";

/** A decision's bookings: its payment, its refunds in their order, its repayment. */
export interface DecisionCase {
    paymentId: number | null;
    refundIds: readonly number[];
    repaymentId: number | null;
}

const memberOf = (role: "payment" | "repayment") => `(SELECT dm.transaction_id FROM funding_decision_members dm WHERE dm.decision_id = d.id AND dm.role = '${role}')`;

/** JSON array of the refunds of decision `d`, in their order. */
export const REFUND_IDS = "(SELECT json_group_array(dm.transaction_id ORDER BY dm.rowid) FROM funding_decision_members dm WHERE dm.decision_id = d.id AND dm.role = 'refund')";

/** JSON array of what was thrown out of decision `d`, as the matcher reads it: source, repayment, refund:<id>, entry:<id>. */
const REJECTS = `(SELECT json_group_array(CASE WHEN fr.part IN ('source', 'repayment') THEN fr.part ELSE fr.part || ':' || fr.transaction_id END ORDER BY fr.rowid)
    FROM funding_rejections fr WHERE fr.decision_id = d.id)`;

/** The columns of a decision for a query over funding_decisions as `d`, with its bookings as payment_id, refund_ids, repayment_id and rejects. */
export const DECISION_COLUMNS = `d.*, ${memberOf("payment")} AS payment_id, ${REFUND_IDS} AS refund_ids, ${memberOf("repayment")} AS repayment_id, ${REJECTS} AS rejects`;

/** The decision whose own booking (credit or settlement) booking `alias` is; null for any other booking. */
export const entryOf = (alias: string): string => `(SELECT em.decision_id FROM funding_decision_members em WHERE em.transaction_id = ${alias}.id AND em.role = 'entry')`;

/** SQL: booking `alias` is no booking of the matcher. */
export const notEntry = (alias: string): string => `NOT EXISTS (SELECT 1 FROM funding_decision_members em WHERE em.transaction_id = ${alias}.id AND em.role = 'entry')`;

const isActive = "(SELECT state = 'active' FROM funding_decisions WHERE id = ?)";

/** Takes the payment, refunds and repayment out of decision `id`; its own bookings stay. */
export function clearCase(db: Db, id: number): void {
    db.prepare("DELETE FROM funding_decision_members WHERE decision_id = ? AND role <> 'entry'").run(id);
}

/** Sets the payment, refunds and repayment of decision `id`. Call `clearCase` first where it had some. */
export function writeCase(db: Db, id: number, c: DecisionCase): void {
    const add = db.prepare(`INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (?, ?, ?, ${isActive})`);
    if (c.paymentId !== null) add.run(id, c.paymentId, "payment", id);
    for (const refundId of c.refundIds) add.run(id, refundId, "refund", id);
    if (c.repaymentId !== null) add.run(id, c.repaymentId, "repayment", id);
}

/**
 * Sets the state of decision `id`, the copy at its members, and adds what was thrown out (`rejects`:
 * source, repayment, refund:<id>, entry:<id>). A part that names no booking any more is left out.
 */
export function setDecisionState(db: Db, id: number, state: DecisionState, rejects: readonly string[] = [], at = new Date().toISOString()): void {
    db.prepare("UPDATE funding_decisions SET state = ?, changed_at = ? WHERE id = ?").run(state, at, id);
    db.prepare("UPDATE funding_decision_members SET active = ? WHERE decision_id = ?").run(state === "active" ? 1 : 0, id);
    const reject = db.prepare("INSERT INTO funding_rejections (decision_id, part, transaction_id) SELECT ?, ?, ? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM transactions WHERE id = ?)");
    for (const part of rejects) {
        if (part === "source") {
            reject.run(id, "source", null, null, null);
            continue;
        }
        if (part === "repayment") {
            const repayment = (db.prepare("SELECT transaction_id AS id FROM funding_decision_members WHERE decision_id = ? AND role = 'repayment'").get(id) as { id: number } | undefined)?.id;
            if (repayment !== undefined) reject.run(id, "repayment", repayment, repayment, repayment);
            continue;
        }
        const m = /^(refund|entry):(\d+)$/.exec(part);
        if (!m) throw new Error(`Unknown part of a decision: ${part}`);
        const txId = Number(m[2]);
        reject.run(id, m[1], txId, txId, txId);
    }
}

/** Makes booking `entryId` the matcher's own booking of decision `decisionId` (instead of any other). */
export function setEntry(db: Db, entryId: number, decisionId: number): void {
    clearEntry(db, entryId);
    db.prepare(`INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (?, ?, 'entry', ${isActive})`).run(decisionId, entryId, decisionId);
}

/** Booking `entryId` is no booking of the matcher any more. */
export function clearEntry(db: Db, entryId: number): void {
    db.prepare("DELETE FROM funding_decision_members WHERE transaction_id = ? AND role = 'entry'").run(entryId);
}
