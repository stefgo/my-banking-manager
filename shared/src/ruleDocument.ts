// A rule as the server stores it (rules.definition, migration 0042): the fields the rule form edits,
// with the names of the API. Position, on or off and the times stay outside, so that ordering or
// switching a rule off does not rewrite it (plans/datenbank-neuordnung.md, E13).
//
// Format (E14): the document carries a version. A new field with a default needs no migration, the
// schema fills it in when reading. A change older documents no longer fit is a migration that
// rewrites them through `upgradeRuleDocument`. A document of a version the server does not know is
// left alone.

import { z } from "zod";
import { Id } from "./schemas/common.js";
import { RuleEdit, RuleExtract } from "./schemas/banking.js";

/** The version of the format `RuleDocument` describes. */
export const RULE_DOCUMENT_VERSION = 1;

// The values were checked when the rule was saved; reading takes them as they are
export const RuleDocument = z.strictObject({
    name: z.string(),
    query: z.string().describe("Search syntax of the transaction list"),
    categoryId: Id.nullable(),
    accountIds: z.array(Id).nullable().describe("null: all accounts, then without groups. Empty together with groupIds only when everything chosen was deleted"),
    groupIds: z.array(Id).describe("Account groups the rule applies in as well, each with the groups below it"),
    extracts: z.array(RuleExtract),
    edits: z.array(RuleEdit),
    link: z.strictObject({ query: z.string().describe("Search for the other side") }).nullable().describe("null: the rule links nothing"),
    create: z
        .strictObject({
            accountId: Id.describe("Account the counter booking goes to"),
            matchQuery: z.string().nullable().describe("Search for the payment the booking paid; null: none"),
        })
        .nullable()
        .describe("null: the rule makes no counter booking"),
});
export type RuleDocument = z.infer<typeof RuleDocument>;

/** A rule as the API gives it: its document, its place and state, and what it hits today. */
export const Rule = RuleDocument.extend({
    id: Id,
    position: z.number().int(),
    active: z.boolean(),
    hits: z.number().int().describe("Bookings the rule hits"),
    wins: z.number().int().describe("Bookings where it is the first active rule that hits"),
});
export type Rule = z.infer<typeof Rule>;

const sortedIds = (ids: readonly number[]): number[] => [...new Set(ids)].sort((a, b) => a - b);

/**
 * The document of a rule as stored: accounts and groups once each, in order; groups only with
 * chosen accounts; a payment search without text is none.
 */
export function normalizeRuleDocument(d: {
    name: string;
    query: string;
    categoryId: number | null;
    accountIds: readonly number[] | null;
    groupIds: readonly number[];
    extracts: readonly RuleExtract[];
    edits: readonly RuleEdit[];
    link: { query: string } | null;
    create: { accountId: number; matchQuery?: string | null } | null;
}): RuleDocument {
    return {
        name: d.name,
        query: d.query,
        categoryId: d.categoryId,
        accountIds: d.accountIds === null ? null : sortedIds(d.accountIds),
        groupIds: d.accountIds === null ? [] : sortedIds(d.groupIds),
        extracts: [...d.extracts],
        edits: [...d.edits],
        link: d.link === null ? null : { query: d.link.query },
        create: d.create === null ? null : { accountId: d.create.accountId, matchQuery: d.create.matchQuery || null },
    };
}

/** A reference of a rule to a category, account or group, as the server guards it (rule_refs). */
export interface RuleRef {
    role: "category" | "scope" | "create";
    categoryId: number | null;
    accountId: number | null;
    groupId: number | null;
}

/** Every category, account and group document `d` names. */
export function ruleRefs(d: RuleDocument): RuleRef[] {
    const ref = (role: RuleRef["role"], ids: Partial<Pick<RuleRef, "categoryId" | "accountId" | "groupId">>): RuleRef => ({ role, categoryId: null, accountId: null, groupId: null, ...ids });
    return [
        ...(d.categoryId === null ? [] : [ref("category", { categoryId: d.categoryId })]),
        ...sortedIds(d.accountIds ?? []).map((accountId) => ref("scope", { accountId })),
        ...sortedIds(d.accountIds === null ? [] : d.groupIds).map((groupId) => ref("scope", { groupId })),
        ...(d.create === null ? [] : [ref("create", { accountId: d.create.accountId })]),
    ];
}

/** True when `d` sets a category, changes a text, links or makes a counter booking. */
export const ruleHasAction = (d: Pick<RuleDocument, "categoryId" | "edits" | "link" | "create">): boolean => d.categoryId !== null || d.edits.length > 0 || d.link !== null || d.create !== null;

/** True when `d` is limited to accounts or groups and none is left. */
export const ruleScopeEmpty = (d: Pick<RuleDocument, "accountIds" | "groupIds">): boolean => d.accountIds !== null && d.accountIds.length === 0 && d.groupIds.length === 0;

/**
 * Reads a stored document of format `version` as the current one; null for a version newer than
 * this code knows. Throws where the document does not fit its version.
 */
export function upgradeRuleDocument(version: number, data: unknown): RuleDocument | null {
    if (version > RULE_DOCUMENT_VERSION) return null;
    // Version 1 is the first; later versions add their steps here, oldest first
    return RuleDocument.parse(data);
}
