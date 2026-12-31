// What the rules do to a booking. Rules are grouped in topics, which all run from top to bottom. A
// rule hits when its account fits, its query matches and every value its actions need was found. In a
// topic of mode "first" only the first rule that hits acts, in one of mode "all" every one. For what
// they give, one order holds throughout: the uppermost rule with a category or a counter booking
// decides it, text changes build on each other. Conditions and extracts read the bank's values only,
// so whether a rule hits never depends on another one or on what is stored. Pure functions, shared by
// the server and the web client.

import { partKey, REST_PART, runKeywords, runSeparator } from "./importFormat.js";
import type { RuleEdit, RuleExtract, RuleLinkSeveral, RuleSourceField, RuleTopicMode } from "./schemas/banking.js";
import { cleanValue, parsePattern, parseTemplate, renderTemplate, runPattern, type PatternPart, type TemplatePart } from "./textExtract.js";
import { matchTxQuery, parseTxQuery, txQueryHas, txQueryParts, type TxQueryNode, type TxQueryTarget } from "./txquery.js";

export const RULE_MAX_EXTRACTS = 5;
export const RULE_MAX_EDITS = 10;
/** Longest stored texts, as for bookings by hand. */
export const RULE_FIELD_LIMITS = { counterparty: 140, remittance: 400 } as const;
/** Names a template can always use; they and `rest` cannot name a piece of a step. */
export const RULE_BUILTIN_VALUES = ["gegenseite", "zweck", "umsatzart"] as const;
const RESERVED = new Set<string>([...RULE_BUILTIN_VALUES, REST_PART]);

/** The bank's values of a booking, as conditions and extracts read them. */
export interface RuleBooking {
    accountId: number;
    counterpartyName: string;
    ultimateParty: string;
    remittance: string;
    bookingText: string;
    reference: string;
    mandateId: string;
    creditorId: string;
    target: TxQueryTarget;
}

export interface RuleDefinition {
    id: number;
    query: string;
    categoryId: number | null;
    /** null: every account. */
    accountIds: readonly number[] | null;
    extracts: readonly RuleExtract[];
    edits: readonly RuleEdit[];
    /** The action "Mit Gegenbuchung verknüpfen": the search for the other side; null or missing: none. */
    link?: RuleLinkDefinition | null;
    /** The action "Gegenbuchung anlegen": the account the counter booking goes to; null or missing: none. */
    create?: RuleCreateDefinition | null;
}

export interface RuleLinkDefinition {
    query: string;
    /** Where the search fits several bookings: "none" links nothing, "nearest" the one on the nearest day; missing: "none". */
    several?: RuleLinkSeveral;
}

export interface RuleCreateDefinition {
    accountId: number;
    /**
     * "Zahlung suchen": a search in the target account for the payment the counter booking paid,
     * relative to the counter booking (betrag:gegen, abstand, konto:gleich, {name}); null or missing: none.
     */
    matchQuery?: string | null;
}

type CompiledExtract = RuleExtract & { parsed?: readonly PatternPart[] };
type CompiledEdit =
    | { op: "set"; field: RuleEdit["field"]; template: readonly TemplatePart[] }
    | { op: "remove"; field: RuleEdit["field"]; text: string }
    | { op: "replace"; field: RuleEdit["field"]; text: string; template: readonly TemplatePart[] };

export interface CompiledRule<R extends RuleDefinition = RuleDefinition> {
    rule: R;
    node: TxQueryNode;
    accounts: ReadonlySet<number> | null;
    extracts: readonly CompiledExtract[];
    edits: readonly CompiledEdit[];
    /** The search for the other side of a pair; null without the action. */
    link: TxQueryNode | null;
    /** The search for the payment a counter booking paid; null without it. */
    paid: TxQueryNode | null;
    /** Pieces a later step or a template reads; the others stay in the rest of their step. */
    used: ReadonlySet<string>;
    needed: readonly string[];
}

export interface RuleResult<R extends RuleDefinition = RuleDefinition> {
    rule: R;
    categoryId: number | null;
    /** The new text; null where the rule leaves the text as it was. */
    counterparty: string | null;
    remittance: string | null;
    /** Every value the rule found, for the sample in the rule form. */
    values: Record<string, string>;
    /** The search for the other side, with the values it reads; null without the action. */
    link: { node: TxQueryNode; values: Record<string, string>; several: RuleLinkSeveral } | null;
    /** The account a counter booking goes to; null without the action. */
    create: RuleCreateDefinition | null;
    /**
     * The search for the payment the counter booking paid, with the values it reads; null without
     * it or where a value is missing (the counter booking is made all the same).
     */
    paid: { node: TxQueryNode; values: Record<string, string> } | null;
}

