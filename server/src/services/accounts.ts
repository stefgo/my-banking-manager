import { reconcileTotals, scopeParts, todayIso, type AccessLevel, type Account, type AccountGroup, type AccountInfo, type AccountScope } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { accountFilter, levelOn, type Viewer } from "./access.js";
import { badRequest, conflict, AppError, notFound } from "../errors.js";
import { accountInfoValues, readAccountInfo, type AccountInfoColumns } from "./info.js";
import { accountSections, unprovenByAccount } from "./reconcile.js";
import { releaseRuleRefs } from "./rulestore.js";

// ---------- Groups ----------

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

/** The groups the viewer sees: for a member those that hold one of their accounts, and the groups above them. */
export function listGroups(db: Db, viewer: Viewer): AccountGroup[] {
    const groups = (db.prepare("SELECT * FROM account_groups ORDER BY position, id").all() as GroupRow[]).map(toGroup);
    if (viewer.all) return groups;
    const pathOf = accountGroupPaths(db);
    const visible = new Set([...viewer.levels.keys()].flatMap(pathOf));
    return groups.filter((g) => visible.has(g.id));
}

/** Refuses a group the viewer does not see like one that does not exist. */
export function requireVisibleGroup(db: Db, viewer: Viewer, id: number): void {
    if (!listGroups(db, viewer).some((g) => g.id === id)) throw notFound("Kontogruppe");
}

export function requireGroup(db: Db, id: number): GroupRow {
    const row = db.prepare("SELECT * FROM account_groups WHERE id = ?").get(id) as GroupRow | undefined;
    if (!row) throw notFound("Kontogruppe");
    return row;
}

/** Groups and accounts directly below `parentId`, in their shared order. */
function siblings(db: Db, parentId: number | null): { kind: "group" | "account"; id: number }[] {
    const groups = db.prepare("SELECT id, position FROM account_groups WHERE parent_id IS ?").all(parentId) as { id: number; position: number }[];
    const accounts = db.prepare("SELECT id, position FROM accounts WHERE group_id IS ?").all(parentId) as { id: number; position: number }[];
    return [
        ...groups.map((g) => ({ kind: "group" as const, id: g.id, position: g.position })),
        ...accounts.map((a) => ({ kind: "account" as const, id: a.id, position: a.position })),
    ]
        .sort((a, b) => a.position - b.position || (a.kind === b.kind ? a.id - b.id : a.kind === "group" ? -1 : 1))
        .map(({ kind, id }) => ({ kind, id }));
}

function renumber(db: Db, parentId: number | null, order: { kind: "group" | "account"; id: number }[]): void {
    const g = db.prepare("UPDATE account_groups SET parent_id = ?, position = ? WHERE id = ?");
    const a = db.prepare("UPDATE accounts SET group_id = ?, position = ? WHERE id = ?");
    order.forEach((n, i) => (n.kind === "group" ? g : a).run(parentId, i, n.id));
}

export const nextPosition = (db: Db, parentId: number | null): number => siblings(db, parentId).length;

function groupDepth(db: Db, id: number | null): number {
    let depth = 0;
    let cur = id;
    while (cur !== null) {
        depth++;
        cur = (db.prepare("SELECT parent_id FROM account_groups WHERE id = ?").get(cur) as { parent_id: number | null } | undefined)?.parent_id ?? null;
    }
    return depth;
}

/** Ids of a group and every group below it. */
export function groupSubtree(db: Db, id: number): number[] {
    const all = db.prepare("SELECT id, parent_id FROM account_groups").all() as { id: number; parent_id: number | null }[];
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const g of all) if (g.parent_id === out[i]) out.push(g.id);
    return out;
}

/** The ids of an account's group and of every group above it; accounts and groups are loaded once. */
export function accountGroupPaths(db: Db): (accountId: number) => number[] {
    const parents = new Map((db.prepare("SELECT id, parent_id FROM account_groups").all() as { id: number; parent_id: number | null }[]).map((g) => [g.id, g.parent_id]));
    const groups = new Map((db.prepare("SELECT id, group_id FROM accounts").all() as { id: number; group_id: number | null }[]).map((a) => [a.id, a.group_id]));
    const paths = new Map<number, number[]>();
    return (accountId) => {
        let path = paths.get(accountId);
        if (!path) {
            path = [];
            for (let id = groups.get(accountId) ?? null; id !== null && !path.includes(id); id = parents.get(id) ?? null) path.push(id);
            paths.set(accountId, path);
        }
        return path;
    };
}

