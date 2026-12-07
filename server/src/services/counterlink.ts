// Finds the two bookings of a move between own accounts: the same money leaving one account and
// coming in on another. Amount and day alone are never enough; a pair needs one of these features:
// - reference: both carry the same end-to-end reference, and one names the IBAN of the other's account
// - iban: one names the IBAN of the other's account
// What fits more than one booking is left to the user. Moves without such a feature (an account that
// names no IBAN) are linked by the rules the user sets up ("Mit Gegenbuchung verknüpfen").
// The extended search of a run adds what "Mit Umsatz verknüpfen" would offer: opposite amounts within
// some days, without any feature. It is never chosen by default.

import { createHash } from "node:crypto";
import { type AccountScope, type CounterLinkPair, type CounterLinkPreview, type CounterLinkSide, type CounterLinkSummary } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest, conflict } from "../http/errors.js";
import { accountsInScope } from "./accounts.js";
import { cleanIban } from "./returns.js";
import { noCounter } from "./linkstore.js";
import { BALANCE_ADJUSTMENT, BANK_DAY, LINK_CANDIDATE, linkCounter, LIVE, NOT_RETURNED } from "./transactions.js";

export type LinkFeature = "reference" | "iban" | "amount";

/** Days between the two bookings. */
export const REFERENCE_DAYS = 10;
export const IBAN_DAYS = 5;

/** A booking without a counter booking, with the bank's own day and texts and the amount that counts. */
export interface LinkBooking {
    id: number;
    accountId: number;
    accountIban: string | null;
    amount: number;
    date: string;
    counterparty: string;
    ultimateParty: string;
    remittance: string;
    iban: string | null;
    reference: string;
}

export interface LinkPair {
    /** The booking the money left with. */
    outId: number;
    /** The booking it came in with. */
    inId: number;
    feature: LinkFeature;
}

export interface LinkResult {
    sure: LinkPair[];
    /** Every pair of which one or both bookings fit more than one other. */
    ambiguous: LinkPair[];
}

interface Node {
    b: LinkBooking;
    day: number;
    iban: string;
    accountIban: string;
    reference: string;
}

interface Edge {
    out: Node;
    in: Node;
    feature: LinkFeature;
    days: number;
}

const dayOf = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

const knownReference = (s: string): string => {
    const t = s.trim();
    return t.toUpperCase() === "NOTPROVIDED" ? "" : t;
};

const toNode = (b: LinkBooking): Node => ({
    b,
    day: dayOf(b.date),
    iban: cleanIban(b.iban),
    accountIban: cleanIban(b.accountIban),
    reference: knownReference(b.reference),
});

/** One side names the other's account, and the other side does not name a different one. */
function ibanFits(a: Node, b: Node): boolean {
    const names = (x: Node, y: Node) => x.iban !== "" && x.iban === y.accountIban;
    const contradicts = (x: Node, y: Node) => x.iban !== "" && y.accountIban !== "" && x.iban !== y.accountIban;
    return (names(a, b) && !contradicts(b, a)) || (names(b, a) && !contradicts(a, b));
}

/** What speaks for the two being one move; null when nothing does. */
function featureOf(a: Node, b: Node): LinkFeature | null {
    if (a.b.accountId === b.b.accountId || !ibanFits(a, b)) return null;
    const days = Math.abs(a.day - b.day);
    if (a.reference !== "" && a.reference === b.reference && days <= REFERENCE_DAYS) return "reference";
    if (days <= IBAN_DAYS) return "iban";
    return null;
}

/** All pairs of opposite amounts with a feature. */
function edgesOf(nodes: Node[]): Edge[] {
    const byAmount = new Map<number, { outs: Node[]; ins: Node[] }>();
    for (const n of nodes) {
        if (n.b.amount === 0) continue;
        const key = Math.abs(n.b.amount);
        let group = byAmount.get(key);
        if (!group) byAmount.set(key, (group = { outs: [], ins: [] }));
        (n.b.amount < 0 ? group.outs : group.ins).push(n);
    }
    const edges: Edge[] = [];
    for (const { outs, ins } of byAmount.values()) {
        if (!outs.length || !ins.length) continue;
        ins.sort((a, b) => a.day - b.day || a.b.id - b.b.id);
        for (const out of outs) {
            let lo = 0;
            let hi = ins.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (ins[mid]!.day < out.day - REFERENCE_DAYS) lo = mid + 1;
                else hi = mid;
            }
            for (; lo < ins.length && ins[lo]!.day <= out.day + REFERENCE_DAYS; lo++) {
                const feature = featureOf(out, ins[lo]!);
                if (feature) edges.push({ out, in: ins[lo]!, feature, days: Math.abs(out.day - ins[lo]!.day) });
            }
        }
    }
    return edges;
}

