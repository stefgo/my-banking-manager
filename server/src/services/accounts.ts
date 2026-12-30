import { reconcileTotals, scopeParts, todayIso, type AccessLevel, type Account, type AccountInfo, type AccountScope } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { accountFilter, levelOn, type Viewer } from "./access.js";
import { accountsInGroups, accountViews, type AccountView } from "./accountviews.js";
import { badRequest, conflict, AppError, notFound } from "../errors.js";
import { accountInfoValues, readAccountInfo, type AccountInfoColumns } from "./info.js";
import { accountSections, unprovenByAccount } from "./reconcile.js";
import { releaseRuleRefs } from "./rulestore.js";

interface AccountRow extends AccountInfoColumns {
    id: number;
    kind: Account["kind"];
    connection_id: number | null;
    external_id: string | null;
    bank_number: string | null;
    ident: string;
    name: string;
    icon: string;
    color: string;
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

const toAccount = (r: AccountSelectRow, view: AccountView, access: AccessLevel, unproven = 0): Account => ({
    id: r.id,
    ident: r.ident,
    kind: r.kind,
    connectionId: r.connection_id,
    name: view.name ?? r.name,
    accountName: r.name,
    bankId: r.bank_number,
    icon: view.icon ?? r.icon,
    color: view.color ?? r.color,
    groupId: view.groupId,
    position: view.position,
    hidden: view.hidden,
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

/** The accounts the viewer sees, each with their level and as it stands in their tree. */
export function listAccounts(db: Db, viewer: Viewer): Account[] {
    const unproven = unprovenByAccount(db);
    const view = accountViews(db, viewer);
    return (db.prepare(`${ACCOUNT_SELECT} WHERE ${accountFilter(viewer, "a.id")} ORDER BY a.id`).all() as AccountSelectRow[])
        .map((r) => toAccount(r, view(r.id), levelOn(viewer, r.id)!, unproven.get(r.id)))
        .sort((a, b) => a.position - b.position || a.id - b.id);
}

/** One account, for MBM itself and as the answer to whoever changed it; an account just made is theirs to manage. */
export function getAccount(db: Db, viewer: Viewer, id: number): Account {
    const row = db.prepare(`${ACCOUNT_SELECT} WHERE a.id = ?`).get(id) as AccountSelectRow | undefined;
    if (!row) throw notFound("Konto");
    return toAccount(row, accountViews(db, viewer)(id), levelOn(viewer, id) ?? "manage", reconcileTotals(accountSections(db, id)).unproven);
}

/** Makes an offline account. Returns its id. */
export function createOfflineAccount(db: Db, input: { name: string; icon: string; color: string; openingBalance: number }): number {
    return Number(
        db.prepare(
            `INSERT INTO accounts (kind, name, currency, icon, color, opening_balance, created_at)
             VALUES ('other', ?, 'EUR', ?, ?, ?, ?)`,
        ).run(input.name, input.icon, input.color, input.openingBalance, nowIso()).lastInsertRowid,
    );
}

/** Changes what all share of an account, apart from its name, which stays. */
export function updateAccount(db: Db, id: number, input: { openingBalance?: number; info?: AccountInfo }): void {
    const row = requireAccount(db, id);
    if (input.openingBalance !== undefined && row.connection_id !== null) {
        throw badRequest("Den Anfangssaldo gibt es nur bei Offline-Konten.");
    }
    // A bank account has no opening balance: its balance is the bank's
    db.prepare("UPDATE accounts SET opening_balance = ?, info_attributes = ?, info_notes = ?, info_dates = ? WHERE id = ?").run(
        input.openingBalance ?? row.opening_balance,
        ...accountInfoValues(row, input.info),
        id,
    );
}

export const accountClosed = (message: string): AppError => new AppError("unprocessable", "account_closed", message);

export const isOpen = (db: Db, id: number): boolean => db.prepare("SELECT 1 FROM accounts WHERE id = ? AND closed_on IS NULL").get(id) !== undefined;

/**
 * Closes an account from `date` on. Its bookings and its link to the bank stay, so it can be opened
 * again. The stored orders are the caller's to clear.
 */
export function closeAccount(db: Db, id: number, date: string, today = todayIso()): void {
    requireAccount(db, id);
    if (date > today) throw badRequest("Das Datum der Auflösung liegt in der Zukunft.");
    db.prepare("UPDATE accounts SET closed_on = ? WHERE id = ?").run(date, id);
}

/** Opens a closed account again; the next fetch starts from its last one. */
export function reopenAccount(db: Db, id: number): void {
    requireAccount(db, id);
    db.prepare("UPDATE accounts SET closed_on = NULL WHERE id = ?").run(id);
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
    return row;
}

/**
 * Account ids a scope ("all", "group:<id>", "account:<id>" or several of them) stands for; what is gone, what
 * the viewer does not see and the groups of others drop out. Every list and figure takes its accounts from here.
 */
export function accountsInScope(db: Db, viewer: Viewer, scope: AccountScope): number[] {
    const all = (db.prepare(`SELECT id FROM accounts WHERE ${accountFilter(viewer, "id")}`).all() as { id: number }[]).map((r) => r.id);
    if (scope === "all") return all;
    const parts = scopeParts(scope);
    const chosen = accountsInGroups(db, viewer, parts.filter((p) => p.kind === "group").map((p) => p.id));
    for (const p of parts) if (p.kind === "account") chosen.add(p.id);
    return all.filter((id) => chosen.has(id));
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
