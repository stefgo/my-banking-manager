// "Umsätze verknüpfen": the pairs among the stored bookings that the rules find, for the user to choose
// from, and how many are linked. What fits together is decided in rulelink.ts, as for a fetch.
// The extended search adds what "Mit Umsatz verknüpfen" would offer: opposite amounts within some
// days that no rule finds. It is never chosen by default.

import { createHash } from "node:crypto";
import { knownReference, type AccountScope, type CounterLinkPair, type CounterLinkPreview, type CounterLinkSide, type CounterLinkSummary } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest, conflict } from "../errors.js";
import type { Viewer } from "./access.js";
import { accountsInScope } from "./accounts.js";
import { readBookings } from "./bookingview.js";
import { linkCandidate, live, recordDay } from "./bookingsql.js";
import { linkBookings } from "./counters.js";
import { counterSteps, linkPool, planCounters } from "./rulelink.js";
import { activeTopics, ruleBookings } from "./rules.js";
import { ruleName, ruleNames } from "./rulestore.js";

interface LinkPair {
    /** The booking the money left with. */
    outId: number;
    /** The booking it came in with. */
    inId: number;
    /** The rule that finds the pair; null: the extended search. */
    ruleId: number | null;
}

const dayOf = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** What the rules find among all stored bookings: the pairs they would link, and every pair of those that fit several. */
export function rulePairs(db: Db): { sure: LinkPair[]; ambiguous: LinkPair[] } {
    const topics = activeTopics(db);
    const pool = linkPool(db, ruleBookings(db));
    const plan = planCounters(pool, topics, counterSteps(pool, topics), () => false);
    const pair = (id: number, other: number, ruleId: number): LinkPair => (pool.rows.get(id)!.amount < 0 ? { outId: id, inId: other, ruleId } : { outId: other, inId: id, ruleId });
    const ambiguous = new Map<string, LinkPair>();
    for (const [id, { ruleId, others }] of plan.open)
        for (const o of others) {
            const p = pair(id, o, ruleId);
            const key = `${p.outId}-${p.inId}`;
            // Both sides may find each other
            if (!ambiguous.has(key)) ambiguous.set(key, p);
        }
    return { sure: plan.pairs.map((p) => pair(p.id, p.other, p.ruleId)), ambiguous: [...ambiguous.values()] };
}

/**
 * The extended search: pairs of opposite amounts on different accounts at most `days` apart by the
 * bank's day, as "Mit Umsatz verknüpfen" offers them; none with a booking of `taken`.
 */
