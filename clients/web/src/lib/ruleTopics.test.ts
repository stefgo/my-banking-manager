import { describe, expect, it } from "vitest";
import type { Rule, RuleTopic } from "@mbm/shared";
import { actingRules, movedTo, orderWith, rulesByTopic } from "./ruleTopics";

const topic = (id: number, active = true) => ({ id, name: `T${id}`, mode: "first", active, position: id }) as RuleTopic;
const rule = (id: number, topicId: number, active = true) => ({ id, topicId, active }) as Rule;

describe("rules by topic", () => {
    const rules = [rule(1, 1), rule(2, 2), rule(3, 1, false)];
    it("keeps both orders and shows a topic without rules", () => {
        expect(rulesByTopic([topic(2), topic(1), topic(3)], rules).map((g) => [g.topic.id, g.rules.map((r) => r.id)])).toEqual([[2, [2]], [1, [1, 3]], [3, []]]);
    });
    it("counts only rules that are on in a topic that is on", () => {
        expect(actingRules([topic(1), topic(2, false)], rules).map((r) => r.id)).toEqual([1]);
    });
});

describe("orderWith", () => {
    it("moves within a topic and in from another one", () => {
        expect(orderWith([1, 2, 3], 3, { id: 1, pos: "before" })).toEqual([3, 1, 2]);
        expect(orderWith([1, 2, 3], 1, { id: 2, pos: "after" })).toEqual([2, 1, 3]);
        expect(orderWith([1, 2], 9, { id: 1, pos: "after" })).toEqual([1, 9, 2]);
        expect(orderWith([], 9, null)).toEqual([9]);
    });
    it("tells when nothing changes", () => {
        expect(orderWith([1, 2], 1, { id: 2, pos: "before" })).toBeNull();
        expect(orderWith([1, 2], 1, { id: 1, pos: "after" })).toBeNull();
        expect(orderWith([1, 2], 2, null)).toBeNull();
    });
    it("moves an entry", () => expect(movedTo(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]));
});
