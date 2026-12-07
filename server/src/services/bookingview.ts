// Bookings as the services read them (plans/objektmodell-bereinigung.md, step 1): one type for a
// booking with its record, the connector's marks and its links, and one way to read it. Whoever
// needs a booking as an object reads it here; SQL that only sums, counts or filters stays where it
// is. Writing stays with bookingstore.ts (bookings and records), linkstore.ts (links) and
// fundingstore.ts (the matcher).
//
// The links come from transaction_links in one query per read, not in a subquery per booking.

import type { Declined } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { notFound } from "../http/errors.js";
import type { RecordSource } from "./bookingstore.js";
import type { CounterOrigin } from "./linkstore.js";

/** The connector's mark for a move between own pots (PayPal: repayment of "Später bezahlen", credit, payout). */
export type TransferMark = "repayment" | "credit" | "payout";

/** The pair a booking is in (transaction_links, kind 'counter'), seen from the booking. */
export interface CounterLink {
    /** The other booking. */
    transactionId: number;
    /** Its account. */
    accountId: number;
    /** Which side MBM made: this booking, the other one, or neither (two bookings linked). */
    made: "self" | "other" | null;
    origin: CounterOrigin;
    /** The rule that linked the pair or made the side; null when none did or it was deleted. */
    ruleId: number | null;
    /** The side MBM made was changed by a user since. */
    edited: boolean;
    /** The user took the payment of the side MBM made away; it gets none again. */
    paidReleased: boolean;
}

export interface Booking {
    id: number;
    accountId: number;
    recordId: number;
    /** Day and amount that count. */
    bookingDate: string;
    amount: number;
    /** Day and amount the source delivered (the record's). */
    recordDate: string;
    recordAmount: number;
    valueDate: string | null;
    currency: string;
    status: "booked" | "pending";
    source: RecordSource;
    importId: number | null;
    fingerprint: string | null;
    firstSeenAt: string;
    createdBy: number | null;
    deletedAt: string | null;
    counterpartyName: string;
    counterpartyIban: string | null;
    counterpartyBic: string;
    counterpartyAccount: string;
    counterpartyBankCode: string;
    ultimateParty: string;
    remittance: string;
    bookingText: string;
    endToEndId: string | null;
    reference: string;
    mandateId: string;
    creditorId: string;
    customerReference: string;
    bankReference: string;
    isReturn: boolean;
    returnReason: string;
    declined: Declined | null;
    transfer: TransferMark | null;
    refund: boolean;
    /** MBM deleted the counter booking it had made for this booking, because of a return. */
    counterDropped: { at: string; accountId: number | null } | null;
    counter: CounterLink | null;
    /** The booking this return gave back. */
    returnOfId: number | null;
    /** The return, not deleted, that gave this booking back. */
    returnedById: number | null;
    /** A linked return or a booking given back by one, both live: neither counts in figures. */
    returned: boolean;
    /** At a counter booking: the payment it paid. */
    paidId: number | null;
    /** At a payment: the counter booking, not deleted, that paid it. */
    paidById: number | null;
    /** The decision of the matcher whose own booking (credit or settlement) this is. */
    entryOf: number | null;
}

/** Record sources of bookings made in MBM, by the user or by MBM itself; the API calls them all "manual". */
export const MADE_IN_MBM: readonly RecordSource[] = ["manual", "counter", "matcher", "adjustment"];
export const madeInMbm = (source: RecordSource): boolean => MADE_IN_MBM.includes(source);

/**
 * Settled with a booking in the same account: `entry` is the side MBM made there, `settled` the
 * booking it settles. Neither `createCounter` nor a rule makes a counter booking in the same account.
 */
export function settlementOf(b: Pick<Booking, "accountId" | "counter">): "entry" | "settled" | null {
    if (!b.counter || b.counter.accountId !== b.accountId) return null;
    return b.counter.made === "self" ? "entry" : b.counter.made === "other" ? "settled" : null;
}

