// The topics of the rules as the pages show them, and moving rules within and between them.

import type { Rule, RuleTopic, RuleTopicMode } from "@mbm/shared";

export const TOPIC_MODE_TEXT: Record<RuleTopicMode, string> = { first: "Nur die erste passende Regel wirkt", all: "Alle passenden Regeln wirken" };

export interface TopicRules {
    topic: RuleTopic;
    rules: Rule[];
}

/** Each topic with its rules, both in their order. */
export const rulesByTopic = (topics: readonly RuleTopic[], rules: readonly Rule[]): TopicRules[] => topics.map((topic) => ({ topic, rules: rules.filter((r) => r.topicId === topic.id) }));

/** The rules that act: switched on, in a topic that is on. */
export const actingRules = (topics: readonly RuleTopic[], rules: readonly Rule[]): Rule[] => {
    const on = new Set(topics.filter((t) => t.active).map((t) => t.id));
    return rules.filter((r) => r.active && on.has(r.topicId));
};

/**
 * The ids of a topic after rule `id`, from there or another topic, moved in front of or behind rule
 * `at`, or to the end without one; null when nothing changes.
 */
export function orderWith(ids: readonly number[], id: number, at: { id: number; pos: "before" | "after" } | null): number[] | null {
    if (at?.id === id) return null;
    const next = ids.filter((x) => x !== id);
    const i = at ? next.indexOf(at.id) + (at.pos === "after" ? 1 : 0) : next.length;
    next.splice(i, 0, id);
    return next.length === ids.length && next.every((x, n) => x === ids[n]) ? null : next;
}

/** `list` with the entry at `from` moved to `to`. */
export function movedTo<T>(list: readonly T[], from: number, to: number): T[] {
    const next = [...list];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m!);
    return next;
}
