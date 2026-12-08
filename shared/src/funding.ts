// The origin of payments (plans/herkunft-zuordner.md): where the money of a payment came from, and
// with it which bookings MBM adds to the account. A bank that does not report the credit of "pay
// later", nor where refunds go, leaves the balance history wrong; the matcher works it out from
// features, each worth points for or against a hypothesis, and learns from the user's corrections.
//
// Three stages, all pure:
// 1. Refunds (marked by the bank) to the payment they give money back for.
// 2. Repayments of a credit to the purchase they pay: amount after refunds, days, no debit nearby.
// 3. The origin of each payment that has a mark, a refund or a repayment: credit, balance, debit,
//    "external" (a source MBM does not fetch, plans/herkunft-andere-quelle.md) or "settled"
//    (refunded, origin open). Without any evidence the result is what the account had before the
//    matcher (migration 0033): each marked booking settled.
//
// Points are naive Bayes: the logarithm of how much likelier a value is under one hypothesis than
// under another. The start knowledge is a set of distributions; the user's decisions add counts to
// them (`learnWeights`). Nothing here knows a bank: the marks come from the connector.

import type { ReconcileSection } from "./reconcile.js";
import { foldText, parseTxQuery, txQueryHas, type TxQueryResult } from "./txquery.js";

/**
 * 2: R knows "pending", M5 comes from the reconciliation with the balance (plans/herkunft-schritt-4b-5-6.md, C).
 * 3: the origin "external" (plans/herkunft-andere-quelle.md); M6 has a value more.
 */
export const FUNDING_MODEL_VERSION = 3;

/** Where the money of a payment came from: one list for the matcher, the API and the search. */
export const FUNDING_SOURCES = ["credit", "balance", "debit", "external", "settled"] as const;
export type FundingSource = (typeof FUNDING_SOURCES)[number];

export type FundingLevel = "sure" | "likely" | "possible" | "low";

/** A booking of the account as the matcher needs it. */
export interface FundingBooking {
    id: number;
    /** The bank's day, YYYY-MM-DD. */
    date: string;
    /** The bank's amount in cents, signed. */
    amount: number;
    counterparty: string;
    /** Texts to look for the counterparty of a payment in (a counter booking carries the debit's text). */
    text: string;
    /**
     * - payment: money out to someone, from the bank (fetched or imported), no mark of a transfer
     * - refund: money back, marked as a refund by the bank
     * - repayment: the repayment of a credit, marked by the bank
     * - debitCounter: the counter booking of a debit in another account (current account, card),
     *   made by a rule or by hand
     * - other: anything else the bank reported (income, payout, unmarked credit …)
     * Bookings MBM made in the same account (settlements) are left out by the caller.
     */
    role: "payment" | "refund" | "repayment" | "debitCounter" | "other";
    /** The bank reported the payment as rejected or cancelled. */
    declined: boolean;
    /** The bank reports a status (fetched); false for a booking from a file. */
    statusKnown: boolean;
    /**
     * The user decided by hand what is booked for it: a settlement by hand, a link of their own, or
     * they deleted what the matcher booked for it. The matcher books nothing for it.
     */
    settledByHand: boolean;
    /**
     * Evidence of a debit (plans/herkunft-schritt-4b-5-6.md, B): at a payment, the counter booking
     * that paid it; at a debitCounter, the payment it paid. null or missing: none. The counter booking
     * may be smaller than the payment: then the rest came from the balance
     * (plans/herkunft-guthaben-und-abbuchung.md).
     */
    paid?: number | null;
}

/**
 * A section of the reconciliation with the bank's balance (reconcile.ts), worked out without the
 * matcher's own bookings: what the balance says about the payments in it (M5).
 */
export type FundingSection = Pick<ReconcileSection, "from" | "to" | "rest" | "status">;

export interface FundingSettings {
    /** Days from a purchase to its repayment. */
    repaymentDays: number;
    /** Days from a payment to a refund. */
    refundDays: number;
    /** Cents a repayment may differ from purchase minus refunds. */
    toleranceCents: number;
    /** Days a debit of the current account or card may come after the payment. */
    waitDays: number;
    levels: { sure: number; likely: number; possible: number };
    /** From this level on the matcher decides; below, a case stays open (and books as before). */
    assignLevel: "sure" | "likely";
    /** Days before a decision the user left as it was counts as an example (with a small weight). */
    quietDays: number;
    /**
     * A gap in the balance over a payment's amount may close as "pay later" without a repayment
     * (C3); false: such a case stays open with the proposal, nothing is booked.
     */
    creditFromGap: boolean;
}

export const DEFAULT_FUNDING_SETTINGS: FundingSettings = {
    repaymentDays: 60,
    refundDays: 365,
    toleranceCents: 0,
    waitDays: 10,
    levels: { sure: 0.95, likely: 0.7, possible: 0.3 },
    assignLevel: "likely",
    quietDays: 30,
    creditFromGap: false,
};

/**
 * The search for payments that never run on credit (setting of the matcher): a search as in the list
 * of bookings, without the terms of the matcher itself (they would go round in circles).
 */
export function parseNeverCredit(input: string, today?: string): TxQueryResult {
    const parsed = parseTxQuery(input, { today });
    if (parsed.ok && txQueryHas(parsed.query, ["origin", "fundingOpen"])) return { ok: false, error: "herkunft: und ist:herkunft-offen gehen hier nicht, sie hängen vom Zuordner selbst ab", at: 0 };
    return parsed;
}

// ---------- Features and start knowledge ----------

/** What a decision is about: a pairing (yes/no) or the origin (one of the sources). */
export type FundingTask = "refundPair" | "repaymentPair" | "source";

type Dist = Record<string, number>;

export interface FeatureSpec {
    key: string;
    task: FundingTask;
    values: readonly string[];
    /** Start knowledge: the distribution of the values under each label. */
    start: Record<string, Dist>;
}

