// Rules as stored (migration 0042): a document per rule (RuleDocument in shared) and what it names
// in rule_refs. Only this module writes both tables: `saveRule` keeps the references in step with
// the document, and `releaseRuleRefs` frees a category or an account before it goes.
// rule_refs has no delete rule, so a way of deleting that
// forgets it fails instead of leaving a rule that names something gone. A test looks for writes
// elsewhere.

import { normalizeRuleDocument, RULE_DOCUMENT_VERSION, ruleHasAction, ruleRefs, ruleScopeEmpty, upgradeRuleDocument, type RuleDocument } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";

/** A stored rule: its document, its place in the order and whether it is on. */
export interface RuleRecord {
    id: number;
    position: number;
    active: boolean;
    doc: RuleDocument;
}

interface Row {
    id: number;
    position: number;
    active: number;
    definition: string;
    version: number;
}

/** SQL: the name of rule `alias` as a link shows it, or its query when it has none. */
export const ruleName = (alias: string): string => `COALESCE(NULLIF(json_extract(${alias}.definition, '$.name'), ''), json_extract(${alias}.definition, '$.query'))`;

/** The name of every rule as a link shows it (`ruleName`), by id. */
export function ruleNames(db: Db): Map<number, string> {
    const rows = db.prepare(`SELECT r.id, ${ruleName("r")} AS name FROM rules r`).all() as { id: number; name: string | null }[];
    return new Map(rows.flatMap((r) => (r.name === null ? [] : [[r.id, r.name] as [number, string]])));
}

/** SQL: rule `alias` makes counter bookings and searches the payment each paid ("Zahlung suchen"). */
export const searchesPayment = (alias: string): string => `json_extract(${alias}.definition, '$.create.matchQuery') IS NOT NULL`;

const toRecord = (r: Row): RuleRecord | null => {
    const doc = upgradeRuleDocument(r.version, JSON.parse(r.definition));
    return doc && { id: r.id, position: r.position, active: r.active === 1, doc };
};

/** The rules in their order; a rule of a format newer than this server knows is left out. */
export function readRules(db: Db, activeOnly = false): RuleRecord[] {
    const rows = db.prepare(`SELECT id, position, active, definition, version FROM rules ${activeOnly ? "WHERE active = 1" : ""} ORDER BY position, id`).all() as Row[];
    return rows.flatMap((r) => toRecord(r) ?? []);
}

/** Writes the references of rule `id` anew from `doc`. */
function writeRefs(db: Db, id: number, doc: RuleDocument): void {
    db.prepare("DELETE FROM rule_refs WHERE rule_id = ?").run(id);
    const add = db.prepare("INSERT INTO rule_refs (rule_id, role, category_id, account_id) VALUES (?, ?, ?, ?)");
    for (const r of ruleRefs(doc)) add.run(id, r.role, r.categoryId, r.accountId);
}

/** Stores a new rule, switched on, at `position`; returns its id. */
export function insertRule(db: Db, document: Parameters<typeof normalizeRuleDocument>[0], position: number): number {
    const doc = normalizeRuleDocument(document);
    return db.transaction(() => {
        const at = nowIso();
        const id = Number(
            db.prepare("INSERT INTO rules (position, active, definition, version, created_at, updated_at) VALUES (?, 1, ?, ?, ?, ?)").run(position, JSON.stringify(doc), RULE_DOCUMENT_VERSION, at, at)
                .lastInsertRowid,
        );
        writeRefs(db, id, doc);
        return id;
    })();
}

/** Stores the document of rule `id`, with its references. */
export function saveRule(db: Db, id: number, document: Parameters<typeof normalizeRuleDocument>[0]): void {
    const doc = normalizeRuleDocument(document);
    db.transaction(() => {
        db.prepare("UPDATE rules SET definition = ?, version = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(doc), RULE_DOCUMENT_VERSION, nowIso(), id);
        writeRefs(db, id, doc);
    })();
}

export function setRuleActive(db: Db, id: number, active: boolean): void {
    db.prepare("UPDATE rules SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
}

/** Puts the rules in the order of `ids`. */
export function setRulePositions(db: Db, ids: readonly number[]): void {
    const stmt = db.prepare("UPDATE rules SET position = ? WHERE id = ?");
    ids.forEach((id, i) => stmt.run(i, id));
}

export function removeRule(db: Db, id: number): void {
    db.prepare("DELETE FROM rules WHERE id = ?").run(id);
}

/**
 * Before categories or accounts go: the rules naming them let go (E12). Call it while they are still
 * in place.
 * - a category: the rule sets `moveTo` instead, without one it sets none
 * - an account: it leaves the scope, and "Gegenbuchung anlegen" into it goes
 * A rule left without an action or without any account in its scope is switched off.
 */
export function releaseRuleRefs(db: Db, what: { categories?: readonly number[]; moveTo?: number | null; accounts?: readonly number[] }): void {
    const categories = new Set(what.categories ?? []);
    const accounts = new Set(what.accounts ?? []);
    if (!categories.size && !accounts.size) return;
    const json = (ids: Set<number>) => JSON.stringify([...ids]);
    const ruleIds = (
        db
            .prepare(
                `SELECT DISTINCT rule_id AS id FROM rule_refs
                 WHERE category_id IN (SELECT value FROM json_each(?)) OR account_id IN (SELECT value FROM json_each(?))
                 ORDER BY rule_id`,
            )
            .all(json(categories), json(accounts)) as { id: number }[]
    ).map((r) => r.id);
    if (!ruleIds.length) return;
    const read = db.prepare("SELECT id, position, active, definition, version FROM rules WHERE id = ?");
    for (const id of ruleIds) {
        const rule = toRecord(read.get(id) as Row);
        if (!rule) throw new Error(`Rule ${id} has a format this server does not know.`);
        const { doc } = rule;
        const next = normalizeRuleDocument({
            ...doc,
            categoryId: doc.categoryId !== null && categories.has(doc.categoryId) ? (what.moveTo ?? null) : doc.categoryId,
            accountIds: doc.accountIds?.filter((a) => !accounts.has(a)) ?? null,
            create: doc.create !== null && accounts.has(doc.create.accountId) ? null : doc.create,
        });
        saveRule(db, id, next);
        if (rule.active && (!ruleHasAction(next) || ruleScopeEmpty(next))) setRuleActive(db, id, false);
    }
}
