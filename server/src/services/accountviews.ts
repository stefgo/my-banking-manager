// What a user sees of the accounts. Rules and the log find an account by its ident, ten random digits
// it gets from the database and keeps (migration 0060). Its name, symbol and colour are where everybody
// starts from: what the bank or whoever added it said, never changed afterwards and not unique. What a
// user calls it, the symbol and colour they give it and where it stands in their tree of groups are
// their own (account_views and account_groups, migration 0062): stored is only what differs,
// so without a row everything is as at the account, which then stands at the end of the top level.
//
// Only this module touches these two tables; a test looks for others, and for code that renames an account.

import type { AccountGroup, AccountInfo } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { AppError, badRequest, notFound } from "../errors.js";
import { accountFilter, requireAccess, type Viewer } from "./access.js";
import { accountInfoValues, readAccountInfo, type AccountInfoColumns } from "./info.js";
import type { AccountTag } from "./users.js";

// ---------- How others name an account ----------

/** The account as the log names it; null: there is none. */
export const findAccountTag = (db: Db, id: number): AccountTag | null => (db.prepare("SELECT ident, name FROM accounts WHERE id = ?").get(id) as AccountTag | undefined) ?? null;

export function accountTag(db: Db, id: number): AccountTag {
    const tag = findAccountTag(db, id);
    if (!tag) throw notFound("Konto");
    return tag;
}

/** The number the bank knows an account by, also one that left its bank access: `konto:` finds it. */
export const numberOf = (a: { iban: string | null; bank_number: string | null }): string | null => a.iban ?? a.bank_number;

// ---------- What a user sees ----------

/** What a user may set for an account of their own; null: as at the account. */
export interface OwnLook {
    name: string | null;
    icon: string | null;
    color: string | null;
}

export interface AccountView extends OwnLook {
    hidden: boolean;
    /** Own group; null: at the top. */
    groupId: number | null;
    /** Among the groups and accounts of the same parent; only the order counts. */
    position: number;
}

const NONE: AccountView = { name: null, icon: null, color: null, hidden: false, groupId: null, position: 0 };

/** The user's own view of each account; MBM itself has none. Accounts not placed yet follow at the end, the oldest first. */
export function accountViews(db: Db, viewer: Pick<Viewer, "self">): (accountId: number) => AccountView {
    if (viewer.self === null) return () => NONE;
    const rows = db.prepare("SELECT account_id AS id, name, icon, color, hidden, group_id AS groupId, position FROM account_views WHERE user_id = ?").all(viewer.self) as (OwnLook & {
        id: number;
        hidden: number;
        groupId: number | null;
        position: number | null;
    })[];
    const { last } = db
        .prepare(
            `SELECT MAX(COALESCE((SELECT MAX(position) FROM account_groups WHERE user_id = @user AND parent_id IS NULL), -1),
                        COALESCE((SELECT MAX(position) FROM account_views WHERE user_id = @user AND group_id IS NULL), -1)) AS last`,
        )
        .get({ user: viewer.self }) as { last: number };
    const views = new Map(rows.map(({ id, ...v }) => [id, { ...v, hidden: v.hidden === 1, position: v.position ?? last + id }]));
    return (id) => views.get(id) ?? { ...NONE, position: last + id };
}

/** Rows that say nothing of their own any more go. */
const dropEmpty = (db: Db, accountId: number): void =>
    void db.prepare("DELETE FROM account_views WHERE account_id = ? AND name IS NULL AND icon IS NULL AND color IS NULL AND hidden = 0 AND group_id IS NULL AND position IS NULL").run(accountId);

/** Changes what the user sees of the account; null, or the value of the account itself, follows the account. */
export function setAccountView(db: Db, userId: number, accountId: number, input: Partial<OwnLook> & { hidden?: boolean }): void {
    const shared = db.prepare("SELECT name, icon, color FROM accounts WHERE id = ?").get(accountId) as { name: string; icon: string; color: string } | undefined;
    if (!shared) throw notFound("Konto");
    const before = accountViews(db, { self: userId })(accountId);
    const own = (key: keyof OwnLook): string | null => {
        const value = input[key] === undefined ? before[key] : input[key];
        return value === shared[key] ? null : value;
    };
    db.prepare(
        `INSERT INTO account_views (user_id, account_id, name, icon, color, hidden) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, account_id) DO UPDATE SET name = excluded.name, icon = excluded.icon, color = excluded.color, hidden = excluded.hidden`,
    ).run(userId, accountId, own("name"), own("icon"), own("color"), (input.hidden ?? before.hidden) ? 1 : 0);
    dropEmpty(db, accountId);
}

// ---------- The tree of a user ----------

