// A booking as the rules see it, built in the client (same as the server's querytarget.ts).

import { compileTopics, defaultTopic, evaluateTopics, toTxQueryTarget, type Account, type AccountGroup, type Rule, type RuleBooking, type RuleTopic, type Transaction } from "@mbm/shared";
import { categoryAncestors, type CategoryIndex } from "./tree";

/** The number `konto:` finds an account by besides its names: the IBAN, or what the bank has instead. */
export const accountNumberOf = (a: Pick<Account, "iban" | "bankId"> | undefined): string | null => a?.iban ?? a?.bankId ?? null;

/** What `konto:` in a list finds an account by: the name it started with, the user's own, those of its groups, its number and its ident. */
export function accountPathOf(accountId: number, accounts: readonly Account[], groups: readonly AccountGroup[]): { path: string[]; number: string | null; ident: string | null } {
    const account = accounts.find((a) => a.id === accountId);
    const byId = new Map(groups.map((g) => [g.id, g]));
    const path: string[] = account ? [...new Set([account.accountName, account.name])] : [];
    for (let g = account?.groupId != null ? byId.get(account.groupId) : undefined; g && path.length < 100; g = g.parentId != null ? byId.get(g.parentId) : undefined) path.push(g.name);
    return { path, number: accountNumberOf(account), ident: account?.ident ?? null };
}

/**
 * Names of a category and all its parents (for `kategorie:`). Without a category: the parents of
 * "Ohne Kategorie", whose bookings belong to them like a subcategory's (as on the server).
 */
export function categoryNames(idx: CategoryIndex, id: number | null): string[] {
    const c = id === null ? undefined : idx.byId.get(id);
    if (c) return [c.name, ...categoryAncestors(idx, c.id).map((a) => a.name)];
    const slot = idx.none.parentId === null ? undefined : idx.byId.get(idx.none.parentId);
    return slot ? [slot.name, ...categoryAncestors(idx, slot.id).map((a) => a.name)] : [];
}

/** The bank's values of a booking: no stored category, no adjusted text, and of its account no name. */
export function ruleBooking(tx: Transaction, accounts: Account[]): RuleBooking {
    const account = accounts.find((a) => a.id === tx.accountId);
    return {
        accountId: tx.accountId,
        counterpartyName: tx.counterpartyName,
        ultimateParty: tx.ultimateParty,
        remittance: tx.remittance,
        bookingText: tx.bookingText,
        reference: tx.reference,
        mandateId: tx.mandateId,
        creditorId: tx.creditorId,
        target: toTxQueryTarget({
            counterparty: tx.counterpartyName,
            ultimateParty: tx.ultimateParty,
            remittance: tx.remittance,
            bookingText: tx.bookingText,
            iban: tx.counterpartyIban,
            amount: tx.amount,
            category: "",
            categoryPath: [],
            uncategorized: true,
            accountPath: [],
            accountNumber: accountNumberOf(account),
            accountIdent: account?.ident ?? null,
            bookingDate: tx.bookingDate,
        }),
    };
}

/** Where a remembered category goes: the first topic that is on and has a rule with a category, else where a new rule goes among those that are on. */
export function categoryTopic(rules: readonly Rule[], topics: readonly RuleTopic[]): RuleTopic | undefined {
    const on = topics.filter((t) => t.active);
    return on.find((t) => rules.some((r) => r.topicId === t.id && r.categoryId !== null)) ?? defaultTopic(on) ?? topics[0];
}

/**
 * What stands against remembering a category for bookings like this one: nothing (then with the
 * topic of the new rule), a rule that gives one already, or a rule that ends the topic without one.
 */
export function rememberCategory(rules: readonly Rule[], topics: readonly RuleTopic[], tx: Transaction, accounts: Account[]): { topicId: number } | { blockedBy: Rule } | null {
    const topic = categoryTopic(rules, topics);
    if (!topic) return null;
    const booking = ruleBooking(tx, accounts);
    if (evaluateTopics(compileTopics(topics, rules), booking)?.category) return null;
    const first = topic.mode === "first" ? evaluateTopics(compileTopics([topic], rules), booking)?.acting[0] : undefined;
    return first ? { blockedBy: first } : { topicId: topic.id };
}