const MAX_GROUP_DEPTH = 4;

export function createGroup(db: Db, input: { parentId: number | null; name: string; icon: string; color: string }): AccountGroup {
    if (input.parentId !== null) requireGroup(db, input.parentId);
    if (groupDepth(db, input.parentId) >= MAX_GROUP_DEPTH) throw badRequest(`Gruppen lassen sich höchstens ${MAX_GROUP_DEPTH} Ebenen tief schachteln.`);
    const id = Number(
        db.prepare("INSERT INTO account_groups (parent_id, name, icon, color, position) VALUES (?, ?, ?, ?, ?)").run(
            input.parentId,
            input.name,
            input.icon,
            input.color,
            nextPosition(db, input.parentId),
        ).lastInsertRowid,
    );
    return toGroup(requireGroup(db, id));
}

export function updateGroup(db: Db, id: number, input: { name?: string; icon?: string; color?: string; info?: AccountInfo }): AccountGroup {
    const row = requireGroup(db, id);
    db.prepare("UPDATE account_groups SET name = ?, icon = ?, color = ?, info_attributes = ?, info_notes = ?, info_dates = ? WHERE id = ?").run(
        input.name ?? row.name,
        input.icon ?? row.icon,
        input.color ?? row.color,
        ...accountInfoValues(row, input.info),
        id,
    );
    return toGroup(requireGroup(db, id));
}

/** Dissolves a group: what it holds takes its place in the parent and in the rules limited to the group. */
export function deleteGroup(db: Db, id: number): void {
    const row = requireGroup(db, id);
    const parentOrder = siblings(db, row.parent_id);
    const at = parentOrder.findIndex((n) => n.kind === "group" && n.id === id);
    const content = siblings(db, id);
    // While the content is still in the group
    releaseRuleRefs(db, { groups: [id] });
    parentOrder.splice(at, 1, ...content);
    renumber(db, row.parent_id, parentOrder);
    db.prepare("DELETE FROM account_groups WHERE id = ?").run(id);
}

export function moveTreeNode(db: Db, input: { kind: "group" | "account"; id: number; parentId: number | null; index: number }): void {
    if (input.kind === "group") requireGroup(db, input.id);
    else requireAccount(db, input.id);
    if (input.parentId !== null) {
        requireGroup(db, input.parentId);
        if (input.kind === "group" && groupSubtree(db, input.id).includes(input.parentId)) throw badRequest("Eine Gruppe kann nicht in sich selbst liegen.");
    }
    if (input.kind === "group") {
        const height = subtreeHeight(db, input.id);
        if (groupDepth(db, input.parentId) + height > MAX_GROUP_DEPTH) throw badRequest(`Gruppen lassen sich höchstens ${MAX_GROUP_DEPTH} Ebenen tief schachteln.`);
    }
    const current = input.kind === "group"
        ? (db.prepare("SELECT parent_id AS p FROM account_groups WHERE id = ?").get(input.id) as { p: number | null }).p
        : (db.prepare("SELECT group_id AS p FROM accounts WHERE id = ?").get(input.id) as { p: number | null }).p;
    const node = { kind: input.kind, id: input.id };
    const same = (n: { kind: string; id: number }) => n.kind === node.kind && n.id === node.id;
    if (current !== input.parentId) renumber(db, current, siblings(db, current).filter((n) => !same(n)));
    const order = siblings(db, input.parentId).filter((n) => !same(n));
    order.splice(Math.min(input.index, order.length), 0, node);
    renumber(db, input.parentId, order);
}

function subtreeHeight(db: Db, id: number): number {
    const kids = db.prepare("SELECT id FROM account_groups WHERE parent_id = ?").all(id) as { id: number }[];
    return 1 + Math.max(0, ...kids.map((k) => subtreeHeight(db, k.id)));
}