/** The edges per booking. */
function perNode(edges: readonly Edge[]): Map<Node, Edge[]> {
    const out = new Map<Node, Edge[]>();
    for (const e of edges)
        for (const n of [e.out, e.in]) {
            const list = out.get(n);
            if (list) list.push(e);
            else out.set(n, [e]);
        }
    return out;
}

/** By distance: each side is the other's nearest, or all nearest ones of both sides are interchangeable. */
function nearestPairs(edges: readonly Edge[]): Edge[] {
    const nearest = new Map<Node, Edge[]>();
    for (const [n, list] of perNode(edges)) {
        const min = Math.min(...list.map((e) => e.days));
        nearest.set(n, list.filter((e) => e.days === min));
    }
    const mutual = edges.filter((e) => nearest.get(e.out)!.includes(e) && nearest.get(e.in)!.includes(e));
    const partners = perNode(mutual);
    const found: Edge[] = [];
    const done = new Set<Node>();
    for (const e of mutual) {
        if (done.has(e.out) || done.has(e.in)) continue;
        // Everything nearest to the two, on both sides
        const outs = [...new Set(nearest.get(e.in)!.map((x) => x.out))];
        const ins = [...new Set(nearest.get(e.out)!.map((x) => x.in))];
        const alike = (list: Node[]) => list.every((n) => n.b.accountId === list[0]!.b.accountId && n.day === list[0]!.day);
        const complete = outs.every((o) => nearest.get(o)!.length === ins.length) && ins.every((i) => nearest.get(i)!.length === outs.length) && outs.every((o) => partners.get(o)?.length === ins.length);
        for (const n of [...outs, ...ins]) done.add(n);
        if (outs.length !== ins.length || !complete || !alike(outs) || !alike(ins)) continue;
        const byId = (a: Node, b: Node) => a.b.id - b.b.id;
        outs.sort(byId);
        ins.sort(byId);
        outs.forEach((o, i) => found.push(mutual.find((x) => x.out === o && x.in === ins[i])!));
    }
    return found;
}

/** Pairs among `bookings`. */
export function findPairs(bookings: readonly LinkBooking[]): LinkResult {
    const all = edgesOf(bookings.map(toNode));
    const sure: LinkPair[] = [];
    const ambiguous: LinkPair[] = [];
    const taken = new Set<Node>();
    const open = new Set<Node>();
    const pair = (e: Edge): LinkPair => ({ outId: e.out.b.id, inId: e.in.b.id, feature: e.feature });
    const tiers: [LinkFeature[], (edges: readonly Edge[]) => Edge[]][] = [
        [["reference"], nearestPairs],
        // A pair with the same reference also names the IBAN, so it competes here as well
        [["reference", "iban"], nearestPairs],
    ];
    for (const [features, choose] of tiers) {
        // Settled in a round, a pair may leave others with one choice only
        for (;;) {
            const edges = all.filter((e) => features.includes(e.feature) && !taken.has(e.out) && !taken.has(e.in) && !open.has(e.out) && !open.has(e.in));
            const found = choose(edges);
            for (const e of found) {
                sure.push(pair(e));
                taken.add(e.out);
                taken.add(e.in);
            }
            if (found.length) continue;
            // What is left here fits more than one: no weaker feature decides it
            for (const e of edges) {
                ambiguous.push(pair(e));
                open.add(e.out);
                open.add(e.in);
            }
            break;
        }
    }
    return { sure, ambiguous };
}

/**
 * The extended search: pairs of opposite amounts on different accounts at most `days` apart by the
 * bank's day, as "Mit Umsatz verknüpfen" offers them; none with a booking of `taken`.
 */
