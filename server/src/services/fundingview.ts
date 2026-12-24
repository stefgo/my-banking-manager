// The origin of payments as the user sees it: what the matcher learnt, its settings, the view
// "Herkunft von Zahlungen" and the hint at the account (see funding.ts for the run).

import {
    FUNDING_FEATURES,
    FUNDING_MODEL_VERSION,
    learnWeights,
    levelOf,
    parseNeverCredit,
    todayIso,
    type FundingCase,
    type FundingModelView,
    type FundingOverview,
    type FundingSettingsData,
    type FundingSummary,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest } from "../errors.js";
import { can, type Viewer } from "./access.js";
import { assess, decisionsOf, fundable, fundingExamples, fundingSettings } from "./funding.js";
import type { FundingDecision } from "./fundingstore.js";
import { getTransactions } from "./transactions.js";

// ---------- What the matcher learnt ----------

/** The learnt distributions of an account against the start knowledge, and the corrections. */
export function fundingModel(db: Db, accountId: number, today = todayIso()): FundingModelView {
    const rows = decisionsOf(db, accountId);
    const settings = fundingSettings(db, accountId);
    const examples = fundingExamples(rows, today, settings.quietDays);
    const start = learnWeights([]);
    const now = learnWeights(examples);
    const auto = rows.filter((r) => r.madeBy === "auto" && !r.priorOnly && !r.open);
    const corrected = rows.filter((r) => r.state === "rejected" || (r.madeBy === "user" && r.state === "active"));
    return {
        modelVersion: FUNDING_MODEL_VERSION,
        examples: examples.reduce((sum, e) => sum + e.weight, 0),
        corrections: corrected.length,
        // Own decisions the user left as they were, of all the matcher made beyond the start knowledge
        kept: { left: auto.filter((r) => r.state === "active").length, of: auto.filter((r) => r.state !== "replaced").length },
        priorOnly: rows.filter((r) => r.state === "active" && r.priorOnly).length,
        features: FUNDING_FEATURES.flatMap((f) =>
            Object.keys(f.start).map((label) => ({
                key: f.key,
                task: f.task,
                label,
                values: f.values.map((value) => ({ value, start: start.dist[f.task][f.key]?.[label]?.[value] ?? 0, now: now.dist[f.task][f.key]?.[label]?.[value] ?? 0 })),
            })),
        ),
        corrected: corrected
            .map((r) => ({ decisionId: r.id, paymentId: r.paymentId, state: r.state, madeBy: r.madeBy, source: r.source, rejections: r.rejections, changedAt: r.changedAt }))
            .reverse(),
    };
}

// ---------- Settings, the view and its hint ----------

export function setFundingSettings(db: Db, accountId: number, s: FundingSettingsData): FundingSettingsData {
    const neverCredit = s.neverCreditQuery?.trim() || null;
    if (neverCredit) {
        const parsed = parseNeverCredit(neverCredit);
        if (!parsed.ok) throw badRequest(`Nie auf Kredit: ${parsed.error}`, "bad_query");
    }
    db.prepare(
        `INSERT INTO funding_settings (account_id, enabled, repayment_days, refund_days, tolerance_cents, wait_days, quiet_days, assign_level, level_sure, level_likely, level_possible, never_credit_query, credit_from_gap)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (account_id) DO UPDATE SET enabled = excluded.enabled, repayment_days = excluded.repayment_days, refund_days = excluded.refund_days, tolerance_cents = excluded.tolerance_cents,
             wait_days = excluded.wait_days, quiet_days = excluded.quiet_days, assign_level = excluded.assign_level, level_sure = excluded.level_sure, level_likely = excluded.level_likely, level_possible = excluded.level_possible,
             never_credit_query = excluded.never_credit_query, credit_from_gap = excluded.credit_from_gap`,
    ).run(
        accountId,
        s.enabled ? 1 : 0,
        s.repaymentDays,
        s.refundDays,
        s.toleranceCents,
        s.waitDays,
        s.quietDays,
        s.assignLevel,
        Math.round(s.levels.sure * 1000),
        Math.round(s.levels.likely * 1000),
        Math.round(s.levels.possible * 1000),
        neverCredit,
        s.creditFromGap ? 1 : 0,
    );
    return fundingSettingsData(db, accountId);
}

export function fundingSettingsData(db: Db, accountId: number): FundingSettingsData {
    const { enabled, repaymentDays, refundDays, toleranceCents, waitDays, quietDays, assignLevel, levels, neverCreditQuery, creditFromGap } = fundingSettings(db, accountId);
    return { enabled, repaymentDays, refundDays, toleranceCents, waitDays, quietDays, assignLevel, levels, neverCreditQuery, creditFromGap };
}

const bookingIds = (r: FundingDecision) => [...(r.paymentId !== null ? [r.paymentId] : []), ...r.refundIds, ...(r.repaymentId !== null ? [r.repaymentId] : [])];

/**
 * Whether a decision of the matcher waits for someone to confirm it:
 * beyond the start knowledge, not open, not confirmed yet; "changed" where it took the place of an
 * earlier decision of the matcher. Who confirms does not matter.
 */
function freshOf(r: FundingDecision, rows: readonly FundingDecision[]): "new" | "changed" | null {
    if (r.state !== "active" || r.madeBy !== "auto" || r.priorOnly || r.open || r.confirmedAt !== null) return null;
    const own = bookingIds(r);
    return rows.some((x) => x.id < r.id && x.state === "replaced" && x.madeBy === "auto" && bookingIds(x).some((id) => own.includes(id))) ? "changed" : "new";
}