// ---------- Accounts ----------

interface AccountRow extends AccountInfoColumns {
    id: number;
    kind: Account["kind"];
    connection_id: number | null;
    external_id: string | null;
    name: string;
    icon: string;
    color: string;
    group_id: number | null;
    position: number;
    hidden: number;
    closed_on: string | null;
    iban: string | null;
    card_number: string | null;
    owner: string | null;
    currency: string;
    opening_balance: number | null;
    created_at: string;
    accepts_counters: number;
}

export function requireAccount(db: Db, id: number): AccountRow {
    const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as AccountRow | undefined;
    if (!row) throw notFound("Konto");
    return row;
}

export function requireOffline(db: Db, id: number): AccountRow {
    const row = requireAccount(db, id);
    if (row.connection_id !== null) throw badRequest("Das geht nur bei Offline-Konten.", "not_offline");
    return row;
}

/** Whether MBM may book counter bookings in an account: offline accounts always, bank accounts where allowed. */
export const acceptsCounters = (row: { connection_id: number | null; accepts_counters: number }): boolean => row.connection_id === null || row.accepts_counters === 1;

/** An open account MBM may book counter bookings in; anything else is refused. */
export function requireCounterTarget(db: Db, id: number): AccountRow {
    const row = requireAccount(db, id);
    if (!acceptsCounters(row)) throw badRequest("In diesem Konto lassen sich keine Gegenbuchungen anlegen.", "no_counters");
    return row;
}

/**
 * The balance without pending bookings, for a row `b` of `account_balances`. It holds all pending ones,
 * except next to a balance of the bank, which is only added the bank's own.
 */
const BOOKED_BALANCE = `b.balance - (SELECT COALESCE(SUM(bt.amount), 0) FROM transactions bt JOIN transaction_records br ON br.id = bt.record_id
        WHERE bt.account_id = b.account_id AND bt.deleted_at IS NULL AND br.status = 'pending' AND (b.has_bank_balance = 0 OR br.source = 'bank'))`;

// The balance is read, not kept (migration 0044): a bank account's is the newest balance of the bank
// plus its pending bookings, an offline account's the opening balance plus its bookings. What the
// bank booked after its newest balance (first seen later, by a fetch without a balance) is not in
// it until a fetch brings a balance again; `later_*` counts it for the hint at the account.
const ACCOUNT_SELECT = `
    SELECT a.*, b.balance, ${BOOKED_BALANCE} AS booked_balance, b.pending_sum, b.pending_count, b.transaction_count AS tx_count, b.has_bank_balance AS bank,
        COALESCE((SELECT fs.enabled FROM funding_settings fs WHERE fs.account_id = a.id), 1) AS funding_enabled,
        EXISTS (SELECT 1 FROM funding_decisions d WHERE d.account_id = a.id) AS has_decisions,
        p.day AS bp_day, p.fetched_at AS bp_fetched_at,
        CASE WHEN a.connection_id IS NULL THEN NULL ELSE (SELECT s.transactions_fetched_at FROM account_sync_state s WHERE s.account_id = a.id) END AS fetched_at,
        (SELECT COUNT(*) FROM transaction_records r WHERE r.account_id = a.id AND r.source = 'bank' AND r.status = 'booked' AND r.first_seen_at > p.fetched_at) AS later_count,
        (SELECT COALESCE(SUM(r.amount), 0) FROM transaction_records r WHERE r.account_id = a.id AND r.source = 'bank' AND r.status = 'booked' AND r.first_seen_at > p.fetched_at) AS later_sum
    FROM accounts a JOIN account_balances b ON b.account_id = a.id
    LEFT JOIN balance_points p ON a.connection_id IS NOT NULL AND a.closed_on IS NULL
        AND p.id = (SELECT q.id FROM balance_points q WHERE q.account_id = a.id ORDER BY q.fetched_at DESC, q.day DESC LIMIT 1)`;

type AccountSelectRow = AccountRow & {
    balance: number;
    booked_balance: number;
    pending_sum: number;
    pending_count: number;
    tx_count: number;
    bank: number;
    funding_enabled: number;
    has_decisions: number;
    bp_day: string | null;
    bp_fetched_at: string | null;
    fetched_at: string | null;
    later_count: number;
    later_sum: number;
};

