// Use cases of rules.

import type { Change } from "../services/change.js";
import * as rulerun from "../services/rulerun.js";
import * as rules from "../services/rules.js";

export function createRule(c: Change, input: Parameters<typeof rules.createRule>[1]) {
    // Existing bookings change only once the user confirms the check of a run
    const id = rules.createRule(c.db, input);
    c.touch("rules");
    return rules.getRule(c.db, id);
}

export function updateRule(c: Change, id: number, input: Parameters<typeof rules.updateRule>[2]) {
    rules.updateRule(c.db, id, input);
    // Linked bookings show the rule's name
    c.touch("rules", "transactions");
    return rules.getRule(c.db, id);
}

export function deleteRule(c: Change, id: number): void {
    // Its name only: the search and the actions stay out of the log
    const { name } = rules.requireRule(c.db, id);
    rules.deleteRule(c.db, id);
    c.log("rule_deleted", name || null);
    c.touch("rules", "transactions");
}

export function orderRules(c: Change, ids: number[]): void {
    rules.orderRules(c.db, ids);
    c.touch("rules");
}

/** Applies the run the user checked. */
export function applyRules(c: Change, input: rulerun.ApplyInput) {
    const changed = rulerun.commitRuleRun(c.db, input, { before: (ids) => c.watch(ids), made: (ids) => c.made(ids) });
    // Counter bookings of the rules find their payment, older ones too (plans/herkunft-schritt-4b-5-6.md, B)
    for (const accountId of rules.linkPaidCounters(c.db, null)) c.assessFunding(accountId);
    if (changed) {
        // Each booking with what changed (plans/protokoll-umsatzaenderungen.md)
        c.log("rules_applied", null, `${changed} Umsätze`, { bookings: "watched" });
        // Counter bookings the run made change balances
        c.touch("accounts", "transactions", "categories", "rules");
    }
    return { changed };
}