/**
 * Decisions of a credit without a repayment whose purchase is older than the window of the repayment
 * ("Kredit ohne Rückzahlung"): a proof may be missing. MBM leaves the credit; the user looks.
 */
function overdueDecisions(db: Db, accountId: number, repaymentDays: number, today: string): Set<number> {
    const rows = db
        .prepare(
            `SELECT d.id FROM funding_decisions d JOIN funding_decision_members m ON m.decision_id = d.id AND m.role = 'payment' JOIN transactions_full p ON p.id = m.transaction_id
             WHERE d.account_id = ? AND d.state = 'active' AND d.source = 'credit' AND d.open = 0 AND p.deleted_at IS NULL
                 AND NOT EXISTS (SELECT 1 FROM funding_decision_members r WHERE r.decision_id = d.id AND r.role = 'repayment')
                 AND p.record_date < date(?, ?)`,
        )
        .all(accountId, today, `-${repaymentDays} days`) as { id: number }[];
    return new Set(rows.map((r) => r.id));
}

/** Accounts with decisions of the matcher, with what there is to look at, for the hint at the account. */
export function fundingSummary(db: Db, viewer: Viewer, today = todayIso()): FundingSummary {
    const accounts = (db.prepare("SELECT DISTINCT account_id AS id FROM funding_decisions WHERE state = 'active'").all() as { id: number }[]).map((r) => r.id).filter((id) => can(viewer, id, "read"));
    const out: FundingSummary = [];
    for (const accountId of accounts) {
        const rows = decisionsOf(db, accountId);
        const active = rows.filter((r) => r.state === "active");
        const fresh = active.map((r) => freshOf(r, rows));
        const item = {
            accountId,
            fresh: fresh.filter((f) => f === "new").length,
            changed: fresh.filter((f) => f === "changed").length,
            open: active.filter((r) => r.open).length,
            stale: active.filter((r) => r.stale).length,
            overdue: overdueDecisions(db, accountId, fundingSettings(db, accountId).repaymentDays, today).size,
        };
        out.push(item);
    }
    return out;
}

/** The view "Herkunft von Zahlungen": every active decision with why, and the repayments without a purchase. */
export function fundingOverview(db: Db, accountId: number, viewer: Viewer, today = todayIso()): FundingOverview {
    const settings = fundingSettings(db, accountId);
    const a = fundable(db, accountId) ? assess(db, accountId, today) : null;
    const rows = a?.rows ?? decisionsOf(db, accountId);
    const names = new Map((db.prepare("SELECT id, name FROM users").all() as { id: number; name: string }[]).map((u) => [u.id, u.name]));
    const nameOf = (id: number | null) => (id !== null ? (names.get(id) ?? null) : null);
    const overdue = overdueDecisions(db, accountId, settings.repaymentDays, today);
    const caseOf = new Map<number, FundingCase>();
    a?.result.cases.forEach((c, i) => {
        const id = a.kept[i];
        if (id !== null && id !== undefined) caseOf.set(id, c);
    });
    const cases = rows
        .filter((r) => r.state === "active")
        .map((r) => {
            const c = caseOf.get(r.id);
            const repayment = r.repaymentId !== null ? a?.result.repayments.find((x) => x.id === r.repaymentId) : undefined;
            const probability = r.confidence / 1000;
            return {
                decisionId: r.id,
                paymentId: r.paymentId,
                refundIds: [...r.refundIds],
                repaymentId: r.repaymentId,
                source: r.source,
                madeBy: r.madeBy,
                level: r.madeBy === "user" ? ("sure" as const) : levelOf(probability, settings),
                probability,
                open: r.open,
                stale: r.stale,
                priorOnly: r.priorOnly,
                fresh: freshOf(r, rows),
                madeByName: r.madeBy === "user" ? nameOf(r.userId) : null,
                confirmation: r.confirmedAt !== null ? { by: nameOf(r.confirmedBy), at: r.confirmedAt } : null,
                createdAt: r.createdAt,
                points: r.madeBy === "user" ? [] : (c?.points ?? []),
                repaymentPoints: repayment?.points ?? [],
                alternatives: r.madeBy === "user" ? [] : (c?.alternatives ?? []),
                neverCredit: c?.neverCredit ?? false,
                paidBy: c?.paidBy ?? null,
                paidAmount: c?.paidAmount ?? null,
                overdue: overdue.has(r.id),
            };
        });
    const unpaired = (a?.result.repayments ?? []).filter((r) => r.paymentId === null).map((r) => ({ repaymentId: r.id, best: r.best }));
    const ids = [...new Set([...cases.flatMap((c) => [...(c.paymentId !== null ? [c.paymentId] : []), ...c.refundIds, ...(c.repaymentId !== null ? [c.repaymentId] : [])]), ...unpaired.flatMap((u) => [u.repaymentId, ...(u.best ? [u.best.paymentId] : [])])])];
    const bookings = getTransactions(db, ids, viewer);
    return { enabled: settings.enabled, cases, unpaired, bookings };
}

/** Takes every decision so far out of learning; the bookings stay. */
export function resetFundingLearning(db: Db, accountId: number): void {
    db.prepare("UPDATE funding_decisions SET learn = 0 WHERE account_id = ?").run(accountId);
}