const toAccount = (r: AccountSelectRow, access: AccessLevel, unproven = 0): Account => ({
    id: r.id,
    kind: r.kind,
    connectionId: r.connection_id,
    name: r.name,
    icon: r.icon,
    color: r.color,
    groupId: r.group_id,
    position: r.position,
    hidden: r.hidden === 1,
    closedOn: r.closed_on,
    iban: r.iban,
    cardNumber: r.card_number,
    owner: r.owner,
    currency: r.currency,
    openingBalance: r.opening_balance,
    balance: r.balance,
    bookedBalance: r.booked_balance,
    pendingSum: r.pending_sum,
    pendingCount: r.pending_count,
    transactionCount: r.tx_count,
    createdAt: r.created_at,
    info: readAccountInfo(r),
    acceptsCounters: acceptsCounters(r),
    // A closed account is not fetched any more: nothing to prove
    unproven: r.closed_on === null ? unproven : 0,
    access,
    // The matcher works here: open, with a bank balance, switched on, and it decided something or the balance has a gap
    fundingActive: r.closed_on === null && r.bank === 1 && r.funding_enabled === 1 && (r.has_decisions === 1 || unproven > 0),
    fetchedAt: r.fetched_at,
    bankBalance: r.bp_day === null || r.bp_fetched_at === null ? null : { day: r.bp_day, fetchedAt: r.bp_fetched_at, laterCount: r.later_count, laterSum: r.later_sum },
});

/** The accounts the viewer sees, each with their level. */
export function listAccounts(db: Db, viewer: Viewer): Account[] {
    const unproven = unprovenByAccount(db);
    return (db.prepare(`${ACCOUNT_SELECT} WHERE ${accountFilter(viewer, "a.id")} ORDER BY a.position, a.id`).all() as AccountSelectRow[]).map((r) => toAccount(r, levelOn(viewer, r.id)!, unproven.get(r.id)));
}

/** One account, for MBM itself and as the answer to whoever changed it, which takes `manage`. */
export function getAccount(db: Db, id: number): Account {
    const row = db.prepare(`${ACCOUNT_SELECT} WHERE a.id = ?`).get(id) as AccountSelectRow | undefined;
    if (!row) throw notFound("Konto");
    return toAccount(row, "manage", reconcileTotals(accountSections(db, id)).unproven);
}

export function createOfflineAccount(
    db: Db,
    input: { name: string; icon: string; color: string; groupId: number | null; openingBalance: number },
): Account {
    if (input.groupId !== null) requireGroup(db, input.groupId);
    const id = Number(
        db.prepare(
            `INSERT INTO accounts (kind, name, currency, icon, color, group_id, position, opening_balance, created_at)
             VALUES ('other', ?, 'EUR', ?, ?, ?, ?, ?, ?)`,
        ).run(input.name, input.icon, input.color, input.groupId, nextPosition(db, input.groupId), input.openingBalance, nowIso()).lastInsertRowid,
    );
    return getAccount(db, id);
}

export function updateAccount(
    db: Db,
    id: number,
    input: { name?: string; icon?: string; color?: string; hidden?: boolean; openingBalance?: number; info?: AccountInfo },
): Account {
    const row = requireAccount(db, id);
    if (input.openingBalance !== undefined && row.connection_id !== null) {
        throw badRequest("Den Anfangssaldo gibt es nur bei Offline-Konten.");
    }
    // A bank account has no opening balance: its balance is the bank's
    db.prepare("UPDATE accounts SET name = ?, icon = ?, color = ?, hidden = ?, opening_balance = ?, info_attributes = ?, info_notes = ?, info_dates = ? WHERE id = ?").run(
        input.name ?? row.name,
        input.icon ?? row.icon,
        input.color ?? row.color,
        input.hidden === undefined ? row.hidden : input.hidden ? 1 : 0,
        input.openingBalance ?? row.opening_balance,
        ...accountInfoValues(row, input.info),
        id,
    );
    return getAccount(db, id);
}

