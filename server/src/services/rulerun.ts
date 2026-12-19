// Runs of the rules over stored bookings, and trying a draft. A run is planned without writing
// anything; the same plan is shown for checking and recomputed when it is taken over, and a plan that
// came out differently is refused.

import { createHash } from "node:crypto";
import {
    compileRule,
    compileRules,
    evaluateRule,
    evaluateRules,
    madeInMbm,
    type RuleChangeField,
    ruleConditionHits,
    type RuleCounterMatch,
    type RuleFieldChange,
    type RulePreview,
    type RuleResult,
    type RuleRunItem,
    type RuleRunMode,
    type RuleSample,
    type RuleTestResult,
    type TxEditField,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest, conflict, notFound } from "../errors.js";
import { readBookingsById, type Booking } from "./bookingview.js";
import { createSkip, createTargets } from "./rulecreate.js";
import { counterSide, findOthers, linkPool, ruleFinds, surePairs, type LinkPool, type RuleFind } from "./rulelink.js";
import { paidFinds } from "./rulepaid.js";
import { createCounterByRule, linkBookings } from "./counters.js";
import { activeRules, allBookings, loadRules, requireAccounts, requireGroups, requireRule, ruleBookings, type RuleInput } from "./rules.js";

// ---------- Linking the other side ----------

/** What the link finds for each booking of `finds`, with the other side where it makes a pair. */
function counterMatches(pool: LinkPool, finds: ReadonlyMap<number, RuleFind>): Map<number, RuleCounterMatch> {
    const paired = new Map<number, number>();
    for (const p of surePairs(finds)) paired.set(p.id, p.other);
    const out = new Map<number, RuleCounterMatch>();
    for (const [id, f] of finds) {
        const other = paired.get(id);
        out.set(id, { matches: f.others.length, other: other === undefined ? null : counterSide(pool.rows.get(other)!) });
    }
    return out;
}

// ---------- Trying a draft ----------

const SAMPLE_COUNT = 20;
/** Samples kept for bookings a draft misses, so the misses show next to many hits. */
const MISSED_SAMPLES = 5;

/** What a draft would hit. Rules further up only count on the draft's hits. Writes nothing. */
export function testRule(db: Db, draft: RuleInput & { ruleId?: number | undefined }): RuleTestResult {
    requireAccounts(db, draft.accountIds);
    requireGroups(db, draft.groupIds);
    const all = loadRules(db);
    const own = draft.ruleId === undefined ? -1 : all.findIndex((r) => r.id === draft.ruleId);
    if (draft.ruleId !== undefined && own < 0) throw notFound("Regel");
    const upper = compileRules((own < 0 ? all : all.slice(0, own)).filter((r) => r.active));
    // A draft may not have an action yet; what its condition hits still shows
    const compiled = compileRule({ ...draft, id: draft.ruleId ?? 0, categoryId: draft.categoryId ?? (draft.edits.length || draft.link || draft.create ? null : 0) });
    if (!compiled) throw badRequest("Die Regel lässt sich nicht auswerten.");
    const book = ruleBookings(db);
    const target = createTargets(db);
    // The link of the draft: what it finds for each booking it hits, judged among these finds
    const pool = compiled.link ? linkPool(db, book) : null;
    const finds = new Map<number, RuleFind>();
    const result = { matches: 0, hits: 0, missed: 0, wins: 0 };
    const taken = new Map<number, number>();
    const hitSamples: RuleSample[] = [];
    const missSamples: RuleSample[] = [];
    for (const row of allBookings(db)) {
        const booking = book(row);
        if (!ruleConditionHits(compiled, booking)) continue;
        result.matches++;
        const hit = evaluateRule(compiled, booking);
        const base = {
            transactionId: row.id,
            bookingDate: row.bookingDate,
            amount: row.amount,
            counterparty: row.ultimateParty || row.counterpartyName,
            remittance: row.remittance,
        };
        if (!hit) {
            result.missed++;
            if (missSamples.length < MISSED_SAMPLES) missSamples.push({ ...base, values: {}, newCounterparty: null, newRemittance: null, hit: false, takenBy: null, counter: null, create: null });
            continue;
        }
        result.hits++;
        const poolRow = pool?.rows.get(row.id);
        if (pool && poolRow && hit.link) finds.set(row.id, { ruleId: compiled.rule.id, others: findOthers(pool, poolRow, hit.link) });
        const first = evaluateRules(upper, booking);
        if (first) taken.set(first.rule.id, (taken.get(first.rule.id) ?? 0) + 1);
        else result.wins++;
        const create = hit.create ? { accountId: hit.create.accountId, skip: createSkip(row, target(hit.create.accountId)), paid: paidProbe(db, hit, row) } : null;
        if (hitSamples.length < SAMPLE_COUNT)
            hitSamples.push({ ...base, values: hit.values, newCounterparty: hit.counterparty, newRemittance: hit.remittance, hit: true, takenBy: first?.rule.id ?? null, counter: null, create });
    }
    if (pool) {
        const counters = counterMatches(pool, finds);
        for (const sample of hitSamples) sample.counter = counters.get(sample.transactionId) ?? null;
    }
    return {
        ...result,
        takenBy: [...taken].map(([ruleId, count]) => ({ ruleId, count })).sort((a, b) => b.count - a.count),
        samples: [...hitSamples.slice(0, SAMPLE_COUNT - missSamples.length), ...missSamples],
    };
}

