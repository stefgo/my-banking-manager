// A booking as the rules see it, built in the client (same as the server's querytarget.ts).

import { compileRules, evaluateRules, toTxQueryTarget, type Account, type AccountGroup, type Rule, type RuleBooking, type RuleResult, type Transaction } from "@mbm/shared";
import { categoryAncestors, type CategoryIndex } from "./tree";

/** Name of an account and of all its groups (for `konto:`), the groups' ids and its IBAN. */
export function accountPathOf(accountId: number, accounts: readonly Account[], groups: readonly AccountGroup[]): { path: string[]; groupIds: number[]; iban: string | null } {
    const account = accounts.find((a) => a.id === accountId);
    const byId = new Map(groups.map((g) => [g.id, g]));
    const path: string[] = account ? [account.name] : [];
    const groupIds: number[] = [];
    for (let g = account?.groupId != null ? byId.get(account.groupId) : undefined; g && path.length < 100; g = g.parentId != null ? byId.get(g.parentId) : undefined) {
        path.push(g.name);
        groupIds.push(g.id);
    }
    return { path, groupIds, iban: account?.iban ?? null };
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

/** The bank's values of a booking: no stored category and no adjusted text. */
export function ruleBooking(tx: Transaction, accounts: Account[], groups: AccountGroup[]): RuleBooking {
    const { path, groupIds, iban } = accountPathOf(tx.accountId, accounts, groups);
    return {
        accountId: tx.accountId,
        groupIds,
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
            accountPath: path,
            accountIban: iban,
            bookingDate: tx.bookingDate,
        }),
    };
}

/** The first active rule that hits the booking, as a run would find it. */
export const firstRuleFor = (rules: Rule[], tx: Transaction, accounts: Account[], groups: AccountGroup[]): RuleResult<Rule> | null =>
    evaluateRules(compileRules(rules.filter((r) => r.active)), ruleBooking(tx, accounts, groups));
