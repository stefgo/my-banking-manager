// Who takes part in a decision of the matcher (funding_decision_members) and what the user threw out
// of it (funding_rejections), migration 0040. Only this module writes both tables and the state of a
// decision: `active` of the members copies the state, for the index that keeps a booking in one
// active decision at most (plans/datenbank-neuordnung.md, E4). A test looks for writes elsewhere.
// `readDecisions` reads a decision with both, as rows.

import type { FundingRejection, FundingSource } from "@mbm/shared";
import type { Db } from "../db/database.js";

export type DecisionState = "active" | "rejected" | "replaced";

/** A decision's bookings: its payment, its refunds in their order, its repayment. */
export interface DecisionCase {
    paymentId: number | null;
    refundIds: readonly number[];
    repaymentId: number | null;
}

/** A decision of the matcher or the user, with its bookings and what the user threw out of it. */
export interface FundingDecision extends DecisionCase {
    id: number;
    accountId: number;
    /** null: a repayment the user said has no purchase. */
    source: FundingSource | null;
    state: DecisionState;
    madeBy: "auto" | "user";
    /** Not sure enough: `source` is a proposal. */
    open: boolean;
    /** The matcher would decide otherwise today, though not sure enough to change it. */
    stale: boolean;
    /** No feature had data: the start knowledge. */
    priorOnly: boolean;
    /** Counts for learning (false after "Gelerntes zurücksetzen"). */
    learn: boolean;
    /** JSON: the features the decision saw, of its origin, its repayment and each refund. */
    features: string;
    /** How sure the matcher was, per mille. */
    confidence: number;
    /** The user who made it; null for the matcher. */
    userId: number | null;
    /** Who confirmed a decision of the matcher (null also for a removed user) and when; null: not confirmed (plans/herkunft-bestaetigen.md). */
    confirmedBy: number | null;
    confirmedAt: string | null;
    createdAt: string;
    changedAt: string;
    /** In the order they were thrown out. */
    rejections: FundingRejection[];
}

interface DecisionRow {
    id: number;
    account_id: number;
    source: FundingSource | null;
    state: DecisionState;
    made_by: "auto" | "user";
    open: number;
    stale: number;
    prior_only: number;
    learn: number;
    features: string;
    confidence: number;
    user_id: number | null;
    confirmed_by: number | null;
    confirmed_at: string | null;
    created_at: string;
    changed_at: string;
}

/**
 * The decisions over funding_decisions as `d` that `where` selects, by id, each with its bookings and
 * rejections; `args` fill the placeholders of `where`.
 */
export function readDecisions(db: Db, where: string, ...args: unknown[]): FundingDecision[] {
    const rows = db.prepare(`SELECT d.* FROM funding_decisions d WHERE ${where} ORDER BY d.id`).all(...args) as DecisionRow[];
    if (!rows.length) return [];
    const out = new Map<number, FundingDecision>(
        rows.map((r) => [
            r.id,
            {
                id: r.id,
                accountId: r.account_id,
                paymentId: null,
                refundIds: [],
                repaymentId: null,
                source: r.source,
                state: r.state,
                madeBy: r.made_by,
                open: r.open === 1,
                stale: r.stale === 1,
                priorOnly: r.prior_only === 1,
                learn: r.learn === 1,
                features: r.features,
                confidence: r.confidence,
                userId: r.user_id,
                confirmedBy: r.confirmed_by,
                confirmedAt: r.confirmed_at,
                createdAt: r.created_at,
                changedAt: r.changed_at,
                rejections: [],
            },
        ]),
    );
    const ids = JSON.stringify(rows.map((r) => r.id));
    const members = db
        .prepare("SELECT decision_id AS decision, transaction_id AS tx, role FROM funding_decision_members WHERE role <> 'entry' AND decision_id IN (SELECT value FROM json_each(?)) ORDER BY rowid")
        .all(ids) as { decision: number; tx: number; role: "payment" | "refund" | "repayment" }[];
    for (const m of members) {
        const d = out.get(m.decision)!;
        if (m.role === "payment") d.paymentId = m.tx;
        else if (m.role === "repayment") d.repaymentId = m.tx;
        else (d.refundIds as number[]).push(m.tx);
    }
    const rejections = db
        .prepare("SELECT decision_id AS decision, part, transaction_id AS transactionId FROM funding_rejections WHERE decision_id IN (SELECT value FROM json_each(?)) ORDER BY rowid")
        .all(ids) as ({ decision: number } & FundingRejection)[];
    for (const { decision, ...r } of rejections) out.get(decision)!.rejections.push(r);
    return [...out.values()];
}