/** What "Zahlung suchen" of a hit finds for the counter booking it would make; null without the search. */
function paidProbe(db: Db, hit: RuleResult, b: Booking): RuleCounterMatch | null {
    if (!hit.create?.matchQuery) return null;
    if (!hit.paid) return { matches: 0, other: null };
    const found = paidFinds(db, { accountId: hit.create.accountId, amount: -b.amount, day: b.recordDate }, hit.paid);
    const payment = found.length === 1 ? readBookingsById(db, found)[0] : undefined;
    return { matches: found.length, other: payment ? counterSide(payment) : null };
}

// ---------- A run over stored bookings ----------

interface StoredEdit {
    value: string | null;
    source: "rule" | "manual";
}

interface StoredCategory {
    category_id: number;
    source: string;
}

function editsByBooking(db: Db): Map<number, Partial<Record<TxEditField, StoredEdit>>> {
    const out = new Map<number, Partial<Record<TxEditField, StoredEdit>>>();
    const rows = db.prepare("SELECT transaction_id, field, value, source FROM transaction_edits").all() as ({ transaction_id: number; field: TxEditField } & StoredEdit)[];
    for (const r of rows) out.set(r.transaction_id, { ...out.get(r.transaction_id), [r.field]: { value: r.value, source: r.source } });
    return out;
}

function categoriesByBooking(db: Db): Map<number, StoredCategory[]> {
    const out = new Map<number, StoredCategory[]>();
    const rows = db.prepare("SELECT transaction_id, category_id, source FROM transaction_categories").all() as ({ transaction_id: number } & StoredCategory)[];
    for (const r of rows) out.set(r.transaction_id, [...(out.get(r.transaction_id) ?? []), { category_id: r.category_id, source: r.source }]);
    return out;
}

function textChange(field: TxEditField, bank: string, edit: StoredEdit | undefined, result: string | null, mode: RuleRunMode, manual: boolean): RuleFieldChange | null {
    const before = edit?.value ?? bank;
    const change = (kind: RuleFieldChange["kind"], after: string): RuleFieldChange => ({ field, kind, before, after, selected: !manual && kind !== "replace" });
    if (mode === "empty") return !edit && result !== null ? change("fill", result) : null;
    if (result === null) return edit?.source === "rule" ? change("reset", bank) : null;
    if (!edit) return change("fill", result);
    if (edit.value === result) return null;
    return change(edit.source === "rule" ? "change" : "replace", result);
}

function categoryChange(stored: StoredCategory[], result: number | null, mode: RuleRunMode, manual: boolean, keep: boolean): RuleFieldChange | null {
    // A split keeps its parts, a linked return the category of its booking
    if (result === null || stored.length > 1 || keep) return null;
    const current = stored[0];
    const change = (kind: RuleFieldChange["kind"]): RuleFieldChange => ({
        field: "category",
        kind,
        before: current ? String(current.category_id) : null,
        after: String(result),
        selected: !manual && kind !== "replace",
    });
    if (!current) return change("fill");
    if (mode === "empty" || current.category_id === result) return null;
    return change(current.source === "rule" ? "change" : "replace");
}

