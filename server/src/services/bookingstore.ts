// Bookings and their records (migration 0043): what the source delivered is a row of
// transaction_records, the booking that counts a row of transactions naming it. Only this module
// makes, replaces and removes them, so that every booking has exactly one record in its own account
// and no record stays without its booking (plans/datenbank-neuordnung.md, E4). transactions.record_id
// has no delete rule: removing a record any other way fails. Changing the values of a record in place
// (`UPDATE transaction_records`) stays with the fetch and the import; a test looks for the rest
// elsewhere.

import type { Db } from "../db/database.js";

/** Who delivered a booking: the bank, a file, the user, or MBM (counter booking, matcher, reconciling). */
export type RecordSource = "bank" | "import" | "manual" | "counter" | "matcher" | "adjustment";

/** SQL: the record sources the API calls "manual" (made in MBM, by the user or by MBM itself). */
export const MANUAL_RECORD_SOURCES = "('manual', 'counter', 'matcher', 'adjustment')";

/** A record as stored; what is left out takes the column's default. */
export interface RecordInput {
    source: RecordSource;
    status: "booked" | "pending";
    booking_date: string;
    amount: number;
    first_seen_at: string;
    import_id?: number | null;
    fingerprint?: string | null;
    value_date?: string | null;
    currency?: string;
    counterparty_name?: string;
    counterparty_iban?: string | null;
    counterparty_bic?: string;
    counterparty_account?: string;
    counterparty_bank_code?: string;
    ultimate_party?: string;
    remittance?: string;
    booking_text?: string;
    end_to_end_id?: string | null;
    reference?: string;
    mandate_id?: string;
    creditor_id?: string;
    customer_reference?: string;
    bank_reference?: string;
    is_return?: number;
    return_reason?: string;
    declined?: string;
    transfer?: string;
    refund?: number;
    raw?: string | null;
}

/** All columns of a record but id and account, as stored. */
export type StoredRecord = Required<RecordInput>;

const RECORD_COLUMNS = [
    "source",
    "status",
    "booking_date",
    "amount",
    "first_seen_at",
    "import_id",
    "fingerprint",
    "value_date",
    "currency",
    "counterparty_name",
    "counterparty_iban",
    "counterparty_bic",
    "counterparty_account",
    "counterparty_bank_code",
    "ultimate_party",
    "remittance",
    "booking_text",
    "end_to_end_id",
    "reference",
    "mandate_id",
    "creditor_id",
    "customer_reference",
    "bank_reference",
    "is_return",
    "return_reason",
    "declined",
    "transfer",
    "refund",
    "raw",
] as const satisfies readonly (keyof RecordInput)[];

const DEFAULTS: Omit<StoredRecord, "source" | "status" | "booking_date" | "amount" | "first_seen_at"> = {
    import_id: null,
    fingerprint: null,
    value_date: null,
    currency: "EUR",
    counterparty_name: "",
    counterparty_iban: null,
    counterparty_bic: "",
    counterparty_account: "",
    counterparty_bank_code: "",
    ultimate_party: "",
    remittance: "",
    booking_text: "",
    end_to_end_id: null,
    reference: "",
    mandate_id: "",
    creditor_id: "",
    customer_reference: "",
    bank_reference: "",
    is_return: 0,
    return_reason: "",
    declined: "",
    transfer: "",
    refund: 0,
    raw: null,
};

function insertRecord(db: Db, accountId: number, record: RecordInput): number {
    const full = { ...DEFAULTS, ...record } as StoredRecord;
    return Number(
        db
            .prepare(`INSERT INTO transaction_records (account_id, ${RECORD_COLUMNS.join(", ")}) VALUES (?, ${RECORD_COLUMNS.map(() => "?").join(", ")})`)
            .run(accountId, ...RECORD_COLUMNS.map((c) => full[c] ?? null)).lastInsertRowid,
    );
}

/**
 * Stores a booking with its record; returns the booking's id. Day and amount that count are the
 * record's unless `counting` gives others.
 */
