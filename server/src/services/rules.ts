// Rules and their runs. The first active rule that hits a booking wins. A run is planned without
// writing anything; the same plan is shown for checking and recomputed when it is taken over, and a
// plan that came out differently is refused. New bookings get the result once when they arrive.

import { createHash } from "node:crypto";
import {
    type CompiledRule,
    compileRule,
    compileRules,
    evaluateRule,
    evaluateRules,
    madeInMbm,
    normalizeRuleDocument,
    type Rule,
    type RuleBooking,
    type RuleChangeField,
    ruleConditionHits,
    type RuleCounterMatch,
    type RuleCreateDefinition,
    type RuleDefinition,
    type RuleEdit,
    type RuleExtract,
    type RuleFieldChange,
    ruleIssues,
    type RuleLinkDefinition,
    type RulePreview,
    type RuleResult,
    type RuleRunItem,
    type RuleRunMode,
    type RuleSample,
    type RuleTestResult,
    todayIso,
    type TxEditField,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest, conflict, notFound } from "../http/errors.js";
import { accountGroupPaths } from "./accounts.js";
import { readBookings, readBookingsById, type Booking } from "./bookingview.js";
import { queryTargets } from "./querytarget.js";
import { requireCounterTarget } from "./accounts.js";
import { createSkip, createTargets } from "./rulecreate.js";
import { counterSide, findOthers, linkPool, ruleFinds, surePairs, type LinkPool, type RuleFind } from "./rulelink.js";
import { paidFinds } from "./rulepaid.js";
import { paidOf } from "./linkstore.js";
import { insertRule, readRules, removeRule, saveRule, searchesPayment, setRuleActive, setRulePositions } from "./rulestore.js";
import { createCounterByRule, linkBookings, linkPaid } from "./transactions.js";

export interface StoredRule extends RuleDefinition {
    name: string;
    position: number;
    active: boolean;
    extracts: RuleExtract[];
    edits: RuleEdit[];
    link: RuleLinkDefinition | null;
    create: RuleCreateDefinition | null;
    accountIds: number[] | null;
    groupIds: number[];
}

export type StoredResult = RuleResult<StoredRule>;

function loadRules(db: Db, activeOnly = false): StoredRule[] {
    // Without accounts or groups left a rule hits nothing; it never turns into "all accounts"
    return readRules(db, activeOnly).map((r) => ({ id: r.id, ...r.doc, position: r.position, active: r.active }));
}

export const activeRules = (db: Db): CompiledRule<StoredRule>[] => compileRules(loadRules(db, true));

/** What the rules read of a booking: the values it came with, never stored results (category, links, edits). */
export type RuleBookingInput = Pick<
    Booking,
    "accountId" | "bookingDate" | "amount" | "counterpartyName" | "ultimateParty" | "counterpartyIban" | "remittance" | "bookingText" | "reference" | "mandateId" | "creditorId"
> &
    Partial<Pick<Booking, "recordDate">>;

/** Prepares bookings for the rules; accounts, groups and categories are loaded once. */
export function ruleBookings(db: Db): (b: RuleBookingInput) => RuleBooking {
    const target = queryTargets(db);
    const groupsOf = accountGroupPaths(db);
    return (b) => ({
        accountId: b.accountId,
        groupIds: groupsOf(b.accountId),
        counterpartyName: b.counterpartyName,
        ultimateParty: b.ultimateParty,
        remittance: b.remittance,
        bookingText: b.bookingText,
        reference: b.reference,
        mandateId: b.mandateId,
        creditorId: b.creditorId,
        target: target({
            accountId: b.accountId,
            bookingDate: b.bookingDate,
            recordDate: b.recordDate,
            amount: b.amount,
            counterpartyName: b.counterpartyName,
            ultimateParty: b.ultimateParty,
            counterpartyIban: b.counterpartyIban,
            mandateId: b.mandateId,
            remittance: b.remittance,
            bookingText: b.bookingText,
        }),
    });
}