function extendedPairs(db: Db, days: number, taken: ReadonlySet<number>): LinkPair[] {
    const rows = db.prepare(`SELECT t.id, t.account_id, t.amount, ${recordDay("t")} AS date FROM transactions_full t WHERE ${linkCandidate("t")} ORDER BY t.id`).all() as {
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
                if (ins[lo]!.account !== o.account) pairs.push({ outId: o.id, inId: ins[lo]!.id, ruleId: null });
        }
    }
    return pairs;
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
             WHERE l.kind = 'counter' AND ${live("t")}`,
        )
        .get() as { created: number; settled: number; auto: number; total: number };
    const rules = db
        .prepare(
            `SELECT r.id, ${ruleName("r")} AS name, count(*) AS pairs FROM transaction_links l JOIN transactions t ON t.id = l.from_id JOIN rules r ON r.id = l.rule_id
             WHERE l.kind = 'counter' AND NOT l.created AND l.origin = 'rule' AND ${live("t")}
             GROUP BY r.id ORDER BY pairs DESC, r.id`,
        )
        .all() as CounterLinkSummary["rules"];
    return { auto: row.auto, rules, created: row.created, settled: row.settled, manual: row.total - row.auto - row.created - row.settled };
}

export interface LinkSelection {
    scope: AccountScope;
    from?: string | undefined;
    to?: string | undefined;
    /** The extended search: days apart; without it none. */
    days?: number | undefined;
}

/** What a side of a pair shows besides the booking: the texts as the list shows them and the category of its largest share. */
interface SideExtras {
    shownCounterparty: string;
    shownRemittance: string;
    categoryId: number | null;
}

/** The pairs among all stored bookings with at least one side in the selection, whose groups are those of the viewer; writes nothing. */
export function planCounterLinks(db: Db, viewer: Viewer, selection: LinkSelection): CounterLinkPreview {
    const { sure, ambiguous } = rulePairs(db);
    // Bookings these already show with what they fit stay out of the extended search
    const taken = new Set([...sure, ...ambiguous].flatMap((p) => [p.outId, p.inId]));
    const extended = selection.days ? extendedPairs(db, selection.days, taken) : [];
    const found = [...sure.map((p) => ({ ...p, sure: true })), ...[...ambiguous, ...extended].map((p) => ({ ...p, sure: false }))];
    const rows = readBookings<SideExtras>(
        db,
        {
            columns: `COALESCE(ec.value, NULLIF(t.ultimate_party, ''), t.counterparty_name) AS shownCounterparty, COALESCE(er.value, t.remittance) AS shownRemittance,
                (SELECT x.category_id FROM transaction_categories x WHERE x.transaction_id = t.id ORDER BY abs(x.amount) DESC, x.category_id LIMIT 1) AS categoryId`,
            joins: `LEFT JOIN transaction_edits ec ON ec.transaction_id = t.id AND ec.field = 'counterparty'
                LEFT JOIN transaction_edits er ON er.transaction_id = t.id AND er.field = 'remittance'`,
            where: "t.id IN (SELECT value FROM json_each(?))",
        },
        JSON.stringify(found.flatMap((p) => [p.outId, p.inId])),
    );
    const sides = new Map(
        rows.map((b): [number, CounterLinkSide] => [
            b.id,
            {
                transactionId: b.id,
                accountId: b.accountId,
                bookingDate: b.bookingDate,
                bankDate: b.recordDate,
                amount: b.amount,
                counterparty: b.shownCounterparty,
                remittance: b.shownRemittance,
                iban: b.counterpartyIban,
                bookingText: b.bookingText,
                reference: knownReference(b.reference),
                categoryId: b.categoryId,
            },
        ]),
    );
    const accounts = new Set(accountsInScope(db, viewer, selection.scope));
    const chosen = (s: CounterLinkSide) => accounts.has(s.accountId) && (!selection.from || s.bookingDate >= selection.from) && (!selection.to || s.bookingDate <= selection.to);
    const names = ruleNames(db);
    const pairs = found
        .map((p): CounterLinkPair => ({ key: `${p.outId}-${p.inId}`, out: sides.get(p.outId)!, in: sides.get(p.inId)!, rule: p.ruleId === null ? null : { id: p.ruleId, name: names.get(p.ruleId) ?? "" }, sure: p.sure }))
        .filter((p) => chosen(p.out) || chosen(p.in))
        .sort((a, b) => (b.out.bookingDate < a.out.bookingDate ? -1 : b.out.bookingDate > a.out.bookingDate ? 1 : b.out.transactionId - a.out.transactionId || b.in.transactionId - a.in.transactionId));
    const lines = pairs.map((p) => JSON.stringify([p.key, p.rule?.id ?? null, p.sure])).sort();
    const planHash = createHash("sha256").update(JSON.stringify([selection.scope, selection.from ?? null, selection.to ?? null, selection.days ?? null, lines])).digest("hex");
    return { pairs, planHash };
}

export interface ApplyLinks extends LinkSelection {
    planHash: string;
    deviations: { key: string; selected: boolean }[];
}

/**
 * Links the chosen pairs of a checked plan; call inside a transaction. Returns their number and
 * bookings; `beforeWrite` hears of the bookings before anything is written.
 */
export function commitCounterLinks(db: Db, viewer: Viewer, input: ApplyLinks, beforeWrite?: (ids: number[]) => void): { linked: number; ids: number[] } {
    const plan = planCounterLinks(db, viewer, input);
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
    beforeWrite?.([...used]);
    for (const p of pairs) linkBookings(db, p.out.transactionId, p.in.transactionId, p.rule ? "rule" : "auto", p.rule?.id ?? null);
    return { linked: pairs.length, ids: [...used] };
}
