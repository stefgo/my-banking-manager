// Bookings for tests, stored the way the services store them (bookingstore.ts): a record and the
// booking naming it. A test gives the columns of both in one row, as transactions_full shows them.

import type { Db } from "../db/database.js";
import { insertBooking, type RecordInput, type RecordSource } from "../services/bookingstore.js";

/** Columns of transactions itself; everything else belongs to the record. */
const BOOKING_COLUMNS = new Set(["deleted_at", "created_by", "counter_dropped_at", "counter_dropped_account_id"]);

/**
 * Stores a booking from one row: the columns of transactions_full. booking_date and amount are the
 * values that count; record_date and record_amount, where given, what the source delivered (the
 * booking then shows as changed). `source` is the record's.
 */
export function insertTestBooking(db: Db, row: Record<string, unknown>): number {
    const { account_id, booking_date, amount, record_date, record_amount, source, status, first_seen_at, ...rest } = row as Record<string, unknown> & { account_id: number; booking_date: string; amount: number };
    const record: Record<string, unknown> = {};
    const booking: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) (BOOKING_COLUMNS.has(k) ? booking : record)[k] = v;
    const id = insertBooking(
        db,
        account_id,
        {
            ...(record as Partial<RecordInput>),
            source: (source as RecordSource | undefined) ?? "manual",
            status: (status as "booked" | "pending" | undefined) ?? "booked",
            booking_date: (record_date as string | undefined) ?? booking_date,
            amount: (record_amount as number | undefined) ?? amount,
            first_seen_at: (first_seen_at as string | undefined) ?? "2026-01-01T00:00:00Z",
        },
        { bookingDate: booking_date, amount, createdBy: (booking.created_by as number | null | undefined) ?? null },
    );
    const sets = Object.keys(booking).filter((k) => k !== "created_by");
    if (sets.length) db.prepare(`UPDATE transactions SET ${sets.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...sets.map((k) => booking[k]), id);
    return id;
}

/** SQL for `WHERE id = …` in an UPDATE of transaction_records: the record of booking ?. */
export const RECORD_OF = "id = (SELECT record_id FROM transactions WHERE id = ?)";
