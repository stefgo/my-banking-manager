// Pure helpers for the account tree (groups and accounts) and the category tree.

import { isClosed, scopeParts, type Account, type AccountGroup, type AccountScope, type CardGroupFilter, type Category, type ColorKey, type UncategorizedSlot } from "@mbm/shared";

export type TreeNode = { kind: "group"; group: AccountGroup; children: TreeNode[] } | { kind: "account"; account: Account };

/** Groups and accounts as one tree, each level in its shared order. */
export function accountTree(groups: AccountGroup[], accounts: Account[], parentId: number | null = null): TreeNode[] {
    const nodes: (TreeNode & { position: number; order: number })[] = [
        ...groups
            .filter((g) => g.parentId === parentId)
            .map((g) => ({ kind: "group" as const, group: g, children: accountTree(groups, accounts, g.id), position: g.position, order: 0 })),
        ...accounts.filter((a) => a.groupId === parentId).map((a) => ({ kind: "account" as const, account: a, position: a.position, order: 1 })),
    ];
    return nodes.sort((a, b) => a.position - b.position || a.order - b.order).map(({ position: _p, order: _o, ...n }) => n as TreeNode);
}

/** The tree with only the accounts kept and the groups that still hold one of them, at any depth. */
export function prunedTree(nodes: TreeNode[], keep: (a: Account) => boolean): TreeNode[] {
    return nodes.flatMap((n): TreeNode[] => {
        if (n.kind === "account") return keep(n.account) ? [n] : [];
        const children = prunedTree(n.children, keep);
        return children.length > 0 ? [{ ...n, children }] : [];
    });
}

/** The groups and accounts of a tree, walked top to bottom. */
export function treeMembers(nodes: TreeNode[]): { groups: AccountGroup[]; accounts: Account[] } {
    const out = { groups: [] as AccountGroup[], accounts: [] as Account[] };
    const walk = (list: TreeNode[]) =>
        list.forEach((n) => {
            if (n.kind === "account") out.accounts.push(n.account);
            else {
                out.groups.push(n.group);
                walk(n.children);
            }
        });
    walk(nodes);
    return out;
}

/** All accounts in the order the sidebar shows them: the tree walked top to bottom. Accounts the tree
 *  does not reach (groups not loaded yet) follow at the end. */
export function accountsInTreeOrder(groups: AccountGroup[], accounts: Account[]): Account[] {
    const out: Account[] = [];
    const walk = (nodes: TreeNode[]) => nodes.forEach((n) => (n.kind === "group" ? walk(n.children) : out.push(n.account)));
    walk(accountTree(groups, accounts));
    const seen = new Set(out.map((a) => a.id));
    return [...out, ...accounts.filter((a) => !seen.has(a.id))];
}

/** Ids of a group and all groups below it. */
export function groupSubtree(groups: AccountGroup[], id: number): number[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const g of groups) if (g.parentId === out[i]) out.push(g.id);
    return out;
}

/** Groups a scope stands for: the chosen ones with their subgroups. */
function groupsInScope(scope: AccountScope, groups: AccountGroup[]): Set<number> {
    return new Set(scopeParts(scope).flatMap((p) => (p.kind === "group" ? groupSubtree(groups, p.id) : [])));
}

/** Accounts a scope ("all", "group:3", "account:7", or several as "group:3,account:7") stands for. */
export function accountsInScope(scope: AccountScope, groups: AccountGroup[], accounts: Account[]): Account[] {
    if (scope === "all") return accounts;
    const chosen = new Set(scopeParts(scope).flatMap((p) => (p.kind === "account" ? [p.id] : [])));
    const ids = groupsInScope(scope, groups);
    return accounts.filter((a) => chosen.has(a.id) || (a.groupId !== null && ids.has(a.groupId)));
}

/** Sum of the current balances, without pending bookings; closed accounts do not count. */
export const sumBooked = (accounts: Account[]): number => accounts.reduce((s, a) => s + (isClosed(a) ? 0 : a.bookedBalance), 0);

