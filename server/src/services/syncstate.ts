// The state of fetching an account: table account_sync_state (migration 0038). Only this module
// writes it. Without a row an account was never fetched and has nothing pending.

import type { Db } from "../db/database.js";

export interface SyncState {
    /** Last successful fetch of the bookings; the next one starts there. Null: never. */
    transactionsFetchedAt: string | null;
    /** Last successful fetch of the orders. Null: never. */
    ordersFetchedAt: string | null;
    /** The next fetch reaches back once: "all" as far as the bank allows, or to this day. Null: as always. */
    refetch: string | null;
}

export function syncState(db: Db, accountId: number): SyncState {
    const row = db.prepare("SELECT transactions_fetched_at AS t, orders_fetched_at AS o, refetch AS r FROM account_sync_state WHERE account_id = ?").get(accountId) as
        | { t: string | null; o: string | null; r: string | null }
        | undefined;
    return { transactionsFetchedAt: row?.t ?? null, ordersFetchedAt: row?.o ?? null, refetch: row?.r ?? null };
}

/** The bookings were fetched at `at`: the next fetch starts there, and a pending reach back is done. */
export function markTransactionsFetched(db: Db, accountId: number, at: string): void {
    db.prepare(
        `INSERT INTO account_sync_state (account_id, transactions_fetched_at) VALUES (?, ?)
         ON CONFLICT (account_id) DO UPDATE SET transactions_fetched_at = excluded.transactions_fetched_at, refetch = NULL`,
    ).run(accountId, at);
}

/** Attached again, the account starts from its newest booking. */
export function forgetTransactionsFetched(db: Db, accountId: number): void {
    db.prepare("UPDATE account_sync_state SET transactions_fetched_at = NULL WHERE account_id = ?").run(accountId);
}

export function markOrdersFetched(db: Db, accountId: number, at: string): void {
    db.prepare(
        `INSERT INTO account_sync_state (account_id, orders_fetched_at) VALUES (?, ?)
         ON CONFLICT (account_id) DO UPDATE SET orders_fetched_at = excluded.orders_fetched_at`,
    ).run(accountId, at);
}

export function forgetOrdersFetched(db: Db, accountId: number): void {
    db.prepare("UPDATE account_sync_state SET orders_fetched_at = NULL WHERE account_id = ?").run(accountId);
}
