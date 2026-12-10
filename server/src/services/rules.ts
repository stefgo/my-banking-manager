// Rules: stored, edited and applied to new bookings. The first active rule that hits a booking wins.
// New bookings get the result once when they arrive. Trying a draft and runs over stored bookings are
// in rulerun.ts.

import {
    type CompiledRule,
    compileRule,
    compileRules,
    evaluateRule,
    evaluateRules,
    normalizeRuleDocument,
    type RuleDocument,
    type Rule,
    type RuleBooking,
    type RuleCreateDefinition,
    type RuleEdit,
    type RuleExtract,
    ruleIssues,
    type RuleLinkDefinition,
    type RuleResult,
    todayIso,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest, notFound } from "../errors.js";
import { accountGroupPaths } from "./accounts.js";
import { readBookings, readBookingsById, type Booking } from "./bookingview.js";
import { queryTargets } from "./querytarget.js";
import { requireCounterTarget } from "./accounts.js";
import { createSkip, createTargets } from "./rulecreate.js";
import { linkPool, ruleFinds, surePairs } from "./rulelink.js";
import { paidFinds } from "./rulepaid.js";
import { paidOf } from "./linkstore.js";
import { insertRule, readRules, removeRule, saveRule, searchesPayment, setRuleActive, setRulePositions } from "./rulestore.js";
import { createCounterByRule, linkBookings, linkPaid } from "./counters.js";

/** A rule as stored: its document, with its id, place and state. */
export type StoredRule = RuleDocument & { id: number; position: number; active: boolean };

export type StoredResult = RuleResult<StoredRule>;

export function loadRules(db: Db, activeOnly = false): StoredRule[] {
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
export const allBookings = (db: Db): Booking[] => readBookings(db, { where: "t.deleted_at IS NULL", order: "t.booking_date DESC, t.id DESC" });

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

export function requireRule(db: Db, id: number): StoredRule {
    const rule = loadRules(db).find((r) => r.id === id);
    if (!rule) throw notFound("Regel");
    return rule;
}

function requireCategory(db: Db, id: number | null | undefined): void {
    if (id != null && !db.prepare("SELECT id FROM categories WHERE id = ?").get(id)) throw badRequest("Diese Kategorie gibt es nicht.");
}

export function requireAccounts(db: Db, ids: readonly number[] | null | undefined): void {
    const known = db.prepare("SELECT id FROM accounts WHERE id = ?");
    for (const id of ids ?? []) if (!known.get(id)) throw badRequest("Dieses Konto gibt es nicht.");
}

export function requireGroups(db: Db, ids: readonly number[] | undefined): void {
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