/** Deleted bookings are no matter for rules. */
const allBookings = (db: Db): Booking[] => readBookings(db, { where: "t.deleted_at IS NULL", order: "t.booking_date DESC, t.id DESC" });

/** The live bookings with these ids, in the order of `ids`, each once. */
function liveBookings(db: Db, ids: readonly number[]): Booking[] {
    const byId = new Map(readBookingsById(db, ids, "t.deleted_at IS NULL").map((b) => [b.id, b]));
    return [...new Set(ids)].flatMap((id) => byId.get(id) ?? []);
}

export function listRules(db: Db): Rule[] {
    const rules = loadRules(db);
    const compiled = rules.map((r) => compileRule(r));
    const hits = rules.map(() => 0);
    const wins = rules.map(() => 0);
    const book = ruleBookings(db);
    for (const row of allBookings(db)) {
        const booking = book(row);
        let won = false;
        rules.forEach((rule, i) => {
            const c = compiled[i];
            if (!c || !evaluateRule(c, booking)) return;
            hits[i]!++;
            if (rule.active && !won) {
                wins[i]!++;
                won = true;
            }
        });
    }
    return rules.map((r, i) => ({ ...r, hits: hits[i]!, wins: wins[i]! }));
}

export function getRule(db: Db, id: number): Rule {
    const rule = listRules(db).find((r) => r.id === id);
    if (!rule) throw notFound("Regel");
    return rule;
}

function requireRule(db: Db, id: number): StoredRule {
    const rule = loadRules(db).find((r) => r.id === id);
    if (!rule) throw notFound("Regel");
    return rule;
}

function requireCategory(db: Db, id: number | null | undefined): void {
    if (id != null && !db.prepare("SELECT id FROM categories WHERE id = ?").get(id)) throw badRequest("Diese Kategorie gibt es nicht.");
}

function requireAccounts(db: Db, ids: readonly number[] | null | undefined): void {
    const known = db.prepare("SELECT id FROM accounts WHERE id = ?");
    for (const id of ids ?? []) if (!known.get(id)) throw badRequest("Dieses Konto gibt es nicht.");
}

function requireGroups(db: Db, ids: readonly number[] | undefined): void {
    const known = db.prepare("SELECT id FROM account_groups WHERE id = ?");
    for (const id of ids ?? []) if (!known.get(id)) throw badRequest("Diese Gruppe gibt es nicht.");
}

export interface RuleInput {
    name: string;
    query: string;
    categoryId: number | null;
    accountIds: number[] | null;
    groupIds: number[];
    extracts: RuleExtract[];
    edits: RuleEdit[];
    link: RuleLinkDefinition | null;
    create: RuleCreateDefinition | null;
}

/** The account of "Gegenbuchung anlegen" must take counter bookings and be open. */
function requireCreateTarget(db: Db, create: RuleCreateDefinition | null | undefined): void {
    if (!create) return;
    if (requireCounterTarget(db, create.accountId).closed_on !== null) throw badRequest("Dieses Konto ist aufgelöst. Gegenbuchungen lassen sich dort nicht mehr anlegen.");
}

/** A new rule goes after all others, or in front of `before`, which moves down with those after it. */
export function createRule(db: Db, input: RuleInput & { before?: number | null }): number {
    requireCategory(db, input.categoryId);
    requireAccounts(db, input.accountIds);
    requireGroups(db, input.groupIds);
    requireCreateTarget(db, input.create);
    const order = (db.prepare("SELECT id FROM rules ORDER BY position, id").all() as { id: number }[]).map((r) => r.id);
    const at = input.before == null ? order.length : order.indexOf(input.before);
    if (at < 0) throw badRequest("Die Regel, vor die die neue kommen soll, gibt es nicht.");
    const pos = (db.prepare("SELECT COALESCE(MAX(position), -1) + 1 AS p FROM rules").get() as { p: number }).p;
    const id = insertRule(db, input, pos);
    if (at < order.length) {
        order.splice(at, 0, id);
        setRulePositions(db, order);
    }
    return id;
}

