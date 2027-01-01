// Use cases of rules.

import type { Change } from "../services/change.js";
import * as rulerun from "../services/rulerun.js";
import * as rules from "../services/rules.js";
import { restoreSupplied } from "../services/suppliedrules.js";

export function createRule(c: Change, input: Parameters<typeof rules.createRule>[1]) {
    // Existing bookings change only once the user confirms the check of a run
    const id = rules.createRule(c.db, input);
    c.touch("rules");
    return rules.requireRule(c.db, id);
}

export function updateRule(c: Change, id: number, input: Parameters<typeof rules.updateRule>[2]) {
    rules.updateRule(c.db, id, input);
    // Linked bookings show the rule's name
    c.touch("rules", "transactions");
    return rules.requireRule(c.db, id);
}

export function deleteRule(c: Change, id: number): void {
    // Its name only: the search and the actions stay out of the log
    const { name } = rules.requireRule(c.db, id);
    rules.deleteRule(c.db, id);
    c.log("rule_deleted", name || null);
    c.touch("rules", "transactions");
}

/** "Mitgelieferte Regeln wiederherstellen": those that were deleted; changed ones stay as they are. */
export function restoreRules(c: Change): { restored: number } {
    const restored = restoreSupplied(c.db);
    if (restored) c.touch("rules");
    return { restored };
}

export function orderRules(c: Change, input: { ids: number[]; topicId?: number | undefined }): void {
    rules.orderRules(c.db, input.ids, input.topicId);
    c.touch("rules");
}

export function createTopic(c: Change, input: Parameters<typeof rules.createTopic>[1]) {
    const id = rules.createTopic(c.db, input);
    c.touch("rules");
    return rules.requireTopic(c.db, id);
}

export function updateTopic(c: Change, id: number, input: Parameters<typeof rules.updateTopic>[2]) {
    rules.updateTopic(c.db, id, input);
    c.touch("rules");
    return rules.requireTopic(c.db, id);
}

export function deleteTopic(c: Change, id: number, moveTo: number | undefined): void {
    rules.deleteTopic(c.db, id, moveTo);
    c.touch("rules");
}

export function orderTopics(c: Change, ids: number[]): void {
    rules.orderTopics(c.db, ids);
    c.touch("rules");
}

/** Applies the run the user checked. */
export function applyRules(c: Change, input: rulerun.ApplyInput) {
    const changed = rulerun.commitRuleRun(c.db, input, { before: (ids) => c.watch(ids), made: (ids) => c.made(ids) });
    // Counter bookings of the rules find their payment, older ones too
    for (const accountId of rules.linkPaidCounters(c.db, null)) c.assessFunding(accountId);
    if (changed) {
        // Each booking with what changed
        c.log("rules_applied", null, `${changed} Umsätze`, { bookings: "watched" });
        // Counter bookings the run made change balances
        c.touch("accounts", "transactions", "categories", "rules");
    }
    return { changed };
}
