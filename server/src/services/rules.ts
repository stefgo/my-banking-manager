// Rules and their topics: stored, edited and applied to new bookings. What acts on a booking is
// decided in shared (ruleEngine.ts, evaluateTopics).
// New bookings get the result once when they arrive. Trying a draft and runs over stored bookings are
// in rulerun.ts.

import {
    type CompiledTopic,
    compileRule,
    compileTopics,
    evaluateRule,
    evaluateTopics,
    normalizeRuleDocument,
    type RuleDocument,
    type Rule,
    type RuleBooking,
    type RuleCounts,
    type RuleCreateDefinition,
    type RuleEdit,
    type RuleExtract,
    ruleIssues,
    type RuleLinkDefinition,
    type RuleOutcome,
    type RuleResult,
    type RuleTopic,
    type RuleTopicMode,
    todayIso,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { badRequest, notFound } from "../errors.js";
import { readBookings, readBookingsById, type Booking } from "./bookingview.js";
import { live } from "./bookingsql.js";
import { queryTargets } from "./querytarget.js";
import { requireCounterTarget } from "./accounts.js";
import { createSkip, createTargets } from "./rulecreate.js";
import { SYSTEM } from "./access.js";
import { counterSteps, linkPool, planCounters, poolOf } from "./rulelink.js";
import { paidFinds } from "./rulepaid.js";
import { paidOf } from "./linkstore.js";
import {
    firstTopic,
    insertRule,
    insertTopic,
    readRules,
    readTopics,
    removeRule,
    removeTopic,
    saveRule,
    saveTopic,
    searchesPayment,
    setRuleActive,
    setRulePositions,
    setTopicPositions,
    topicRuleIds,
} from "./rulestore.js";
import { createCounterByRule, linkBookings, linkPaid } from "./counters.js";

/** A rule as stored: its document, with its id, topic, place and state. */
export type StoredRule = RuleDocument & Pick<Rule, "id" | "topicId" | "position" | "active" | "supplied">;

export type StoredOutcome = RuleOutcome<StoredRule>;

export function loadRules(db: Db, activeOnly = false): StoredRule[] {
    // Without accounts left a rule hits nothing; it never turns into "all accounts"
    return readRules(db, activeOnly).map((r) => ({ id: r.id, topicId: r.topicId, ...r.doc, position: r.position, active: r.active, supplied: r.supplied }));
}

/** What runs: the topics that are on, each with its active rules. */
export const activeTopics = (db: Db): CompiledTopic<StoredRule>[] => compileTopics(readTopics(db), loadRules(db, true));

/** A rule among those that run fulfils `test`. */
const someRule = (topics: readonly CompiledTopic<StoredRule>[], test: (r: StoredRule) => boolean): boolean => topics.some((t) => t.rules.some((c) => test(c.rule)));

/** What the rules read of a booking: the values it came with, never stored results (category, links, edits). */
export type RuleBookingInput = Pick<
    Booking,
    "accountId" | "bookingDate" | "amount" | "counterpartyName" | "ultimateParty" | "counterpartyIban" | "remittance" | "bookingText" | "reference" | "mandateId" | "creditorId"
> &
    Partial<Pick<Booking, "recordDate">>;

/** Prepares bookings for the rules; accounts and categories are loaded once. */
export function ruleBookings(db: Db): (b: RuleBookingInput) => RuleBooking {
    const target = queryTargets(db, SYSTEM);
    return (b) => ({
        accountId: b.accountId,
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
            reference: b.reference,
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

/** What stands in the live bookings from each rule. */
function givenByRules(db: Db): Map<number, RuleCounts["given"]> {
    const rows = db
        .prepare(
            `SELECT rule_id AS id, SUM(what = 'category') AS categories, SUM(what = 'linked') AS linked, SUM(what = 'created') AS created FROM (
                SELECT DISTINCT c.rule_id, 'category' AS what, c.transaction_id FROM transaction_categories c JOIN transactions t ON t.id = c.transaction_id
                WHERE c.source = 'rule' AND c.rule_id IS NOT NULL AND ${live("t")}
                UNION ALL
                SELECT l.rule_id, CASE WHEN l.created THEN 'created' ELSE 'linked' END, l.from_id FROM transaction_links l JOIN transactions t ON t.id = l.from_id
                WHERE l.kind = 'counter' AND l.rule_id IS NOT NULL AND ${live("t")}
             ) GROUP BY rule_id`,
        )
        .all() as (RuleCounts["given"] & { id: number })[];
    return new Map(rows.map(({ id, ...given }) => [id, given]));
}

/** What each rule hits today. Tries every rule on every booking and holds up the server meanwhile: only where the numbers show. */
export function ruleCounts(db: Db): RuleCounts[] {
    const rules = loadRules(db);
    const compiled = rules.map((r) => compileRule(r));
    const hits = rules.map(() => 0);
    const wins = rules.map(() => 0);
    const topics = activeTopics(db);
    const at = new Map(rules.map((r, i) => [r.id, i]));
    const book = ruleBookings(db);
    for (const row of allBookings(db)) {
        const booking = book(row);
        compiled.forEach((c, i) => {
            if (c && evaluateRule(c, booking)) hits[i]!++;
        });
        for (const r of evaluateTopics(topics, booking)?.acting ?? []) wins[at.get(r.id)!]!++;
    }
    const given = givenByRules(db);
    return rules.map((r, i) => ({ ruleId: r.id, hits: hits[i]!, wins: wins[i]!, given: given.get(r.id) ?? { categories: 0, linked: 0, created: 0 } }));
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

export interface RuleInput {
    name: string;
    query: string;
    categoryId: number | null;
    accountIds: number[] | null;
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

/** A new rule goes after all others of its topic, or in front of `before`, which moves down with those after it. */
export function createRule(db: Db, input: RuleInput & { topicId?: number | undefined; before?: number | null }): number {
    requireCategory(db, input.categoryId);
    requireAccounts(db, input.accountIds);
    requireCreateTarget(db, input.create);
    const topicId = input.topicId ?? (input.before == null ? undefined : loadRules(db).find((r) => r.id === input.before)?.topicId) ?? firstTopic(db);
    if (input.topicId !== undefined) inputTopic(db, input.topicId);
    const order = topicRuleIds(db, topicId);
    const at = input.before == null ? order.length : order.indexOf(input.before);
    if (at < 0) throw badRequest("Die Regel, vor die die neue kommen soll, gibt es in diesem Thema nicht.");
    const id = insertRule(db, input, order.length, topicId);
    order.splice(at, 0, id);
    setRulePositions(db, topicId, order);
    return id;
}

export function updateRule(db: Db, id: number, input: Partial<RuleInput> & { active?: boolean | undefined; topicId?: number | undefined }): void {
    const rule = requireRule(db, id);
    requireCategory(db, input.categoryId);
    requireAccounts(db, input.accountIds);
    // A target that lost the right to counter bookings stays as long as the action does not change
    if (input.create && input.create.accountId !== rule.create?.accountId) requireCreateTarget(db, input.create);
    const next = {
        name: input.name ?? rule.name,
        query: input.query ?? rule.query,
        categoryId: input.categoryId === undefined ? rule.categoryId : input.categoryId,
        accountIds: input.accountIds === undefined ? rule.accountIds : input.accountIds,
        extracts: input.extracts ?? rule.extracts,
        edits: input.edits ?? rule.edits,
        link: input.link === undefined ? rule.link : input.link,
        create: input.create === undefined ? rule.create : input.create,
    };
    // Only the combination tells whether a rule still has an action and every value a source
    const [issue] = ruleIssues(next);
    if (issue) throw badRequest(issue);
    // Switching a rule on or off leaves its document as it is
    const { id: _, topicId: __, position: ___, active: ____, supplied: _____, ...stored } = rule;
    if (JSON.stringify(normalizeRuleDocument(next)) !== JSON.stringify(normalizeRuleDocument(stored))) saveRule(db, id, next);
    if (input.active !== undefined) setRuleActive(db, id, input.active);
    if (input.topicId !== undefined && input.topicId !== rule.topicId) {
        inputTopic(db, input.topicId);
        setRulePositions(db, input.topicId, [...topicRuleIds(db, input.topicId), id]);
    }
}

export function deleteRule(db: Db, id: number): void {
    requireRule(db, id);
    removeRule(db, id);
}

/** Orders the rules of a topic, by default `firstTopic`; a rule of another topic among them moves here. */
export function orderRules(db: Db, ids: number[], topicId: number = firstTopic(db)): void {
    inputTopic(db, topicId);
    const all = new Set(loadRules(db).map((r) => r.id));
    const named = new Set(ids);
    if (named.size !== ids.length || ids.some((id) => !all.has(id)) || topicRuleIds(db, topicId).some((id) => !named.has(id)))
        throw badRequest("Die Reihenfolge muss alle Regeln des Themas genau einmal nennen.");
    setRulePositions(db, topicId, ids);
}

// ---------- Topics ----------

export const listTopics = (db: Db): RuleTopic[] => readTopics(db);

export function requireTopic(db: Db, id: number): RuleTopic {
    const topic = readTopics(db).find((t) => t.id === id);
    if (!topic) throw notFound("Thema");
    return topic;
}

/** A topic a request names besides its path. */
function inputTopic(db: Db, id: number): RuleTopic {
    const topic = readTopics(db).find((t) => t.id === id);
    if (!topic) throw badRequest("Dieses Thema gibt es nicht.");
    return topic;
}

function requireFreeName(db: Db, name: string, own?: number): void {
    const fold = (s: string) => s.toLocaleLowerCase("de-DE");
    if (readTopics(db).some((t) => t.id !== own && fold(t.name) === fold(name))) throw badRequest(`Das Thema „${name}“ gibt es schon.`);
}

export function createTopic(db: Db, input: { name: string; mode: RuleTopicMode }): number {
    requireFreeName(db, input.name);
    return insertTopic(db, input);
}

export function updateTopic(db: Db, id: number, input: { name?: string | undefined; mode?: RuleTopicMode | undefined; active?: boolean | undefined }): void {
    const topic = requireTopic(db, id);
    if (input.name !== undefined) requireFreeName(db, input.name, id);
    saveTopic(db, { id, name: input.name ?? topic.name, mode: input.mode ?? topic.mode, active: input.active ?? topic.active });
}

/** Deletes a topic; its rules go to `moveTo`, after those there. The last topic stays. */
export function deleteTopic(db: Db, id: number, moveTo: number | undefined): void {
    requireTopic(db, id);
    if (readTopics(db).length === 1) throw badRequest("Das letzte Thema lässt sich nicht löschen.");
    const own = topicRuleIds(db, id);
    if (own.length) {
        if (moveTo === undefined) throw badRequest("Das Thema hat noch Regeln. Wähle, in welches Thema sie kommen.");
        if (moveTo === id) throw badRequest("Bitte ein anderes Thema wählen.");
        inputTopic(db, moveTo);
        setRulePositions(db, moveTo, [...topicRuleIds(db, moveTo), ...own]);
    }
    removeTopic(db, id);
}

export function orderTopics(db: Db, ids: number[]): void {
    const all = new Set(readTopics(db).map((t) => t.id));
    if (ids.length !== all.size || new Set(ids).size !== ids.length || ids.some((id) => !all.has(id))) throw badRequest("Die Reihenfolge muss alle Themen genau einmal nennen.");
    setTopicPositions(db, ids);
}

// ---------- New bookings ----------

/** The result of the rules for new bookings, by id; nothing is written yet. */
export function evaluateNew(db: Db, ids: readonly number[]): Map<number, StoredOutcome> {
    const out = new Map<number, StoredOutcome>();
    if (!ids.length) return out;
    const topics = activeTopics(db);
    if (!someRule(topics, () => true)) return out;
    const book = ruleBookings(db);
    for (const b of liveBookings(db, ids)) {
        const outcome = evaluateTopics(topics, book(b));
        if (outcome) out.set(b.id, outcome);
    }
    return out;
}

/** Gives bookings without a category the one of their rule, except those in `skip`. */
export function writeRuleCategories(db: Db, results: ReadonlyMap<number, StoredOutcome>, skip: ReadonlySet<number> = new Set()): void {
    const insert = db.prepare(
        `INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id)
         SELECT t.id, ?, t.amount, 'rule', ? FROM transactions t
         WHERE t.id = ? AND NOT EXISTS (SELECT 1 FROM transaction_categories c WHERE c.transaction_id = t.id)`,
    );
    for (const [id, r] of results) if (r.category && !skip.has(id)) insert.run(r.category.id, r.category.rule.id, id);
}

/** Stores the texts of the rules where a field has no value yet. */
export function writeRuleTexts(db: Db, results: ReadonlyMap<number, StoredOutcome>): void {
    const insert = db.prepare("INSERT OR IGNORE INTO transaction_edits (transaction_id, field, value, source) VALUES (?, ?, ?, 'rule')");
    for (const [id, r] of results) {
        if (r.counterparty) insert.run(id, "counterparty", r.counterparty.value);
        if (r.remittance) insert.run(id, "remittance", r.remittance.value);
    }
}

/** The category of an outcome and the rule it is from, as a counter booking takes it over. */
export const categoryOf = (o: Pick<StoredOutcome, "category">): { id: number; ruleId: number } | null => o.category && { id: o.category.id, ruleId: o.category.rule.id };

/**
 * Gives each of these bookings the counter booking of the rules: linked to its other side, or made.
 * Links go in both directions: a booking that comes later is found by the rule of one stored before.
 */
export function counterByRules(db: Db, ids: readonly number[]): void {
    if (!ids.length) return;
    const topics = activeTopics(db);
    const links = someRule(topics, (r) => r.link !== null);
    if (!links && !someRule(topics, (r) => r.create !== null)) return;
    const book = ruleBookings(db);
    const asked = new Map(liveBookings(db, ids).map((b) => [b.id, b]));
    // All bookings of these amounts take part: what competes for a pair has the same amount
    const pool = links ? linkPool(db, book, [...new Set([...asked.values()].map((b) => Math.abs(b.amount)))]) : poolOf<Booking>([], book);
    const steps = counterSteps(pool, topics);
    const outcomes = new Map([...asked].map(([id, b]) => [id, evaluateTopics(topics, book(b))]));
    for (const [id, o] of outcomes) if (o?.counters.length) steps.set(id, o.counters);
    const target = createTargets(db);
    const plan = planCounters(pool, topics, steps, (id, step) => asked.has(id) && createSkip(asked.get(id)!, target(step.create.accountId)) === null);
    for (const p of plan.pairs) if (asked.has(p.id) || asked.has(p.other)) linkBookings(db, p.id, p.other, "rule", p.ruleId);
    for (const { id, step } of plan.creates) createCounterByRule(db, id, step.create.accountId, step.rule.id, categoryOf(outcomes.get(id)!));
}

// ---------- The payment a counter booking paid ----------

/**
 * "Zahlung suchen": per booking, the search of the rule that made its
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
    const target = queryTargets(db, SYSTEM);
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

