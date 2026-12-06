// The origin of payments (plans/herkunft-zuordner.md): runs the matcher of `@mbm/shared` on the
// bookings of an account, keeps its decisions in funding_decisions and books what follows from them:
// a credit at a purchase paid later, a settlement at a refunded payment and at each refund. It
// replaces the fixed settling of migration 0033, whose result is its start knowledge.
//
// - What the user decided stays as it is; what the user threw out is never chosen again.
// - A run changes its own decisions only as `reassess` allows; bookings follow the decisions, the
//   ones that stay the same are kept (with their id, category and edits).
// - Nothing about amounts or names goes into the log.

import {
    DEFAULT_FUNDING_SETTINGS,
    FUNDING_MODEL_VERSION,
    learnWeights,
    partyWords,
    reassess,
    runFunding,
    sameCase,
    todayIso,
    type FundingBooking,
    type FundingCase,
    type FundingDecided,
    type FundingExample,
    type FundingExclusions,
    type FundingResult,
    type FundingSettings,
    type FundingSource,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { badRequest, notFound } from "../http/errors.js";
import { neutralCategory } from "./categories.js";
import { BANK_DAY, CREDIT_TEXT, insertFundingEntry, removeFundingEntry, SETTLE_TEXT } from "./transactions.js";

// ---------- Settings ----------

export interface FundingAccountSettings extends FundingSettings {
    /** false: the matcher is off, each marked booking is settled as by migration 0033 (F12 a). */
    enabled: boolean;
}

interface SettingsRow {
    enabled: number;
    repayment_days: number;
    refund_days: number;
    tolerance_cents: number;
    wait_days: number;
    quiet_days: number;
    assign_level: "sure" | "likely";
    level_sure: number;
    level_likely: number;
    level_possible: number;
}

/** The matcher's settings of an account; the defaults where none are stored. */
export function fundingSettings(db: Db, accountId: number): FundingAccountSettings {
    const row = db.prepare("SELECT * FROM funding_settings WHERE account_id = ?").get(accountId) as SettingsRow | undefined;
    if (!row) return { ...DEFAULT_FUNDING_SETTINGS, enabled: true };
    return {
        enabled: row.enabled === 1,
        repaymentDays: row.repayment_days,
        refundDays: row.refund_days,
        toleranceCents: row.tolerance_cents,
        waitDays: row.wait_days,
        quietDays: row.quiet_days,
        assignLevel: row.assign_level,
        levels: { sure: row.level_sure / 1000, likely: row.level_likely / 1000, possible: row.level_possible / 1000 },
    };
}

// ---------- Decisions ----------

export interface FundingDecisionRow {
    id: number;
    payment_id: number | null;
    refund_ids: string;
    repayment_id: number | null;
    source: FundingSource | null;
    state: "active" | "rejected" | "replaced";
    made_by: "auto" | "user";
    open: number;
    rejects: string;
    features: string;
    prior_only: number;
    stale: number;
    created_at: string;
    learn: number;
}

/** What a decision saw: the features of its origin, of its repayment and of each refund. */
interface Features {
    source?: Record<string, string>;
    repayment?: Record<string, string>;
    refunds?: Record<string, Record<string, string>>;
}

const parse = <T>(text: string, fallback: T): T => {
    try {
        return JSON.parse(text) as T;
    } catch {
        return fallback;
    }
};

const toDecided = (r: FundingDecisionRow): FundingDecided => ({
    id: r.id,
    paymentId: r.payment_id,
    refundIds: parse<number[]>(r.refund_ids, []),
    repaymentId: r.repayment_id,
    source: r.source,
    madeBy: r.made_by,
    priorOnly: r.prior_only === 1,
    open: r.open === 1,
});

/** A decision the user left as it was counts this much once the quiet days are over (F4). */
const QUIET_WEIGHT = 0.25;

/** The examples the decisions of an account give (plans/herkunft-zuordner.md, section 4). */
export function fundingExamples(rows: readonly FundingDecisionRow[], today: string, quietDays: number): FundingExample[] {
    const examples: FundingExample[] = [];
    const quietBefore = new Date(Date.parse(`${today}T00:00:00Z`) - quietDays * 86_400_000).toISOString();
    const add = (f: Features, label: string, weight: number) => {
        if (f.source && Object.keys(f.source).length) examples.push({ task: "source", label, values: f.source, weight });
        if (f.repayment) examples.push({ task: "repaymentPair", label: "yes", values: f.repayment, weight });
        for (const values of Object.values(f.refunds ?? {})) examples.push({ task: "refundPair", label: "yes", values, weight });
    };
    for (const r of rows) {
        if (r.learn !== 1) continue;
        const f = parse<Features>(r.features, {});
        if (r.state === "active" && r.made_by === "user" && r.source !== null) add(f, r.source, 1);
        else if (r.state === "active" && r.made_by === "auto" && r.prior_only === 0 && r.open === 0 && r.stale === 0 && r.source !== null && r.created_at < quietBefore) add(f, r.source, QUIET_WEIGHT);
        else if (r.state === "rejected") {
            // What the user threw out: a pairing becomes a counterexample (an origin has none, the new one is the example)
            for (const part of parse<string[]>(r.rejects, [])) {
                if (part === "repayment" && f.repayment) examples.push({ task: "repaymentPair", label: "no", values: f.repayment, weight: 1 });
                const refund = /^refund:(\d+)$/.exec(part);
                const values = refund ? f.refunds?.[refund[1]!] : undefined;
                if (values) examples.push({ task: "refundPair", label: "no", values, weight: 1 });
            }
        }
    }
    return examples;
}

/** What the user threw out, as exclusions for the matcher, and the bookings that get nothing. */
function thrownOut(rows: readonly FundingDecisionRow[]): { exclude: Required<FundingExclusions>; noEntry: Set<number> } {
    const exclude = { refundPairs: [] as [number, number][], repaymentPairs: [] as [number, number][], sources: [] as [number, FundingSource][] };
    const noEntry = new Set<number>();
    for (const r of rows) {
        if (r.state !== "rejected") continue;
        for (const part of parse<string[]>(r.rejects, [])) {
            if (part === "source" && r.payment_id !== null && r.source !== null) exclude.sources.push([r.payment_id, r.source]);
            if (part === "repayment" && r.repayment_id !== null && r.payment_id !== null) exclude.repaymentPairs.push([r.repayment_id, r.payment_id]);
            const refund = /^refund:(\d+)$/.exec(part);
            if (refund && r.payment_id !== null) exclude.refundPairs.push([Number(refund[1]), r.payment_id]);
            const entry = /^entry:(\d+)$/.exec(part);
            if (entry) noEntry.add(Number(entry[1]));
        }
    }
    return { exclude, noEntry };
}

// ---------- Bookings ----------

interface BookingRow {
    id: number;
    date: string;
    amount: number;
    counterparty_name: string;
    ultimate_party: string;
    remittance: string;
    booking_text: string;
    source: "bank" | "import" | "manual";
    declined: string;
    refund: number;
    transfer: string;
    counter: number | null;
    counter_created: number;
    counter_match_id: number | null;
    partner_account: number | null;
    partner_match: number | null;
}

/** The bookings of an account as the matcher sees them; MBM's own in the same account are left out. */
function fundingBookings(db: Db, accountId: number, noEntry: ReadonlySet<number>): FundingBooking[] {
    const rows = db
        .prepare(
            `SELECT t.id, ${BANK_DAY} AS date, t.amount, t.counterparty_name, t.ultimate_party, t.remittance, t.booking_text, t.source, t.declined, t.refund, t.transfer,
                    t.counter_transaction_id AS counter, t.counter_created, t.counter_match_id, p.account_id AS partner_account, p.counter_match_id AS partner_match
             FROM transactions t LEFT JOIN transactions p ON p.id = t.counter_transaction_id
             WHERE t.account_id = ? AND t.deleted_at IS NULL AND t.status = 'booked'
             ORDER BY t.id`,
        )
        .all(accountId) as BookingRow[];
    const out: FundingBooking[] = [];
    for (const r of rows) {
        if (r.counter_match_id !== null) continue;
        if (r.counter_created === 1) {
            // A settlement in the same account is MBM's own; a counter booking of a debit elsewhere is a feature (M3, M8)
            if (r.partner_account === accountId || r.partner_account === null) continue;
            out.push({ id: r.id, date: r.date, amount: r.amount, counterparty: r.counterparty_name, text: `${r.counterparty_name} ${r.remittance}`, role: "debitCounter", declined: false, statusKnown: true, settledByHand: false });
            continue;
        }
        if (r.source === "manual") continue;
        const role: FundingBooking["role"] = r.transfer === "repayment" ? "repayment" : r.refund === 1 ? "refund" : r.amount < 0 && r.transfer === "" ? "payment" : "other";
        out.push({
            id: r.id,
            date: r.date,
            amount: r.amount,
            counterparty: r.counterparty_name || r.ultimate_party,
            text: `${r.counterparty_name} ${r.remittance} ${r.booking_text}`,
            role,
            declined: r.declined !== "",
            statusKnown: r.source === "bank",
            // Linked to something else than a booking of the matcher, or the user took its booking away
            settledByHand: (r.counter !== null && r.partner_match === null) || noEntry.has(r.id),
        });
    }
    return out;
}

// ---------- The run ----------

export interface FundingRunSummary {
    cases: number;
    /** New decisions of this run that are no start knowledge. */
    decided: number;
    /** Own decisions the run replaced. */
    replaced: number;
    open: number;
    stale: number;
    booked: number;
    removed: number;
}

/** The features a decision of case `c` saw, for learning. */
function featuresOf(c: FundingCase, result: FundingResult): Features {
    const valuesOf = (points: { key: string; value: string }[]) => Object.fromEntries(points.map((p) => [p.key, p.value]));
    const f: Features = {};
    if (c.paymentId !== null && Object.keys(c.values).length) f.source = c.values;
    const repayment = c.repaymentId !== null ? result.repayments.find((r) => r.id === c.repaymentId) : undefined;
    if (repayment?.points.length) f.repayment = valuesOf(repayment.points);
    for (const id of c.refundIds) {
        const refund = result.refunds.find((r) => r.id === id);
        if (refund?.points.length) (f.refunds ??= {})[String(id)] = valuesOf(refund.points);
    }
    return f;
}

/**
 * Runs the matcher on account `accountId` and books what follows. Only on an open account with a
 * bank balance (a settlement needs one). Returns what changed; null where nothing was to do.
 */
export function runAccountFunding(db: Db, accountId: number, today = todayIso()): FundingRunSummary | null {
    const account = db.prepare("SELECT closed_on, EXISTS (SELECT 1 FROM balances b WHERE b.account_id = accounts.id) AS bank FROM accounts WHERE id = ?").get(accountId) as { closed_on: string | null; bank: number } | undefined;
    if (!account || account.closed_on !== null || !account.bank) return null;
    return db.transaction(() => {
        const rows = db.prepare("SELECT * FROM funding_decisions WHERE account_id = ? ORDER BY id").all(accountId) as FundingDecisionRow[];
        const { exclude, noEntry } = thrownOut(rows);
        const bookings = fundingBookings(db, accountId, noEntry);
        const active = rows.filter((r) => r.state === "active");
        const entries = db.prepare("SELECT id, counter_transaction_id AS forId, amount, booking_text AS text, counter_match_id AS decision FROM transactions WHERE account_id = ? AND counter_match_id IS NOT NULL").all(accountId) as {
            id: number;
            forId: number | null;
            amount: number;
            text: string;
            decision: number;
        }[];
        const marked = bookings.some((b) => b.declined || b.role === "refund" || b.role === "repayment");
        if (!marked && !active.length && !entries.length) return null;

        const settings = fundingSettings(db, accountId);
        const decided = active.map(toDecided);
        let result: FundingResult;
        let kept: (number | null)[];
        let stale: number[] = [];
        if (!settings.enabled) {
            // What the user decided stays; everything else as migration 0033 booked it
            const fixed = decided.filter((d) => d.madeBy === "user");
            result = runFunding({ bookings, balances: [], today, startOnly: true, fixed });
            kept = result.cases.map((c) => c.fixedId ?? decided.find((d) => d.madeBy === "auto" && sameCase(c, d))?.id ?? null);
        } else {
            const counterparty = new Map(bookings.map((b) => [b.id, b.counterparty]));
            const partyHistory = new Map<string, FundingSource>();
            for (const r of active) if (r.made_by === "user" && r.payment_id !== null && r.source !== null && counterparty.has(r.payment_id)) partyHistory.set(partyWords(counterparty.get(r.payment_id)!).join(" "), r.source);
            const balances = db.prepare("SELECT day, amount FROM balance_history WHERE account_id = ? ORDER BY day").all(accountId) as { day: string; amount: number }[];
            const out = reassess(
                { bookings, balances, today, settings, weights: learnWeights(fundingExamples(rows, today, settings.quietDays)), partyHistory, exclude },
                decided,
            );
            ({ result, kept, stale } = out);
        }

        // ---------- Decisions ----------
        const now = nowIso();
        const keptIds = new Set(kept.filter((id): id is number => id !== null));
        const staleIds = new Set(stale);
        let replaced = 0;
        for (const r of active) {
            if (keptIds.has(r.id)) continue;
            db.prepare("UPDATE funding_decisions SET state = 'replaced', changed_at = ? WHERE id = ?").run(now, r.id);
            if (r.made_by === "auto") replaced++;
        }
        const insert = db.prepare(
            `INSERT INTO funding_decisions (account_id, payment_id, refund_ids, repayment_id, source, made_by, open, features, confidence, prior_only, model_version, created_at, changed_at)
             VALUES (?, ?, ?, ?, ?, 'auto', ?, ?, ?, ?, ?, ?, ?)`,
        );
        const update = db.prepare("UPDATE funding_decisions SET payment_id = ?, refund_ids = ?, repayment_id = ?, stale = ?, changed_at = CASE WHEN stale <> ? THEN ? ELSE changed_at END WHERE id = ?");
        let decidedNew = 0;
        const decisionOf: number[] = result.cases.map((c, i) => {
            const id = kept[i];
            const refundIds = JSON.stringify(c.refundIds);
            if (id !== null && id !== undefined) {
                const s = staleIds.has(id) ? 1 : 0;
                update.run(c.paymentId, refundIds, c.repaymentId, s, s, now, id);
                return id;
            }
            if (!c.priorOnly) decidedNew++;
            return Number(
                insert.run(accountId, c.paymentId, refundIds, c.repaymentId, c.source, c.assigned ? 0 : 1, JSON.stringify(featuresOf(c, result)), Math.round(c.probability * 1000), c.priorOnly ? 1 : 0, FUNDING_MODEL_VERSION, now, now)
                    .lastInsertRowid,
            );
        });

        // ---------- Bookings ----------
        // The same booking at the same booking stays (it may change its decision and its kind); the rest goes or comes
        const wanted = result.cases.flatMap((c, i) => c.entries.map((e) => ({ ...e, decision: decisionOf[i]! })));
        const pool = [...entries];
        const missing: typeof wanted = [];
        const relabel = db.prepare("UPDATE transactions SET counter_match_id = ?, booking_text = ? WHERE id = ?");
        for (const w of wanted) {
            const at = pool.findIndex((e) => e.forId === w.forId && e.amount === w.amount);
            if (at < 0) {
                missing.push(w);
                continue;
            }
            const [e] = pool.splice(at, 1);
            const text = w.kind === "credit" ? CREDIT_TEXT : SETTLE_TEXT;
            if (e!.decision !== w.decision || e!.text !== text) relabel.run(w.decision, text, e!.id);
        }
        for (const e of pool) removeFundingEntry(db, e.id);
        const categoryId = missing.length ? neutralCategory(db) : null;
        let booked = 0;
        for (const w of missing) if (insertFundingEntry(db, w.forId, w.kind, w.decision, categoryId) !== null) booked++;

        return {
            cases: result.cases.length,
            decided: decidedNew,
            replaced,
            open: result.cases.filter((c) => !c.assigned).length,
            stale: staleIds.size,
            booked,
            removed: pool.length,
        };
    })();
}

// ---------- Corrections ----------

interface Booking {
    id: number;
    account_id: number;
    amount: number;
    transfer: string;
    refund: number;
}

function requireBooking(db: Db, id: number): Booking {
    const row = db.prepare("SELECT id, account_id, amount, transfer, refund FROM transactions WHERE id = ? AND deleted_at IS NULL AND source <> 'manual'").get(id) as Booking | undefined;
    if (!row) throw notFound("Umsatz");
    return row;
}

const activeDecision = (db: Db, accountId: number, where: string, id: number): FundingDecisionRow | undefined =>
    db.prepare(`SELECT * FROM funding_decisions WHERE account_id = ? AND state = 'active' AND ${where}`).get(accountId, id) as FundingDecisionRow | undefined;
const decisionWithRefund = (db: Db, accountId: number, refundId: number): FundingDecisionRow | undefined =>
    (db.prepare("SELECT * FROM funding_decisions WHERE account_id = ? AND state = 'active'").all(accountId) as FundingDecisionRow[]).find((r) => parse<number[]>(r.refund_ids, []).includes(refundId));

/**
 * Takes decision `d` out: one of the matcher's counts as thrown out (`parts` say what, they are not
 * chosen again and teach the matcher); without parts, or one of the user's, it is replaced by the new one.
 */
function takeOut(db: Db, d: FundingDecisionRow | undefined, parts: string[]): void {
    if (!d) return;
    if (d.made_by === "auto" && parts.length) db.prepare("UPDATE funding_decisions SET state = 'rejected', rejects = ?, changed_at = ? WHERE id = ?").run(JSON.stringify(parts), nowIso(), d.id);
    else db.prepare("UPDATE funding_decisions SET state = 'replaced', changed_at = ? WHERE id = ?").run(nowIso(), d.id);
}

function insertUserDecision(
    db: Db,
    accountId: number,
    c: { paymentId: number | null; refundIds: readonly number[]; repaymentId: number | null; source: FundingSource | null },
    features: Features,
    userId: number | null,
): void {
    const now = nowIso();
    db.prepare(
        `INSERT INTO funding_decisions (account_id, payment_id, refund_ids, repayment_id, source, made_by, features, confidence, model_version, user_id, created_at, changed_at)
         VALUES (?, ?, ?, ?, ?, 'user', ?, 1000, ?, ?, ?, ?)`,
    ).run(accountId, c.paymentId, JSON.stringify(c.refundIds), c.repaymentId, c.source, JSON.stringify(features), FUNDING_MODEL_VERSION, userId, now, now);
}

/** The features `d` saw, for the user's decision that takes its place; only the parts it keeps. */
function keptFeatures(d: FundingDecisionRow | undefined, keep: { source: boolean; repayment: boolean; refunds: readonly number[] }): Features {
    const f = d ? parse<Features>(d.features, {}) : {};
    const out: Features = {};
    if (keep.source && f.source) out.source = f.source;
    if (keep.repayment && f.repayment) out.repayment = f.repayment;
    for (const id of keep.refunds) if (f.refunds?.[String(id)]) (out.refunds ??= {})[String(id)] = f.refunds[String(id)]!;
    return out;
}

/** "Herkunft ändern": the money of payment `paymentId` came from `source`. */
export function setFundingSource(db: Db, paymentId: number, source: FundingSource, userId: number | null): FundingRunSummary | null {
    const p = requireBooking(db, paymentId);
    if (p.amount >= 0 || p.transfer !== "") throw badRequest("Die Herkunft lässt sich nur bei einer Zahlung festlegen.", "not_payment");
    return db.transaction(() => {
        const d = activeDecision(db, p.account_id, "payment_id = ?", paymentId);
        const refundIds = d ? parse<number[]>(d.refund_ids, []) : [];
        const repaymentId = source === "credit" ? (d?.repayment_id ?? null) : null;
        // Not paid later: its repayment was none of its own either
        takeOut(db, d, [...(d && d.source !== source ? ["source"] : []), ...(d?.repayment_id && repaymentId === null ? ["repayment"] : [])]);
        insertUserDecision(db, p.account_id, { paymentId, refundIds, repaymentId, source }, keptFeatures(d, { source: true, repayment: repaymentId !== null, refunds: refundIds }), userId);
        return runAccountFunding(db, p.account_id);
    })();
}

/**
 * "Anderer Kauf" or "Kein Kauf": from a repayment, `otherId` is its purchase (null: none); from a
 * purchase, `otherId` is its repayment (null: it was not paid later).
 */
export function setFundingRepayment(db: Db, txId: number, otherId: number | null, userId: number | null): FundingRunSummary | null {
    const tx = requireBooking(db, txId);
    const fromRepayment = tx.transfer === "repayment";
    if (!fromRepayment && (tx.amount >= 0 || tx.transfer !== "")) throw badRequest("Eine Rückzahlung lässt sich nur einem Kauf zuordnen.", "not_payment");
    const other = otherId === null ? null : requireBooking(db, otherId);
    if (other && (other.account_id !== tx.account_id || (fromRepayment ? other.amount >= 0 || other.transfer !== "" : other.transfer !== "repayment"))) throw badRequest("Diese Buchungen passen nicht zusammen.", "mismatch");
    const repaymentId = fromRepayment ? tx.id : (other?.id ?? null);
    const paymentId = fromRepayment ? (other?.id ?? null) : tx.id;
    return db.transaction(() => {
        const dR = repaymentId === null ? undefined : activeDecision(db, tx.account_id, "repayment_id = ?", repaymentId);
        const dK = paymentId === null ? undefined : activeDecision(db, tx.account_id, "payment_id = ?", paymentId);
        if (repaymentId !== null && paymentId !== null) {
            if (dR && dR.payment_id !== paymentId) takeOut(db, dR, ["repayment"]);
            if (dK && dK.id !== dR?.id) takeOut(db, dK, dK.repayment_id !== null && dK.repayment_id !== repaymentId ? ["repayment"] : []);
            // The user confirms the matcher's pairing: theirs from now on
            if (dK && dK.id === dR?.id) takeOut(db, dK, []);
            const refundIds = dK ? parse<number[]>(dK.refund_ids, []) : [];
            insertUserDecision(db, tx.account_id, { paymentId, refundIds, repaymentId, source: "credit" }, keptFeatures(dK, { source: false, repayment: dK?.repayment_id === repaymentId, refunds: refundIds }), userId);
        } else if (repaymentId !== null) {
            // A repayment without a purchase: fixed, it books nothing
            takeOut(db, dR, ["repayment"]);
            insertUserDecision(db, tx.account_id, { paymentId: null, refundIds: [], repaymentId, source: null }, {}, userId);
        } else if (dK?.repayment_id) {
            // A purchase that was not paid later: its repayment was none of its own
            takeOut(db, dK, ["repayment"]);
        }
        return runAccountFunding(db, tx.account_id);
    })();
}

/** "Andere Zahlung" or "Keine": refund `refundId` belongs to payment `paymentId` (null: to none). */
export function setFundingRefund(db: Db, refundId: number, paymentId: number | null, userId: number | null): FundingRunSummary | null {
    const e = requireBooking(db, refundId);
    if (e.refund !== 1) throw badRequest("Nur eine Erstattung lässt sich einer Zahlung zuordnen.", "not_refund");
    const p = paymentId === null ? null : requireBooking(db, paymentId);
    if (p && (p.account_id !== e.account_id || p.amount >= 0 || p.transfer !== "" || -p.amount < e.amount)) throw badRequest("Diese Buchungen passen nicht zusammen.", "mismatch");
    return db.transaction(() => {
        const dE = decisionWithRefund(db, e.account_id, refundId);
        if (paymentId === null) {
            takeOut(db, dE, [`refund:${refundId}`]);
            insertUserDecision(db, e.account_id, { paymentId: null, refundIds: [refundId], repaymentId: null, source: "settled" }, {}, userId);
        } else {
            const dK = activeDecision(db, e.account_id, "payment_id = ?", paymentId);
            if (dE && dE.payment_id !== paymentId) takeOut(db, dE, [`refund:${refundId}`]);
            if (dK) takeOut(db, dK, []);
            const refundIds = [...new Set([...(dK ? parse<number[]>(dK.refund_ids, []) : []), refundId])];
            insertUserDecision(
                db,
                e.account_id,
                { paymentId, refundIds, repaymentId: dK?.repayment_id ?? null, source: dK?.source ?? "settled" },
                keptFeatures(dK, { source: true, repayment: true, refunds: refundIds }),
                userId,
            );
        }
        return runAccountFunding(db, e.account_id);
    })();
}

/** "Falsch zugeordnet": the matcher looks again, without the origin and the repayment of decision `id`. */
export function retryFunding(db: Db, id: number): FundingRunSummary | null {
    const d = db.prepare("SELECT * FROM funding_decisions WHERE id = ? AND state = 'active'").get(id) as (FundingDecisionRow & { account_id: number }) | undefined;
    if (!d) throw notFound("Entscheidung");
    return db.transaction(() => {
        db.prepare("UPDATE funding_decisions SET state = 'rejected', rejects = ?, changed_at = ? WHERE id = ?").run(JSON.stringify(["source", ...(d.repayment_id !== null ? ["repayment"] : [])]), nowIso(), id);
        return runAccountFunding(db, d.account_id);
    })();
}

// ---------- What the matcher learnt ----------

/** The learnt distributions of an account and the examples they come from. */
export function fundingModel(db: Db, accountId: number, today = todayIso()) {
    const rows = db.prepare("SELECT * FROM funding_decisions WHERE account_id = ? ORDER BY id").all(accountId) as FundingDecisionRow[];
    const settings = fundingSettings(db, accountId);
    const examples = fundingExamples(rows, today, settings.quietDays);
    const auto = rows.filter((r) => r.made_by === "auto" && r.prior_only === 0 && r.open === 0);
    return {
        modelVersion: FUNDING_MODEL_VERSION,
        weights: learnWeights(examples),
        examples: examples.length,
        corrections: rows.filter((r) => r.state === "rejected" || (r.made_by === "user" && r.state === "active")).length,
        // Own decisions the user left as they were, of all the matcher made beyond the start knowledge
        kept: { left: auto.filter((r) => r.state === "active").length, of: auto.length },
        priorOnly: rows.filter((r) => r.state === "active" && r.prior_only === 1).length,
    };
}

/** Takes every decision so far out of learning; the bookings stay. */
export function resetFundingLearning(db: Db, accountId: number): void {
    db.prepare("UPDATE funding_decisions SET learn = 0 WHERE account_id = ?").run(accountId);
}
