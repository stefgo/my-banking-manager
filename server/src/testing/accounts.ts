// Accounts for tests that need a bank account without going through a fetch: one with its own bank
// access, and the bank's balance of a day (balance_points, migration 0044).

import type { Db } from "../db/database.js";
import { createConnection } from "../services/bankaccess.js";

/** A bank account on a bank access of its own; no opening balance, as every bank account. */
export function insertBankAccount(db: Db, input: { name?: string; iban?: string | null; kind?: string; acceptsCounters?: boolean; createdAt?: string } = {}): number {
    const name = input.name ?? "Giro";
    const conn = createConnection(db, { blz: "37050299", fintsUrl: "https://bank.example.invalid/", bankName: "Testbank" }, null).id;
    return Number(
        db
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at, iban, accepts_counters) VALUES (?, ?, ?, ?, 'landmark', 'blue', 0, ?, ?, ?)")
            .run(conn, input.iban ?? `ext-${name}`, input.kind ?? "giro", name, input.createdAt ?? "2026-01-01T00:00:00Z", input.iban ?? null, input.acceptsCounters ? 1 : 0).lastInsertRowid,
    );
}

/** The bank's booked balance of `day`, as a fetch stores it; the last one written is the newest. */
export function setBankBalance(db: Db, accountId: number, amount: number, day: string, fetchedAt = `${day}T08:00:00Z`): void {
    db.prepare(
        `INSERT INTO balance_points (account_id, day, amount, currency, fetched_at) VALUES (?, ?, ?, 'EUR', ?)
         ON CONFLICT (account_id, day) DO UPDATE SET amount = excluded.amount, fetched_at = excluded.fetched_at`,
    ).run(accountId, day, amount, fetchedAt);
}

/** Turns an account made for a test into a bank account on a bank access of its own. */
export function makeBankAccount(db: Db, accountId: number): void {
    const conn = createConnection(db, { blz: "37050299", fintsUrl: "https://bank.example.invalid/", bankName: "Testbank" }, null).id;
    db.prepare("UPDATE accounts SET connection_id = ?, external_id = ?, opening_balance = NULL WHERE id = ?").run(conn, `ext-${accountId}`, accountId);
}
