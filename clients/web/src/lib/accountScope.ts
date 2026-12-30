// What a card or the list of bookings shows: all accounts, or chosen accounts and groups (a rule knows
// accounts only, see ruleAccounts.ts). A group stands for everything in it and below it, so what lies in a chosen group is not
// chosen on its own as well.

import { joinScope, scopeParts, type Account, type AccountGroup, type AccountScope } from "@mbm/shared";
import { groupSubtree } from "./tree";

export interface PickedScope {
    /** null: all accounts; then there are no groups either. */
    accountIds: number[] | null;
    groupIds: number[];
}

export const ALL_ACCOUNTS: PickedScope = { accountIds: null, groupIds: [] };

/** The chosen values as the picker names them. */
export const scopeValues = (s: PickedScope): string[] =>
    s.accountIds === null ? ["all"] : [...s.groupIds.map((id) => `group:${id}`), ...s.accountIds.map((id) => `account:${id}`)];

/** Values of the accounts and groups below a chosen group. */
export function coveredValues(s: PickedScope, groups: AccountGroup[], accounts: Account[]): Set<string> {
    const out = new Set<string>();
    for (const id of s.groupIds) {
        const below = groupSubtree(groups, id);
        for (const g of below) if (g !== id) out.add(`group:${g}`);
        for (const a of accounts) if (a.groupId !== null && below.includes(a.groupId)) out.add(`account:${a.id}`);
    }
    return out;
}

/** The choice after a click on a value; without any choice left it is all accounts. */
export function toggleScope(s: PickedScope, value: string, groups: AccountGroup[], accounts: Account[]): PickedScope {
    if (value === "all") return ALL_ACCOUNTS;
    const [kind, raw] = value.split(":");
    const id = Number(raw);
    const accountIds = s.accountIds ?? [];
    const next = { accountIds, groupIds: s.groupIds };
    const chosen = scopeValues(s).includes(value);
    if (chosen) {
        if (kind === "group") next.groupIds = s.groupIds.filter((x) => x !== id);
        else next.accountIds = accountIds.filter((x) => x !== id);
        return next.accountIds.length || next.groupIds.length ? next : ALL_ACCOUNTS;
    }
    if (coveredValues(s, groups, accounts).has(value)) return s;
    if (kind === "account") return { ...next, accountIds: [...accountIds, id] };
    const covered = coveredValues({ accountIds: [], groupIds: [id] }, groups, accounts);
    return {
        accountIds: accountIds.filter((x) => !covered.has(`account:${x}`)),
        groupIds: [...s.groupIds.filter((x) => !covered.has(`group:${x}`)), id],
    };
}

// ---------- The same as text (cards, list of bookings) ----------

/** A scope as the picker holds it, from its text. */
export function fromAccountScope(scope: AccountScope): PickedScope {
    if (scope === "all") return ALL_ACCOUNTS;
    const parts = scopeParts(scope);
    return { groupIds: parts.filter((p) => p.kind === "group").map((p) => p.id), accountIds: parts.filter((p) => p.kind === "account").map((p) => p.id) };
}

/** The scope as text. */
export const toAccountScope = (s: PickedScope): AccountScope =>
    s.accountIds === null ? "all" : joinScope([...s.groupIds.map((id) => ({ kind: "group" as const, id })), ...s.accountIds.map((id) => ({ kind: "account" as const, id }))]);

/** The scope after a click on a value of the picker, see `toggleScope`. */
export const toggleAccountScope = (scope: AccountScope, value: string, groups: AccountGroup[], accounts: Account[]): AccountScope =>
    toAccountScope(toggleScope(fromAccountScope(scope), value, groups, accounts));

/** Adds a group or an account to a scope, or takes it out again; the scope "all" starts over with it. */
export function addToScope(scope: AccountScope, value: AccountScope, groups: AccountGroup[], accounts: Account[]): AccountScope {
    if (scope === "all" || value === "all") return value;
    return toggleAccountScope(scope, value, groups, accounts);
}