export function extendedPairs(db: Db, days: number, taken: ReadonlySet<number>): LinkPair[] {
    const rows = db.prepare(`SELECT t.id, t.account_id, t.amount, ${BANK_DAY} AS date FROM transactions t WHERE ${LINK_CANDIDATE} ORDER BY t.id`).all() as {
        id: number;
        account_id: number;
        amount: number;
        date: string;
    }[];
    const byAmount = new Map<number, { outs: { id: number; account: number; day: number }[]; ins: { id: number; account: number; day: number }[] }>();
    for (const r of rows) {
        if (taken.has(r.id)) continue;
        let group = byAmount.get(Math.abs(r.amount));
        if (!group) byAmount.set(Math.abs(r.amount), (group = { outs: [], ins: [] }));
        (r.amount < 0 ? group.outs : group.ins).push({ id: r.id, account: r.account_id, day: dayOf(r.date) });
    }
    const pairs: LinkPair[] = [];
    for (const { outs, ins } of byAmount.values()) {
        if (!outs.length || !ins.length) continue;
        ins.sort((a, b) => a.day - b.day || a.id - b.id);
        for (const o of outs) {
            let lo = 0;
            let hi = ins.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (ins[mid]!.day < o.day - days) lo = mid + 1;
                else hi = mid;
            }
            for (; lo < ins.length && ins[lo]!.day <= o.day + days; lo++)
                if (ins[lo]!.account !== o.account) pairs.push({ outId: o.id, inId: ins[lo]!.id, feature: "amount" });
        }
    }
    return pairs;
}

// ---------- Stored bookings ----------

interface Row {
    id: number;
    account_id: number;
    account_iban: string | null;
    amount: number;
    date: string;
    counterparty_name: string;
    ultimate_party: string;
    remittance: string;
    counterparty_iban: string | null;
    reference: string;
}

/**
 * The bookings that can be linked, as `linkCounter` accepts them, without returns and balance checks;
 * with `amounts` only those of these amounts, whatever their direction.
 */
export function linkableBookings(db: Db, amounts?: readonly number[]): LinkBooking[] {
    const rows = db
        .prepare(
            `SELECT t.id, t.account_id, a.iban AS account_iban, t.amount, COALESCE(t.original_booking_date, t.booking_date) AS date,
                    t.counterparty_name, t.ultimate_party, t.remittance, t.counterparty_iban, t.reference
             FROM transactions t JOIN accounts a ON a.id = t.account_id
             WHERE ${noCounter("t")} AND t.status = 'booked' AND t.amount <> 0 AND t.${LIVE} AND t.is_return = 0
               AND NOT (t.source = 'manual' AND t.counterparty_name = ?) AND ${NOT_RETURNED}
               ${amounts ? "AND abs(t.amount) IN (SELECT value FROM json_each(?))" : ""}
             ORDER BY t.id`,
        )
        .all(BALANCE_ADJUSTMENT, ...(amounts ? [JSON.stringify(amounts)] : [])) as Row[];
    return rows.map((r) => ({
        id: r.id,
        accountId: r.account_id,
        accountIban: r.account_iban,
        amount: r.amount,
        date: r.date,
        counterparty: r.counterparty_name,
        ultimateParty: r.ultimate_party,
        remittance: r.remittance,
        iban: r.counterparty_iban,
        reference: r.reference,
    }));
}