const LAG_BUCKETS = ["0-7", "8-30", "31-90", "91-365"] as const;
const REPAYMENT_LAGS = Array.from({ length: 61 }, (_, i) => String(i));

/** A bell around 30 days (seen: 29 and 30), with flat edges up to 60. */
function repaymentLagStart(): { yes: Dist; no: Dist } {
    const raw = REPAYMENT_LAGS.map((d) => Math.exp(-((Number(d) - 30) ** 2) / (2 * 3 ** 2)) + 0.002);
    const sum = raw.reduce((s, x) => s + x, 0);
    const yes: Dist = {};
    const no: Dist = {};
    REPAYMENT_LAGS.forEach((d, i) => {
        yes[d] = raw[i]! / sum;
        no[d] = 1 / REPAYMENT_LAGS.length;
    });
    return { yes, no };
}

const perSource = (values: readonly string[], rows: Record<FundingSource, number[]>): Record<string, Dist> =>
    Object.fromEntries(FUNDING_SOURCES.map((s) => [s, Object.fromEntries(values.map((v, i) => [v, rows[s][i]!]))]));

/**
 * The features. Start knowledge is chosen so that without evidence (no repayment, no debit nearby,
 * no balance, nothing forwarded) every marked case lands on "settled", as migration 0033 books it.
 * "external" only takes part where a fact speaks for it (`externalAllowed`).
 */
export const FUNDING_FEATURES: readonly FeatureSpec[] = [
    // --- refund to payment ---
    {
        key: "P1",
        task: "refundPair",
        values: ["same", "similar"],
        start: {
            yes: { same: 0.85, similar: 0.15 },
            no: { same: 0.6, similar: 0.4 },
        },
    },
    {
        key: "P2",
        task: "refundPair",
        values: ["full", "part"],
        start: { yes: { full: 0.7, part: 0.3 }, no: { full: 0.2, part: 0.8 } },
    },
    {
        key: "P3",
        task: "refundPair",
        values: LAG_BUCKETS,
        start: {
            yes: { "0-7": 0.3, "8-30": 0.4, "31-90": 0.25, "91-365": 0.05 },
            no: { "0-7": 0.1, "8-30": 0.2, "31-90": 0.3, "91-365": 0.4 },
        },
    },
    {
        key: "P4",
        task: "refundPair",
        values: ["declined", "booked", "unknown"],
        start: {
            yes: { declined: 0.8, booked: 0.05, unknown: 0.15 },
            no: { declined: 0.2, booked: 0.6, unknown: 0.2 },
        },
    },
    // --- repayment to purchase ---
    {
        key: "M1",
        task: "repaymentPair",
        values: ["0", "le1", "tol"],
        start: {
            yes: { "0": 0.97, le1: 0.02, tol: 0.01 },
            no: { "0": 0.5, le1: 0.25, tol: 0.25 },
        },
    },
    {
        key: "M2",
        task: "repaymentPair",
        values: REPAYMENT_LAGS,
        start: repaymentLagStart(),
    },
    {
        key: "M3",
        task: "repaymentPair",
        values: ["shop", "amount", "none", "pending"],
        start: {
            yes: { shop: 0.01, amount: 0.04, none: 0.9, pending: 0.05 },
            no: { shop: 0.25, amount: 0.25, none: 0.4, pending: 0.1 },
        },
    },
    // --- origin ---
    {
        key: "R",
        task: "source",
        // pending: younger than the window of the repayment, which may still come; says nothing
        values: ["yes", "no", "pending"],
        start: perSource(["yes", "no", "pending"], {
            credit: [0.69, 0.01, 0.3],
            balance: [0.001, 0.699, 0.3],
            debit: [0.001, 0.699, 0.3],
            external: [0.001, 0.699, 0.3],
            settled: [0.001, 0.699, 0.3],
        }),
    },
    {
        key: "M3",
        task: "source",
        values: ["shop", "amount", "none", "pending"],
        start: perSource(["shop", "amount", "none", "pending"], {
            credit: [0.01, 0.04, 0.9, 0.05],
            balance: [0.02, 0.08, 0.8, 0.1],
            debit: [0.6, 0.3, 0.05, 0.05],
            external: [0.01, 0.04, 0.9, 0.05],
            settled: [0.02, 0.08, 0.8, 0.1],
        }),
    },
    {
        key: "M4",
        task: "source",
        values: ["none", "partial", "full"],
        start: perSource(["none", "partial", "full"], {
            credit: [0.75, 0.2, 0.05],
            balance: [0.5, 0.1, 0.4],
            debit: [0.5, 0.1, 0.4],
            external: [0.6, 0.15, 0.25],
            settled: [0.2, 0.25, 0.55],
        }),
    },
    {
        key: "M5",
        // drop: the balance explains the payment (nothing left over in its section); nodrop: the
        // section lacks exactly its amount, and no other choice of payments fits
        task: "source",
        values: ["drop", "nodrop"],
        start: perSource(["drop", "nodrop"], {
            credit: [0.02, 0.98],
            balance: [0.95, 0.05],
            debit: [0.9, 0.1],
            external: [0.02, 0.98],
            settled: [0.01, 0.99],
        }),
    },
    {
        key: "M6",
        task: "source",
        values: FUNDING_SOURCES,
        // The source chosen before is about twice as likely as each other one
        start: perSource(FUNDING_SOURCES, {
            credit: [0.34, 0.165, 0.165, 0.165, 0.165],
            balance: [0.165, 0.34, 0.165, 0.165, 0.165],
            debit: [0.165, 0.165, 0.34, 0.165, 0.165],
            external: [0.165, 0.165, 0.165, 0.34, 0.165],
            settled: [0.165, 0.165, 0.165, 0.165, 0.34],
        }),
    },
    {
        key: "M7",
        task: "source",
        values: ["declined", "booked", "unknown"],
        start: perSource(["declined", "booked", "unknown"], {
            credit: [0.25, 0.7, 0.05],
            balance: [0.3, 0.6, 0.1],
            debit: [0.3, 0.6, 0.1],
            external: [0.2, 0.7, 0.1],
            settled: [0.9, 0.02, 0.08],
        }),
    },
    {
        key: "M8",
        task: "source",
        values: ["yes", "no"],
        start: perSource(["yes", "no"], {
            credit: [0.02, 0.98],
            balance: [0.02, 0.98],
            debit: [0.5, 0.5],
            external: [0.02, 0.98],
            settled: [0.02, 0.98],
        }),
    },
];

