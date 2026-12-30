// The accounts a rule applies to. Rules know accounts only: a group in the picker is a short way to
// choose the accounts that lie in it now, and nothing of it stays in the rule. The user reads
// their own names; the rule holds the accounts themselves.

import type { Account, AccountGroup } from "@mbm/shared";
import { groupSubtree } from "./tree";

/** null: all accounts. */
export type RuleAccounts = number[] | null;

/** The accounts in a group and in the groups below it. */
const accountsIn = (groupId: number, groups: AccountGroup[], accounts: Account[]): number[] => {
    const below = groupSubtree(groups, groupId);
    return accounts.filter((a) => a.groupId !== null && below.includes(a.groupId)).map((a) => a.id);
};

/** The groups that hold an account, also in a group below: only these are of use in the picker. */
export const groupsWithAccounts = (groups: AccountGroup[], accounts: Account[]): Set<number> => new Set(groups.filter((g) => accountsIn(g.id, groups, accounts).length > 0).map((g) => g.id));

/** The chosen values as the picker names them; a group counts as chosen when all its accounts are. */
export function ruleAccountValues(chosen: RuleAccounts, groups: AccountGroup[], accounts: Account[]): string[] {
    if (chosen === null) return ["all"];
    const whole = groups.filter((g) => {
        const ids = accountsIn(g.id, groups, accounts);
        return ids.length > 0 && ids.every((id) => chosen.includes(id));
    });
    return [...whole.map((g) => `group:${g.id}`), ...chosen.map((id) => `account:${id}`)];
}

/** The choice after a click on a value; without any account left the rule applies to all of them. */
export function toggleRuleAccounts(chosen: RuleAccounts, value: string, groups: AccountGroup[], accounts: Account[]): RuleAccounts {
    if (value === "all") return null;
    const [kind, raw] = value.split(":");
    const now = chosen ?? [];
    const ids = kind === "group" ? accountsIn(Number(raw), groups, accounts) : [Number(raw)];
    const next = ids.every((id) => now.includes(id)) ? now.filter((id) => !ids.includes(id)) : [...now, ...ids.filter((id) => !now.includes(id))];
    return next.length ? next : null;
}

/** The choice in words; empty for all accounts. */
export function ruleAccountsText(chosen: RuleAccounts, accounts: Account[]): string {
    if (chosen === null) return "";
    return chosen.length ? chosen.map((id) => accounts.find((a) => a.id === id)?.name ?? "Konto").join(", ") : "Konto fehlt";
}