export const accountClosed = (message: string): AppError => new AppError("unprocessable", "account_closed", message);

export const isOpen = (db: Db, id: number): boolean => db.prepare("SELECT 1 FROM accounts WHERE id = ? AND closed_on IS NULL").get(id) !== undefined;

/**
 * Closes an account from `date` on. Its bookings and its link to the bank stay, so it can be opened
 * again. The stored orders are the caller's to clear.
 */
export function closeAccount(db: Db, id: number, date: string, today = todayIso()): Account {
    requireAccount(db, id);
    if (date > today) throw badRequest("Das Datum der Auflösung liegt in der Zukunft.");
    db.prepare("UPDATE accounts SET closed_on = ? WHERE id = ?").run(date, id);
    return getAccount(db, id);
}

/** Opens a closed account again; the next fetch starts from its last one. */
export function reopenAccount(db: Db, id: number): Account {
    requireAccount(db, id);
    db.prepare("UPDATE accounts SET closed_on = NULL WHERE id = ?").run(id);
    return getAccount(db, id);
}

/** An account that may be deleted on its own; throws for a missing one and for an account of a bank access. */
export function requireDeletableAccount(db: Db, id: number): AccountRow {
    const row = requireAccount(db, id);
    if (row.connection_id !== null) throw conflict("Bankkonten verschwinden mit ihrem Bankzugang.", "not_offline");
    return row;
}

export function deleteAccount(db: Db, id: number): AccountRow {
    const row = requireDeletableAccount(db, id);
    releaseRuleRefs(db, { accounts: [id] });
    // Counter bookings in other accounts lose their partner; their category stays as it is
    db.prepare("DELETE FROM accounts WHERE id = ?").run(id);
    const rest = siblings(db, row.group_id);
    renumber(db, row.group_id, rest);
    return row;
}

/**
 * Account ids a scope ("all", "group:<id>", "account:<id>" or several of them) stands for; what is gone and what
 * the viewer does not see drops out. Every list and figure takes its accounts from here.
 */
export function accountsInScope(db: Db, viewer: Viewer, scope: AccountScope): number[] {
    const all = db.prepare(`SELECT id, group_id FROM accounts WHERE ${accountFilter(viewer, "id")}`).all() as { id: number; group_id: number | null }[];
    if (scope === "all") return all.map((r) => r.id);
    const accounts = new Set<number>();
    const groups = new Set<number>();
    for (const p of scopeParts(scope)) {
        if (p.kind === "account") accounts.add(p.id);
        else for (const g of groupSubtree(db, p.id)) groups.add(g);
    }
    return all.filter((r) => accounts.has(r.id) || (r.group_id !== null && groups.has(r.group_id))).map((r) => r.id);
}

/** Balance of an account at the end of `date`. */
export function balanceAt(db: Db, accountId: number, date: string): number {
    const after = (db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE account_id = ? AND booking_date > ? AND deleted_at IS NULL").get(accountId, date) as { s: number }).s;
    const row = db.prepare("SELECT balance FROM account_balances WHERE account_id = ?").get(accountId) as { balance: number } | undefined;
    if (!row) throw notFound("Konto");
    return row.balance - after;
}

/** Balance (with and without pending bookings) and closing day of accounts, for figures that need nothing else of them (`getAccount` also reconciles). */
export const balancesOf = (db: Db, ids: number[]): { id: number; closedOn: string | null; balance: number; booked: number }[] =>
    ids.length
        ? (db
              .prepare(`SELECT a.id, a.closed_on AS closedOn, b.balance, ${BOOKED_BALANCE} AS booked FROM accounts a JOIN account_balances b ON b.account_id = a.id WHERE a.id IN (${ids.map(() => "?").join(",")})`)
              .all(...ids) as { id: number; closedOn: string | null; balance: number; booked: number }[])
        : [];

/** Whether an account has a balance of the bank: a bank account the bank sent a balance for. */
export function hasBankBalance(db: Db, accountId: number): boolean {
    return (db.prepare("SELECT has_bank_balance AS b FROM account_balances WHERE account_id = ?").get(accountId) as { b: number } | undefined)?.b === 1;
}