const piecesOf = (e: RuleExtract, parts: readonly PatternPart[] | undefined): string[] => {
    if (e.type === "pattern") return (parts ?? []).flatMap((p) => (p.k === "slot" ? [p.name] : []));
    return e.type === "separator" ? e.parts : e.keywords.map((k) => k.part);
};

/** The names of the pieces an extract gives; none while its pattern does not read. */
export function extractPieces(e: RuleExtract): string[] {
    if (e.type !== "pattern") return piecesOf(e, undefined);
    const parsed = parsePattern(e.pattern);
    return parsed.ok ? piecesOf(e, parsed.parts) : [];
}

const templatesOf = (e: RuleEdit): string[] => (e.op === "set" ? [e.value] : e.op === "replace" ? [e.with] : []);

/**
 * What is wrong with the extracts and actions of a rule, in words for the user; empty when sound.
 * `hasCategory` tells the numbering whether "Kategorie setzen" is listed, also while none is chosen.
 */
export function ruleIssues(
    rule: { categoryId?: number | null; extracts: readonly RuleExtract[]; edits: readonly RuleEdit[]; link?: RuleLinkDefinition | null; create?: RuleCreateDefinition | null },
    hasCategory = rule.categoryId != null,
): string[] {
    const issues: string[] = [];
    // Actions are numbered as the form lists them: extracts, text changes, category, link or create
    if (rule.link && rule.create) issues.push("Eine Regel legt die Gegenbuchung entweder an oder verknüpft sie, nicht beides.");
    if (rule.categoryId == null && !rule.edits.length && !rule.link && !rule.create)
        issues.push(rule.extracts.length ? "Ausschnitte allein ändern nichts: Setze sie in einer Aktion ein oder setze eine Kategorie." : "Die Regel braucht mindestens eine Aktion.");
    const steps = new Map<string, Set<string>>();
    const names = new Set<string>();
    rule.extracts.forEach((e, i) => {
        const where = `Aktion ${i + 1}`;
        if (steps.has(e.id)) issues.push(`${where}: Die Kennung „${e.id}“ gibt es schon.`);
        if ("step" in e.input) {
            const known = steps.get(e.input.step);
            if (!known) issues.push(`${where} liest aus einer unbekannten Aktion.`);
            else if (e.input.part !== REST_PART && !known.has(e.input.part)) issues.push(`${where} liest den unbekannten Ausschnitt „${e.input.part}“.`);
        }
        let parts: readonly PatternPart[] | undefined;
        if (e.type === "pattern") {
            const parsed = parsePattern(e.pattern);
            if (parsed.ok) parts = parsed.parts;
            else issues.push(`${where}: ${parsed.error}`);
        }
        const pieces = piecesOf(e, parts);
        for (const name of pieces) {
            if (RESERVED.has(name)) issues.push(`${where}: Der Name „${name}“ ist reserviert.`);
            else if (names.has(name)) issues.push(`${where}: Den Namen „${name}“ gibt es schon.`);
            names.add(name);
        }
        steps.set(e.id, new Set(pieces));
    });
    rule.edits.forEach((edit, i) => {
        const where = `Aktion ${rule.extracts.length + i + 1}`;
        for (const src of templatesOf(edit)) {
            const parsed = parseTemplate(src);
            if (!parsed.ok) {
                issues.push(`${where}: ${parsed.error}`);
                continue;
            }
            for (const p of parsed.parts) {
                if (p.k !== "value" || names.has(p.name) || (RULE_BUILTIN_VALUES as readonly string[]).includes(p.name)) continue;
                issues.push(p.name === REST_PART ? `${where}: Der Rest lässt sich nicht einsetzen.` : `${where}: Den Ausschnitt „${p.name}“ gibt es nicht.`);
            }
        }
    });
    const searches = [...(rule.link ? [rule.link.query] : []), ...(rule.create?.matchQuery ? [rule.create.matchQuery] : [])];
    for (const search of searches) {
        const where = `Aktion ${rule.extracts.length + rule.edits.length + (hasCategory ? 1 : 0) + 1}`;
        const parsed = parseTxQuery(search, { mode: "counter" });
        if (!parsed.ok) issues.push(`${where}: ${parsed.error}`);
        else if (search !== rule.link?.query && txQueryHas(parsed.query, ["ibanOpposite", "sameReference"])) issues.push(`${where}: iban:gegen und referenz:gegen gehen nur beim Verknüpfen, nicht bei „Zahlung suchen“.`);
        else
            for (const name of txQueryParts(parsed.query)) {
                if (names.has(name) || (RULE_BUILTIN_VALUES as readonly string[]).includes(name)) continue;
                issues.push(name === REST_PART ? `${where}: Der Rest lässt sich nicht einsetzen.` : `${where}: Den Ausschnitt „${name}“ gibt es nicht.`);
            }
    }
    return issues;
}