/** The columns of a booking over `transactions_full t`, named as `Booking` names them. */
const COLUMNS = `t.id, t.account_id AS accountId, t.record_id AS recordId, t.booking_date AS bookingDate, t.amount, t.bank_date AS recordDate, t.bank_amount AS recordAmount,
    t.value_date AS valueDate, t.currency, t.status, t.record_source AS source, t.import_id AS importId, t.fingerprint, t.first_seen_at AS firstSeenAt,
    t.created_by AS createdBy, t.deleted_at AS deletedAt, t.counterparty_name AS counterpartyName, t.counterparty_iban AS counterpartyIban,
    t.counterparty_bic AS counterpartyBic, t.counterparty_account AS counterpartyAccount, t.counterparty_bank_code AS counterpartyBankCode,
    t.ultimate_party AS ultimateParty, t.remittance, t.booking_text AS bookingText, t.end_to_end_id AS endToEndId, t.reference, t.mandate_id AS mandateId,
    t.creditor_id AS creditorId, t.customer_reference AS customerReference, t.bank_reference AS bankReference, t.is_return AS isReturn,
    t.return_reason AS returnReason, t.declined, t.transfer, t.refund, t.counter_dropped_at AS counterDroppedAt, t.counter_dropped_account_id AS counterDroppedAccountId`;

/** What `readBookings` reads; every SQL part is written over `transactions_full t`. */
export interface BookingQuery {
    /** More columns, named in camelCase; they come with each booking as they are. */
    columns?: string;
    joins?: string;
    where?: string;
    order?: string;
    limit?: number;
}

interface LinkRow {
    kind: "counter" | "return" | "paid";
    fromId: number;
    toId: number;
    created: number;
    origin: CounterOrigin | null;
    ruleId: number | null;
    edited: number;
    paidReleased: number;
    fromAccount: number;
    toAccount: number;
    fromLive: number;
    toLive: number;
}

/** Above this many bookings, a read takes all links and entries at once instead of those of its bookings. */
const ALL_LINKS_FROM = 1000;

const LINK_SELECT = `SELECT l.kind, l.from_id AS fromId, l.to_id AS toId, l.created, l.origin, l.rule_id AS ruleId, l.edited, l.paid_released AS paidReleased,
        f.account_id AS fromAccount, o.account_id AS toAccount, f.deleted_at IS NULL AS fromLive, o.deleted_at IS NULL AS toLive
    FROM transaction_links l JOIN transactions f ON f.id = l.from_id JOIN transactions o ON o.id = l.to_id`;

const IDS = "(SELECT value FROM json_each(?))";

/** The links and the matcher's entries of these bookings, by booking. */
function linkFacts(db: Db, ids: readonly number[]): { links: Map<number, LinkRow[]>; entries: Map<number, number> } {
    const all = ids.length > ALL_LINKS_FROM;
    const list = JSON.stringify(ids);
    const rows = (
        all ? db.prepare(`${LINK_SELECT} ORDER BY l.id`).all() : db.prepare(`${LINK_SELECT} WHERE l.from_id IN ${IDS} OR l.to_id IN ${IDS} ORDER BY l.id`).all(list, list)
    ) as LinkRow[];
    const links = new Map<number, LinkRow[]>();
    const add = (id: number, row: LinkRow) => {
        const known = links.get(id);
        if (known) known.push(row);
        else links.set(id, [row]);
    };
    for (const r of rows) {
        add(r.fromId, r);
        add(r.toId, r);
    }
    const entryRows = (
        all
            ? db.prepare("SELECT transaction_id AS id, decision_id AS decision FROM funding_decision_members WHERE role = 'entry'").all()
            : db.prepare(`SELECT transaction_id AS id, decision_id AS decision FROM funding_decision_members WHERE role = 'entry' AND transaction_id IN ${IDS}`).all(list)
    ) as { id: number; decision: number }[];
    return { links, entries: new Map(entryRows.map((r) => [r.id, r.decision])) };
}