/** Whether the accounts have a balance to show: with closed accounts alone, or none at all, there is none. */
export const hasBalance = (accounts: Account[]): boolean => accounts.some((a) => !isClosed(a));

export interface GroupRow {
    group: AccountGroup;
    /** Accounts of the group and its subgroups. */
    accounts: Account[];
    /** Indent: the number of shown groups above it. */
    depth: number;
}

/** What the card "Kontogruppen" shows. */
export interface GroupCardConfig {
    /** Just these groups, regardless of the other settings; `null` follows the other settings. */
    groupIds: number[] | null;
    rootGroupId: number | null;
    depth: number;
    empty: CardGroupFilter;
    closed: CardGroupFilter;
}

/** Groups below `rootGroupId` (`null` = top level) in tree order, at most `depth` shown levels. `empty` and
 *  `closed` filter groups without accounts and groups with closed accounts alone; with "only" for one or
 *  both, just those kinds remain. With `groupIds` exactly those groups, from the whole tree. Shown groups
 *  below a left-out one move up to its level. */
export function groupRows(groups: AccountGroup[], accounts: Account[], cfg: GroupCardConfig): GroupRow[] {
    const picked = cfg.groupIds && new Set(cfg.groupIds);
    const maxDepth = picked ? Infinity : cfg.depth;
    const wanted = cfg.empty === "only" || cfg.closed === "only" ? "only" : "show";
    const shows = (accs: Account[]) => {
        const filter = accs.length === 0 ? cfg.empty : hasBalance(accs) ? "show" : cfg.closed;
        return filter === wanted;
    };
    const rows: GroupRow[] = [];
    const walk = (nodes: TreeNode[], depth: number) => {
        for (const n of nodes) {
            if (n.kind !== "group") continue;
            const accs = accountsInScope(`group:${n.group.id}`, groups, accounts);
            const shown = picked ? picked.has(n.group.id) : shows(accs);
            if (shown) rows.push({ group: n.group, accounts: accs, depth });
            const next = shown ? depth + 1 : depth;
            if (next < maxDepth) walk(n.children, next);
        }
    };
    walk(accountTree(groups, accounts, picked ? null : cfg.rootGroupId), 0);
    return rows;
}

/** Name of a scope; of several, up to two names or the first and how many more. */
export function scopeName(scope: AccountScope, groups: AccountGroup[], accounts: Account[]): string {
    if (scope === "all") return "Alle Konten";
    const names = scopeParts(scope).flatMap((p) => (p.kind === "group" ? groups.find((g) => g.id === p.id) : accounts.find((a) => a.id === p.id))?.name ?? []);
    if (names.length === 0) return "Unbekannt";
    return names.length <= 2 ? names.join(", ") : `${names[0]} und ${names.length - 1} weitere`;
}

/** Is the node one of the chosen accounts and groups? */
export const isChosen = (node: AccountScope, selected: AccountScope): boolean => selected === node || selected.split(",").includes(node);

/** Is `scope` inside a chosen group, without being chosen itself (for the light marking of child nodes)? */
export function inScope(node: AccountScope, selected: AccountScope, groups: AccountGroup[], accounts: Account[]): boolean {
    if (selected === "all" || isChosen(node, selected)) return false;
    const ids = groupsInScope(selected, groups);
    if (ids.size === 0) return false;
    const [kind, raw] = node.split(":");
    const id = Number(raw);
    if (kind === "group") return ids.has(id);
    const acc = accounts.find((a) => a.id === id);
    return !!acc && acc.groupId !== null && ids.has(acc.groupId);
}

// ---------- Categories ----------

export interface CategoryIndex {
    byId: Map<number, Category>;
    top: Category[];
    children: Map<number, Category[]>;
    /** Where "Ohne Kategorie" sits; its bookings belong to that parent like a subcategory's. */
    none: UncategorizedSlot;
}

const TOP_LAST: UncategorizedSlot = { parentId: null, position: null };