export function updateRule(db: Db, id: number, input: Partial<RuleInput> & { active?: boolean }): void {
    const rule = requireRule(db, id);
    requireCategory(db, input.categoryId);
    requireAccounts(db, input.accountIds);
    requireGroups(db, input.groupIds);
    // A target that lost the right to counter bookings stays as long as the action does not change
    if (input.create && input.create.accountId !== rule.create?.accountId) requireCreateTarget(db, input.create);
    const next = {
        name: input.name ?? rule.name,
        query: input.query ?? rule.query,
        categoryId: input.categoryId === undefined ? rule.categoryId : input.categoryId,
        accountIds: input.accountIds === undefined ? rule.accountIds : input.accountIds,
        groupIds: input.accountIds === undefined ? rule.groupIds : (input.groupIds ?? []),
        extracts: input.extracts ?? rule.extracts,
        edits: input.edits ?? rule.edits,
        link: input.link === undefined ? rule.link : input.link,
        create: input.create === undefined ? rule.create : input.create,
    };
    // Only the combination tells whether a rule still has an action and every value a source
    const [issue] = ruleIssues(next);
    if (issue) throw badRequest(issue);
    // Switching a rule on or off leaves its document as it is
    const { id: _, position: __, active: ___, ...stored } = rule;
    if (JSON.stringify(normalizeRuleDocument(next)) !== JSON.stringify(normalizeRuleDocument(stored))) saveRule(db, id, next);
    if (input.active !== undefined) setRuleActive(db, id, input.active);
}

export function deleteRule(db: Db, id: number): void {
    requireRule(db, id);
    removeRule(db, id);
}

export function orderRules(db: Db, ids: number[]): void {
    const all = new Set((db.prepare("SELECT id FROM rules").all() as { id: number }[]).map((r) => r.id));
    if (ids.length !== all.size || new Set(ids).size !== ids.length || ids.some((id) => !all.has(id))) throw badRequest("Die Reihenfolge muss alle Regeln genau einmal nennen.");
    setRulePositions(db, ids);
}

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
export function commitRuleRun(db: Db, input: ApplyInput): number {
    const plan = planRuleRun(db, input.ruleId, input.mode);
    if (plan.planHash !== input.planHash) throw conflict("Das Ergebnis hat sich seit der Prüfung geändert. Bitte prüfe es erneut.", "rule_plan_stale");
    const choice = new Map(input.deviations.map((d) => [`${d.key}\u0000${d.field}`, d.selected]));
    const known = new Set(plan.items.flatMap((i) => i.changes.map((c) => `${i.key}\u0000${c.field}`)));
    for (const key of choice.keys()) if (!known.has(key)) throw badRequest("Die Auswahl passt nicht zur Prüfung.");
    const writeEdit = db.prepare(
        `INSERT INTO transaction_edits (transaction_id, field, value, source) VALUES (?, ?, ?, 'rule')
         ON CONFLICT (transaction_id, field) DO UPDATE SET value = excluded.value, source = 'rule'`,
    );
    const dropEdit = db.prepare("DELETE FROM transaction_edits WHERE transaction_id = ? AND field = ?");
    const dropCategory = db.prepare("DELETE FROM transaction_categories WHERE transaction_id = ?");
    const addCategory = db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (?, ?, ?, 'rule', ?)");
    let changed = 0;
    for (const item of plan.items) {
        let wrote = false;
        for (const c of item.changes) {
            if (!(choice.get(`${item.key}\u0000${c.field}`) ?? c.selected)) continue;
            // An ambiguous link offers nothing to choose
            if (c.kind === "ambiguous") throw badRequest("Die Auswahl passt nicht zur Prüfung.");
            wrote = true;
            if (c.field === "counter" && c.kind === "create") createCounterByRule(db, item.transactionId, Number(c.after), item.ruleId!, plan.createCategories.get(item.transactionId) ?? null);
            else if (c.field === "counter") linkBookings(db, item.transactionId, Number(c.after), item.ruleId !== null ? "rule" : "auto", item.ruleId);
            else if (c.field === "category") {
                dropCategory.run(item.transactionId);
                addCategory.run(item.transactionId, Number(c.after), plan.amounts.get(item.transactionId), item.ruleId);
            } else if (c.kind === "reset") dropEdit.run(item.transactionId, c.field);
            else writeEdit.run(item.transactionId, c.field, c.after);
        }
        if (wrote) changed++;
    }
    return changed;
}