type Row = Omit<Booking, "isReturn" | "declined" | "transfer" | "refund" | "counterDropped" | "counter" | "returnOfId" | "returnedById" | "returned" | "paidId" | "paidById" | "entryOf"> & {
    isReturn: number;
    declined: string;
    transfer: string;
    refund: number;
    counterDroppedAt: string | null;
    counterDroppedAccountId: number | null;
};

const declinedOf = (value: string): Declined | null => (value === "rejected" || value === "cancelled" ? value : null);
const transferOf = (value: string): TransferMark | null => (value === "repayment" || value === "credit" || value === "payout" ? value : null);

function toBooking<X>(row: Row & X, links: readonly LinkRow[], entryOf: number | null): Booking & X {
    const { isReturn, declined, transfer, refund, counterDroppedAt, counterDroppedAccountId, ...rest } = row;
    const id = row.id;
    let counter: CounterLink | null = null;
    let returnOfId: number | null = null;
    let returnedById: number | null = null;
    let returnOfLive = false;
    let paidId: number | null = null;
    let paidById: number | null = null;
    for (const l of links) {
        const from = l.fromId === id;
        if (l.kind === "counter") {
            counter = {
                transactionId: from ? l.toId : l.fromId,
                accountId: from ? l.toAccount : l.fromAccount,
                made: l.created === 1 ? (from ? "self" : "other") : null,
                origin: l.origin!,
                ruleId: l.ruleId,
                edited: l.edited === 1,
                paidReleased: l.paidReleased === 1,
            };
        } else if (l.kind === "return") {
            if (from) {
                returnOfId = l.toId;
                returnOfLive = l.toLive === 1;
            } else if (l.fromLive === 1) returnedById = l.fromId;
        } else if (from) paidId = l.toId;
        else if (paidById === null && l.fromLive === 1) paidById = l.fromId;
    }
    return {
        ...(rest as Omit<Row, "isReturn" | "declined" | "transfer" | "refund" | "counterDroppedAt" | "counterDroppedAccountId"> & X),
        isReturn: isReturn === 1,
        declined: declinedOf(declined),
        transfer: transferOf(transfer),
        refund: refund === 1,
        counterDropped: counterDroppedAt === null ? null : { at: counterDroppedAt, accountId: counterDroppedAccountId },
        counter,
        returnOfId,
        returnedById,
        returned: (returnOfId !== null && returnOfLive) || returnedById !== null,
        paidId,
        paidById,
        entryOf,
    };
}

/** The bookings `query` finds, with `args` for its parameters in the order of the SQL (columns, joins, where, order). */
export function readBookings<X extends object = object>(db: Db, query: BookingQuery = {}, ...args: unknown[]): (Booking & X)[] {
    const sql = `SELECT ${COLUMNS}${query.columns ? `, ${query.columns}` : ""} FROM transactions_full t ${query.joins ?? ""}
        ${query.where ? `WHERE ${query.where}` : ""} ORDER BY ${query.order ?? "t.id"} ${query.limit !== undefined ? `LIMIT ${Math.trunc(query.limit)}` : ""}`;
    const rows = db.prepare(sql).all(...args) as (Row & X)[];
    if (!rows.length) return [];
    const { links, entries } = linkFacts(
        db,
        rows.map((r) => r.id),
    );
    return rows.map((r) => toBooking(r, links.get(r.id) ?? [], entries.get(r.id) ?? null));
}

/** The bookings with these ids, in no particular order; those that do not exist are left out. */
export const readBookingsById = (db: Db, ids: readonly number[], where?: string): Booking[] =>
    ids.length ? readBookings(db, { where: `t.id IN ${IDS}${where ? ` AND ${where}` : ""}` }, JSON.stringify(ids)) : [];

export const readBooking = (db: Db, id: number): Booking | undefined => readBookings(db, { where: "t.id = ?" }, id)[0];

export function requireBooking(db: Db, id: number): Booking {
    const booking = readBooking(db, id);
    if (!booking) throw notFound("Umsatz");
    return booking;
}