interface GroupRow extends AccountInfoColumns {
    id: number;
    parent_id: number | null;
    name: string;
    icon: string;
    color: string;
    position: number;
}

const toGroup = (r: GroupRow): AccountGroup => ({
    id: r.id,
    parentId: r.parent_id,
    name: r.name,
    icon: r.icon,
    color: r.color,
    position: r.position,
    info: readAccountInfo(r),
});

/** Whose tree is changed; MBM itself has none. */
function ownerOf(viewer: Viewer): number {
    if (viewer.self === null) throw new AppError("internal", "no_tree", "Ohne Benutzer gibt es keinen Kontobaum.");
    return viewer.self;
}

const groupRows = (db: Db, viewer: Viewer): GroupRow[] => (viewer.self === null ? [] : (db.prepare("SELECT * FROM account_groups WHERE user_id = ? ORDER BY position, id").all(viewer.self) as GroupRow[]));

/** The groups of the viewer, also those without an account. */
export const listGroups = (db: Db, viewer: Viewer): AccountGroup[] => groupRows(db, viewer).map(toGroup);

/** A group of the viewer; one of somebody else is refused like one that does not exist. */
export function requireGroup(db: Db, viewer: Viewer, id: number): AccountGroup {
    const row = db.prepare("SELECT * FROM account_groups WHERE id = ? AND user_id = ?").get(id, viewer.self) as GroupRow | undefined;
    if (!row) throw notFound("Kontogruppe");
    return toGroup(row);
}

/** Ids of a group and every group below it. */
function subtree(groups: readonly { id: number; parent_id: number | null }[], id: number): number[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const g of groups) if (g.parent_id === out[i]) out.push(g.id);
    return out;
}

/** The accounts the viewer has in these groups of theirs and below them, also those they no longer see. */
export function accountsInGroups(db: Db, viewer: Viewer, ids: readonly number[]): Set<number> {
    if (!ids.length || viewer.self === null) return new Set();
    const all = groupRows(db, viewer);
    const wanted = new Set(ids.filter((id) => all.some((g) => g.id === id)).flatMap((id) => subtree(all, id)));
    const rows = db.prepare("SELECT account_id AS id, group_id AS groupId FROM account_views WHERE user_id = ? AND group_id IS NOT NULL").all(viewer.self) as { id: number; groupId: number }[];
    return new Set(rows.filter((r) => wanted.has(r.groupId)).map((r) => r.id));
}

/** What the viewer calls an account besides the name all share: their own name and the groups it lies in, the innermost first. */
export function ownTerms(db: Db, viewer: Viewer): (accountId: number) => string[] {
    if (viewer.self === null) return () => [];
    const views = accountViews(db, viewer);
    const groups = new Map(groupRows(db, viewer).map((g) => [g.id, g]));
    return (accountId) => {
        const { name, groupId } = views(accountId);
        const out = name === null ? [] : [name];
        const seen = new Set<number>();
        for (let g = groupId === null ? undefined : groups.get(groupId); g && !seen.has(g.id); g = g.parent_id === null ? undefined : groups.get(g.parent_id)) {
            seen.add(g.id);
            out.push(g.name);
        }
        return out;
    };
}

interface TreeNode {
    kind: "group" | "account";
    id: number;
}

/**
 * Groups and accounts directly below `parentId` in the order of the viewer. Accounts they no longer
 * see keep their place (`shown` false) for when they get them back.
 */
function siblings(db: Db, viewer: Viewer, parentId: number | null): (TreeNode & { shown: boolean })[] {
    const user = ownerOf(viewer);
    const groups = db.prepare("SELECT id, position FROM account_groups WHERE user_id = ? AND parent_id IS ?").all(user, parentId) as { id: number; position: number }[];
    const accounts = db
        .prepare(
            `SELECT a.id, v.position, ${accountFilter(viewer, "a.id")} AS shown FROM accounts a LEFT JOIN account_views v ON v.account_id = a.id AND v.user_id = ?
             WHERE v.group_id IS ?`,
        )
        .all(user, parentId) as { id: number; position: number | null; shown: number }[];
    return [
        ...groups.map((g) => ({ kind: "group" as const, id: g.id, position: g.position, shown: true })),
        ...accounts.filter((a) => a.shown === 1 || a.position !== null).map((a) => ({ kind: "account" as const, id: a.id, position: a.position ?? Infinity, shown: a.shown === 1 })),
    ]
        .sort((a, b) => (a.position === b.position ? (a.kind === b.kind ? a.id - b.id : a.kind === "group" ? -1 : 1) : a.position - b.position))
        .map(({ kind, id, shown }) => ({ kind, id, shown }));
}