/** Prepares a rule once per operation; null when a stored rule no longer reads, it then hits nothing. */
export function compileRule<R extends RuleDefinition>(rule: R): CompiledRule<R> | null {
    const query = parseTxQuery(rule.query, { mode: "rule" });
    if (!query.ok || !query.query || ruleIssues(rule).length) return null;
    const extracts: CompiledExtract[] = rule.extracts.map((e) => {
        if (e.type !== "pattern") return e;
        const p = parsePattern(e.pattern);
        return { ...e, parsed: p.ok ? p.parts : [] };
    });
    const template = (src: string): TemplatePart[] => {
        const t = parseTemplate(src);
        return t.ok ? t.parts : [];
    };
    const edits = rule.edits.map((e): CompiledEdit => {
        if (e.op === "set") return { op: "set", field: e.field, template: template(e.value) };
        if (e.op === "remove") return { op: "remove", field: e.field, text: e.text };
        return { op: "replace", field: e.field, text: e.text, template: template(e.with) };
    });
    const linkQuery = rule.link ? parseTxQuery(rule.link.query, { mode: "counter" }) : null;
    if (linkQuery && (!linkQuery.ok || !linkQuery.query)) return null;
    const link = linkQuery?.ok ? linkQuery.query : null;
    // A search for the payment that does not read leaves the counter booking without one, it is no reason to hit nothing
    const paidQuery = rule.create?.matchQuery ? parseTxQuery(rule.create.matchQuery, { mode: "counter" }) : null;
    const paid = paidQuery?.ok ? paidQuery.query : null;
    const needed = [...new Set([...edits.flatMap((e) => (e.op === "remove" ? [] : e.template.flatMap((p) => (p.k === "value" ? [p.name] : [])))), ...txQueryParts(link)])];
    const stepOf = new Map(extracts.flatMap((e) => piecesOf(e, e.parsed).map((n) => [n, e.id] as const)));
    const used = new Set<string>();
    for (const n of needed) if (stepOf.has(n)) used.add(partKey(stepOf.get(n)!, n));
    for (const n of txQueryParts(paid)) if (stepOf.has(n)) used.add(partKey(stepOf.get(n)!, n));
    for (const e of extracts) if ("step" in e.input && e.input.part !== REST_PART) used.add(partKey(e.input.step, e.input.part));
    return { rule, node: query.query, accounts: rule.accountIds ? new Set(rule.accountIds) : null, extracts, edits, link, paid, used, needed };
}

export const compileRules = <R extends RuleDefinition>(rules: readonly R[]): CompiledRule<R>[] => rules.flatMap((r) => compileRule(r) ?? []);

function sourceText(b: RuleBooking, field: RuleSourceField): string {
    switch (field) {
        case "party":
            return b.ultimateParty || b.counterpartyName;
        case "ultimateParty":
            return b.ultimateParty;
        case "counterpartyName":
            return b.counterpartyName;
        case "remittance":
            return b.remittance;
        case "bookingText":
            return b.bookingText;
        case "reference":
            return b.reference;
        case "mandateId":
            return b.mandateId;
        case "creditorId":
            return b.creditorId;
    }
}

/** All values of the steps: pieces by name, and every piece by step for later steps. */
function runExtracts(c: CompiledRule, b: RuleBooking): { named: Map<string, string>; byPart: Map<string, string> } {
    const named = new Map<string, string>();
    const byPart = new Map<string, string>();
    for (const e of c.extracts) {
        const text = "field" in e.input ? sourceText(b, e.input.field) : (byPart.get(partKey(e.input.step, e.input.part)) ?? "");
        const isUsed = (part: string) => c.used.has(partKey(e.id, part));
        if (e.type === "keywords") runKeywords(text, e, isUsed, byPart);
        else if (e.type === "separator") runSeparator(text, e, isUsed, byPart);
        else {
            const m = runPattern(e.parsed ?? [], text);
            if (m) {
                for (const [name, value] of m.values) byPart.set(partKey(e.id, name), value);
                byPart.set(partKey(e.id, REST_PART), `${text.slice(0, m.start)} ${text.slice(m.end)}`.trim());
            }
        }
        for (const name of piecesOf(e, e.parsed)) {
            const value = byPart.get(partKey(e.id, name));
            if (value) named.set(name, value);
        }
    }
    return { named, byPart };
}

