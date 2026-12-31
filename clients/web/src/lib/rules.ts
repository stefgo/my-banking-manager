// Ways into the rule pages from places without a router hook. The router registers itself here, so
// this file does not import it. A draft stays in memory only: it holds bank texts, which never go
// into a URL or the browser's storage.

import type { RuleCreate, RuleEdit, RuleExtract, RuleLink } from "@mbm/shared";

export interface RuleDraft {
    name?: string;
    query: string;
    categoryId: number | null;
    extracts?: RuleExtract[];
    edits: RuleEdit[];
    /** null: all accounts; empty: to be chosen. Missing: all accounts. */
    accountIds?: number[] | null;
    link?: RuleLink | null;
    create?: RuleCreate | null;
    /** In front of the rules further up that would take its hits, at first. */
    placeFirst?: boolean;
    /** The topic chosen at first; missing: the first one. */
    topicId?: number;
    /** What the user fills in first (see RuleForm). */
    gap?: "mandate" | "accounts" | null;
    /** A line above the form. */
    note?: string;
}

/** Changes the form shows on top of a stored rule, still to be checked and saved by the user. */
export interface RulePatch {
    extracts?: RuleExtract[];
    create?: RuleCreate | null;
    /** A line above the form. */
    note?: string;
}

export type RuleIntent = { kind: "draft"; draft: RuleDraft } | { kind: "edit"; ruleId: number; patch?: RulePatch };

/** What a run covers at first: a rule, a topic, or all rules that are on. */
export interface RunTarget {
    rule?: number;
    topic?: number;
}

let goRun: ((target: RunTarget) => void) | null = null;
let goRules: (() => void) | null = null;
let pending: RuleIntent | null = null;

export function registerRuleNavigation(run: (target: RunTarget) => void, rules: () => void): void {
    goRun = run;
    goRules = rules;
}

/** Opens the list of rules. */
export const openRules = (): void => goRules?.();

/** Opens the page that checks and runs the rules; nothing is written before it is confirmed. */
export const openRunRules = (target: RunTarget = {}): void => goRun?.(target);

/** Opens the rules with a filled-in form or with one rule being edited. */
export function openRuleForm(intent: RuleIntent): void {
    pending = intent;
    goRules?.();
}

/** What the rule page should open with; handed out once. */
export function takeRuleIntent(): RuleIntent | null {
    const intent = pending;
    pending = null;
    return intent;
}
