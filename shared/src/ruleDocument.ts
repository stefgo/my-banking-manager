// A rule as the server stores it (rules.definition, migration 0042): the fields the rule form edits,
// with the names of the API. Position, on or off and the times stay outside, so that ordering or
// switching a rule off does not rewrite it.
//
// Format (E14): the document carries a version. A new field with a default needs no migration, the
// schema fills it in when reading. A change older documents no longer fit is a migration that
// rewrites them through `upgradeRuleDocument`. A document of a version the server does not know is
// left alone.

import { z } from "zod";
import { Id } from "./schemas/common.js";
import { RuleEdit, RuleExtract, RuleLinkSeveral, SuppliedRuleKey } from "./schemas/banking.js";

/** The version of the format `RuleDocument` describes. */
export const RULE_DOCUMENT_VERSION = 2;

// The values were checked when the rule was saved; reading takes them as they are
export const RuleDocument = z.strictObject({
    name: z.string(),
    query: z.string().describe("Search syntax of the transaction list"),
    categoryId: Id.nullable(),
    accountIds: z.array(Id).nullable().describe("null: all accounts. Empty only when every chosen account was deleted"),
    extracts: z.array(RuleExtract),
    edits: z.array(RuleEdit),
    link: z
        .strictObject({ query: z.string().describe("Search for the other side"), several: RuleLinkSeveral.default("none") })
        .nullable()
        .describe("null: the rule links nothing"),
    create: z
        .strictObject({
            accountId: Id.describe("Account the counter booking goes to"),
            matchQuery: z.string().nullable().describe("Search for the payment the booking paid; null: none"),
        })
        .nullable()
        .describe("null: the rule makes no counter booking"),
});
export type RuleDocument = z.infer<typeof RuleDocument>;

/** Version 1, until migration 0061: a rule could name account groups as well, each with the groups below it. */
export const RuleDocumentV1 = RuleDocument.extend({ groupIds: z.array(Id) });
export type RuleDocumentV1 = z.infer<typeof RuleDocumentV1>;

/** A rule as the API gives it: its document, its place and state. What it hits today is in RuleCounts. */
export const Rule = RuleDocument.extend({
    id: Id,
    topicId: Id.describe("The topic it belongs to"),
    position: z.number().int().describe("Place among the rules of its topic"),
    supplied: SuppliedRuleKey.nullable().describe("Which of the rules MBM comes with it is, also after changes; null: one of the user's own"),
    active: z.boolean(),
});
export type Rule = z.infer<typeof Rule>;

/** What a rule hits today; working it out goes through every booking. */
export const RuleCounts = z.object({
    ruleId: Id,
    hits: z.number().int().describe("Bookings the rule hits"),
    wins: z.number().int().describe("Bookings it has a part in: it and its topic are on, no rule above in a topic of mode first hits, and rules above left it something to decide"),
    given: z
        .object({
            categories: z.number().int().describe("Bookings that carry its category"),
            linked: z.number().int().describe("Pairs it linked"),
            created: z.number().int().describe("Counter bookings it made"),
        })
        .describe("What stands in the bookings from it today; which rule changed a text is not stored"),
});
export type RuleCounts = z.infer<typeof RuleCounts>;

const sortedIds = (ids: readonly number[]): number[] => [...new Set(ids)].sort((a, b) => a - b);

/**
 * The document of a rule as stored: accounts once each, in order; a payment search without text is none.
 */
export function normalizeRuleDocument(d: {
    name: string;
    query: string;
    categoryId: number | null;
    accountIds: readonly number[] | null;
    extracts: readonly RuleExtract[];
    edits: readonly RuleEdit[];
    link: { query: string; several?: RuleLinkSeveral | undefined } | null;
    create: { accountId: number; matchQuery?: string | null } | null;
}): RuleDocument {
    return {
        name: d.name,
        query: d.query,
        categoryId: d.categoryId,
        accountIds: d.accountIds === null ? null : sortedIds(d.accountIds),
        extracts: [...d.extracts],
        edits: [...d.edits],
        link: d.link === null ? null : { query: d.link.query, several: d.link.several ?? "none" },
        create: d.create === null ? null : { accountId: d.create.accountId, matchQuery: d.create.matchQuery || null },
    };
}

/** A reference of a rule to a category or an account, as the server guards it (rule_refs). */
export interface RuleRef {
    role: "category" | "scope" | "create";
    categoryId: number | null;
    accountId: number | null;
}

/** Every category and account document `d` names. */
export function ruleRefs(d: RuleDocument): RuleRef[] {
    const ref = (role: RuleRef["role"], ids: Partial<Pick<RuleRef, "categoryId" | "accountId">>): RuleRef => ({ role, categoryId: null, accountId: null, ...ids });
    return [
        ...(d.categoryId === null ? [] : [ref("category", { categoryId: d.categoryId })]),
        ...sortedIds(d.accountIds ?? []).map((accountId) => ref("scope", { accountId })),
        ...(d.create === null ? [] : [ref("create", { accountId: d.create.accountId })]),
    ];
}

/** True when `d` sets a category, changes a text, links or makes a counter booking. */
export const ruleHasAction = (d: Pick<RuleDocument, "categoryId" | "edits" | "link" | "create">): boolean => d.categoryId !== null || d.edits.length > 0 || d.link !== null || d.create !== null;

/** True when `d` is limited to accounts and none is left. */
export const ruleScopeEmpty = (d: Pick<RuleDocument, "accountIds">): boolean => d.accountIds?.length === 0;

/**
 * Reads a stored document of format `version` as the current one; null for a version newer than
 * this code knows. Throws where the document does not fit its version.
 */
export function upgradeRuleDocument(version: number, data: unknown): RuleDocument | null {
    if (version > RULE_DOCUMENT_VERSION) return null;
    // Migration 0061 rewrote version 1: which accounts a group held only the database knows
    if (version < 2) throw new Error("A rule of format 1 is left over from before migration 0061.");
    return RuleDocument.parse(data);
}
