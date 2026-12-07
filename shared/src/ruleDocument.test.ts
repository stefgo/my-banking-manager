import { describe, expect, it } from "vitest";
import { normalizeRuleDocument, RULE_DOCUMENT_VERSION, RuleDocument, ruleRefs, upgradeRuleDocument } from "./ruleDocument.js";

const doc = (over: Partial<RuleDocument> = {}): RuleDocument => ({
    name: "",
    query: "rewe",
    categoryId: null,
    accountIds: null,
    groupIds: [],
    extracts: [],
    edits: [],
    link: null,
    create: null,
    ...over,
});

describe("ruleRefs", () => {
    it("names every category, account and group of a rule", () => {
        const all = doc({ categoryId: 5, accountIds: [3, 2], groupIds: [7], create: { accountId: 9, matchQuery: null } });
        expect(ruleRefs(all)).toEqual([
            { role: "category", categoryId: 5, accountId: null, groupId: null },
            { role: "scope", categoryId: null, accountId: 2, groupId: null },
            { role: "scope", categoryId: null, accountId: 3, groupId: null },
            { role: "scope", categoryId: null, accountId: null, groupId: 7 },
            { role: "create", categoryId: null, accountId: 9, groupId: null },
        ]);
        expect(ruleRefs(doc())).toEqual([]);
    });

    // A new field of the document may name a category, account or group: then ruleRefs must know it,
    // and the test above must set it. This list fails first.
    it("knows every field of the document", () => {
        expect(Object.keys(RuleDocument.shape).sort()).toEqual(["accountIds", "categoryId", "create", "edits", "extracts", "groupIds", "link", "name", "query"]);
        expect(Object.keys(RuleDocument.shape.create.unwrap().shape).sort()).toEqual(["accountId", "matchQuery"]);
        expect(Object.keys(RuleDocument.shape.link.unwrap().shape)).toEqual(["query"]);
    });
});

describe("the stored document", () => {
    it("keeps accounts and groups once each and in order, groups only with chosen accounts", () => {
        const base = { name: "", query: "x", categoryId: 1, extracts: [], edits: [], link: null };
        expect(normalizeRuleDocument({ ...base, accountIds: [4, 2, 4], groupIds: [9, 1, 9], create: { accountId: 3, matchQuery: "" } })).toMatchObject({
            accountIds: [2, 4],
            groupIds: [1, 9],
            create: { accountId: 3, matchQuery: null },
        });
        expect(normalizeRuleDocument({ ...base, accountIds: null, groupIds: [1], create: { accountId: 3 } })).toMatchObject({ accountIds: null, groupIds: [], create: { accountId: 3, matchQuery: null } });
    });

    it("reads its own version, leaves a newer one alone and refuses one that does not fit", () => {
        expect(upgradeRuleDocument(RULE_DOCUMENT_VERSION, doc())).toEqual(doc());
        expect(upgradeRuleDocument(RULE_DOCUMENT_VERSION + 1, { anything: true })).toBeNull();
        expect(() => upgradeRuleDocument(RULE_DOCUMENT_VERSION, { ...doc(), unknown: 1 })).toThrow();
    });
});