/** Start knowledge of the origin before any feature: how often each source is. */
export const SOURCE_PRIOR: Record<FundingSource, number> = {
    credit: 0.15,
    balance: 0.2,
    debit: 0.15,
    external: 0.05,
    settled: 0.45,
};

/** How many decisions the start knowledge counts as. */
export const START_STRENGTH = 10;

// ---------- Learning ----------

/** A decision as an example: the label under which `values` were seen, with a weight. */
export interface FundingExample {
    task: FundingTask;
    /** yes/no for a pairing, a source for the origin. */
    label: string;
    /** Feature key → value; features without data are left out. */
    values: Record<string, string>;
    /** 1 for a correction, less for a decision the user left as it was. */
    weight: number;
}

/** The learnt distributions: task → feature → label → value → probability, and the source prior. */
export interface FundingWeights {
    dist: Record<FundingTask, Record<string, Record<string, Dist>>>;
    prior: Record<FundingSource, number>;
    /** Weighted examples per task, for the view of what MBM learnt. */
    examples: Record<FundingTask, number>;
}

/**
 * Start knowledge plus examples: each distribution is the start counted as `START_STRENGTH`
 * decisions, with the weighted examples added (Dirichlet, so no value ever drops to zero).
 */
export function learnWeights(examples: readonly FundingExample[], strength = START_STRENGTH): FundingWeights {
    const dist = {
        refundPair: {},
        repaymentPair: {},
        source: {},
    } as FundingWeights["dist"];
    const count = { refundPair: 0, repaymentPair: 0, source: 0 };
    for (const e of examples) count[e.task] += e.weight;
    for (const f of FUNDING_FEATURES) {
        const labels = Object.keys(f.start);
        const out: Record<string, Dist> = {};
        for (const label of labels) {
            const seen = examples.filter((e) => e.task === f.task && e.label === label && e.values[f.key] !== undefined);
            const total = seen.reduce((s, e) => s + e.weight, 0);
            const d: Dist = {};
            for (const v of f.values) {
                const n = seen.filter((e) => e.values[f.key] === v).reduce((s, e) => s + e.weight, 0);
                d[v] = (strength * (f.start[label]![v] ?? 0) + n) / (strength + total);
            }
            out[label] = d;
        }
        dist[f.task][f.key] = out;
    }
    const sourceSeen = examples.filter((e) => e.task === "source");
    const sourceTotal = sourceSeen.reduce((s, e) => s + e.weight, 0);
    const prior = Object.fromEntries(
        FUNDING_SOURCES.map((s) => [s, (strength * SOURCE_PRIOR[s] + sourceSeen.filter((e) => e.label === s).reduce((n, e) => n + e.weight, 0)) / (strength + sourceTotal)]),
    ) as Record<FundingSource, number>;
    return { dist, prior, examples: count };
}

const FLOOR = 1e-6;
const ln = (p: number) => Math.log(Math.max(p, FLOOR));

/** Points of a value for a pairing: log(P(v | yes) / P(v | no)). */
function pairPoints(w: FundingWeights, task: "refundPair" | "repaymentPair", key: string, value: string): number {
    const d = w.dist[task][key];
    if (!d) return 0;
    return ln(d.yes?.[value] ?? 0) - ln(d.no?.[value] ?? 0);
}

/** Probabilities from scores (log-sum-exp). */
function softmax(scores: readonly number[]): number[] {
    const max = Math.max(...scores);
    const e = scores.map((s) => Math.exp(s - max));
    const sum = e.reduce((a, b) => a + b, 0);
    return e.map((x) => x / sum);
}

export function levelOf(p: number, s: FundingSettings): FundingLevel {
    return p >= s.levels.sure ? "sure" : p >= s.levels.likely ? "likely" : p >= s.levels.possible ? "possible" : "low";
}

const reaches = (p: number, s: FundingSettings) => p >= s.levels[s.assignLevel];

// ---------- Helpers ----------

const dayOf = (date: string): number => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

/** Legal forms written with dots or spaces ("S.à r.l.", "B.V."), removed before the words. */
const SPELT_FORMS = /\b(s a r l|s r l|s p a|s a|b v|n v|co kg)\b/g;
/** Words of a legal form or a region that say nothing about who it is. */
const NOISE = new Set(["gmbh", "ag", "kg", "ohg", "ug", "se", "co", "mbh", "eu", "de", "europe", "sarl", "sa", "ltd", "limited", "inc", "llc", "bv", "nv", "plc", "spa", "srl", "the", "und", "and"]);

/** The words of a name that tell who it is: folded, without legal forms. */
export function partyWords(name: string): string[] {
    return foldText(name)
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .replace(SPELT_FORMS, " ")
        .split(" ")
        .filter((w) => w.length > 0 && !NOISE.has(w));
}

/** same: the same words; similar: the first telling word is the same; other: neither. */
export function partySimilarity(a: string, b: string): "same" | "similar" | "other" {
    const x = partyWords(a);
    const y = partyWords(b);
    if (!x.length || !y.length) return "other";
    if (x.join(" ") === y.join(" ")) return "same";
    const first = (ws: string[]) => ws.find((w) => w.length >= 3) ?? ws[0]!;
    return first(x) === first(y) ? "similar" : "other";
}

/** The first telling word of the counterparty (≥ 3 letters) appears in the text. */
function namesParty(text: string, counterparty: string): boolean {
    const word = partyWords(counterparty).find((w) => w.length >= 3);
    return word !== undefined && partyWords(text).includes(word);
}