/** Pending bookings of the bank get a new id at every fetch, so they go by account and fingerprint. */
const stableKey = (b: Booking): string => (b.source === "bank" && b.status === "pending" && b.fingerprint ? `p:${b.accountId}:${b.fingerprint}` : `t:${b.id}`);

interface RulePlan extends RulePreview {
    /** The winning result per booking, for writing the rule of a category. */
    amounts: Map<number, number>;
    /** The category of the rule that makes a counter booking, by booking; it goes to both sides. */
    createCategories: Map<number, number | null>;
}

/** Every change of a run; writes nothing. With `ruleId` only the bookings that rule wins. */
export function planRuleRun(db: Db, ruleId: number | undefined, mode: RuleRunMode): RulePlan {
    if (ruleId !== undefined && !requireRule(db, ruleId).active) throw badRequest("Die Regel ist abgeschaltet. Schalte sie ein, um sie auszuführen.");
    const rules = activeRules(db);
    const edits = editsByBooking(db);
    const categories = categoriesByBooking(db);
    const book = ruleBookings(db);
    const items: RuleRunItem[] = [];
    const amounts = new Map<number, number>();
    const createCategories = new Map<number, number | null>();
    let unchanged = 0;
    const rows = allBookings(db).map((row) => ({ row, result: evaluateRules(rules, book(row)) }));
    // Counter bookings to make: their bookings are no longer free for a link
    const target = createTargets(db);
    const creates = new Map<number, number>();
    for (const { row, result } of rows)
        if (result?.create && (ruleId === undefined || result.rule.id === ruleId) && createSkip(row, target(result.create.accountId)) === null) creates.set(row.id, result.create.accountId);
    // Links: what the rule of every booking that can be linked finds, judged among all of them
    const linking = ruleId === undefined ? rules.some((r) => r.link) : !!rules.find((r) => r.rule.id === ruleId)?.link;
    const pool = linking ? linkPool(db, book, undefined, new Set(creates.keys())) : null;
    const finds = pool ? ruleFinds(pool, rules) : new Map<number, RuleFind>();
    const partner = new Map<number, number>();
    for (const p of surePairs(finds)) partner.set(p.id, p.other).set(p.other, p.id);
    // A pair shows once, at the first of its bookings in the run
    const shown = new Set<number>();
    for (const { row, result } of rows) {
        if (ruleId !== undefined && result?.rule.id !== ruleId) continue;
        const manual = madeInMbm(row.source);
        const stored = categories.get(row.id) ?? [];
        const edit = edits.get(row.id);
        const party = row.ultimateParty || row.counterpartyName;
        const changes = [
            textChange("counterparty", party, edit?.counterparty, result?.counterparty ?? null, mode, manual),
            textChange("remittance", row.remittance, edit?.remittance, result?.remittance ?? null, mode, manual),
            // A linked return keeps the category of its booking
            categoryChange(stored, result?.categoryId ?? null, mode, manual, row.returnOfId !== null),
        ].filter((c): c is RuleFieldChange => c !== null);
        let counter: RuleCounterMatch | null = null;
        const found = finds.get(row.id);
        if (pool && found?.others.length && !shown.has(row.id)) {
            const other = partner.get(row.id);
            if (other === undefined) changes.push({ field: "counter", kind: "ambiguous", before: null, after: null, selected: false });
            else {
                shown.add(other);
                changes.push({ field: "counter", kind: "fill", before: null, after: String(other), selected: !manual });
            }
            counter = { matches: found.others.length, other: other === undefined ? null : counterSide(pool.rows.get(other)!) };
        }
        const createIn = creates.get(row.id);
        if (createIn !== undefined) {
            changes.push({ field: "counter", kind: "create", before: null, after: String(createIn), selected: !manual });
            createCategories.set(row.id, result?.categoryId ?? null);
        }
        if (!changes.length) {
            unchanged++;
            continue;
        }
        amounts.set(row.id, row.amount);
        items.push({
            key: stableKey(row),
            transactionId: row.id,
            accountId: row.accountId,
            bookingDate: row.bookingDate,
            amount: row.amount,
            counterparty: party,
            remittance: row.remittance,
            manual,
            split: stored.length > 1,
            ruleId: result?.rule.id ?? null,
            changes,
            counter,
        });
    }
    // By key, so that a fetch that only brings the same pending bookings again changes nothing
    const lines = items.flatMap((i) => i.changes.map((c) => JSON.stringify([i.key, c.field, c.kind, c.before, c.after, c.selected]))).sort();
    const planHash = createHash("sha256").update(JSON.stringify([ruleId ?? null, mode, lines])).digest("hex");
    return { items, unchanged, planHash, amounts, createCategories };
}

