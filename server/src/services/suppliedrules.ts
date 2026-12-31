// The rules MBM comes with: they link the two sides of a move between own accounts. Migration 0064
// puts them in place; here they are for making a deleted one anew. The user may change, move or
// switch them off like any other; `rules.supplied` keeps track of which is which.

import { SUPPLIED_RULES, type RuleDocument, type SuppliedRuleKey } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { insertRule, insertTopic, readRules, readTopics, setRulePositions, setTopicPositions, topicRuleIds } from "./rulestore.js";

export const SUPPLIED_TOPIC = "Umbuchungen";

const link = (name: string, query: string): RuleDocument => ({
    name,
    // Only the debit searches; without a sign the amount would count for both directions
    query: "betrag<=-0,01",
    categoryId: null,
    accountIds: null,
    extracts: [],
    edits: [],
    link: { query, several: "nearest" },
    create: null,
});

export const SUPPLIED: Record<SuppliedRuleKey, RuleDocument> = {
    "transfer-reference": link("Umbuchung mit gleicher Referenz", "konto:anders iban:gegen referenz:gegen abstand:10"),
    "transfer-iban": link("Umbuchung mit IBAN", "konto:anders iban:gegen abstand:5"),
};

/** The topic for the supplied rules: where one of them is, or one of that name, as long as all its rules act; else a new one above all others. */
function suppliedTopic(db: Db): number {
    const topics = readTopics(db);
    const rules = readRules(db);
    const all = topics.filter((t) => t.mode === "all");
    const known = all.find((t) => rules.some((r) => r.topicId === t.id && r.supplied !== null)) ?? all.find((t) => t.name === SUPPLIED_TOPIC);
    if (known) return known.id;
    const taken = new Set(topics.map((t) => t.name.toLocaleLowerCase("de-DE")));
    let name = SUPPLIED_TOPIC;
    for (let n = 2; taken.has(name.toLocaleLowerCase("de-DE")); n++) name = `${SUPPLIED_TOPIC} ${n}`;
    const id = insertTopic(db, { name, mode: "all" });
    setTopicPositions(db, [id, ...topics.map((t) => t.id)]);
    return id;
}

/** Makes the supplied rules that are gone anew, each in front of those that come after it; returns their number. */
export function restoreSupplied(db: Db): number {
    const there = new Set(readRules(db).map((r) => r.supplied));
    const missing = SUPPLIED_RULES.filter((k) => !there.has(k));
    if (!missing.length) return 0;
    const topicId = suppliedTopic(db);
    for (const key of missing) {
        const id = insertRule(db, SUPPLIED[key], 0, topicId, key);
        const order = topicRuleIds(db, topicId).filter((x) => x !== id);
        const after = new Set<string | null>(SUPPLIED_RULES.slice(SUPPLIED_RULES.indexOf(key) + 1));
        const next = readRules(db).find((r) => r.topicId === topicId && r.supplied !== null && after.has(r.supplied));
        order.splice(next ? order.indexOf(next.id) : order.length, 0, id);
        setRulePositions(db, topicId, order);
    }
    return missing.length;
}