/** The fewest bookings (at most 3) whose amounts make up `target` within `tolerance`; null if none. */
function fitting(items: readonly FundingBooking[], target: number, tolerance: number): FundingBooking[] | null {
    for (let size = 1; size <= Math.min(3, items.length); size++) {
        const pick = (from: number, left: number, chosen: FundingBooking[]): FundingBooking[] | null => {
            if (left === 0) return Math.abs(target - chosen.reduce((sum, e) => sum + e.amount, 0)) <= tolerance ? chosen : null;
            for (let i = from; i < items.length; i++) {
                const found = pick(i + 1, left - 1, [...chosen, items[i]!]);
                if (found) return found;
            }
            return null;
        };
        const found = pick(0, size, []);
        if (found) return found;
    }
    return null;
}

/** Payments of a section beyond which a gap counts as not unique: the choices grow too many. */
const GAP_MAX_PAYMENTS = 40;

/** How many choices of at most 3 bookings make up `target` exactly, counting no further than `limit`. */
function choices(items: readonly FundingBooking[], target: number, limit: number): number {
    let found = 0;
    const pick = (from: number, left: number, sum: number) => {
        if (found >= limit) return;
        for (let i = from; i < items.length && found < limit; i++) {
            const next = sum - items[i]!.amount;
            if (next === target) found++;
            if (left > 1) pick(i + 1, left - 1, next);
        }
    };
    pick(0, 3, 0);
    return found;
}

function lagBucket(days: number): (typeof LAG_BUCKETS)[number] {
    return days <= 7 ? "0-7" : days <= 30 ? "8-30" : days <= 90 ? "31-90" : "91-365";
}

// ---------- Input and result ----------

export interface FundingInput {
    bookings: readonly FundingBooking[];
    /** The reconciliation with the bank's balance, without the matcher's own bookings; none: no M5. */
    sections?: readonly FundingSection[];
    /** Today, YYYY-MM-DD: a payment younger than the waiting time may still get its debit. */
    today: string;
    settings?: FundingSettings;
    weights?: FundingWeights;
    /** What the user decided before for a counterparty (feature M6): folded name → source. */
    partyHistory?: ReadonlyMap<string, FundingSource>;
    /** Cases decided already (by the user, or held by `reassess`): the matcher takes them as they are. */
    fixed?: readonly FundingFixed[];
    /** Hypotheses the user threw out: they are never chosen again. */
    exclude?: FundingExclusions;
    /** The matcher is off: no pairing, no origin; the fixed cases and the start knowledge (0033) only. */
    startOnly?: boolean;
    /**
     * Payments that never run on credit (the user's search in the settings): no repayment, no
     * origin "credit". Unlike `exclude` nothing is learnt from it; cases decided already stay.
     */
    neverCredit?: ReadonlySet<number>;
}

/** A case decided already: its bookings take part in no other pairing. */
export interface FundingFixed {
    /** The decision it comes from, given back on its case (`FundingCase.fixedId`). */
    id: number;
    paymentId: number | null;
    refundIds: readonly number[];
    repaymentId: number | null;
    /** null: no origin, only that a repayment has no purchase (or a refund no payment). */
    source: FundingSource | null;
}

export interface FundingExclusions {
    /** [refund, payment]: the refund does not belong to the payment. */
    refundPairs?: readonly (readonly [number, number])[];
    /** [repayment, purchase]: the repayment does not pay the purchase. */
    repaymentPairs?: readonly (readonly [number, number])[];
    /** [payment, source]: the money of the payment did not come from there. */
    sources?: readonly (readonly [number, FundingSource])[];
}

export interface FundingPoint {
    key: string;
    value: string;
    /** Points for the chosen hypothesis against the runner-up (or against "none" for a pairing). */
    points: number;
}

export interface FundingPairing {
    id: number;
    /** The payment it was paired with; null: none reached the level. */
    paymentId: number | null;
    probability: number;
    level: FundingLevel;
    points: FundingPoint[];
    /** The best candidate even where it did not reach the level, for the view of open cases. */
    best: { paymentId: number; probability: number } | null;
    candidates: number;
    /** Every candidate with its probability, best first (for `reassess`). */
    options: { paymentId: number; probability: number }[];
}

/** What MBM books for a case: the opposite amount of a booking, in the same account, on its day. */
export interface FundingEntry {
    forId: number;
    amount: number;
    kind: "credit" | "settle";
}

export interface FundingCase {
    /** null: a refund without a payment. */
    paymentId: number | null;
    refundIds: number[];
    repaymentId: number | null;
    source: FundingSource;
    probability: number;
    level: FundingLevel;
    /** The probability reached the level to decide; else the case is open. */
    assigned: boolean;
    /** No feature with data beyond the marks: the result is the start knowledge. */
    priorOnly: boolean;
    values: Record<string, string>;
    points: FundingPoint[];
    alternatives: { source: FundingSource; probability: number }[];
    /** What MBM books: by the source where assigned, as before the matcher (0033) where open. */
    entries: FundingEntry[];
    /** What migration 0033 booked for the same bookings. */
    before: FundingEntry[];
    /** The case was given as decided (`FundingInput.fixed`): the id of its decision. */
    fixedId?: number;
    /** The payment never runs on credit (`FundingInput.neverCredit`). */
    neverCredit?: boolean;
    /** A counter booking paid the payment: the origin "debit" is proven, nothing is weighed. */
    paidBy?: number;
    /** The counter booking paid only this part (cents, positive); the rest came from the balance. */
    paidAmount?: number;
}

export interface FundingResult {
    cases: FundingCase[];
    refunds: FundingPairing[];
    repayments: FundingPairing[];
}

// ---------- Stage 1: refunds ----------

interface Candidate {
    anchor: number;
    paymentId: number;
    score: number;
    values: Record<string, string>;
    probability: number;
    /** Refunds stage 1 left open that the repayment takes along: with them the rest fits. */
    extra?: number[];
}