/** Replaces or removes fixed text whatever its case; `with` is inserted as it is. */
function replaceText(value: string, text: string, by: string): string {
    if (!text) return value;
    const lower = value.toLowerCase();
    const needle = text.toLowerCase();
    // Lower case can change the length of a few characters; such a text is compared exactly
    const [hay, find] = lower.length === value.length && needle.length === text.length ? [lower, needle] : [value, text];
    let out = "";
    let from = 0;
    for (let at = hay.indexOf(find); at >= 0; at = hay.indexOf(find, from)) {
        out += value.slice(from, at) + by;
        from = at + find.length;
    }
    return out + value.slice(from);
}

function applyEdits(c: CompiledRule, field: RuleEdit["field"], start: string, value: (name: string) => string | undefined): string | null {
    let current = start;
    for (const e of c.edits) {
        if (e.field !== field) continue;
        let next: string;
        if (e.op === "remove") next = replaceText(current, e.text, "");
        else {
            const filled = renderTemplate(e.template, value);
            if (filled === null) return null;
            next = e.op === "set" ? filled : replaceText(current, e.text, filled);
        }
        // A step that leaves nothing is skipped, the value before it stays
        const clean = cleanValue(next, RULE_FIELD_LIMITS[field]);
        if (clean) current = clean;
    }
    return current;
}

const accountFits = (c: CompiledRule, b: RuleBooking): boolean => !c.accounts || c.accounts.has(b.accountId);

/** Does a rule's account and query fit this booking? */
export const ruleConditionHits = (c: CompiledRule, b: RuleBooking): boolean => accountFits(c, b) && matchTxQuery(c.node, b.target);

/** The texts a rule changes, as the rules before it left them. */
export type RuleTexts = Record<RuleEdit["field"], string>;

export const bankTexts = (b: RuleBooking): RuleTexts => ({ counterparty: b.ultimateParty || b.counterpartyName, remittance: b.remittance });

/** The result of one rule; null when it does not hit. Its text changes start from `texts`, by default the bank's. */
export function evaluateRule<R extends RuleDefinition>(c: CompiledRule<R>, b: RuleBooking, texts: RuleTexts = bankTexts(b)): RuleResult<R> | null {
    if (!ruleConditionHits(c, b)) return null;
    const { named } = runExtracts(c, b);
    const party = b.ultimateParty || b.counterpartyName;
    const builtin: Record<string, string> = { gegenseite: party, zweck: b.remittance, umsatzart: b.bookingText };
    const value = (name: string) => named.get(name) ?? (Object.hasOwn(builtin, name) ? builtin[name] : undefined);
    // A value an action needs is missing or empty: the rule does not hit at all
    if (c.needed.some((n) => !value(n))) return null;
    const hasEdit = (field: RuleEdit["field"]) => c.edits.some((e) => e.field === field);
    const result = (field: RuleEdit["field"]): string | null => {
        if (!hasEdit(field)) return null;
        const out = applyEdits(c, field, texts[field], value);
        return out === null || foldExact(out) === foldExact(texts[field]) ? null : out;
    };
    return {
        rule: c.rule,
        categoryId: c.rule.categoryId,
        counterparty: result("counterparty"),
        remittance: result("remittance"),
        values: Object.fromEntries(named),
        link: c.link ? { node: c.link, values: Object.fromEntries(txQueryParts(c.link).map((n) => [n, value(n)!])), several: c.rule.link?.several ?? "none" } : null,
        create: c.rule.create ?? null,
        paid: paidSearch(c.paid, value),
    };
}

/** The search for the payment with its values; null without it or where one is missing or empty. */
function paidSearch(node: TxQueryNode | null, value: (name: string) => string | undefined): RuleResult["paid"] {
    if (!node) return null;
    const names = txQueryParts(node);
    if (names.some((n) => !value(n))) return null;
    return { node, values: Object.fromEntries(names.map((n) => [n, value(n)!])) };
}

/** Texts count as equal when only surrounding or repeated spaces differ. */
const foldExact = (s: string): string => s.replace(/\s+/g, " ").trim();

// ---------- Topics ----------

export interface CompiledTopic<R extends RuleDefinition = RuleDefinition> {
    id: number;
    mode: RuleTopicMode;
    rules: readonly CompiledRule<R>[];
}

/** The topics that are on, in the order given, each with its active rules. */
export const compileTopics = <R extends RuleDefinition & { topicId: number; active: boolean }>(topics: readonly { id: number; mode: RuleTopicMode; active: boolean }[], rules: readonly R[]): CompiledTopic<R>[] =>
    topics.filter((t) => t.active).map((t) => ({ id: t.id, mode: t.mode, rules: compileRules(rules.filter((r) => r.active && r.topicId === t.id)) }));