function renumber(db: Db, viewer: Viewer, parentId: number | null, order: readonly TreeNode[]): void {
    const user = ownerOf(viewer);
    const group = db.prepare("UPDATE account_groups SET parent_id = ?, position = ? WHERE id = ? AND user_id = ?");
    const account = db.prepare(
        `INSERT INTO account_views (group_id, position, account_id, user_id) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, account_id) DO UPDATE SET group_id = excluded.group_id, position = excluded.position`,
    );
    order.forEach((n, i) => (n.kind === "group" ? group : account).run(parentId, i, n.id, user));
}

/** Puts a node below `parentId` at `index`, counted among what the viewer sees there; without one at the end. */
function place(db: Db, viewer: Viewer, node: TreeNode, parentId: number | null, index = Infinity): void {
    const order: (TreeNode & { shown: boolean })[] = siblings(db, viewer, parentId).filter((n) => n.kind !== node.kind || n.id !== node.id);
    const next = order.filter((n) => n.shown)[index];
    order.splice(next ? order.indexOf(next) : order.length, 0, { kind: node.kind, id: node.id, shown: true });
    renumber(db, viewer, parentId, order);
}

const MAX_GROUP_DEPTH = 4;

/** Refuses `height` levels of groups below `parentId` that would lie too deep. */
function requireDepth(groups: readonly GroupRow[], parentId: number | null, height: number): void {
    let depth = height;
    for (let id = parentId; id !== null; id = groups.find((g) => g.id === id)?.parent_id ?? null) depth++;
    if (depth > MAX_GROUP_DEPTH) throw badRequest(`Gruppen lassen sich höchstens ${MAX_GROUP_DEPTH} Ebenen tief schachteln.`);
}

const heightOf = (groups: readonly GroupRow[], id: number): number => 1 + Math.max(0, ...groups.filter((g) => g.parent_id === id).map((g) => heightOf(groups, g.id)));

export function createGroup(db: Db, viewer: Viewer, input: { parentId: number | null; name: string; icon: string; color: string }): AccountGroup {
    if (input.parentId !== null) requireGroup(db, viewer, input.parentId);
    requireDepth(groupRows(db, viewer), input.parentId, 1);
    const id = Number(
        db.prepare("INSERT INTO account_groups (user_id, parent_id, name, icon, color, position) VALUES (?, ?, ?, ?, ?, 0)").run(ownerOf(viewer), input.parentId, input.name, input.icon, input.color).lastInsertRowid,
    );
    place(db, viewer, { kind: "group", id }, input.parentId);
    return requireGroup(db, viewer, id);
}

export function updateGroup(db: Db, viewer: Viewer, id: number, input: { name?: string; icon?: string; color?: string; info?: AccountInfo }): AccountGroup {
    requireGroup(db, viewer, id);
    const row = db.prepare("SELECT * FROM account_groups WHERE id = ?").get(id) as GroupRow;
    db.prepare("UPDATE account_groups SET name = ?, icon = ?, color = ?, info_attributes = ?, info_notes = ?, info_dates = ? WHERE id = ?").run(
        input.name ?? row.name,
        input.icon ?? row.icon,
        input.color ?? row.color,
        ...accountInfoValues(row, input.info),
        id,
    );
    return requireGroup(db, viewer, id);
}

/** Dissolves a group: what it holds takes its place in the parent. */
export function deleteGroup(db: Db, viewer: Viewer, id: number): void {
    const { parentId } = requireGroup(db, viewer, id);
    const order = siblings(db, viewer, parentId);
    order.splice(order.findIndex((n) => n.kind === "group" && n.id === id), 1, ...siblings(db, viewer, id));
    renumber(db, viewer, parentId, order);
    db.prepare("DELETE FROM account_groups WHERE id = ?").run(id);
}

/** Puts a new account at the end of a group of the viewer; without a group it needs no place. */
export function placeAccount(db: Db, viewer: Viewer, accountId: number, groupId: number | null): void {
    if (groupId === null) return;
    requireGroup(db, viewer, groupId);
    place(db, viewer, { kind: "account", id: accountId }, groupId);
}

export function moveTreeNode(db: Db, viewer: Viewer, input: { kind: "group" | "account"; id: number; parentId: number | null; index: number }): void {
    if (input.parentId !== null) requireGroup(db, viewer, input.parentId);
    if (input.kind === "group") {
        requireGroup(db, viewer, input.id);
        const groups = groupRows(db, viewer);
        if (input.parentId !== null && subtree(groups, input.id).includes(input.parentId)) throw badRequest("Eine Gruppe kann nicht in sich selbst liegen.");
        requireDepth(groups, input.parentId, heightOf(groups, input.id));
    } else {
        requireAccess(viewer, input.id, "read");
        accountTag(db, input.id);
    }
    place(db, viewer, { kind: input.kind, id: input.id }, input.parentId, input.index);
}
