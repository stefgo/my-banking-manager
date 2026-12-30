// What a user may see and do. A `Viewer` is made once per request from the role and the levels and
// handed to every service that reads for somebody; there is no default, so a forgotten one does not
// compile. MBM's own work (rules, matcher, fetches) reads as SYSTEM: its result must not depend on
// who started it.
//
// The rights hold for what goes through the server. They are no encryption: every password opens the
// whole database.

import { allows, type AccessGrant, type AccessLevel, type Role } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { AppError, badRequest, conflict, notFound } from "../errors.js";

export interface Viewer {
    /** For the read state; null where nobody asks. */
    readonly userId: number | null;
    /** Whose own names, symbols and colours of accounts apply (`accountviews.ts`); null: MBM itself, which knows only what all share. */
    readonly self: number | null;
    /** Everything on every account: an administrator, or MBM itself. */
    readonly all: boolean;
    /** The levels of a member. */
    readonly levels: ReadonlyMap<number, AccessLevel>;
}

export const SYSTEM: Viewer = { userId: null, self: null, all: true, levels: new Map() };

/** What this user may see and do now; a user that is gone may do nothing. */
export function viewerOf(db: Db, userId: number): Viewer {
    const row = db.prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: Role } | undefined;
    if (row?.role === "admin") return { userId, self: userId, all: true, levels: new Map() };
    const rows = row ? (db.prepare("SELECT account_id, level FROM account_access WHERE user_id = ?").all(userId) as { account_id: number; level: AccessLevel }[]) : [];
    return { userId, self: userId, all: false, levels: new Map(rows.map((r) => [r.account_id, r.level])) };
}

export const levelOn = (viewer: Viewer, accountId: number): AccessLevel | null => (viewer.all ? "manage" : (viewer.levels.get(accountId) ?? null));

export const can = (viewer: Viewer, accountId: number, needed: AccessLevel): boolean => allows(levelOn(viewer, accountId), needed);

/** A condition on a column with account ids; the ids are integers from the database, so they go in as they are. */
export function accountFilter(viewer: Viewer, column: string, needed: AccessLevel = "read"): string {
    if (viewer.all) return "1";
    const ids = [...viewer.levels].filter(([, level]) => allows(level, needed)).map(([id]) => id);
    return ids.length ? `${column} IN (${ids.join(",")})` : "0";
}

export const noPermission = (message = "Dafür reicht deine Berechtigung nicht."): AppError => new AppError("forbidden", "no_permission", message);

export function requireAdmin(viewer: Viewer): void {
    if (!viewer.all) throw noPermission("Das darf nur ein Verwalter.");
}

/** Refuses an account the viewer does not see as one that does not exist, and one of a lower level. */
export function requireAccess(viewer: Viewer, accountId: number | null, needed: AccessLevel, what = "Konto"): void {
    if (viewer.all) return;
    if (accountId === null || !can(viewer, accountId, "read")) throw notFound(what);
    if (!can(viewer, accountId, needed)) throw noPermission();
}

/** Where the account of each kind of record stands, and what a missing one is called. */
const RECORDS = {
    account: ["SELECT id AS account FROM accounts WHERE id = ?", "Konto"],
    transaction: ["SELECT account_id AS account FROM transactions WHERE id = ?", "Umsatz"],
    import: ["SELECT account_id AS account FROM imports WHERE id = ?", "Import"],
    funding: ["SELECT account_id AS account FROM funding_decisions WHERE id = ?", "Entscheidung"],
    transfer: ["SELECT account_id AS account FROM transfers WHERE id = ?", "Überweisung"],
    standing: ["SELECT account_id AS account FROM standing_orders WHERE id = ?", "Auftrag"],
    scheduled: ["SELECT account_id AS account FROM scheduled_transfers WHERE id = ?", "Auftrag"],
} as const;

export type RecordKind = keyof typeof RECORDS;

/** The viewer needs `needed` on the accounts of all these records; one that is missing or hidden refuses them all. */
export function requireRecords(db: Db, viewer: Viewer, kind: RecordKind, ids: readonly number[], needed: AccessLevel): void {
    if (viewer.all) return;
    const [sql, what] = RECORDS[kind];
    const find = db.prepare(sql);
    for (const id of ids) requireAccess(viewer, (find.get(id) as { account: number } | undefined)?.account ?? null, needed, what);
}

// ---------- Granting ----------

export const listGrants = (db: Db): AccessGrant[] =>
    db.prepare("SELECT user_id AS userId, account_id AS accountId, level FROM account_access ORDER BY user_id, account_id").all() as AccessGrant[];

/** Whoever adds an account to MBM manages it; an administrator does anyway. */
export function grantCreator(db: Db, userId: number | null, accountId: number): void {
    if (userId === null || viewerOf(db, userId).all) return;
    db.prepare("INSERT OR REPLACE INTO account_access (user_id, account_id, level, granted_by, granted_at) VALUES (?, ?, 'manage', NULL, ?)").run(userId, accountId, nowIso());
}

export interface UserRights {
    role: Role;
    levels: ReadonlyMap<number, AccessLevel>;
}

/** Role and levels of a user as stored; throws for a missing one. */
export function rightsOf(db: Db, userId: number): UserRights {
    const row = db.prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: Role } | undefined;
    if (!row) throw notFound("Benutzer");
    return { role: row.role, levels: viewerOf(db, userId).levels };
}

/** The accounts on which the user could edit, and could not with `next`: no transfer of theirs may run there. */
export function losesEdit(db: Db, userId: number, next: UserRights): (accountId: number) => boolean {
    const before = viewerOf(db, userId);
    const after: Viewer = { userId, self: userId, all: next.role === "admin", levels: next.levels };
    return (accountId) => can(before, accountId, "edit") && !can(after, accountId, "edit");
}

/**
 * Stores role and levels of a user. An administrator keeps no levels. What the user no longer sees
 * loses its read state; what is new to them counts as read. Returns whether anything changed.
 */
export function setRights(db: Db, userId: number, next: UserRights, by: number | null): boolean {
    const before = rightsOf(db, userId);
    if (before.role === "admin" && next.role !== "admin") {
        const { n } = db.prepare("SELECT count(*) AS n FROM users WHERE role = 'admin'").get() as { n: number };
        if (n <= 1) throw conflict("Der letzte Verwalter muss Verwalter bleiben.", "last_admin");
    }
    const levels = next.role === "admin" ? new Map<number, AccessLevel>() : next.levels;
    const known = db.prepare("SELECT 1 FROM accounts WHERE id = ?");
    for (const id of levels.keys()) if (!known.get(id)) throw badRequest("Dieses Konto gibt es nicht.");
    if (before.role === next.role && before.levels.size === levels.size && [...levels].every(([id, level]) => before.levels.get(id) === level)) return false;
    db.prepare("UPDATE users SET role = ? WHERE id = ?").run(next.role, userId);
    const drop = db.prepare("DELETE FROM account_access WHERE user_id = ? AND account_id = ?");
    for (const id of before.levels.keys()) if (!levels.has(id)) drop.run(userId, id);
    const put = db.prepare("INSERT OR REPLACE INTO account_access (user_id, account_id, level, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)");
    for (const [id, level] of levels) if (before.levels.get(id) !== level) put.run(userId, id, level, by, nowIso());
    if (next.role !== "admin") {
        db.prepare(
            "DELETE FROM transaction_unread WHERE user_id = @user AND transaction_id NOT IN (SELECT t.id FROM transactions t JOIN account_access x ON x.account_id = t.account_id WHERE x.user_id = @user)",
        ).run({ user: userId });
    }
    return true;
}