export function indexCategories(items: Category[], none: UncategorizedSlot = TOP_LAST): CategoryIndex {
    const sorted = [...items].sort((a, b) => a.position - b.position || a.id - b.id);
    const children = new Map<number, Category[]>();
    for (const c of sorted) if (c.parentId !== null) children.set(c.parentId, [...(children.get(c.parentId) ?? []), c]);
    const byId = new Map(sorted.map((c) => [c.id, c]));
    // A slot below a category that is gone falls back to the top level
    const slot = none.parentId !== null && !byId.has(none.parentId) ? TOP_LAST : none;
    return { byId, top: sorted.filter((c) => c.parentId === null), children, none: slot };
}

/** A row of the category tree: a category, or "none" for "Ohne Kategorie". */
export type CategoryRowItem = Category | "none";

/** Children of a parent (`null` = top level) in display order, "Ohne Kategorie" included where it sits. */
export function childRows(idx: CategoryIndex, parentId: number | null): CategoryRowItem[] {
    const cats = parentId === null ? idx.top : (idx.children.get(parentId) ?? []);
    const out: CategoryRowItem[] = [...cats];
    if (idx.none.parentId === parentId) {
        const p = idx.none.position;
        const at = p === null ? -1 : cats.findIndex((c) => c.position >= p);
        out.splice(at < 0 ? out.length : at, 0, "none");
    }
    return out;
}

/** Does "Ohne Kategorie" sit in the subtree of `id` (below it, at any depth)? */
export function subtreeHasNone(idx: CategoryIndex, id: number): boolean {
    const p = idx.none.parentId;
    return p !== null && isInSubtree(idx, id, p);
}

/** Tree levels below this one keep its indent, so deep paths still fit. */
export const MAX_INDENT = 6;

/** A category's ancestors, the parent first; stops at a broken or circular link. */
export function categoryAncestors(idx: CategoryIndex, id: number): Category[] {
    const out: Category[] = [];
    const seen = new Set([id]);
    let p = idx.byId.get(id)?.parentId ?? null;
    while (p !== null && !seen.has(p)) {
        const c = idx.byId.get(p);
        if (!c) break;
        out.push(c);
        seen.add(p);
        p = c.parentId;
    }
    return out;
}

export function categoryColor(idx: CategoryIndex, id: number | null): ColorKey {
    if (id === null) return "neutral";
    const c = idx.byId.get(id);
    if (!c) return "neutral";
    if (c.color) return c.color as ColorKey;
    return (categoryAncestors(idx, id).find((a) => a.color)?.color as ColorKey | undefined) ?? "neutral";
}

export function categoryPath(idx: CategoryIndex, id: number | null): string {
    if (id === null) return "Ohne Kategorie";
    const c = idx.byId.get(id);
    if (!c) return "Unbekannt";
    return [...categoryAncestors(idx, id).reverse(), c].map((x) => x.name).join(" › ");
}

/** Ids of a category and all its descendants, the category first. */
export function categorySubtree(idx: CategoryIndex, id: number): number[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const c of idx.children.get(out[i]!) ?? []) if (!out.includes(c.id)) out.push(c.id);
    return out;
}

/** Is `id` the category `root` itself or one of its descendants? */
export const isInSubtree = (idx: CategoryIndex, root: number, id: number): boolean => id === root || categoryAncestors(idx, id).some((a) => a.id === root);

/** Where a dragged node lands relative to a target row: into it, or before it. */
export function dropPosition(offsetY: number, height: number, canInto: boolean): "into" | "before" | "after" {
    const f = offsetY / height;
    if (canInto) return f < 0.28 ? "before" : f > 0.72 ? "after" : "into";
    return f < 0.5 ? "before" : "after";
}

/** Full path of an account, its groups from the top first: "Alltag › Karten › Visa". */
export function accountPath(account: Pick<Account, "name" | "groupId">, groups: readonly AccountGroup[]): string {
    const byId = new Map(groups.map((g) => [g.id, g]));
    const names = [account.name];
    for (let g = account.groupId !== null ? byId.get(account.groupId) : undefined; g && names.length < 100; g = g.parentId !== null ? byId.get(g.parentId) : undefined) names.unshift(g.name);
    return names.join(" › ");
}