// ---------- New bookings ----------

/** The result of the rules for new bookings, by id; nothing is written yet. */
export function evaluateNew(db: Db, ids: readonly number[]): Map<number, StoredResult> {
    const out = new Map<number, StoredResult>();
    if (!ids.length) return out;
    const rules = activeRules(db);
    if (!rules.length) return out;
    const book = ruleBookings(db);
    for (const b of liveBookings(db, ids)) {
        const result = evaluateRules(rules, book(b));
        if (result) out.set(b.id, result);
    }
    return out;
}

/** Gives bookings without a category the one of their rule, except those in `skip`. */
export function writeRuleCategories(db: Db, results: ReadonlyMap<number, StoredResult>, skip: ReadonlySet<number> = new Set()): void {
    const insert = db.prepare(
        `INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id)
         SELECT t.id, ?, t.amount, 'rule', ? FROM transactions t
         WHERE t.id = ? AND NOT EXISTS (SELECT 1 FROM transaction_categories c WHERE c.transaction_id = t.id)`,
    );
    for (const [id, r] of results) if (r.categoryId !== null && !skip.has(id)) insert.run(r.categoryId, r.rule.id, id);
}

/** Stores the texts of the rules where a field has no value yet. */
export function writeRuleTexts(db: Db, results: ReadonlyMap<number, StoredResult>): void {
    const insert = db.prepare("INSERT OR IGNORE INTO transaction_edits (transaction_id, field, value, source) VALUES (?, ?, ?, 'rule')");
    for (const [id, r] of results) {
        if (r.counterparty !== null) insert.run(id, "counterparty", r.counterparty);
        if (r.remittance !== null) insert.run(id, "remittance", r.remittance);
    }
}

/**
 * Books the counter booking of each of these bookings whose rule has the action "Gegenbuchung
 * anlegen", with the rule's category on both sides; returns their number. Call before the links of
 * a fetch, so that a booking with a counter booking is no longer free for them.
 */
export function createByRules(db: Db, ids: readonly number[]): number {
    if (!ids.length) return 0;
    const rules = activeRules(db);
    if (!rules.some((r) => r.rule.create)) return 0;
    const book = ruleBookings(db);
    const target = createTargets(db);
    let made = 0;
    for (const b of liveBookings(db, ids)) {
        const result = evaluateRules(rules, book(b));
        if (!result?.create || createSkip(b, target(result.create.accountId)) !== null) continue;
        createCounterByRule(db, b.id, result.create.accountId, result.rule.id, result.categoryId);
        made++;
    }
    return made;
}

/**
 * Links each of these bookings to its other side where a rule's link finds exactly that pair; returns
 * the number of pairs. In both directions: a booking that comes later is found by the rule of one
 * stored before. Call after the fixed links of a fetch, which go first.
 */
