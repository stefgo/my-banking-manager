// The origin of payments (plans/herkunft-zuordner.md): runs the matcher of `@mbm/shared` on the
// bookings of an account, keeps its decisions in funding_decisions and books what follows from them:
// a credit at a purchase paid later, a settlement at a refunded payment, at one paid from another
// source and at each refund. It replaces the fixed settling of migration 0033, whose result is its
// start knowledge. Its bookings have no category and never count in figures.
//
// - What the user decided stays as it is; what the user threw out is never chosen again.
// - A run changes its own decisions only as `reassess` allows; bookings follow the decisions, the
//   ones that stay the same are kept (with their id, category and edits).
// - Nothing about amounts or names goes into the log.

import {
    DEFAULT_FUNDING_SETTINGS,
    FUNDING_MODEL_VERSION,
    type FundingBooking,
    type FundingCase,
    type FundingDecided,
    type FundingExample,
    type FundingExclusions,
    type FundingRejection,
    type FundingResult,
    type FundingSettings,
    type FundingSkipReason,
    type FundingSource,
    type FundingSourcesResponse,
    learnWeights,
    madeInMbm,
    parseNeverCredit,
    partyWords,
    reassess,
    runFunding,
    sameCase,
    todayIso,
    type Transaction,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { badRequest, notFound } from "../errors.js";
import { getAccount } from "./accounts.js";
import { clearCase, notEntry, readDecisions, setDecisionState, setEntry, writeCase, type FundingDecision } from "./fundingstore.js";
import { readBookings, readBookingsById, type Booking } from "./bookingview.js";
import { counterOf, paidOf } from "./linkstore.js";
import { fundingSections } from "./reconcile.js";
import { checkPaid } from "./rulepaid.js";
import { recordDay } from "./bookingsql.js";
import { linkPaid } from "./counters.js";
import { CREDIT_TEXT, insertFundingEntry, removeFundingEntry, SETTLE_TEXT } from "./fundingentries.js";
import { getTransactions, matchingIds, unlinkPaid } from "./transactions.js";

// ---------- Settings ----------

export interface FundingAccountSettings extends FundingSettings {
    /** false: the matcher is off, each marked booking is settled as by migration 0033 (F12 a). */
    enabled: boolean;
    /** Search: payments it finds never run on credit; null: none. */
    neverCreditQuery: string | null;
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
    never_credit_query: string | null;
    credit_from_gap: number;
}

/** The matcher's settings of an account; the defaults where none are stored. */
export function fundingSettings(db: Db, accountId: number): FundingAccountSettings {
    const row = db.prepare("SELECT * FROM funding_settings WHERE account_id = ?").get(accountId) as SettingsRow | undefined;
    if (!row) return { ...DEFAULT_FUNDING_SETTINGS, enabled: true, neverCreditQuery: null };
    return {
        enabled: row.enabled === 1,
        neverCreditQuery: row.never_credit_query,
        repaymentDays: row.repayment_days,
        refundDays: row.refund_days,
        toleranceCents: row.tolerance_cents,
        waitDays: row.wait_days,
        quietDays: row.quiet_days,
        assignLevel: row.assign_level,
        levels: { sure: row.level_sure / 1000, likely: row.level_likely / 1000, possible: row.level_possible / 1000 },
        creditFromGap: row.credit_from_gap === 1,
    };
}

// ---------- Decisions ----------

/** What a decision saw: the features of its origin, of its repayment and of each refund. */
interface Features {
    source?: Record<string, string>;
    repayment?: Record<string, string>;
    refunds?: Record<string, Record<string, string>>;
}

export const parse = <T>(text: string, fallback: T): T => {
    try {
        return JSON.parse(text) as T;
    } catch {
        return fallback;
    }
};

const toDecided = (d: FundingDecision): FundingDecided => ({
    id: d.id,
    paymentId: d.paymentId,
    refundIds: [...d.refundIds],
    repaymentId: d.repaymentId,
    source: d.source,
    madeBy: d.madeBy,
    priorOnly: d.priorOnly,
    open: d.open,
});

/** The decisions of an account, by id. */
export const decisionsOf = (db: Db, accountId: number): FundingDecision[] => readDecisions(db, "d.account_id = ?", accountId);

/** A decision the user left as it was counts this much once the quiet days are over (F4). */
const QUIET_WEIGHT = 0.25;

/** The examples the decisions of an account give (plans/herkunft-zuordner.md, section 4). */
export function fundingExamples(rows: readonly FundingDecision[], today: string, quietDays: number): FundingExample[] {
    const examples: FundingExample[] = [];
    const quietBefore = new Date(Date.parse(`${today}T00:00:00Z`) - quietDays * 86_400_000).toISOString();
    const add = (f: Features, label: string, weight: number) => {
        if (f.source && Object.keys(f.source).length) examples.push({ task: "source", label, values: f.source, weight });
        if (f.repayment) examples.push({ task: "repaymentPair", label: "yes", values: f.repayment, weight });
        for (const values of Object.values(f.refunds ?? {})) examples.push({ task: "refundPair", label: "yes", values, weight });
    };
    for (const r of rows) {
        if (!r.learn) continue;
        const f = parse<Features>(r.features, {});
        if (r.state === "active" && r.madeBy === "user" && r.source !== null) add(f, r.source, 1);
        // A confirmed decision counts like the user's own (plans/herkunft-bestaetigen.md, E2)
        else if (r.state === "active" && r.madeBy === "auto" && r.confirmedAt !== null && !r.priorOnly && !r.open && r.source !== null) add(f, r.source, 1);
        else if (r.state === "active" && r.madeBy === "auto" && !r.priorOnly && !r.open && !r.stale && r.source !== null && r.createdAt < quietBefore) add(f, r.source, QUIET_WEIGHT);
        else if (r.state === "rejected") {
            // What the user threw out: a pairing becomes a counterexample (an origin has none, the new one is the example)
            for (const x of r.rejections) {
                if (x.part === "repayment" && f.repayment) examples.push({ task: "repaymentPair", label: "no", values: f.repayment, weight: 1 });
                const values = x.part === "refund" ? f.refunds?.[String(x.transactionId)] : undefined;
                if (values) examples.push({ task: "refundPair", label: "no", values, weight: 1 });
            }
        }
    }
    return examples;
}

/** What the user threw out, as exclusions for the matcher, and the bookings that get nothing. */
function thrownOut(rows: readonly FundingDecision[]): { exclude: Required<FundingExclusions>; noEntry: Set<number> } {
    const exclude = { refundPairs: [] as [number, number][], repaymentPairs: [] as [number, number][], sources: [] as [number, FundingSource][] };
    const noEntry = new Set<number>();
    for (const r of rows) {
        if (r.state !== "rejected") continue;
        for (const x of r.rejections) {
            if (x.part === "source") {
                if (r.paymentId !== null && r.source !== null) exclude.sources.push([r.paymentId, r.source]);
            } else if (x.part === "entry") noEntry.add(x.transactionId!);
            else if (r.paymentId !== null) (x.part === "repayment" ? exclude.repaymentPairs : exclude.refundPairs).push([x.transactionId!, r.paymentId]);
        }
    }
    return { exclude, noEntry };
}

// ---------- Bookings ----------

/** The bookings of an account as the matcher sees them; MBM's own in the same account are left out. */
function fundingBookings(db: Db, accountId: number, noEntry: ReadonlySet<number>): FundingBooking[] {
    const out: FundingBooking[] = [];
    for (const b of readBookings(db, { where: "t.account_id = ? AND t.deleted_at IS NULL AND t.status = 'booked'" }, accountId)) {
        if (b.entryOf !== null) continue;
        const counter = b.counter;
        if (counter?.made === "self") {
            // A settlement in the same account is MBM's own; a counter booking of a debit elsewhere is a feature (M3, M8)
            if (counter.accountId === accountId) continue;
            out.push({ id: b.id, date: b.recordDate, amount: b.amount, counterparty: b.counterpartyName, text: `${b.counterpartyName} ${b.remittance}`, role: "debitCounter", declined: false, statusKnown: true, settledByHand: false, paid: b.paidId });
            continue;
        }
        if (madeInMbm(b.source)) continue;
        const role: FundingBooking["role"] = b.transfer === "repayment" ? "repayment" : b.refund ? "refund" : b.amount < 0 && b.transfer === null ? "payment" : "other";
        out.push({
            id: b.id,
            date: b.recordDate,
            amount: b.amount,
            counterparty: b.counterpartyName || b.ultimateParty,
            text: `${b.counterpartyName} ${b.remittance} ${b.bookingText}`,
            role,
            declined: b.declined !== null,
            statusKnown: b.source === "bank",
            // Linked to something else than a booking of the matcher, or the user took its booking away
            settledByHand: (counter !== null && counter.origin !== "matcher") || noEntry.has(b.id),
            paid: b.paidById,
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

export interface Assessment {
    rows: FundingDecision[];
    active: FundingDecision[];
    settings: FundingAccountSettings;
    result: FundingResult;
    kept: (number | null)[];
    stale: number[];
}

/** Whether the matcher works on the account: open, with a bank balance (a settlement needs one). */
export function fundable(db: Db, accountId: number): boolean {
    const account = db.prepare("SELECT a.closed_on, b.has_bank_balance AS bank FROM accounts a JOIN account_balances b ON b.account_id = a.id WHERE a.id = ?").get(accountId) as { closed_on: string | null; bank: number } | undefined;
    return !!account && account.closed_on === null && !!account.bank;
}

/** The bookings of the account the search for payments that never run on credit finds; none without one (or a broken one). */
function neverCreditOf(db: Db, accountId: number, query: string | null, today: string): Set<number> {
    if (!query) return new Set();
    const parsed = parseNeverCredit(query, today);
    return parsed.ok && parsed.query ? matchingIds(db, accountId, parsed.query) : new Set();
}

/** What the matcher makes of the account now, without writing anything; null where nothing is to do. */
export function assess(db: Db, accountId: number, today: string): Assessment | null {
    const rows = decisionsOf(db, accountId);
    const { exclude, noEntry } = thrownOut(rows);
    const bookings = fundingBookings(db, accountId, noEntry);
    const active = rows.filter((r) => r.state === "active");
    const marked = bookings.some((b) => b.declined || b.role === "refund" || b.role === "repayment");
    const entries = db.prepare("SELECT 1 FROM transactions t JOIN funding_decision_members m ON m.transaction_id = t.id AND m.role = 'entry' WHERE t.account_id = ? LIMIT 1").get(accountId);
    // The balance says what it says without the matcher's own bookings (M5); a gap alone makes a case (C3)
    const sections = fundingSections(db, accountId, today);
    const gap = sections.some((x) => x.status !== "pending" && x.rest > 0);
    if (!marked && !active.length && !entries && !gap) return null;

    const settings = fundingSettings(db, accountId);
    const decided = active.map(toDecided);
    if (!settings.enabled) {
        // What the user decided stays; everything else as migration 0033 booked it
        const fixed = decided.filter((d) => d.madeBy === "user");
        const result = runFunding({ bookings, today, startOnly: true, fixed });
        const kept = result.cases.map((c) => c.fixedId ?? decided.find((d) => d.madeBy === "auto" && sameCase(c, d))?.id ?? null);
        return { rows, active, settings, result, kept, stale: [] };
    }
    const counterparty = new Map(bookings.map((b) => [b.id, b.counterparty]));
    const partyHistory = new Map<string, FundingSource>();
    for (const r of active) if (r.madeBy === "user" && r.paymentId !== null && r.source !== null && counterparty.has(r.paymentId)) partyHistory.set(partyWords(counterparty.get(r.paymentId)!).join(" "), r.source);
    const neverCredit = neverCreditOf(db, accountId, settings.neverCreditQuery, today);
    const out = reassess({ bookings, sections, today, settings, weights: learnWeights(fundingExamples(rows, today, settings.quietDays)), partyHistory, exclude, neverCredit }, decided);
    return { rows, active, settings, ...out };
}

/**
 * Runs the matcher on account `accountId` and books what follows. Only on an open account with a
 * bank balance (a settlement needs one). Returns what changed; null where nothing was to do.
 */
export function runAccountFunding(db: Db, accountId: number, today = todayIso()): FundingRunSummary | null {
    // A counter booking whose payment is gone or of another amount pays it no longer
    checkPaid(db, accountId);
    if (!fundable(db, accountId)) return null;
    return db.transaction(() => {
        const a = assess(db, accountId, today);
        if (!a) return null;
        const { active, result, kept, stale } = a;
        const entries = db
            .prepare(
                `SELECT t.id, ${counterOf("t")} AS forId, t.amount, t.booking_text AS text, m.decision_id AS decision
                 FROM transactions_full t JOIN funding_decision_members m ON m.transaction_id = t.id AND m.role = 'entry' WHERE t.account_id = ?`,
            )
            .all(accountId) as {
            id: number;
            forId: number | null;
            amount: number;
            text: string;
            decision: number;
        }[];

        // ---------- Decisions ----------
        const now = nowIso();
        const keptIds = new Set(kept.filter((id): id is number => id !== null));
        const staleIds = new Set(stale);
        let replaced = 0;
        for (const r of active) {
            if (keptIds.has(r.id)) continue;
            setDecisionState(db, r.id, "replaced", [], now);
            if (r.madeBy === "auto") replaced++;
        }
        const insert = db.prepare(
            `INSERT INTO funding_decisions (account_id, source, made_by, open, features, confidence, prior_only, model_version, created_at, changed_at)
             VALUES (?, ?, 'auto', ?, ?, ?, ?, ?, ?, ?)`,
        );
        const update = db.prepare("UPDATE funding_decisions SET stale = ?, changed_at = CASE WHEN stale <> ? THEN ? ELSE changed_at END WHERE id = ?");
        let decidedNew = 0;
        const decisionOf: number[] = result.cases.map((c, i) => {
            const id = kept[i];
            if (id !== null && id !== undefined) {
                const s = staleIds.has(id) ? 1 : 0;
                update.run(s, s, now, id);
                // Its bookings are written below, once no kept decision holds them any more
                clearCase(db, id);
                return id;
            }
            if (!c.priorOnly) decidedNew++;
            return Number(
                insert.run(accountId, c.source, c.assigned ? 0 : 1, JSON.stringify(featuresOf(c, result)), Math.round(c.probability * 1000), c.priorOnly ? 1 : 0, FUNDING_MODEL_VERSION, now, now).lastInsertRowid,
            );
        });
        result.cases.forEach((c, i) => writeCase(db, decisionOf[i]!, c));

        // ---------- Bookings ----------
        // The same booking at the same booking stays (it may change its decision and its kind); the rest goes or comes
        const wanted = result.cases.flatMap((c, i) => c.entries.map((e) => ({ ...e, decision: decisionOf[i]! })));
        const pool = [...entries];
        const missing: typeof wanted = [];
        const relabel = db.prepare("UPDATE transaction_records SET booking_text = ? WHERE id = (SELECT record_id FROM transactions WHERE id = ?)");
        for (const w of wanted) {
            const at = pool.findIndex((e) => e.forId === w.forId && e.amount === w.amount);
            if (at < 0) {
                missing.push(w);
                continue;
            }
            const [e] = pool.splice(at, 1);
            const text = w.kind === "credit" ? CREDIT_TEXT : SETTLE_TEXT;
            if (e!.decision !== w.decision) setEntry(db, e!.id, w.decision);
            if (e!.text !== text) relabel.run(text, e!.id);
        }
        for (const e of pool) removeFundingEntry(db, e.id);
        let booked = 0;
        for (const w of missing) if (insertFundingEntry(db, w.forId, w.kind, w.decision) !== null) booked++;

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

/** A live booking from the bank or a file: only those take part in a decision. */
function requireDelivered(db: Db, id: number): Booking {
    const b = readBookingsById(db, [id])[0];
    if (!b || b.deletedAt !== null || madeInMbm(b.source)) throw notFound("Umsatz");
    return b;
}

/** The active decision of the account in which booking `id` has role `role`. */
const activeDecision = (db: Db, accountId: number, role: "payment" | "repayment" | "refund", id: number): FundingDecision | undefined =>
    readDecisions(db, "d.id IN (SELECT m.decision_id FROM funding_decision_members m WHERE m.transaction_id = ? AND m.role = ? AND m.active = 1) AND d.account_id = ?", id, role, accountId)[0];

/** Thrown out of a decision: its origin. */
const SOURCE: FundingRejection = { part: "source", transactionId: null };
/** Thrown out of a decision: the pairing with repayment `id`. */
const repaymentOf = (id: number): FundingRejection => ({ part: "repayment", transactionId: id });

/**
 * Takes decision `d` out: one of the matcher's counts as thrown out (`parts` say what, they are not
 * chosen again and teach the matcher); without parts, or one of the user's, it is replaced by the new one.
 */
function takeOut(db: Db, d: FundingDecision | undefined, parts: FundingRejection[]): void {
    if (!d) return;
    if (d.madeBy === "auto" && parts.length) setDecisionState(db, d.id, "rejected", parts);
    else setDecisionState(db, d.id, "replaced");
}

function insertUserDecision(
    db: Db,
    accountId: number,
    c: { paymentId: number | null; refundIds: readonly number[]; repaymentId: number | null; source: FundingSource | null },
    features: Features,
    userId: number | null,
): void {
    const now = nowIso();
    const id = Number(
        db
            .prepare(
                `INSERT INTO funding_decisions (account_id, source, made_by, features, confidence, model_version, user_id, created_at, changed_at)
                 VALUES (?, ?, 'user', ?, 1000, ?, ?, ?, ?)`,
            )
            .run(accountId, c.source, JSON.stringify(features), FUNDING_MODEL_VERSION, userId, now, now).lastInsertRowid,
    );
    writeCase(db, id, c);
}

/** The features `d` saw, for the user's decision that takes its place; only the parts it keeps. */
function keptFeatures(d: FundingDecision | undefined, keep: { source: boolean; repayment: boolean; refunds: readonly number[] }): Features {
    const f = d ? parse<Features>(d.features, {}) : {};
    const out: Features = {};
    if (keep.source && f.source) out.source = f.source;
    if (keep.repayment && f.repayment) out.repayment = f.repayment;
    for (const id of keep.refunds) if (f.refunds?.[String(id)]) (out.refunds ??= {})[String(id)] = f.refunds[String(id)]!;
    return out;
}

/** Why the origin of a single payment cannot be set; "paid" only refuses a payment of several. */
type SourceBlocker = Exclude<FundingSkipReason, "paid">;

/** Why the origin of booking `p` cannot be set; null if it can. */
function sourceBlocker(db: Db, p: Booking): SourceBlocker | null {
    if (p.amount >= 0 || p.transfer !== null || p.refund) return "not_payment";
    if (p.status === "pending") return "pending";
    // Linked to something else than a booking of the matcher: the link says where the money went
    if (p.counter && p.counter.origin !== "matcher") return "has_counter";
    if (!getAccount(db, p.accountId).fundingActive) return "inactive";
    return null;
}

const SOURCE_REFUSALS: Record<SourceBlocker, () => Error> = {
    not_found: () => notFound("Umsatz"),
    not_payment: () => badRequest("Die Herkunft lässt sich nur bei einer Zahlung festlegen.", "not_payment"),
    pending: () => badRequest("Bei einer vorgemerkten Zahlung lässt sich die Herkunft erst festlegen, wenn sie gebucht ist.", "pending"),
    has_counter: () => badRequest("Diese Zahlung ist mit einem anderen Umsatz verknüpft. Trenne die Verknüpfung zuerst.", "has_counter"),
    inactive: () => badRequest("In diesem Konto arbeitet der Zuordner nicht, die Herkunft lässt sich hier nicht festlegen.", "inactive"),
};

/**
 * Writes the user's decision that the money of payment `p` came from `source`; the run is the caller's.
 * Without a counter booking, also with "debit" ("Keine bestimmte"), the user says the counter booking
 * that paid it did not: it lets go, for good.
 */
function decideSource(db: Db, p: Booking, source: FundingSource, userId: number | null): void {
    if (p.paidById !== null) unlinkPaid(db, p.paidById, true);
    const d = activeDecision(db, p.accountId, "payment", p.id);
    const refundIds = d?.refundIds ?? [];
    const repaymentId = source === "credit" ? (d?.repaymentId ?? null) : null;
    // Not paid later: its repayment was none of its own either
    takeOut(db, d, [...(d && d.source !== source ? [SOURCE] : []), ...(d?.repaymentId && repaymentId === null ? [repaymentOf(d.repaymentId)] : [])]);
    insertUserDecision(db, p.accountId, { paymentId: p.id, refundIds, repaymentId, source }, keptFeatures(d, { source: true, repayment: repaymentId !== null, refunds: refundIds }), userId);
}

/**
 * "Herkunft ändern", "Herkunft festlegen": the money of payment `paymentId` came from `source`. With
 * `counterId` (only for a debit) the user picked the counter booking of the debit
 * (plans/herkunft-guthaben-und-abbuchung.md): it pays the payment, whole or in part, the rest came
 * from the balance. That is a proof, not a correction: the decision of the payment ends, and the
 * matcher finds the origin from it as from a counter booking a rule gave the payment.
 */
export function setFundingSource(db: Db, paymentId: number, source: FundingSource, userId: number | null, counterId?: number): FundingRunSummary | null {
    const p = requireDelivered(db, paymentId);
    const blocker = sourceBlocker(db, p);
    if (blocker) throw SOURCE_REFUSALS[blocker]();
    if (counterId !== undefined) {
        if (source !== "debit") throw badRequest("Eine Gegenbuchung lässt sich nur mit der Herkunft „Abbuchung“ wählen.", "counter_needs_debit");
        if (!debitIds(db, p).includes(counterId)) throw badRequest("Diese Gegenbuchung passt nicht zu der Zahlung.", "counter_mismatch");
    }
    return db.transaction(() => {
        if (counterId === undefined) decideSource(db, p, source, userId);
        else {
            if (p.paidById !== counterId) {
                if (p.paidById !== null) unlinkPaid(db, p.paidById, false);
                linkPaid(db, counterId, p.id);
            }
            const d = activeDecision(db, p.accountId, "payment", p.id);
            if (d) setDecisionState(db, d.id, "replaced");
        }
        return runAccountFunding(db, p.accountId);
    })();
}

/**
 * The counter bookings of debits that may have paid payment `p`: made in its account for a booking of
 * another account, live, money in, at most the payment's amount, paying no other payment, the debit
 * from a day before the payment to the waiting time after it; the nearest first.
 */
function debitIds(db: Db, p: Booking): number[] {
    const s = fundingSettings(db, p.accountId);
    return (
        db
            .prepare(
                `SELECT t.id FROM transactions_full t
                 JOIN transaction_links cl ON cl.kind = 'counter' AND cl.created = 1 AND cl.from_id = t.id
                 JOIN transactions_full o ON o.id = cl.to_id
                 WHERE t.account_id = ? AND o.account_id <> t.account_id AND t.deleted_at IS NULL AND o.deleted_at IS NULL
                     AND t.amount > 0 AND t.amount <= ? AND (${paidOf("t")} IS NULL OR ${paidOf("t")} = ?)
                     AND o.record_date BETWEEN date(?, '-1 day') AND date(?, ?)
                 ORDER BY ABS(julianday(o.record_date) - julianday(?)), t.amount DESC, t.id`,
            )
            .all(p.accountId, -p.amount, p.id, p.recordDate, p.recordDate, `+${s.waitDays} days`, p.recordDate) as { id: number }[]
    ).map((r) => r.id);
}

/** "Welche Abbuchung?": the counter bookings of debits that may have paid payment `txId`. */
export function fundingDebits(db: Db, txId: number): Transaction[] {
    const p = requireDelivered(db, txId);
    if (sourceBlocker(db, p)) return [];
    return getTransactions(db, debitIds(db, p));
}

/**
 * "Herkunft …" for a selection: sets `source` for each payment of `ids` that can have one, then runs
 * each account once. Payments a counter booking pays are skipped: their proof stays.
 */
export function setFundingSources(db: Db, ids: readonly number[], source: FundingSource, userId: number | null): FundingSourcesResponse {
    const unique = [...new Set(ids)];
    const found = new Map(readBookingsById(db, unique).map((b) => [b.id, b]));
    const skipped: FundingSourcesResponse["skipped"] = [];
    const accounts = new Set<number>();
    return db.transaction(() => {
        for (const id of unique) {
            const p = found.get(id);
            // A payment a counter booking proves keeps it: that is a fact, not to be overwritten in passing
            const blocker = !p || p.deletedAt !== null || madeInMbm(p.source) ? "not_found" : (sourceBlocker(db, p) ?? (p.paidById !== null ? "paid" : null));
            if (blocker) {
                skipped.push({ id, reason: blocker });
                continue;
            }
            decideSource(db, p!, source, userId);
            accounts.add(p!.accountId);
        }
        for (const accountId of accounts) runAccountFunding(db, accountId);
        return { set: unique.length - skipped.length, skipped };
    })();
}

/**
 * "Anderer Kauf" or "Kein Kauf": from a repayment, `otherId` is its purchase (null: none); from a
 * purchase, `otherId` is its repayment (null: it was not paid later).
 */
export function setFundingRepayment(db: Db, txId: number, otherId: number | null, userId: number | null): FundingRunSummary | null {
    const tx = requireDelivered(db, txId);
    const fromRepayment = tx.transfer === "repayment";
    if (!fromRepayment && (tx.amount >= 0 || tx.transfer !== null)) throw badRequest("Eine Rückzahlung lässt sich nur einem Kauf zuordnen.", "not_payment");
    const other = otherId === null ? null : requireDelivered(db, otherId);
    if (other && (other.accountId !== tx.accountId || (fromRepayment ? other.amount >= 0 || other.transfer !== null : other.transfer !== "repayment"))) throw badRequest("Diese Buchungen passen nicht zusammen.", "mismatch");
    const repaymentId = fromRepayment ? tx.id : (other?.id ?? null);
    const paymentId = fromRepayment ? (other?.id ?? null) : tx.id;
    return db.transaction(() => {
        const dR = repaymentId === null ? undefined : activeDecision(db, tx.accountId, "repayment", repaymentId);
        const dK = paymentId === null ? undefined : activeDecision(db, tx.accountId, "payment", paymentId);
        if (repaymentId !== null && paymentId !== null) {
            if (dR && dR.paymentId !== paymentId) takeOut(db, dR, [repaymentOf(repaymentId)]);
            if (dK && dK.id !== dR?.id) takeOut(db, dK, dK.repaymentId !== null && dK.repaymentId !== repaymentId ? [repaymentOf(dK.repaymentId)] : []);
            // The user confirms the matcher's pairing: theirs from now on
            if (dK && dK.id === dR?.id) takeOut(db, dK, []);
            const refundIds = dK?.refundIds ?? [];
            insertUserDecision(db, tx.accountId, { paymentId, refundIds, repaymentId, source: "credit" }, keptFeatures(dK, { source: false, repayment: dK?.repaymentId === repaymentId, refunds: refundIds }), userId);
        } else if (repaymentId !== null) {
            // A repayment without a purchase: fixed, it books nothing
            takeOut(db, dR, [repaymentOf(repaymentId)]);
            insertUserDecision(db, tx.accountId, { paymentId: null, refundIds: [], repaymentId, source: null }, {}, userId);
        } else if (dK?.repaymentId) {
            // A purchase that was not paid later: its repayment was none of its own
            takeOut(db, dK, [repaymentOf(dK.repaymentId)]);
        }
        return runAccountFunding(db, tx.accountId);
    })();
}

/** "Andere Zahlung" or "Keine": refund `refundId` belongs to payment `paymentId` (null: to none). */
export function setFundingRefund(db: Db, refundId: number, paymentId: number | null, userId: number | null): FundingRunSummary | null {
    const e = requireDelivered(db, refundId);
    if (!e.refund) throw badRequest("Nur eine Erstattung lässt sich einer Zahlung zuordnen.", "not_refund");
    const p = paymentId === null ? null : requireDelivered(db, paymentId);
    if (p && (p.accountId !== e.accountId || p.amount >= 0 || p.transfer !== null || -p.amount < e.amount)) throw badRequest("Diese Buchungen passen nicht zusammen.", "mismatch");
    return db.transaction(() => {
        const dE = activeDecision(db, e.accountId, "refund", refundId);
        if (paymentId === null) {
            takeOut(db, dE, [{ part: "refund", transactionId: refundId }]);
            insertUserDecision(db, e.accountId, { paymentId: null, refundIds: [refundId], repaymentId: null, source: "settled" }, {}, userId);
        } else {
            const dK = activeDecision(db, e.accountId, "payment", paymentId);
            if (dE && dE.paymentId !== paymentId) takeOut(db, dE, [{ part: "refund", transactionId: refundId }]);
            if (dK) takeOut(db, dK, []);
            const refundIds = [...new Set([...(dK?.refundIds ?? []), refundId])];
            insertUserDecision(
                db,
                e.accountId,
                { paymentId, refundIds, repaymentId: dK?.repaymentId ?? null, source: dK?.source ?? "settled" },
                keptFeatures(dK, { source: true, repayment: true, refunds: refundIds }),
                userId,
            );
        }
        return runAccountFunding(db, e.accountId);
    })();
}

/** "Falsch zugeordnet": the matcher looks again, without the origin and the repayment of decision `id`; returns its account. */
export function retryFunding(db: Db, id: number): number {
    const d = readDecisions(db, "d.id = ? AND d.state = 'active'", id)[0];
    if (!d) throw notFound("Entscheidung");
    db.transaction(() => {
        setDecisionState(db, id, "rejected", [SOURCE, ...(d.repaymentId !== null ? [repaymentOf(d.repaymentId)] : [])]);
        runAccountFunding(db, d.accountId);
    })();
    return d.accountId;
}

/**
 * Bookings to pick from in a correction, the likeliest first: for a refund its payments, for a
 * repayment its purchases, for a purchase its repayments; within the days of the settings.
 */
export function fundingCandidates(db: Db, txId: number): Transaction[] {
    const tx = requireDelivered(db, txId);
    const s = fundingSettings(db, tx.accountId);
    const day = tx.recordDate;
    const payment = "t.amount < 0 AND t.transfer = '' AND t.refund = 0";
    const [where, args] =
        tx.refund
            ? [`${payment} AND -t.amount >= ? AND ${recordDay("t")} BETWEEN date(?, ?) AND ?`, [tx.amount, day, `-${s.refundDays} days`, day]]
            : tx.transfer === "repayment"
              ? [`${payment} AND ${recordDay("t")} BETWEEN date(?, ?) AND ?`, [day, `-${s.repaymentDays} days`, day]]
              : tx.amount < 0 && tx.transfer === null
                ? [`t.transfer = 'repayment' AND ${recordDay("t")} BETWEEN ? AND date(?, ?)`, [day, day, `+${s.repaymentDays} days`]]
                : [null, []];
    if (where === null) throw badRequest("Zu diesem Umsatz gibt es nichts zuzuordnen.", "not_fundable");
    const ids = db
        .prepare(
            `SELECT t.id FROM transactions_full t
             WHERE t.account_id = ? AND t.id <> ? AND t.deleted_at IS NULL AND t.status = 'booked' AND t.source IN ('bank', 'import') AND ${notEntry("t")} AND ${where}
             ORDER BY ABS(ABS(t.amount) - ?), ${recordDay("t")} DESC, t.id DESC LIMIT 50`,
        )
        .all(tx.accountId, tx.id, ...args, Math.abs(tx.amount)) as { id: number }[];
    return getTransactions(
        db,
        ids.map((r) => r.id),
    );
}
