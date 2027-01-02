// Runs of the rules over stored bookings, and trying a draft. A run is planned without writing
// anything; the same plan is shown for checking and recomputed when it is taken over, and a plan that
// came out differently is refused.

import { createHash } from "node:crypto";
import {
    compileRule,
    compileTopics,
    decidedBy,
    defaultTopic,
    evaluateRule,
    evaluateTopics,
    madeInMbm,
    type RuleChangeField,
    ruleConditionHits,
    ruleHasAction,
    type RuleCounterMatch,
    type RuleCounterStep,
    type RuleFieldChange,
    type RulePreview,
    type RuleRunKept,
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
import { counterSide, linkPool, planCounters, poolOf, type CounterPlan, type LinkPool } from "./rulelink.js";
import { paidFinds } from "./rulepaid.js";
import { rulePaths } from "./rulepath.js";
import { createCounterByRule, linkBookings } from "./counters.js";
import { activeTopics, allBookings, categoryOf, listTopics, loadRules, requireAccounts, requireRule, requireTopic, ruleBookings, type RuleInput, type StoredRule } from "./rules.js";

// ---------- Linking the other side ----------

/** What the link of a plan finds for booking `id`, with the other side where it makes a pair; null when its search finds nothing. */
function counterMatches(pool: LinkPool, plan: CounterPlan): (id: number) => RuleCounterMatch | null {
    const pairs = new Map(plan.pairs.map((p) => [p.id, p]));
    return (id) => {
        const pair = pairs.get(id);
        if (pair) return { matches: pair.matches, other: counterSide(pool.rows.get(pair.other)!) };
        const open = plan.open.get(id);
        return open ? { matches: open.others.length, other: null } : null;
    };
}

// ---------- Trying a draft ----------

const SAMPLE_COUNT = 20;
/** Samples kept for bookings a draft misses, so the misses show next to many hits. */
const MISSED_SAMPLES = 5;

/** What a draft would hit. Rules further up only count on the draft's hits. Writes nothing. */
export function testRule(db: Db, draft: RuleInput & { ruleId?: number | undefined; topicId?: number | undefined }): RuleTestResult {
    requireAccounts(db, draft.accountIds);
    const all = loadRules(db);
    const stored = draft.ruleId === undefined ? undefined : all.find((r) => r.id === draft.ruleId);
    if (draft.ruleId !== undefined && !stored) throw notFound("Regel");
    const topics = listTopics(db);
    const topic = topics.find((t) => t.id === (draft.topicId ?? stored?.topicId ?? defaultTopic(topics)!.id));
    if (!topic) throw badRequest("Dieses Thema gibt es nicht.");
    // The rules above it in its topic: a rule new there goes to the end
    const siblings = all.filter((r) => r.topicId === topic.id && r.id !== draft.ruleId);
    const above = stored?.topicId === topic.id ? siblings.filter((r) => all.indexOf(r) < all.indexOf(stored)) : siblings;
    const [upper] = compileTopics([{ ...topic, active: true }], above);
    const before = compileTopics(topics.slice(0, topics.indexOf(topic)), all);
    // In a topic of mode "first" one hit above ends it; in one of mode "all" those rules act as well
    const earlier = topic.mode === "all" ? [...before, upper!] : before;
    // A draft may not have an action yet; what its condition hits still shows
    const compiled = compileRule({ ...draft, id: draft.ruleId ?? 0, categoryId: draft.categoryId ?? (draft.edits.length || draft.link || draft.create ? null : 0) });
    if (!compiled) throw badRequest("Die Regel lässt sich nicht auswerten.");
    const book = ruleBookings(db);
    const target = createTargets(db);
    // The link of the draft alone: what it finds for each booking it hits, judged among these finds
    const pool = compiled.link ? linkPool(db, book) : null;
    const steps = new Map<number, RuleCounterStep<StoredRule>[]>();
    const rule: StoredRule = { ...compiled.rule, link: draft.link && { query: draft.link.query, several: draft.link.several ?? "none" }, create: null, topicId: topic.id, position: 0, active: true, supplied: null };
    const result = { matches: 0, hits: 0, missed: 0, wins: 0 };
    const taken = new Map<number, number>();
    const hitSamples: RuleSample[] = [];
    const sampled: Booking[] = [];
    const missSamples: RuleSample[] = [];
    for (const row of allBookings(db)) {
        const booking = book(row);
        if (!ruleConditionHits(compiled, booking)) continue;
        result.matches++;
        const prior = evaluateTopics(earlier, booking);
        const hit = evaluateRule(compiled, booking, {
            counterparty: prior?.counterparty?.value ?? (row.ultimateParty || row.counterpartyName),
            remittance: prior?.remittance?.value ?? row.remittance,
        });
        const base = {
            transactionId: row.id,
            accountId: row.accountId,
            bookingDate: row.bookingDate,
            amount: row.amount,
            counterparty: row.ultimateParty || row.counterpartyName,
            remittance: row.remittance,
        };
        if (!hit) {
            result.missed++;
            if (missSamples.length < MISSED_SAMPLES) missSamples.push({ ...base, values: {}, newCounterparty: null, newRemittance: null, hit: false, takenBy: null, counter: null, create: null, path: null });
            continue;
        }
        result.hits++;
        if (pool?.rows.has(row.id) && hit.link) steps.set(row.id, [{ kind: "link", rule, link: hit.link }]);
        const taker = (topic.mode === "first" ? evaluateTopics([upper!], booking)?.acting[0] : undefined) ?? decidedBy({ ...compiled.rule, categoryId: draft.categoryId }, prior);
        if (taker) taken.set(taker.id, (taken.get(taker.id) ?? 0) + 1);
        else result.wins++;
        const create = hit.create ? { accountId: hit.create.accountId, skip: createSkip(row, target(hit.create.accountId)), paid: paidProbe(db, hit, row) } : null;
        if (hitSamples.length < SAMPLE_COUNT) {
            sampled.push(row);
            hitSamples.push({ ...base, values: hit.values, newCounterparty: hit.counterparty, newRemittance: hit.remittance, hit: true, takenBy: taker?.id ?? null, counter: null, create, path: null });
        }
    }
    if (pool) {
        const matches = counterMatches(pool, planCounters(pool, [{ id: topic.id, mode: "all", rules: [{ ...compiled, rule }] }], steps, () => false));
        for (const sample of hitSamples) if (steps.has(sample.transactionId)) sample.counter = matches(sample.transactionId) ?? { matches: 0, other: null };
    }
    // The way through all rules, with the draft in its place; without an action it has none
    if (ruleHasAction({ ...draft, link: rule.link, create: draft.create && { accountId: draft.create.accountId, matchQuery: draft.create.matchQuery ?? null } })) {
        const whole = compileTopics(topics.map((t) => ({ ...t, active: t.active || t === topic })), all).map((t) => {
            if (t.id !== topic.id) return t;
            const own = { ...compiled, rule: { ...rule, create: compiled.rule.create ?? null } as StoredRule };
            return { ...t, rules: [...upper!.rules, own, ...t.rules.filter((c) => c.rule.id !== draft.ruleId && !upper!.rules.some((u) => u.rule.id === c.rule.id))] };
        });
        const paths = rulePaths(db, sampled, whole);
        for (const sample of hitSamples) sample.path = paths.get(sample.transactionId) ?? null;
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

function textChange(field: TxEditField, bank: string, edit: StoredEdit | undefined, result: string | null, ruleId: number | null, mode: RuleRunMode, manual: boolean): RuleFieldChange | null {
    const before = edit?.value ?? bank;
    const change = (kind: RuleFieldChange["kind"], after: string): RuleFieldChange => ({ field, kind, before, after, selected: !manual && kind !== "replace", ruleId: kind === "reset" ? null : ruleId });
    if (mode === "empty") return !edit && result !== null ? change("fill", result) : null;
    if (result === null) return edit?.source === "rule" ? change("reset", bank) : null;
    if (!edit) return change("fill", result);
    if (edit.value === result) return null;
    return change(edit.source === "rule" ? "change" : "replace", result);
}

function categoryChange(stored: StoredCategory[], result: { id: number; ruleId: number } | null, mode: RuleRunMode, manual: boolean, keep: boolean): RuleFieldChange | null {
    // A split keeps its parts, a linked return the category of its booking
    if (result === null || stored.length > 1 || keep) return null;
    const current = stored[0];
    const change = (kind: RuleFieldChange["kind"]): RuleFieldChange => ({
        field: "category",
        kind,
        before: current ? String(current.category_id) : null,
        after: String(result.id),
        selected: !manual && kind !== "replace",
        ruleId: result.ruleId,
    });
    if (!current) return change("fill");
    if (mode === "empty" || current.category_id === result.id) return null;
    return change(current.source === "rule" ? "change" : "replace");
}

/** Pending bookings of the bank get a new id at every fetch, so they go by account and fingerprint. */
const stableKey = (b: Booking): string => (b.source === "bank" && b.status === "pending" && b.fingerprint ? `p:${b.accountId}:${b.fingerprint}` : `t:${b.id}`);

interface RulePlan extends RulePreview {
    amounts: Map<number, number>;
    /** The category of a booking that gets a counter booking; it goes to both sides. */
    createCategories: Map<number, { id: number; ruleId: number } | null>;
}

/** What a run covers: one rule, one topic, or all rules that are on. */
export interface RunScope {
    ruleId?: number | undefined;
    topicId?: number | undefined;
}

/** Whether a rule belongs to the run; refuses a run of what is switched off. */
function scopeOf(db: Db, { ruleId, topicId }: RunScope): (r: StoredRule) => boolean {
    if (ruleId !== undefined) {
        const rule = requireRule(db, ruleId);
        if (!rule.active) throw badRequest("Die Regel ist abgeschaltet. Schalte sie ein, um sie auszuführen.");
        if (!requireTopic(db, rule.topicId).active) throw badRequest("Das Thema der Regel ist abgeschaltet. Schalte es ein, um sie auszuführen.");
        return (r) => r.id === ruleId;
    }
    if (topicId === undefined) return () => true;
    if (!requireTopic(db, topicId).active) throw badRequest("Das Thema ist abgeschaltet. Schalte es ein, um es auszuführen.");
    return (r) => r.topicId === topicId;
}

/**
 * Every change of a run; writes nothing. Values are always those all topics together give. A run of
 * a rule or a topic takes only the bookings it has a part in, and of those the fields it helped to
 * decide or that no rule decides.
 */
export function planRuleRun(db: Db, scope: RunScope, mode: RuleRunMode): RulePlan {
    const inScope = scopeOf(db, scope);
    const partial = scope.ruleId !== undefined || scope.topicId !== undefined;
    const topics = activeTopics(db);
    const edits = editsByBooking(db);
    const categories = categoriesByBooking(db);
    const book = ruleBookings(db);
    const items: RuleRunItem[] = [];
    const amounts = new Map<number, number>();
    const createCategories: RulePlan["createCategories"] = new Map();
    const kept: RuleRunKept[] = [];
    const rows = allBookings(db).map((row) => ({ row, outcome: evaluateTopics(topics, book(row)) }));
    // Counter bookings: what the rules of all bookings together link and make. A run of some rules
    // makes none of the others
    const byId = new Map(rows.map(({ row }) => [row.id, row]));
    const target = createTargets(db);
    const active = topics.flatMap((t) => t.rules.map((c) => c.rule));
    const counting = active.some((r) => inScope(r) && (r.link || r.create));
    const pool = counting && active.some((r) => r.link) ? linkPool(db, book) : poolOf<Booking>([], book);
    const steps = new Map(counting ? rows.flatMap(({ row, outcome }) => (outcome?.counters.length ? [[row.id, outcome.counters] as const] : [])) : []);
    const plan = planCounters(pool, topics, steps, (id, step) => inScope(step.rule) && createSkip(byId.get(id)!, target(step.create.accountId)) === null);
    const matches = counterMatches(pool, plan);
    const inRun = new Set(active.filter(inScope).map((r) => r.id));
    const pairs = new Map(plan.pairs.map((p) => [p.id, p]));
    // Its other side changes with it
    const linked = new Set(plan.pairs.filter((p) => inRun.has(p.ruleId)).map((p) => p.other));
    const creates = new Map(plan.creates.map(({ id, step }) => [id, step]));
    for (const { row, outcome } of rows) {
        if (partial && !outcome?.acting.some(inScope)) continue;
        // The result for a text, unless only rules outside the run decide it
        const text = (field: TxEditField, bank: string): RuleFieldChange | null => {
            const result = outcome?.[field] ?? null;
            if (result && !result.rules.some(inScope)) return null;
            return textChange(field, bank, edit?.[field], result?.value ?? null, result?.rules.at(-1)?.id ?? null, mode, manual);
        };
        const category = outcome?.category && inScope(outcome.category.rule) ? categoryOf(outcome) : null;
        const manual = madeInMbm(row.source);
        const stored = categories.get(row.id) ?? [];
        const edit = edits.get(row.id);
        const party = row.ultimateParty || row.counterpartyName;
        const changes = [
            text("counterparty", party),
            text("remittance", row.remittance),
            // A linked return keeps the category of its booking
            categoryChange(stored, category, mode, manual, row.returnOfId !== null),
        ].filter((c): c is RuleFieldChange => c !== null);
        let counter: RuleCounterMatch | null = null;
        // A pair shows once, at the booking whose rule found it
        const pair = pairs.get(row.id);
        const found = pair ?? plan.open.get(row.id);
        if (found && inRun.has(found.ruleId)) {
            changes.push({ field: "counter", kind: pair ? "fill" : "ambiguous", before: null, after: pair ? String(pair.other) : null, selected: !!pair && !manual, ruleId: found.ruleId });
            counter = matches(row.id);
        }
        const createIn = creates.get(row.id);
        if (createIn !== undefined) {
            changes.push({ field: "counter", kind: "create", before: null, after: String(createIn.create.accountId), selected: !manual, ruleId: createIn.rule.id });
            createCategories.set(row.id, outcome ? categoryOf(outcome) : null);
        }
        if (!changes.length) {
            if (!linked.has(row.id))
                kept.push({
                    transactionId: row.id,
                    accountId: row.accountId,
                    bookingDate: row.bookingDate,
                    amount: row.amount,
                    counterparty: edit?.counterparty?.value ?? party,
                    remittance: edit?.remittance?.value ?? row.remittance,
                    categoryIds: stored.map((c) => c.category_id),
                });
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
            changes,
            counter,
        });
    }
    // By key, so that a fetch that only brings the same pending bookings again changes nothing
    const lines = items.flatMap((i) => i.changes.map((c) => JSON.stringify([i.key, c.field, c.kind, c.before, c.after, c.selected]))).sort();
    const planHash = createHash("sha256").update(JSON.stringify([scope.ruleId ?? null, scope.topicId ?? null, mode, lines])).digest("hex");
    return { items, unchanged: kept.length, kept, planHash, amounts, createCategories };
}

export function previewRules(db: Db, scope: RunScope, mode: RuleRunMode): RulePreview {
    const { items, unchanged, kept, planHash } = planRuleRun(db, scope, mode);
    return { items, unchanged, kept, planHash };
}

export interface ApplyInput extends RunScope {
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
    const plan = planRuleRun(db, input, input.mode);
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
            if (c.field === "counter" && c.kind === "create") track?.made([createCounterByRule(db, item.transactionId, Number(c.after), c.ruleId!, plan.createCategories.get(item.transactionId) ?? null)]);
            else if (c.field === "counter") linkBookings(db, item.transactionId, Number(c.after), "rule", c.ruleId);
            else if (c.field === "category") {
                dropCategory.run(item.transactionId);
                addCategory.run(item.transactionId, Number(c.after), plan.amounts.get(item.transactionId), c.ruleId);
            } else if (c.kind === "reset") dropEdit.run(item.transactionId, c.field);
            else writeEdit.run(item.transactionId, c.field, c.after);
        }
    }
    return chosen.length;
}