/** JSON array of the refunds of decision `d`, in their order. */
export const REFUND_IDS = "(SELECT json_group_array(dm.transaction_id ORDER BY dm.rowid) FROM funding_decision_members dm WHERE dm.decision_id = d.id AND dm.role = 'refund')";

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
 * Sets the state of decision `id`, the copy at its members, and adds what was thrown out. A rejection
 * of a booking that is gone is left out.
 */
export function setDecisionState(db: Db, id: number, state: DecisionState, rejections: readonly FundingRejection[] = [], at = new Date().toISOString()): void {
    db.prepare("UPDATE funding_decisions SET state = ?, changed_at = ? WHERE id = ?").run(state, at, id);
    db.prepare("UPDATE funding_decision_members SET active = ? WHERE decision_id = ?").run(state === "active" ? 1 : 0, id);
    const reject = db.prepare("INSERT INTO funding_rejections (decision_id, part, transaction_id) SELECT ?, ?, ? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM transactions WHERE id = ?)");
    for (const r of rejections) {
        if ((r.part === "source") !== (r.transactionId === null)) throw new Error(`A rejection of the ${r.part} ${r.part === "source" ? "names" : "needs"} a booking.`);
        reject.run(id, r.part, r.transactionId, r.transactionId, r.transactionId);
    }
}

/** SQL over funding_decisions as `d`: a decision that can be confirmed (plans/herkunft-bestaetigen.md); the CHECK of migration 0050 holds the same. */
export const TO_CONFIRM = "d.state = 'active' AND d.made_by = 'auto' AND d.open = 0 AND d.prior_only = 0";

/**
 * User `userId` confirms decisions `ids` of the matcher. One already confirmed stays as it was; any
 * other that is not to confirm (gone, not active, the user's own, open, at the start knowledge)
 * throws `notConfirmable` with its id and nothing is written. Returns how many it confirmed.
 */
export function confirmDecisions(db: Db, ids: readonly number[], userId: number | null, notConfirmable: (id: number) => Error, at = new Date().toISOString()): number {
    const unique = [...new Set(ids)];
    const ok = new Set(
        (db.prepare(`SELECT d.id FROM funding_decisions d WHERE d.id IN (SELECT value FROM json_each(?)) AND ${TO_CONFIRM}`).all(JSON.stringify(unique)) as { id: number }[]).map((r) => r.id),
    );
    const bad = unique.find((id) => !ok.has(id));
    if (bad !== undefined) throw notConfirmable(bad);
    return db
        .prepare("UPDATE funding_decisions SET confirmed_by = ?, confirmed_at = ? WHERE id IN (SELECT value FROM json_each(?)) AND confirmed_at IS NULL")
        .run(userId, at, JSON.stringify(unique)).changes;
}

/** The accounts of decisions `ids`. */
/** The bookings of decisions `ids`: payment, refunds, repayment and the matcher's own. */
export function bookingsOf(db: Db, ids: readonly number[]): number[] {
    return (
        db.prepare("SELECT DISTINCT transaction_id AS id FROM funding_decision_members WHERE decision_id IN (SELECT value FROM json_each(?)) ORDER BY rowid").all(JSON.stringify([...new Set(ids)])) as { id: number }[]
    ).map((r) => r.id);
}

export function accountsOf(db: Db, ids: readonly number[]): number[] {
    return (db.prepare("SELECT DISTINCT account_id AS id FROM funding_decisions WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify([...new Set(ids)])) as { id: number }[]).map((r) => r.id);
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