export function previewRules(db: Db, ruleId: number | undefined, mode: RuleRunMode): RulePreview {
    const { items, unchanged, planHash } = planRuleRun(db, ruleId, mode);
    return { items, unchanged, planHash };
}

export interface ApplyInput {
    ruleId?: number | undefined;
    mode: RuleRunMode;
    planHash: string;
    deviations: { key: string; field: RuleChangeField; selected: boolean }[];
}

/** Writes the chosen changes of a checked plan; call inside a transaction. */
/** Hears of the bookings of a run: those it changes, before it does, and the counter bookings it makes. */
export interface RunTracker {
    before(ids: number[]): void;
    made(ids: number[]): void;
}

export function commitRuleRun(db: Db, input: ApplyInput, track?: RunTracker): number {
    const plan = planRuleRun(db, input.ruleId, input.mode);
    if (plan.planHash !== input.planHash) throw conflict("Das Ergebnis hat sich seit der Prüfung geändert. Bitte prüfe es erneut.", "rule_plan_stale");
    const choice = new Map(input.deviations.map((d) => [`${d.key}\u0000${d.field}`, d.selected]));
    const known = new Set(plan.items.flatMap((i) => i.changes.map((c) => `${i.key}\u0000${c.field}`)));
    for (const key of choice.keys()) if (!known.has(key)) throw badRequest("Die Auswahl passt nicht zur Prüfung.");
    const chosen = plan.items
        .map((item) => ({ item, changes: item.changes.filter((c) => choice.get(`${item.key}\u0000${c.field}`) ?? c.selected) }))
        .filter((x) => x.changes.length > 0);
    // An ambiguous link offers nothing to choose
    if (chosen.some((x) => x.changes.some((c) => c.kind === "ambiguous"))) throw badRequest("Die Auswahl passt nicht zur Prüfung.");
    track?.before(chosen.flatMap(({ item, changes }) => [item.transactionId, ...changes.filter((c) => c.field === "counter" && c.kind !== "create").map((c) => Number(c.after))]));
    const writeEdit = db.prepare(
        `INSERT INTO transaction_edits (transaction_id, field, value, source) VALUES (?, ?, ?, 'rule')
         ON CONFLICT (transaction_id, field) DO UPDATE SET value = excluded.value, source = 'rule'`,
    );
    const dropEdit = db.prepare("DELETE FROM transaction_edits WHERE transaction_id = ? AND field = ?");
    const dropCategory = db.prepare("DELETE FROM transaction_categories WHERE transaction_id = ?");
    const addCategory = db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (?, ?, ?, 'rule', ?)");
    for (const { item, changes } of chosen) {
        for (const c of changes) {
            if (c.field === "counter" && c.kind === "create") track?.made([createCounterByRule(db, item.transactionId, Number(c.after), item.ruleId!, plan.createCategories.get(item.transactionId) ?? null)]);
            else if (c.field === "counter") linkBookings(db, item.transactionId, Number(c.after), item.ruleId !== null ? "rule" : "auto", item.ruleId);
            else if (c.field === "category") {
                dropCategory.run(item.transactionId);
                addCategory.run(item.transactionId, Number(c.after), plan.amounts.get(item.transactionId), item.ruleId);
            } else if (c.kind === "reset") dropEdit.run(item.transactionId, c.field);
            else writeEdit.run(item.transactionId, c.field, c.after);
        }
    }
    return chosen.length;
}