/** A counter booking a rule offers: a search for the other side, or an account to make it in. */
export type RuleCounterStep<R extends RuleDefinition = RuleDefinition> =
    | { kind: "link"; rule: R; link: NonNullable<RuleResult["link"]> }
    | { kind: "create"; rule: R; create: RuleCreateDefinition; paid: RuleResult["paid"] };

/** What all topics together make of a booking, each part with the rule it is from. */
export interface RuleOutcome<R extends RuleDefinition = RuleDefinition> {
    /** Rules with a part in it, in their order; one whose actions rules above had all decided is missing. */
    acting: R[];
    category: { id: number; rule: R } | null;
    /** The new text and the rules that changed it, the last one last; null where the bank's value stays. */
    counterparty: { value: string; rules: R[] } | null;
    remittance: { value: string; rules: R[] } | null;
    /** In their order: a search that finds nothing leaves it to the next. Nothing follows a "create". */
    counters: RuleCounterStep<R>[];
}

const decidedCreate = <R extends RuleDefinition>(o: RuleOutcome<R>): R | null => o.counters.find((s) => s.kind === "create")?.rule ?? null;

/** The rule further up that decided everything rule `r` could give; null while `r` still has a part. */
export function decidedBy<R extends RuleDefinition>(r: RuleDefinition, above: RuleOutcome<R> | null): R | null {
    if (!above || r.edits.length) return null;
    const counter = r.link || r.create;
    // A draft without an action: nothing to decide yet
    if (r.categoryId === null && !counter) return null;
    const byCategory = above.category?.rule ?? null;
    const byCreate = decidedCreate(above);
    if (r.categoryId !== null && !byCategory) return null;
    if (counter && !byCreate) return null;
    return r.categoryId !== null ? byCategory : byCreate;
}

/** A rule that hits a booking, with what it gives and what a rule further up had decided before. */
export interface RuleStep<R extends RuleDefinition = RuleDefinition> {
    topicId: number;
    rule: R;
    /** The rule that ended the topic before this one's turn; then it gives nothing. */
    skippedBy: R | null;
    category: { id: number; takenBy: R | null } | null;
    /** The text after this rule; null where it changes nothing. */
    counterparty: string | null;
    remittance: string | null;
    counter: RuleCounterStep<R> | null;
    /** The rule further up that makes the counter booking whatever the searches find. */
    counterTakenBy: R | null;
}

/** Runs the topics in their order; null when no rule hits. `trace` receives every rule that hits, also those without a part. */
export function evaluateTopics<R extends RuleDefinition>(topics: readonly CompiledTopic<R>[], b: RuleBooking, trace?: RuleStep<R>[]): RuleOutcome<R> | null {
    let out: RuleOutcome<R> | null = null;
    const bank = bankTexts(b);
    const texts = { ...bank };
    for (const topic of topics) {
        let ended: R | null = null;
        for (const c of topic.rules) {
            const r = evaluateRule(c, b, texts);
            if (!r) continue;
            const step: RuleStep<R> = { topicId: topic.id, rule: c.rule, skippedBy: ended, category: null, counterparty: null, remittance: null, counter: null, counterTakenBy: null };
            trace?.push(step);
            if (ended) continue;
            out ??= { acting: [], category: null, counterparty: null, remittance: null, counters: [] };
            if (!decidedBy(c.rule, out)) out.acting.push(c.rule);
            if (r.categoryId !== null) {
                step.category = { id: r.categoryId, takenBy: out.category?.rule ?? null };
                out.category ??= { id: r.categoryId, rule: c.rule };
            }
            for (const field of ["counterparty", "remittance"] as const) {
                const value = r[field];
                if (value === null) continue;
                texts[field] = value;
                step[field] = value;
                // Changed back to what the bank sent: nothing to store
                out[field] = foldExact(value) === foldExact(bank[field]) ? null : { value, rules: [...(out[field]?.rules ?? []), c.rule] };
            }
            const counter: RuleCounterStep<R> | null = r.link ? { kind: "link", rule: c.rule, link: r.link } : r.create ? { kind: "create", rule: c.rule, create: r.create, paid: r.paid } : null;
            if (counter) {
                step.counter = counter;
                step.counterTakenBy = decidedCreate(out);
                if (!step.counterTakenBy) out.counters.push(counter);
            }
            if (topic.mode === "first") {
                if (!trace) break;
                ended = c.rule;
            }
        }
    }
    return out;
}