/** Softmax per anchor over its candidates and "none" (score 0), then greedy by probability. */
function assign(cands: Candidate[], take: (c: Candidate) => boolean): Map<number, Candidate> {
    const byAnchor = new Map<number, Candidate[]>();
    for (const c of cands) byAnchor.set(c.anchor, [...(byAnchor.get(c.anchor) ?? []), c]);
    for (const list of byAnchor.values()) {
        const p = softmax([...list.map((c) => c.score), 0]);
        list.forEach((c, i) => (c.probability = p[i]!));
    }
    const chosen = new Map<number, Candidate>();
    for (const c of [...cands].sort((a, b) => b.probability - a.probability || a.anchor - b.anchor || a.paymentId - b.paymentId)) {
        if (chosen.has(c.anchor)) continue;
        if (take(c)) chosen.set(c.anchor, c);
    }
    return chosen;
}

function pairingOf(anchor: number, list: Candidate[], chosen: Candidate | undefined, task: "refundPair" | "repaymentPair", w: FundingWeights, s: FundingSettings): FundingPairing {
    const best = [...list].sort((a, b) => b.probability - a.probability)[0];
    const ok = chosen !== undefined && reaches(chosen.probability, s);
    const shown = ok ? chosen : best;
    return {
        id: anchor,
        paymentId: ok ? chosen.paymentId : null,
        probability: ok ? chosen.probability : 0,
        level: ok ? levelOf(chosen.probability, s) : "low",
        points: shown
            ? Object.entries(shown.values).map(([key, value]) => ({
                  key,
                  value,
                  points: pairPoints(w, task, key, value),
              }))
            : [],
        best: best ? { paymentId: best.paymentId, probability: best.probability } : null,
        candidates: list.length,
        options: [...list].sort((a, b) => b.probability - a.probability || a.paymentId - b.paymentId).map((c) => ({ paymentId: c.paymentId, probability: c.probability })),
    };
}

// ---------- The run ----------