export function insertBooking(db: Db, accountId: number, record: RecordInput, counting: { createdBy?: number | null; bookingDate?: string; amount?: number } = {}): number {
    return db.transaction(() => {
        const recordId = insertRecord(db, accountId, record);
        return Number(
            db
                .prepare("INSERT INTO transactions (account_id, record_id, booking_date, amount, created_by) VALUES (?, ?, ?, ?, ?)")
                .run(accountId, recordId, counting.bookingDate ?? record.booking_date, counting.amount ?? record.amount, counting.createdBy ?? null).lastInsertRowid,
        );
    })();
}

/** The stored record of booking `txId`, all columns but id and account. */
export function recordOf(db: Db, txId: number): StoredRecord {
    const row = db.prepare(`SELECT ${RECORD_COLUMNS.map((c) => `r.${c}`).join(", ")} FROM transactions t JOIN transaction_records r ON r.id = t.record_id WHERE t.id = ?`).get(txId) as
        | StoredRecord
        | undefined;
    if (!row) throw new Error(`Booking ${txId} does not exist.`);
    return row;
}

/**
 * Gives booking `txId` a new record; the old one goes. `takeValues`: day and amount that count become
 * the new record's (a pending booking that comes again or is booked now).
 */
export function replaceRecord(db: Db, txId: number, record: RecordInput, takeValues: boolean): void {
    db.transaction(() => {
        const old = db.prepare("SELECT account_id, record_id FROM transactions WHERE id = ?").get(txId) as { account_id: number; record_id: number } | undefined;
        if (!old) throw new Error(`Booking ${txId} does not exist.`);
        // The old record first: it may hold the fingerprint the new one takes
        db.prepare("UPDATE transaction_records SET fingerprint = NULL WHERE id = ?").run(old.record_id);
        const recordId = insertRecord(db, old.account_id, record);
        if (takeValues) db.prepare("UPDATE transactions SET record_id = ?, booking_date = ?, amount = ? WHERE id = ?").run(recordId, record.booking_date, record.amount, txId);
        else db.prepare("UPDATE transactions SET record_id = ? WHERE id = ?").run(recordId, txId);
        db.prepare("DELETE FROM transaction_records WHERE id = ?").run(old.record_id);
    })();
}

/**
 * Sets day and amount that count of booking `txId`. A booking made in MBM (a record by hand,
 * `MANUAL_RECORD_SOURCES`) has no other values than its own: its record changes along, with the
 * value date where given. The record of a booking from the bank or a file stays what it delivered.
 */
export function setBookingValues(db: Db, txId: number, values: { booking_date?: string; amount?: number; value_date?: string | null }): void {
    const pick = (keys: readonly (keyof typeof values)[]) => keys.filter((k) => values[k] !== undefined);
    const params = (keys: readonly (keyof typeof values)[]) => Object.fromEntries([...keys.map((k) => [k, values[k]]), ["id", txId]]);
    const sets = pick(["booking_date", "amount"]);
    if (sets.length) db.prepare(`UPDATE transactions SET ${sets.map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`).run(params(sets));
    const recordSets = pick(["booking_date", "amount", "value_date"]);
    if (recordSets.length)
        db.prepare(
            `UPDATE transaction_records SET ${recordSets.map((k) => `${k} = @${k}`).join(", ")}
             WHERE id = (SELECT record_id FROM transactions WHERE id = @id) AND source IN ${MANUAL_RECORD_SOURCES}`,
        ).run(params(recordSets));
}

/** Sets the source of the record of booking `txId` (a counter booking MBM made becomes one by hand). */
export function setRecordSource(db: Db, txId: number, source: RecordSource): void {
    db.prepare("UPDATE transaction_records SET source = ? WHERE id = (SELECT record_id FROM transactions WHERE id = ?)").run(source, txId);
}

/** Removes bookings for good, with their records; what hangs on them goes along (ON DELETE CASCADE). Returns how many. */
export function deleteBookings(db: Db, ids: readonly number[]): number {
    if (!ids.length) return 0;
    return db.transaction(() => {
        const list = JSON.stringify(ids);
        const records = (db.prepare("SELECT record_id AS id FROM transactions WHERE id IN (SELECT value FROM json_each(?))").all(list) as { id: number }[]).map((r) => r.id);
        const { changes } = db.prepare("DELETE FROM transactions WHERE id IN (SELECT value FROM json_each(?))").run(list);
        db.prepare("DELETE FROM transaction_records WHERE id IN (SELECT value FROM json_each(?))").run(JSON.stringify(records));
        return changes;
    })();
}