export function linkByRules(db: Db, ids: readonly number[]): number {
    if (!ids.length) return 0;
    const rules = activeRules(db);
    if (!rules.some((r) => r.link)) return 0;
    const amounts = (db.prepare("SELECT DISTINCT abs(amount) AS a FROM transactions WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as { a: number }[]).map((r) => r.a);
    // All bookings of these amounts take part: what competes for a pair has the same amount
    const pool = linkPool(db, ruleBookings(db), amounts);
    const asked = new Set(ids);
    const pairs = surePairs(ruleFinds(pool, rules)).filter((p) => asked.has(p.id) || asked.has(p.other));
    for (const p of pairs) linkBookings(db, p.id, p.other, "rule", p.ruleId);
    return pairs.length;
}

// ---------- The payment a counter booking paid ----------

/**
 * "Zahlung suchen" (plans/herkunft-schritt-4b-5-6.md, B): per booking, the search of the rule that made its
 * counter booking, with the values it reads from the booking. Missing where the rule has no search,
 * no longer hits the booking or misses a value.
 */
export function paidSearches(db: Db, pairs: readonly { ruleId: number; originId: number }[]): Map<number, NonNullable<RuleResult["paid"]>> {
    const out = new Map<number, NonNullable<RuleResult["paid"]>>();
    if (!pairs.length) return out;
    const compiled = new Map(loadRules(db).map((r) => [r.id, r.create?.matchQuery ? compileRule(r) : null]));
    const book = ruleBookings(db);
    const origins = new Map(liveBookings(db, pairs.map((p) => p.originId)).map((b) => [b.id, b]));
    for (const { ruleId, originId } of pairs) {
        const c = compiled.get(ruleId);
        const origin = origins.get(originId);
        const paid = c && origin ? evaluateRule(c, book(origin))?.paid : null;
        if (paid) out.set(originId, paid);
    }
    return out;
}

interface CounterRow {
    id: number;
    account_id: number;
    amount: number;
    origin_id: number;
    day: string;
    rule_id: number;
}

/**
 * Gives counter bookings their payment where the search of their rule finds exactly one that no other
 * finds; `maxAgeDays`: only those countering a booking at most that old (null: all). Returns the
 * accounts where a counter booking got its payment.
 */
export function linkPaidCounters(db: Db, maxAgeDays: number | null, today = todayIso()): Set<number> {
    const rows = db
        .prepare(
            `SELECT c.id, c.account_id, c.amount, o.id AS origin_id, o.record_date AS day, cl.rule_id AS rule_id
             FROM transaction_links cl JOIN transactions c ON c.id = cl.from_id JOIN transactions_full o ON o.id = cl.to_id
             WHERE cl.kind = 'counter' AND cl.created = 1 AND ${paidOf("c")} IS NULL AND cl.paid_released = 0 AND cl.edited = 0 AND c.deleted_at IS NULL AND o.deleted_at IS NULL
                 AND cl.rule_id IN (SELECT r.id FROM rules r WHERE ${searchesPayment("r")})
                 AND (? IS NULL OR o.record_date >= date(?, ?))
             ORDER BY c.id`,
        )
        .all(maxAgeDays, today, `-${maxAgeDays ?? 0} days`) as CounterRow[];
    const touched = new Set<number>();
    if (!rows.length) return touched;
    const searches = paidSearches(
        db,
        rows.map((r) => ({ ruleId: r.rule_id, originId: r.origin_id })),
    );
    const target = queryTargets(db);
    const finds = new Map<number, number[]>();
    const finders = new Map<number, number>();
    for (const r of rows) {
        const paid = searches.get(r.origin_id);
        if (!paid) continue;
        const found = paidFinds(db, { accountId: r.account_id, amount: r.amount, day: r.day }, paid, target);
        finds.set(r.id, found);
        for (const p of found) finders.set(p, (finders.get(p) ?? 0) + 1);
    }
    for (const r of rows) {
        const found = finds.get(r.id);
        // Exactly one payment, which no other counter booking finds as well
        if (found?.length !== 1 || finders.get(found[0]!) !== 1) continue;
        linkPaid(db, r.id, found[0]!);
        touched.add(r.account_id);
    }
    return touched;
}