/** Works out the cases of one account: pairings, origins and what to book. */
export function runFunding(input: FundingInput): FundingResult {
    const s = input.settings ?? DEFAULT_FUNDING_SETTINGS;
    const w = input.weights ?? learnWeights([]);
    const today = dayOf(input.today);
    const byId = new Map(input.bookings.map((b) => [b.id, b]));
    // Cases decided already, with the bookings that are still there; their bookings pair with nothing else
    const fixed = (input.fixed ?? [])
        .map((f) => ({ ...f, paymentId: f.paymentId !== null && byId.has(f.paymentId) ? f.paymentId : null, refundIds: f.refundIds.filter((id) => byId.has(id)), repaymentId: f.repaymentId !== null && byId.has(f.repaymentId) ? f.repaymentId : null }))
        .filter((f) => f.paymentId !== null || f.refundIds.length > 0 || f.repaymentId !== null);
    const taken = new Set(fixed.flatMap((f) => [...(f.paymentId !== null ? [f.paymentId] : []), ...f.refundIds, ...(f.repaymentId !== null ? [f.repaymentId] : [])]));
    const pairKey = (a: number, b: number) => `${a}|${b}`;
    const noRefund = new Set((input.exclude?.refundPairs ?? []).map(([e, p]) => pairKey(e, p)));
    const noRepayment = new Set((input.exclude?.repaymentPairs ?? []).map(([r, p]) => pairKey(r, p)));
    const payments = input.bookings.filter((b) => b.role === "payment" && b.amount < 0);
    // A payment a debit paid never runs on credit
    const paidIds = payments.filter((p) => p.paid != null).map((p) => p.id);
    const noSource = new Set([...(input.exclude?.sources ?? []).map(([p, src]) => `${p}|${src}`), ...[...(input.neverCredit ?? []), ...paidIds].map((p) => `${p}|credit`)]);
    const freePayments = input.startOnly ? [] : payments.filter((p) => !taken.has(p.id));
    // A refund or repayment the bank reported as rejected did not happen: it keeps its settlement (below)
    const refunds = input.bookings.filter((b) => b.role === "refund" && b.amount > 0 && !b.declined && !taken.has(b.id));
    const repayments = input.bookings.filter((b) => b.role === "repayment" && b.amount < 0 && !b.declined && !taken.has(b.id));
    const counters = input.bookings.filter((b) => b.role === "debitCounter");

    // ---------- 1. Refunds to payments ----------
    const refundCands: Candidate[] = [];
    for (const e of refunds) {
        for (const p of freePayments) {
            const lag = dayOf(e.date) - dayOf(p.date);
            if (lag < 0 || lag > s.refundDays || e.amount > -p.amount || noRefund.has(pairKey(e.id, p.id))) continue;
            const party = partySimilarity(e.counterparty, p.counterparty);
            if (party === "other") continue;
            const values = {
                P1: party,
                P2: e.amount === -p.amount ? "full" : "part",
                P3: lagBucket(lag),
                P4: p.declined ? "declined" : p.statusKnown ? "booked" : "unknown",
            };
            const score = Object.entries(values).reduce((sum, [k, v]) => sum + pairPoints(w, "refundPair", k, v), 0);
            refundCands.push({
                anchor: e.id,
                paymentId: p.id,
                score,
                values,
                probability: 0,
            });
        }
    }
    const left = new Map(payments.map((p) => [p.id, -p.amount]));
    const refundChosen = assign(refundCands, (c) => {
        const room = left.get(c.paymentId) ?? 0;
        const amount = byId.get(c.anchor)!.amount;
        if (!reaches(c.probability, s) || amount > room) return false;
        left.set(c.paymentId, room - amount);
        return true;
    });
    const refundPairings = refunds.map((e) =>
        pairingOf(
            e.id,
            refundCands.filter((c) => c.anchor === e.id),
            refundChosen.get(e.id),
            "refundPair",
            w,
            s,
        ),
    );
    const refundsOf = new Map<number, FundingBooking[]>();
    for (const r of refundPairings) if (r.paymentId !== null) refundsOf.set(r.paymentId, [...(refundsOf.get(r.paymentId) ?? []), byId.get(r.id)!]);

    // ---------- Debit nearby (M3) ----------
    const debitNear = (p: FundingBooking): "shop" | "amount" | "none" | "pending" => {
        // A counter booking that paid another payment is no hint for this one
        const near = counters.filter((c) => c.amount === -p.amount && (c.paid == null || c.paid === p.id) && dayOf(c.date) - dayOf(p.date) >= -1 && dayOf(c.date) - dayOf(p.date) <= s.waitDays);
        if (near.some((c) => namesParty(c.text, p.counterparty))) return "shop";
        if (near.length) return "amount";
        return today - dayOf(p.date) > s.waitDays ? "none" : "pending";
    };

    // ---------- 2. Repayments to purchases ----------
    const repaymentCands: Candidate[] = [];
    // Refunds stage 1 left open, by the payments they could belong to
    const openRefunds = new Map<number, FundingBooking[]>();
    for (const c of refundCands) if (!refundChosen.has(c.anchor)) openRefunds.set(c.paymentId, [...(openRefunds.get(c.paymentId) ?? []), byId.get(c.anchor)!]);
    for (const r of repayments) {
        for (const p of freePayments) {
            const lag = dayOf(r.date) - dayOf(p.date);
            if (lag < 0 || lag > s.repaymentDays || noRepayment.has(pairKey(r.id, p.id)) || noSource.has(`${p.id}|credit`)) continue;
            const refunded = (refundsOf.get(p.id) ?? []).filter((e) => dayOf(e.date) <= dayOf(r.date)).reduce((sum, e) => sum + e.amount, 0);
            const left = -p.amount - refunded + r.amount;
            // The repayment decides what stage 1 could not: the fewest open refunds with which the rest fits
            const open = (openRefunds.get(p.id) ?? []).filter((e) => dayOf(e.date) <= dayOf(r.date));
            const extra = Math.abs(left) <= s.toleranceCents ? [] : fitting(open, left, s.toleranceCents);
            if (extra === null) continue;
            const rest = Math.abs(left - extra.reduce((sum, e) => sum + e.amount, 0));
            const values = {
                M1: rest === 0 ? "0" : rest <= 100 ? "le1" : "tol",
                M2: String(lag),
                M3: debitNear(p),
            };
            const score = Object.entries(values).reduce((sum, [k, v]) => sum + pairPoints(w, "repaymentPair", k, v), 0);
            repaymentCands.push({ anchor: r.id, paymentId: p.id, score, values, probability: 0, ...(extra.length ? { extra: extra.map((e) => e.id) } : {}) });
        }
    }
    const purchased = new Set<number>();
    const takenAlong = new Set<number>();
    const repaymentChosen = assign(repaymentCands, (c) => {
        if (!reaches(c.probability, s) || purchased.has(c.paymentId) || (c.extra ?? []).some((id) => takenAlong.has(id))) return false;
        purchased.add(c.paymentId);
        for (const id of c.extra ?? []) takenAlong.add(id);
        return true;
    });
    // The refunds a repayment took along now belong to its purchase
    for (const c of repaymentChosen.values()) {
        for (const id of c.extra ?? []) {
            refundsOf.set(c.paymentId, [...(refundsOf.get(c.paymentId) ?? []), byId.get(id)!]);
            const pairing = refundPairings.find((x) => x.id === id)!;
            pairing.paymentId = c.paymentId;
            pairing.probability = c.probability;
            pairing.level = levelOf(c.probability, s);
        }
    }
    const repaymentPairings = repayments.map((r) =>
        pairingOf(
            r.id,
            repaymentCands.filter((c) => c.anchor === r.id),
            repaymentChosen.get(r.id),
            "repaymentPair",
            w,
            s,
        ),
    );
    const repaymentOf = new Map<number, FundingPairing>();
    for (const r of repaymentPairings) if (r.paymentId !== null) repaymentOf.set(r.paymentId, r);

    // ---------- Balance (M5) ----------
    const sections = [...(input.sections ?? [])].sort((a, b) => a.from.localeCompare(b.from));
    const unpaid = payments.filter((p) => p.paid == null);
    const balanceOf = (p: FundingBooking): "drop" | "nodrop" | undefined => {
        const sec = sections.find((x) => x.from < p.date && p.date <= x.to);
        if (!sec || sec.status === "pending") return undefined;
        if (sec.rest === 0) return "drop";
        if (sec.rest !== -p.amount) return undefined;
        // Only where no other choice of at most 3 payments of the section makes up the gap
        const inSection = unpaid.filter((x) => sec.from < x.date && x.date <= sec.to);
        return inSection.length <= GAP_MAX_PAYMENTS && choices(inSection, sec.rest, 2) === 1 ? "nodrop" : undefined;
    };

    // ---------- 3. Origin ----------
    /** The features of the origin of payment `p` with its refunds and repayment. */
    const sourceValues = (p: FundingBooking, es: readonly FundingBooking[], rep: boolean): Record<string, string> => {
        const refunded = es.reduce((sum, e) => sum + e.amount, 0);
        const values: Record<string, string> = {
            R: rep ? "yes" : today - dayOf(p.date) <= s.repaymentDays ? "pending" : "no",
            M3: debitNear(p),
            M4: refunded === 0 ? "none" : refunded === -p.amount ? "full" : "partial",
            M7: p.declined ? "declined" : p.statusKnown ? "booked" : "unknown",
        };
        const m5 = balanceOf(p);
        if (m5) values.M5 = m5;
        const m6 = input.partyHistory?.get(partyWords(p.counterparty).join(" "));
        if (m6) values.M6 = m6;
        if (es.length) {
            const forwarded = es.some((e) => counters.some((c) => c.amount === -e.amount && dayOf(c.date) - dayOf(e.date) >= -1 && dayOf(c.date) - dayOf(e.date) <= s.waitDays + 4));
            values.M8 = forwarded ? "yes" : "no";
        }
        return values;
    };
    const cases: FundingCase[] = [];
    for (const p of freePayments) {
        const es = refundsOf.get(p.id) ?? [];
        const rep = repaymentOf.get(p.id);
        // A payment without a mark is a case only where the balance lacks its amount (C3)
        if (!p.declined && !es.length && !rep && (p.paid != null || balanceOf(p) !== "nodrop")) continue;
        if (p.paid != null) {
            // Proven: the debit paid it; nothing to weigh, nothing to book
            const values = sourceValues(p, es, false);
            delete values.M3;
            const counter = byId.get(p.paid);
            const part = counter && counter.amount < -p.amount ? counter.amount : undefined;
            cases.push({
                paymentId: p.id,
                refundIds: es.map((e) => e.id),
                repaymentId: null,
                source: "debit",
                probability: 1,
                level: "sure",
                assigned: true,
                priorOnly: false,
                values,
                points: [],
                alternatives: [],
                entries: [],
                before: startEntries(p, es),
                paidBy: p.paid,
                ...(part !== undefined ? { paidAmount: part } : {}),
            });
            continue;
        }
        const values = sourceValues(p, es, rep !== undefined);
        // Pay later needs its repayment, or a gap in the balance over the amount
        const allowed = FUNDING_SOURCES.filter(
            (src) =>
                !noSource.has(`${p.id}|${src}`) &&
                (src === "credit" ? rep !== undefined || values.M5 === "nodrop" : src === "settled" ? p.declined || es.length > 0 : src === "external" ? externalAllowed(values) : true),
        );
        const score = (src: FundingSource) => ln(w.prior[src]) + Object.entries(values).reduce((sum, [k, v]) => sum + ln(w.dist.source[k]?.[src]?.[v] ?? 0), 0);
        const scores = allowed.map(score);
        const probs = softmax(scores);
        const order = allowed.map((src, i) => ({ source: src, probability: probs[i]! })).sort((a, b) => b.probability - a.probability);
        const top = order[0]!;
        const second = order[1];
        // The repayment's pairing counts as well: a credit is no surer than its repayment
        const probability = top.source === "credit" && rep ? top.probability * rep.probability : top.probability;
        // A credit from the gap alone is a proposal unless the user lets the balance close it; another
        // source is always one: the gap may as well be a debit a rule missed
        const assigned = reaches(probability, s) && (top.source !== "credit" || rep !== undefined || s.creditFromGap) && top.source !== "external";
        const priorOnly = !rep && (values.M3 === "none" || values.M3 === "pending") && !values.M5 && values.M8 !== "yes" && !values.M6;
        const points = Object.entries(values).map(([key, value]) => ({
            key,
            value,
            points: second ? ln(w.dist.source[key]?.[top.source]?.[value] ?? 0) - ln(w.dist.source[key]?.[second.source]?.[value] ?? 0) : 0,
        }));
        const before = startEntries(p, es);
        cases.push({
            paymentId: p.id,
            refundIds: es.map((e) => e.id),
            repaymentId: rep?.id ?? null,
            source: top.source,
            probability,
            level: levelOf(probability, s),
            assigned,
            priorOnly,
            values,
            points,
            alternatives: order.slice(1),
            entries: assigned ? entriesFor(top.source, p, es) : before,
            before,
            ...(input.neverCredit?.has(p.id) ? { neverCredit: true } : {}),
        });
    }
    // ---------- Cases decided already ----------
    for (const f of fixed) {
        const p = f.paymentId !== null ? byId.get(f.paymentId)! : null;
        const es = f.refundIds.map((id) => byId.get(id)!);
        cases.push({
            paymentId: f.paymentId,
            refundIds: [...f.refundIds],
            repaymentId: f.repaymentId,
            source: f.source ?? "settled",
            probability: 1,
            level: "sure",
            assigned: true,
            priorOnly: false,
            values: p ? sourceValues(p, es, f.repaymentId !== null) : {},
            points: [],
            alternatives: [],
            entries: f.source === null ? [] : entriesFor(f.source, p, es),
            before: startEntries(p, es),
            fixedId: f.id,
        });
    }
    // Every other booking with a mark keeps what 0033 booked: refunds without a payment, a refund
    // the user gave (money out), a rejected refund or repayment
    const covered = new Set([...taken, ...cases.flatMap((c) => [...(c.paymentId !== null ? [c.paymentId] : []), ...c.refundIds])]);
    cases.push(...startCases(input.bookings.filter((b) => !covered.has(b.id))));
    return { cases, refunds: refundPairings, repayments: repaymentPairings };
}

