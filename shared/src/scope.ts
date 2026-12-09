// A choice of accounts as text: "all", one group ("group:3"), one account ("account:7"), or several of
// them ("group:3,account:7,account:9"). A group stands for everything in it and below it.

import type { AccountScope } from "./schemas/profile.js";

/** At most so many accounts and groups in one choice. */
export const SCOPE_MAX_PARTS = 50;

export interface ScopePart {
    kind: "group" | "account";
    id: number;
}

/** The accounts and groups of a choice; none for "all". */
export function scopeParts(scope: AccountScope): ScopePart[] {
    if (scope === "all") return [];
    return scope.split(",").map((p) => {
        const [kind, raw] = p.split(":") as [ScopePart["kind"], string];
        return { kind, id: Number(raw) };
    });
}

/** One way to write each choice: groups before accounts, each by id, without doubles; "all" without any. */
export function joinScope(parts: readonly ScopePart[]): AccountScope {
    const ids = (kind: ScopePart["kind"]) => [...new Set(parts.filter((p) => p.kind === kind).map((p) => p.id))].sort((a, b) => a - b);
    const out = [...ids("group").map((id) => `group:${id}`), ...ids("account").map((id) => `account:${id}`)];
    return out.length === 0 ? "all" : out.join(",");
}

/** The account when the choice is just one account. */
export function singleAccount(scope: AccountScope): number | null {
    const parts = scopeParts(scope);
    return parts.length === 1 && parts[0]!.kind === "account" ? parts[0]!.id : null;
}

/** The group when the choice is just one group. */
export function singleGroup(scope: AccountScope): number | null {
    const parts = scopeParts(scope);
    return parts.length === 1 && parts[0]!.kind === "group" ? parts[0]!.id : null;
}

/** Whether the choice holds more than one account or group. */
export const isScopeList = (scope: AccountScope): boolean => scope.includes(",");