/** Links each of these bookings to its other side where that is sure; returns the number of pairs. */
export function autoLinkCounters(db: Db, ids: readonly number[]): number {
    if (!ids.length) return 0;
    const amounts = (db.prepare("SELECT DISTINCT abs(amount) AS a FROM transactions WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as { a: number }[]).map((r) => r.a);
    const asked = new Set(ids);
    // All of these amounts take part, so that a stored booking that fits better is not passed over
    const pairs = findPairs(linkableBookings(db, amounts)).sure.filter((p) => asked.has(p.outId) || asked.has(p.inId));
    for (const p of pairs) linkCounter(db, p.outId, p.inId, true);
    return pairs.length;
}

// ---------- A run over the stored bookings ----------

export function counterLinkSummary(db: Db): CounterLinkSummary {
    // Each pair once, by its older booking
    const row = db
        .prepare(
            `SELECT COALESCE(SUM(l.created AND t.account_id <> o.account_id), 0) AS created,
                    COALESCE(SUM(l.created AND t.account_id = o.account_id), 0) AS settled,
                    COALESCE(SUM(l.origin IN ('auto', 'rule') AND NOT l.created), 0) AS auto, count(*) AS total
             FROM transaction_links l JOIN transactions t ON t.id = min(l.from_id, l.to_id) JOIN transactions o ON o.id = max(l.from_id, l.to_id)
             WHERE l.kind = 'counter' AND t.${LIVE}`,
        )
        .get() as { created: number; settled: number; auto: number; total: number };
    return { auto: row.auto, created: row.created, settled: row.settled, manual: row.total - row.auto - row.created - row.settled };
}

export interface LinkSelection {
    scope: AccountScope;
    from?: string | undefined;
    to?: string | undefined;
    /** The extended search: days apart; without it none. */
    days?: number | undefined;
}

interface SideRow {
    id: number;
    account_id: number;
    booking_date: string;
    bank_date: string;
    amount: number;
    counterparty: string;
    remittance: string;
    counterparty_iban: string | null;
    booking_text: string;
    reference: string;
    category_id: number | null;
}

/** The pairs among all stored bookings with at least one side in the selection; writes nothing. */
export function planCounterLinks(db: Db, selection: LinkSelection): CounterLinkPreview {
    const { sure, ambiguous } = findPairs(linkableBookings(db));
    // Bookings these already show with what they fit stay out of the extended search
    const taken = new Set([...sure, ...ambiguous].flatMap((p) => [p.outId, p.inId]));
    const extended = selection.days ? extendedPairs(db, selection.days, taken) : [];
    const found = [...sure.map((p) => ({ ...p, sure: true })), ...[...ambiguous, ...extended].map((p) => ({ ...p, sure: false }))];
    const rows = db
        .prepare(
            `SELECT t.id, t.account_id, t.booking_date, ${BANK_DAY} AS bank_date, t.amount, COALESCE(ec.value, NULLIF(t.ultimate_party, ''), t.counterparty_name) AS counterparty,
                    COALESCE(er.value, t.remittance) AS remittance, t.counterparty_iban, t.booking_text, t.reference,
                    (SELECT x.category_id FROM transaction_categories x WHERE x.transaction_id = t.id ORDER BY abs(x.amount) DESC, x.category_id LIMIT 1) AS category_id
             FROM transactions t
             LEFT JOIN transaction_edits ec ON ec.transaction_id = t.id AND ec.field = 'counterparty'
             LEFT JOIN transaction_edits er ON er.transaction_id = t.id AND er.field = 'remittance'
             WHERE t.id IN (SELECT value FROM json_each(?))`,
        )
        .all(JSON.stringify(found.flatMap((p) => [p.outId, p.inId]))) as SideRow[];
    const sides = new Map(
        rows.map((r): [number, CounterLinkSide] => [
            r.id,
            {
                transactionId: r.id,
                accountId: r.account_id,
                bookingDate: r.booking_date,
                bankDate: r.bank_date,
                amount: r.amount,
                counterparty: r.counterparty,
                remittance: r.remittance,
                iban: r.counterparty_iban,
                bookingText: r.booking_text,
                reference: knownReference(r.reference),
                categoryId: r.category_id,
            },
        ]),
    );
    const accounts = new Set(accountsInScope(db, selection.scope));
    const chosen = (s: CounterLinkSide) => accounts.has(s.accountId) && (!selection.from || s.bookingDate >= selection.from) && (!selection.to || s.bookingDate <= selection.to);
    const pairs = found
        .map((p): CounterLinkPair => ({ key: `${p.outId}-${p.inId}`, out: sides.get(p.outId)!, in: sides.get(p.inId)!, feature: p.feature, sure: p.sure }))
        .filter((p) => chosen(p.out) || chosen(p.in))
        .sort((a, b) => (b.out.bookingDate < a.out.bookingDate ? -1 : b.out.bookingDate > a.out.bookingDate ? 1 : b.out.transactionId - a.out.transactionId || b.in.transactionId - a.in.transactionId));
    const lines = pairs.map((p) => JSON.stringify([p.key, p.feature, p.sure])).sort();
    const planHash = createHash("sha256").update(JSON.stringify([selection.scope, selection.from ?? null, selection.to ?? null, selection.days ?? null, lines])).digest("hex");
    return { pairs, planHash };
}

export interface ApplyLinks extends LinkSelection {
    planHash: string;
    deviations: { key: string; selected: boolean }[];
}

/** Links the chosen pairs of a checked plan; call inside a transaction. */
export function commitCounterLinks(db: Db, input: ApplyLinks): number {
    const plan = planCounterLinks(db, input);
    if (plan.planHash !== input.planHash) throw conflict("Die Umsätze haben sich seit der Prüfung geändert. Bitte prüfe sie erneut.", "link_plan_stale");
    const choice = new Map(input.deviations.map((d) => [d.key, d.selected]));
    const known = new Set(plan.pairs.map((p) => p.key));
    for (const key of choice.keys()) if (!known.has(key)) throw badRequest("Die Auswahl passt nicht zur Prüfung.");
    const pairs = plan.pairs.filter((p) => choice.get(p.key) ?? p.sure);
    const used = new Set<number>();
    for (const id of pairs.flatMap((p) => [p.out.transactionId, p.in.transactionId])) {
        if (used.has(id)) throw badRequest("Ein Umsatz steht in mehreren gewählten Paaren.");
        used.add(id);
    }
    for (const p of pairs) linkCounter(db, p.out.transactionId, p.in.transactionId, true);
    return pairs.length;
}