/**
 * "external" takes part only where a fact speaks for it: the repayment window passed without one and
 * the balance lacks exactly the amount, or the user chose it for the counterparty before.
 */
const externalAllowed = (values: Record<string, string>): boolean => (values.R === "no" && values.M5 === "nodrop") || values.M6 === "external";

/** What migration 0033 booked: each marked booking settled, the payment if declined, every refund. */
function startEntries(p: FundingBooking | null, es: readonly FundingBooking[]): FundingEntry[] {
    return [...(p && p.declined ? [p] : []), ...es].filter((b) => !b.settledByHand).map((b) => ({ forId: b.id, amount: -b.amount, kind: "settle" as const }));
}

/** What MBM books for a source: a credit (or settlement) at the payment, a settlement at each refund; "external" as "settled". */
function entriesFor(source: FundingSource, p: FundingBooking | null, es: readonly FundingBooking[]): FundingEntry[] {
    if (source === "balance" || source === "debit") return [];
    return [
        ...(p && !p.settledByHand ? [{ forId: p.id, amount: -p.amount, kind: source === "credit" ? ("credit" as const) : ("settle" as const) }] : []),
        ...es.filter((e) => !e.settledByHand).map((e) => ({ forId: e.id, amount: -e.amount, kind: "settle" as const })),
    ];
}

/**
 * The cases as migration 0033 books them, one per marked booking (rejected, cancelled or a refund):
 * the start knowledge, and what MBM books with the matcher switched off.
 */
export function startCases(bookings: readonly FundingBooking[]): FundingCase[] {
    return bookings
        .filter((b) => b.role !== "debitCounter" && (b.declined || b.role === "refund"))
        .map((b) => {
            const before = b.settledByHand ? [] : [{ forId: b.id, amount: -b.amount, kind: "settle" as const }];
            return {
                paymentId: b.amount < 0 ? b.id : null,
                refundIds: b.amount < 0 ? [] : [b.id],
                repaymentId: null,
                source: "settled" as const,
                probability: 1,
                level: "sure" as const,
                assigned: true,
                priorOnly: true,
                values: {},
                points: [],
                alternatives: [],
                entries: before,
                before,
            };
        });
}

// ---------- Assessing again ----------

/** A decision stored for a case (`funding_decisions`). */
export interface FundingDecided {
    id: number;
    paymentId: number | null;
    refundIds: readonly number[];
    repaymentId: number | null;
    source: FundingSource | null;
    madeBy: "auto" | "user";
    /** No feature had data: the start knowledge, which the matcher changes freely. */
    priorOnly: boolean;
    /** The case did not reach the level and books as before. */
    open: boolean;
}

export interface FundingReassessed {
    result: FundingResult;
    /** Per case of the result: the decision it is (unchanged), or null for a new one. */
    kept: (number | null)[];
    /** Own decisions kept although the matcher would now decide otherwise ("würde heute anders zuordnen"). */
    stale: number[];
}

const sameIds = (a: readonly number[], b: readonly number[]) => a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => x === [...b].sort((y, z) => y - z)[i]);

/** The case is the decision: the same bookings, the same origin, decided or open alike. */
export function sameCase(c: FundingCase, d: FundingDecided): boolean {
    const source = d.source ?? "settled";
    return c.paymentId === d.paymentId && c.repaymentId === d.repaymentId && sameIds(c.refundIds, d.refundIds) && c.source === source && c.assigned === !d.open;
}

/**
 * Works out the cases again (plans/herkunft-zuordner.md, section 5): what the user decided stays as
 * it is; an own decision changes only where it falls below "possible" and the new one reaches the
 * level, or where nothing but its name changes (the same bookings), or where it only followed the
 * start knowledge or was open. Any other own decision is held and marked stale.
 */
export function reassess(input: FundingInput, decided: readonly FundingDecided[]): FundingReassessed {
    const s = input.settings ?? DEFAULT_FUNDING_SETTINGS;
    const ids = new Set(input.bookings.map((b) => b.id));
    const byId = new Map(input.bookings.map((b) => [b.id, b]));
    const fixedOf = (d: FundingDecided): FundingFixed => ({ id: d.id, paymentId: d.paymentId, refundIds: d.refundIds, repaymentId: d.repaymentId, source: d.source });
    const userFixed = decided.filter((d) => d.madeBy === "user").map(fixedOf);
    const free = runFunding({ ...input, fixed: [...(input.fixed ?? []), ...userFixed] });
    const bookingsOf = (d: FundingDecided) => [...(d.paymentId !== null ? [d.paymentId] : []), ...d.refundIds, ...(d.repaymentId !== null ? [d.repaymentId] : [])];
    const entryKey = (e: FundingEntry) => `${e.forId}|${e.amount}`;
    const held: FundingDecided[] = [];
    const quiet: FundingDecided[] = [];
    for (const d of decided) {
        if (d.madeBy !== "auto" || d.priorOnly || d.open) continue;
        const own = bookingsOf(d);
        // A booking of it is gone: it goes as well
        if (own.some((id) => !ids.has(id))) continue;
        // A credit the user's search now rules out is never held
        if (d.source === "credit" && d.paymentId !== null && input.neverCredit?.has(d.paymentId)) continue;
        if (free.cases.some((c) => sameCase(c, d))) continue;
        const touching = free.cases.filter((c) => [...(c.paymentId !== null ? [c.paymentId] : []), ...c.refundIds, ...(c.repaymentId !== null ? [c.repaymentId] : [])].some((id) => own.includes(id)));
        // Only the name changes: the same bookings at its bookings
        const was = d.source === null ? [] : entriesFor(d.source, d.paymentId !== null ? byId.get(d.paymentId)! : null, d.refundIds.map((id) => byId.get(id)!));
        const now = touching.flatMap((c) => c.entries).filter((e) => own.includes(e.forId));
        if (was.map(entryKey).sort().join() === now.map(entryKey).sort().join()) continue;
        // A credit still waiting for its repayment stays: MBM never takes it away by itself ("Kredit ohne Rückzahlung")
        if (d.source === "credit" && d.repaymentId === null) {
            quiet.push(d);
            continue;
        }
        // How likely the decision is now: its origin and its repayment
        const caseNow = d.paymentId !== null ? free.cases.find((c) => c.paymentId === d.paymentId) : undefined;
        // Without a case of its payment a credit is as likely as its repayment's pairing
        const sourceNow = d.source === null ? 0 : !caseNow ? (d.source === "credit" ? 1 : 0) : caseNow.source === d.source ? caseNow.probability : (caseNow.alternatives.find((a) => a.source === d.source)?.probability ?? 0);
        const repaymentNow = d.repaymentId === null ? 1 : (free.repayments.find((r) => r.id === d.repaymentId)?.options.find((o) => o.paymentId === d.paymentId)?.probability ?? 0);
        const likelihood = d.paymentId === null ? repaymentNow : Math.min(sourceNow, repaymentNow);
        if (likelihood < s.levels.possible && touching.length > 0 && touching.every((c) => c.assigned)) continue;
        held.push(d);
    }
    const result = held.length || quiet.length ? runFunding({ ...input, fixed: [...(input.fixed ?? []), ...userFixed, ...[...held, ...quiet].map(fixedOf)] }) : free;
    const kept = result.cases.map((c) => c.fixedId ?? decided.find((d) => sameCase(c, d))?.id ?? null);
    return { result, kept, stale: held.map((d) => d.id) };
}
