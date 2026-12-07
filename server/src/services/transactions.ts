import {
    addDaysIso,
    cleanValue,
    formatCents,
    matchTxQuery,
    parseTxQuery,
    todayIso,
    toIsoDate,
    RULE_FIELD_LIMITS,
    type AccountScope,
    type Mandate,
    type SettleManyResponse,
    type SettleSkipReason,
    type Transaction,
    type TransactionList,
    type TxEdit,
    type TxEditField,
    type TxRange,
    type TxTechnical,
    type TxFunding,
    type TxQueryNode,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { badRequest, conflict, notFound } from "../http/errors.js";
import { accountClosed, accountsInScope, balanceAt, getAccount, requireAccount, requireCounterTarget, requireOffline } from "./accounts.js";
import { madeInMbm, readBookings, readBookingsById, requireBooking, settlementOf, type Booking, type BookingQuery } from "./bookingview.js";
import { descendantIds, getSlot } from "./categories.js";
import { queryTargets, type QueryState } from "./querytarget.js";
import { clearEntry, entryOf, REFUND_IDS, setDecisionState, setEntry } from "./fundingstore.js";
import {
    HAS_COUNTER,
    insertCounterLink,
    insertPaidLink,
    markCounterEdited,
    noCounter,
    removeCounterLink,
    removePaidLink,
    returnedBy,
    type CounterOrigin,
} from "./linkstore.js";
import { ruleNames } from "./rulestore.js";
import { deleteBookings, insertBooking, setBookingValues, setRecordSource, type RecordSource } from "./bookingstore.js";

/** What the API shows of a booking besides the booking itself (`API_COLUMNS`). */
interface ApiExtras {
    /** The largest share's category; a split booking shows that one. */
    categoryId: number | null;
    categorySource: "rule" | "manual" | "auto" | null;
    editCounterparty: string | null;
    editCounterpartySource: TxEdit["source"] | null;
    editRemittance: string | null;
    editRemittanceSource: TxEdit["source"] | null;
    /** JSON of the active decision of the matcher the booking belongs to (`FUNDING`); null without one. */
    fundingJson: string | null;
    /** 1 when new for the user asking; missing where no user asks. */
    unread?: number;
}

type ApiBooking = Booking & ApiExtras;

/**
 * The active decision of the matcher a booking belongs to (plans/herkunft-zuordner.md): as its
 * payment, repayment or one of its refunds, or as the credit or settlement it booked. Only bookings
 * that can belong to one look (a refund among the refunds of its account's decisions).
 */
const FUNDING = `(SELECT json_object('id', d.id, 'paymentId', dp.transaction_id, 'repaymentId', (SELECT dr.transaction_id FROM funding_decision_members dr WHERE dr.decision_id = d.id AND dr.role = 'repayment'),
        'refundIds', json(${REFUND_IDS}), 'source', d.source,
        'madeBy', d.made_by, 'open', d.open, 'stale', d.stale, 'repaymentDays', COALESCE(fs.repayment_days, 60),
        'paymentDay', (SELECT pp.bank_date FROM transactions_full pp WHERE pp.id = dp.transaction_id),
        'level', CASE WHEN d.made_by = 'user' OR d.confidence >= COALESCE(fs.level_sure, 950) THEN 'sure' WHEN d.confidence >= COALESCE(fs.level_likely, 700) THEN 'likely'
                      WHEN d.confidence >= COALESCE(fs.level_possible, 300) THEN 'possible' ELSE 'low' END)
    FROM funding_decision_members fm JOIN funding_decisions d ON d.id = fm.decision_id LEFT JOIN funding_settings fs ON fs.account_id = d.account_id
        LEFT JOIN funding_decision_members dp ON dp.decision_id = d.id AND dp.role = 'payment'
    WHERE fm.transaction_id = t.id AND fm.active = 1 AND (fm.role <> 'refund' OR (t.refund = 1 AND d.account_id = t.account_id))
    LIMIT 1)`;

const API_COLUMNS = `c.category_id AS categoryId, c.source AS categorySource, ec.value AS editCounterparty, ec.source AS editCounterpartySource,
    er.value AS editRemittance, er.source AS editRemittanceSource, ${FUNDING} AS fundingJson`;

// One row per booking: a split booking shows its largest share
const API_JOINS = `LEFT JOIN transaction_categories c ON c.rowid = (
        SELECT x.rowid FROM transaction_categories x WHERE x.transaction_id = t.id ORDER BY abs(x.amount) DESC, x.category_id LIMIT 1)
    LEFT JOIN transaction_edits ec ON ec.transaction_id = t.id AND ec.field = 'counterparty'
    LEFT JOIN transaction_edits er ON er.transaction_id = t.id AND er.field = 'remittance'`;

/** New for the user given as the first parameter; a deleted booking is never new. */
const UNREAD = "(t.deleted_at IS NULL AND EXISTS (SELECT 1 FROM transaction_unread u WHERE u.transaction_id = t.id AND u.user_id = ?)) AS unread";

/**
 * Bookings with what the API shows of them. With `userId` also whether each is new for that user.
 * `args` are those of `query.joins`, `query.where` and `query.order`.
 */
function readApiBookings(db: Db, query: BookingQuery, userId: number | null, ...args: unknown[]): ApiBooking[] {
    const columns = [API_COLUMNS, userId !== null ? UNREAD : null, query.columns ?? null].filter((c) => c !== null).join(", ");
    return readBookings<ApiExtras>(db, { ...query, columns, joins: `${API_JOINS} ${query.joins ?? ""}` }, ...(userId !== null ? [userId] : []), ...args);
}

/** Counterparty of the bookings that set the balance of an offline account. */
export const BALANCE_ADJUSTMENT = "Saldo-Abgleich";

/** Bookings left out of lists and figures: those the user deleted. */
export const LIVE = "deleted_at IS NULL";

/**
 * Bookings that count in figures: neither a linked return nor the booking it gave back. A pair
 * whose other half was deleted counts again.
 */
export const NOT_RETURNED = `NOT EXISTS (SELECT 1 FROM transaction_links nr JOIN transactions ro ON ro.id = nr.to_id WHERE nr.kind = 'return' AND nr.from_id = t.id AND ro.deleted_at IS NULL)
    AND ${returnedBy("t")} IS NULL`;

interface FundingFacts {
    id: number;
    paymentId: number | null;
    repaymentId: number | null;
    refundIds: number[];
    source: TxFunding["source"];
    madeBy: TxFunding["madeBy"];
    open: number;
    stale: number;
    level: TxFunding["level"];
    repaymentDays: number;
    paymentDay: string | null;
}

const fundingFacts = (b: ApiExtras): FundingFacts | null => (b.fundingJson ? (JSON.parse(b.fundingJson) as FundingFacts) : null);

/** The decision of the matcher a booking belongs to, from `FUNDING`. */
function fundingOf(b: ApiBooking): TxFunding | null {
    const d = fundingFacts(b);
    if (!d) return null;
    // A credit still without its repayment after the window: a proof may be missing
    const age = d.paymentDay ? Math.round((Date.parse(`${todayIso()}T00:00:00Z`) - Date.parse(`${d.paymentDay}T00:00:00Z`)) / 86_400_000) : 0;
    const overdue = d.source === "credit" && d.repaymentId === null && d.open === 0 && age > d.repaymentDays;
    return {
        decisionId: d.id,
        role: b.entryOf === d.id ? "booking" : d.paymentId === b.id ? "payment" : d.repaymentId === b.id ? "repayment" : "refund",
        source: d.source,
        madeBy: d.madeBy,
        level: d.level,
        open: d.open === 1,
        stale: d.stale === 1,
        paymentId: d.paymentId,
        repaymentId: d.repaymentId,
        refundIds: d.refundIds,
        overdueDays: overdue ? age : null,
    };
}

/** What the search reads of a booking besides the booking itself. */
const queryState = (b: ApiBooking): QueryState => {
    const funding = fundingFacts(b);
    return {
        categoryId: b.categoryId,
        edits: { counterparty: b.editCounterparty, remittance: b.editRemittance },
        unread: b.unread === 1,
        funding: funding && { source: funding.source, open: funding.open === 1, stale: funding.stale === 1 },
    };
};

function toTransaction(b: ApiBooking, names: ReadonlyMap<number, string>): Transaction {
    const counter = b.counter;
    const ruleName = counter?.ruleId != null ? names.get(counter.ruleId) : undefined;
    const settlement = settlementOf(b);
    return {
        id: b.id,
        accountId: b.accountId,
        bookingDate: b.bookingDate,
        valueDate: b.valueDate,
        amount: b.amount,
        currency: "EUR",
        counterpartyName: b.counterpartyName,
        ultimateParty: b.ultimateParty,
        counterpartyIban: b.counterpartyIban,
        remittance: b.remittance,
        bookingText: b.bookingText,
        reference: b.reference,
        customerReference: b.customerReference,
        bankReference: b.bankReference,
        mandateId: b.mandateId,
        creditorId: b.creditorId,
        counterpartyBic: b.counterpartyBic,
        counterpartyAccount: b.counterpartyAccount,
        counterpartyBankCode: b.counterpartyBankCode,
        status: b.status,
        source: madeInMbm(b.source) ? "manual" : b.source === "import" ? "import" : "bank",
        importId: b.importId,
        counterTransactionId: counter?.transactionId ?? null,
        counterRole: counter === null ? null : counter.made === "self" ? "created" : counter.made === "other" ? "origin" : "linked",
        counterAccountId: counter?.accountId ?? null,
        counterAuto: counter !== null && (counter.origin === "auto" || (counter.origin === "rule" && counter.made === null)),
        counterRule: counter?.ruleId != null && ruleName !== undefined ? { id: counter.ruleId, name: ruleName } : null,
        counterEdited: counter?.made === "self" && counter.edited,
        settlement,
        declined: b.declined,
        refund: b.refund,
        // MBM made the settlement: the matcher, also where it books as migration 0033 did
        autoSettled: settlement !== null && counter?.origin === "matcher",
        funding: fundingOf(b),
        paidTxId: b.paidId,
        paidBy: b.paidById,
        counterDropped: b.counterDropped,
        isReturn: b.isReturn,
        returnReason: b.returnReason,
        returnOfId: b.returnOfId,
        returnedById: b.returnedById,
        categoryId: b.categoryId,
        categorySource: b.categorySource,
        createdAt: b.firstSeenAt,
        unread: b.unread === 1,
        edits: {
            counterparty: b.editCounterpartySource ? { value: b.editCounterparty, source: b.editCounterpartySource } : null,
            remittance: b.editRemittanceSource ? { value: b.editRemittance, source: b.editRemittanceSource } : null,
        },
        // A booking made in MBM follows its record: only one from the bank or a file can differ
        original: !madeInMbm(b.source) && (b.amount !== b.recordAmount || b.bookingDate !== b.recordDate) ? { amount: b.recordAmount, bookingDate: b.recordDate } : null,
        deletedAt: b.deletedAt,
    };
}

/** Bookings as the API shows them; the names of the rules are read once. */
function toTransactions(db: Db, list: readonly ApiBooking[]): Transaction[] {
    const names = list.some((b) => b.counter?.ruleId != null) ? ruleNames(db) : new Map<number, string>();
    return list.map((b) => toTransaction(b, names));
}

export function getTransaction(db: Db, id: number): Transaction {
    const booking = readApiBookings(db, { where: "t.id = ?" }, null, id)[0];
    if (!booking) throw notFound("Umsatz");
    return toTransactions(db, [booking])[0]!;
}

/** Bookings as the API shows them, by id, in the order of `ids`; those that do not exist are left out. */
export function getTransactions(db: Db, ids: readonly number[]): Transaction[] {
    if (!ids.length) return [];
    const byId = new Map(toTransactions(db, readApiBookings(db, { where: "t.id IN (SELECT value FROM json_each(?))" }, null, JSON.stringify(ids))).map((t) => [t.id, t]));
    return ids.flatMap((id) => byId.get(id) ?? []);
}

type DbRow = Record<string, string | number | null>;

/** Everything stored about a booking, as it is: its row with raw parsed, its shares and its edits. */
export function transactionTechnical(db: Db, id: number): TxTechnical {
    const row = db.prepare("SELECT * FROM transactions_full WHERE id = ?").get(id) as DbRow | undefined;
    if (!row) throw notFound("Umsatz");
    const { raw: rawText, ...columns } = row;
    let raw: unknown = null;
    if (typeof rawText === "string" && rawText !== "") {
        try {
            raw = JSON.parse(rawText);
        } catch {
            raw = rawText;
        }
    }
    const user = row.created_by === null ? undefined : (db.prepare("SELECT name FROM users WHERE id = ?").get(row.created_by) as { name: string } | undefined);
    return {
        columns,
        raw,
        createdByName: user?.name ?? null,
        categories: db.prepare("SELECT * FROM transaction_categories WHERE transaction_id = ? ORDER BY category_id").all(id) as DbRow[],
        edits: db.prepare("SELECT * FROM transaction_edits WHERE transaction_id = ? ORDER BY field").all(id) as DbRow[],
    };
}

/** First and last day of a range, relative to `today`. `to` is open for ranges that end today. */
export function rangeBounds(range: TxRange, today = todayIso()): { from: string | null; to: string | null } {
    const [y, m] = today.split("-").map(Number) as [number, number];
    switch (range) {
        case "month":
            return { from: toIsoDate(new Date(y, m - 1, 1)), to: null };
        case "last":
            return { from: toIsoDate(new Date(y, m - 2, 1)), to: toIsoDate(new Date(y, m - 1, 0)) };
        case "30":
            return { from: addDaysIso(today, -29), to: null };
        case "90":
            return { from: addDaysIso(today, -89), to: null };
        case "365":
            return { from: addDaysIso(today, -364), to: null };
        case "all":
            return { from: null, to: null };
    }
}

/** Ids of a category and all its descendants. */
export const categorySubtree = descendantIds;

/** Categories that do not count in figures. Each category's own setting decides; subcategories do not inherit it. */
const EXCLUDED_CATEGORIES = "SELECT id FROM categories WHERE excluded_from_stats = 1";

/** A share (`tc`) that counts in figures. Bookings without a category always count, wherever "Ohne Kategorie" sits in the tree. */
const REPORTABLE_SHARE = `(tc.category_id IS NULL OR tc.category_id NOT IN (${EXCLUDED_CATEGORIES}))`;

/** A booking (`t`) that counts in figures with at least one share. */
const REPORTABLE = `(${NOT_RETURNED} AND t.id IN (SELECT x.id FROM transactions x LEFT JOIN transaction_categories tc ON tc.transaction_id = x.id WHERE ${REPORTABLE_SHARE}))`;

/**
 * The categories a category filter ("none" or ids, comma-separated, not "all") picks: each with its subcategories,
 * and whether bookings without a category belong to it.
 */
function pickedCategories(db: Db, category: string): { ids: number[]; none: boolean } {
    const picked = new Set(category.split(","));
    const ids = [...new Set([...picked].filter((x) => x !== "none").flatMap((x) => categorySubtree(db, Number(x))))];
    // "Ohne Kategorie" below a picked category belongs to it like a subcategory
    const parent = getSlot(db).parentId;
    return { ids, none: picked.has("none") || (parent !== null && ids.includes(parent)) };
}

export interface TxFilter {
    scope: AccountScope;
    range?: TxRange;
    from?: string;
    to?: string;
    q?: string;
    category: string;
    dir: "all" | "in" | "out";
    /** Only the bookings that count in figures, or only the others. */
    stats?: "all" | "reportable" | "internal";
    pending?: boolean;
    /** Only the deleted bookings, which are left out otherwise. */
    deleted?: boolean;
    limit: number;
}

/** Bookings matching the filter; `unread` and `ist:neu` are those of `userId`. */
export function listTransactions(db: Db, f: TxFilter, userId: number): TransactionList {
    const accountIds = accountsInScope(db, f.scope);
    if (!accountIds.length) return { items: [], total: 0, count: 0, truncated: false };
    const where: string[] = [`t.account_id IN (${accountIds.map(() => "?").join(",")})`, f.deleted ? "t.deleted_at IS NOT NULL" : "t.deleted_at IS NULL"];
    const args: unknown[] = [...accountIds];
    const bounds = f.range ? rangeBounds(f.range) : { from: null, to: null };
    const from = f.from ?? bounds.from;
    const to = f.to ?? bounds.to;
    if (from) {
        where.push("t.booking_date >= ?");
        args.push(from);
    }
    if (to) {
        where.push("t.booking_date <= ?");
        args.push(to);
    }
    if (f.category !== "all") {
        const { ids, none } = pickedCategories(db, f.category);
        const parts: string[] = [];
        // A split booking belongs to every category it has a share in
        if (ids.length) parts.push(`EXISTS (SELECT 1 FROM transaction_categories x WHERE x.transaction_id = t.id AND x.category_id IN (${ids.map(() => "?").join(",")}))`);
        if (none) parts.push("NOT EXISTS (SELECT 1 FROM transaction_categories x WHERE x.transaction_id = t.id)");
        where.push(`(${parts.join(" OR ")})`);
        args.push(...ids);
    }
    if (f.dir === "in") where.push("t.amount > 0");
    if (f.dir === "out") where.push("t.amount < 0");
    if (f.stats === "reportable") where.push(REPORTABLE);
    if (f.stats === "internal") where.push(`NOT ${REPORTABLE}`);
    if (f.pending) where.push("t.status = 'pending'");
    const parsed = f.q ? parseTxQuery(f.q.trim()) : null;
    if (parsed && !parsed.ok) throw badRequest(parsed.error);
    let rows = readApiBookings(db, { where: where.join(" AND "), order: "t.booking_date DESC, t.id DESC" }, userId, ...args);
    if (parsed?.query) {
        const query = parsed.query;
        const target = queryTargets(db);
        rows = rows.filter((b) => matchTxQuery(query, target(b, queryState(b))));
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return {
        items: toTransactions(db, rows.slice(0, f.limit)),
        total,
        count: rows.length,
        truncated: rows.length > f.limit,
    };
}

/** The live bookings of account `accountId` search `query` finds (no user: `ist:neu` finds none). */
export function matchingIds(db: Db, accountId: number, query: TxQueryNode): Set<number> {
    const target = queryTargets(db);
    const rows = readApiBookings(db, { where: "t.account_id = ? AND t.deleted_at IS NULL" }, null, accountId);
    return new Set(rows.filter((b) => matchTxQuery(query, target(b, queryState(b)))).map((b) => b.id));
}

// ---------- Bookings by hand ----------

export interface ManualInput {
    bookingDate: string;
    valueDate?: string | null;
    amount: number;
    counterpartyName: string;
    counterpartyIban?: string | null;
    remittance: string;
    status: "booked" | "pending";
    categoryId?: number | null;
}

function setCategory(db: Db, txId: number, categoryId: number | null, source: "manual" | "auto"): void {
    db.prepare("DELETE FROM transaction_categories WHERE transaction_id = ?").run(txId);
    if (categoryId === null) return;
    const amount = (db.prepare("SELECT amount FROM transactions WHERE id = ?").get(txId) as { amount: number }).amount;
    db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, ?, ?)").run(txId, categoryId, amount, source);
}

function requireCategory(db: Db, id: number): void {
    if (!db.prepare("SELECT id FROM categories WHERE id = ?").get(id)) throw badRequest("Diese Kategorie gibt es nicht.");
}

/**
 * Books by hand. On an account with a bank balance the balance stays the bank's: the booking only
 * changes the history before it (as an import does). A fetch later takes it over when the bank
 * delivers the same booking.
 */
export function createManual(db: Db, accountId: number, input: ManualInput, userId: number | null, source: "manual" | "adjustment" = "manual"): Transaction {
    requireAccount(db, accountId);
    if (input.categoryId) requireCategory(db, input.categoryId);
    const id = insertBooking(
        db,
        accountId,
        {
            source,
            status: input.status,
            booking_date: input.bookingDate,
            value_date: input.valueDate ?? input.bookingDate,
            amount: input.amount,
            counterparty_name: input.counterpartyName,
            counterparty_iban: input.counterpartyIban || null,
            remittance: input.remittance,
            first_seen_at: nowIso(),
        },
        { createdBy: userId },
    );
    // Rules never run on a booking by hand by themselves
    if (input.categoryId != null) setCategory(db, id, input.categoryId, "manual");
    return getTransaction(db, id);
}

function requireLive(b: Pick<Booking, "deletedAt">): void {
    if (b.deletedAt) throw conflict("Dieser Umsatz ist gelöscht. Stelle ihn zuerst wieder her.", "deleted");
}

/** Fields only a booking entered by hand can change; of all others only amount and booking date. */
const MANUAL_ONLY = ["valueDate", "counterpartyName", "counterpartyIban", "remittance", "status", "categoryId"] as const;

/** A single share follows the new amount; the shares of a split stay as they are. */
export function followAmount(db: Db, id: number, amount: number): void {
    db.prepare(
        "UPDATE transaction_categories SET amount = @amount WHERE transaction_id = @id AND (SELECT count(*) FROM transaction_categories WHERE transaction_id = @id) = 1",
    ).run({ amount, id });
}

/**
 * Gives a booking from the bank or an import the amount and booking date that count. What it came
 * with stays in its record: the booking shows as changed while one of the two differs from it.
 */
export function setCountingValues(db: Db, id: number, amount: number, bookingDate: string): void {
    const row = db.prepare("SELECT amount FROM transactions WHERE id = ?").get(id) as { amount: number };
    setBookingValues(db, id, { amount, booking_date: bookingDate });
    if (amount !== row.amount) followAmount(db, id, amount);
}

/**
 * Changes a booking. One entered by hand changes as a whole; of one from the bank or an import
 * only amount and booking date, and not while it is pending. On an account with a bank
 * balance, the balance stays the bank's.
 */
export function updateTransaction(db: Db, id: number, input: Partial<ManualInput>): Transaction {
    const b = requireBooking(db, id);
    requireLive(b);
    markCounterEdited(db, id);
    const moves = (input.amount !== undefined && input.amount !== b.amount) || (input.bookingDate !== undefined && input.bookingDate !== b.bookingDate);
    // A counter booking the user moves, or a payment of another amount, no longer pays or is paid
    if (b.paidId !== null && moves) unlinkPaid(db, id, false);
    if (b.paidById !== null && input.amount !== undefined && input.amount !== b.amount) unlinkPaid(db, b.paidById, false);
    if (madeInMbm(b.source)) updateManual(db, b, input);
    else {
        if (MANUAL_ONLY.some((k) => input[k] !== undefined)) throw badRequest("Bei diesem Umsatz lassen sich nur Datum und Betrag ändern.", "not_manual");
        if (b.status === "pending") throw conflict("Vorgemerkte Umsätze lassen sich erst ändern, wenn sie gebucht sind.", "pending");
        const amount = input.amount ?? b.amount;
        const bookingDate = input.bookingDate ?? b.bookingDate;
        setCountingValues(db, id, amount, bookingDate);
        followCounter(db, b, input);
    }
    return getTransaction(db, id);
}

function updateManual(db: Db, b: Booking, input: Partial<ManualInput>): void {
    const id = b.id;
    if (input.categoryId) requireCategory(db, input.categoryId);
    // A booking by hand is what the user entered: record and booking change together
    setBookingValues(db, id, {
        booking_date: input.bookingDate ?? b.bookingDate,
        amount: input.amount ?? b.amount,
        value_date: input.valueDate === undefined ? (input.bookingDate ?? b.valueDate) : input.valueDate,
    });
    db.prepare("UPDATE transaction_records SET counterparty_name = ?, counterparty_iban = ?, remittance = ?, status = ? WHERE id = ?").run(
        input.counterpartyName ?? b.counterpartyName,
        input.counterpartyIban === undefined ? b.counterpartyIban : input.counterpartyIban || null,
        input.remittance ?? b.remittance,
        input.status ?? b.status,
        b.recordId,
    );
    if (input.categoryId !== undefined) setCategory(db, id, input.categoryId, "manual");
    else followAmount(db, id, input.amount ?? b.amount);
    // A new text by hand is what the booking says now; an older adjustment of it is obsolete
    const dropEdit = db.prepare("DELETE FROM transaction_edits WHERE transaction_id = ? AND field = ?");
    if (input.counterpartyName !== undefined && input.counterpartyName !== b.counterpartyName) dropEdit.run(id, "counterparty");
    if (input.remittance !== undefined && input.remittance !== b.remittance) dropEdit.run(id, "remittance");
    followCounter(db, b, input);
}

/**
 * A counter booking MBM made (always one made in MBM, in an account that accepts them) follows its
 * partner's amount and date. Bookings linked by hand each keep their own.
 */
function followCounter(db: Db, b: Booking, input: Partial<ManualInput>): void {
    if (!b.counter || b.counter.made === null || (input.amount === undefined && input.bookingDate === undefined)) return;
    const other = readBookingsById(db, [b.counter.transactionId])[0];
    if (!other || !madeInMbm(other.source)) return;
    const amount = -(input.amount ?? b.amount);
    // A counter booking that paid a payment stays on its day; of another amount it pays it no longer
    const paid = other.paidId !== null;
    if (paid && amount !== other.amount) unlinkPaid(db, other.id, false);
    if (paid && amount === other.amount) setBookingValues(db, other.id, { amount });
    else setBookingValues(db, other.id, { amount, booking_date: input.bookingDate ?? b.bookingDate, value_date: input.bookingDate ?? b.bookingDate });
    followAmount(db, other.id, amount);
}

/**
 * Deletes a booking, after its other side has let go of it. One made in MBM goes for good. All
 * others stay as deleted, with their fingerprint, so that neither a fetch nor an import brings them
 * back. On an account with a bank balance, the balance stays the bank's.
 */
function removeBooking(db: Db, b: Booking): void {
    userDropsFundingEntry(db, b.id);
    releaseCounter(db, b);
    if (madeInMbm(b.source)) {
        deleteBookings(db, [b.id]);
        return;
    }
    db.prepare("UPDATE transactions SET deleted_at = ? WHERE id = ?").run(nowIso(), b.id);
    db.prepare("DELETE FROM transaction_unread WHERE transaction_id = ?").run(b.id);
}

/** Deletes a live booking as `deleteTransaction` does, without answering with it. */
export function deleteBooking(db: Db, id: number): void {
    const b = requireBooking(db, id);
    requireLive(b);
    removeBooking(db, b);
}

/**
 * Deletes a booking (`removeBooking`) and answers with it: as it was, where it went for good.
 * A deleted booking from an import can then go for good with `purgeTransaction`.
 */
export function deleteTransaction(db: Db, id: number): Transaction {
    const b = requireBooking(db, id);
    requireLive(b);
    const gone = madeInMbm(b.source) ? getTransaction(db, id) : null;
    removeBooking(db, b);
    return gone ?? getTransaction(db, id);
}

/**
 * Removes a deleted booking from an import for good, with all it holds; returns it as it was. Its
 * fingerprint goes too, so a new import of the file or a fetch brings it back as a new booking.
 * Not for bookings of the bank (the next fetch would bring them back at once). The balance stays: a
 * deleted booking no longer counts.
 */
export function purgeTransaction(db: Db, id: number): Transaction {
    const b = requireBooking(db, id);
    if (!b.deletedAt) throw conflict("Lösche den Umsatz zuerst.", "not_deleted");
    if (b.source !== "import") throw conflict("Nur gelöschte Umsätze aus einem Import lassen sich endgültig löschen. Bank-Umsätze brächte der nächste Abruf wieder.", "not_purgeable");
    const gone = getTransaction(db, id);
    deleteBookings(db, [id]);
    return gone;
}

/** Brings back a deleted booking. */
export function restoreTransaction(db: Db, id: number): Transaction {
    if (!requireBooking(db, id).deletedAt) throw conflict("Dieser Umsatz ist nicht gelöscht.", "not_deleted");
    db.prepare("UPDATE transactions SET deleted_at = NULL WHERE id = ?").run(id);
    return getTransaction(db, id);
}

/** Shows an own text for a field; null shows the bank's value and keeps rules from filling it. */
export function setTransactionEdit(db: Db, id: number, field: TxEditField, value: string | null): Transaction {
    const b = requireBooking(db, id);
    const bank = field === "counterparty" ? b.ultimateParty || b.counterpartyName : b.remittance;
    const clean = value === null ? null : cleanValue(value, RULE_FIELD_LIMITS[field]);
    if (clean === "") throw badRequest("Bitte einen Text eingeben.");
    db.prepare(
        `INSERT INTO transaction_edits (transaction_id, field, value, source) VALUES (?, ?, ?, 'manual')
         ON CONFLICT (transaction_id, field) DO UPDATE SET value = excluded.value, source = 'manual'`,
    ).run(id, field, clean === bank ? null : clean);
    markCounterEdited(db, id);
    return getTransaction(db, id);
}

/** Takes back the decision for a field: it shows the bank's value and counts as not set again. */
export function clearTransactionEdit(db: Db, id: number, field: TxEditField): Transaction {
    requireBooking(db, id);
    db.prepare("DELETE FROM transaction_edits WHERE transaction_id = ? AND field = ?").run(id, field);
    markCounterEdited(db, id);
    return getTransaction(db, id);
}

export function assignCategory(db: Db, ids: number[], categoryId: number | null): number {
    if (categoryId !== null) requireCategory(db, categoryId);
    let changed = 0;
    for (const id of ids) {
        if (!db.prepare("SELECT id FROM transactions WHERE id = ?").get(id)) continue;
        setCategory(db, id, categoryId, "manual");
        markCounterEdited(db, id);
        changed++;
    }
    return changed;
}

// ---------- Counter bookings ----------

/**
 * Books the opposite amount of `b` in `target` and links the two: on the day of `b`, with the
 * name of its account as counterparty and its purpose (the bank's) as purpose. On an account with a
 * bank balance, the balance stays the bank's. Returns the id of the counter booking.
 */
function insertCounter(
    db: Db,
    b: Booking,
    targetId: number,
    userId: number | null,
    origin: CounterOrigin,
    ruleId: number | null,
    texts?: { counterparty: string; bookingText: string },
): number {
    const account = requireAccount(db, b.accountId);
    const recordSource: RecordSource = origin === "matcher" ? "matcher" : "counter";
    return db.transaction(() => {
        const id = insertBooking(
            db,
            targetId,
            {
                source: recordSource,
                status: "booked",
                booking_date: b.bookingDate,
                value_date: b.bookingDate,
                amount: -b.amount,
                counterparty_name: texts?.counterparty ?? account.name,
                remittance: b.remittance || b.counterpartyName,
                booking_text: texts?.bookingText ?? "",
                first_seen_at: nowIso(),
            },
            { createdBy: userId },
        );
        insertCounterLink(db, { fromId: id, toId: b.id, created: true, origin, ruleId });
        db.prepare("UPDATE transactions SET counter_dropped_at = NULL, counter_dropped_account_id = NULL WHERE id = ?").run(b.id);
        return id;
    })();
}

/**
 * Books the opposite amount of `txId` in `targetId`, an account that accepts counter bookings
 * (e.g. a cash withdrawal from the current account → cash). Both get `categoryId`; without one the
 * booking keeps its own and the counter booking has none.
 */
export function createCounter(db: Db, txId: number, targetId: number, userId: number | null, categoryId: number | null): Transaction {
    const b = requireBooking(db, txId);
    requireLive(b);
    const target = requireCounterTarget(db, targetId);
    if (b.accountId === targetId) throw badRequest("Die Gegenbuchung muss in einem anderen Konto liegen.");
    if (b.counter) throw conflict(HAS_COUNTER, "has_counter");
    if (categoryId) requireCategory(db, categoryId);
    const id = insertCounter(db, b, target.id, userId, "user", null);
    if (categoryId !== null) {
        setCategory(db, id, categoryId, "auto");
        setCategory(db, b.id, categoryId, "auto");
    }
    return getTransaction(db, id);
}

/**
 * The action "Gegenbuchung anlegen" of rule `ruleId`: books the counter booking of `txId` in
 * `targetId` with the rule's category, which the booking has from the same rule already. The caller
 * has checked that the booking and the account fit (`rulecreate.ts`).
 */
export function createCounterByRule(db: Db, txId: number, targetId: number, ruleId: number, categoryId: number | null): number {
    const id = insertCounter(db, requireBooking(db, txId), targetId, null, "rule", ruleId);
    if (categoryId !== null)
        db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) SELECT id, ?, amount, 'rule', ? FROM transactions WHERE id = ?").run(categoryId, ruleId, id);
    return id;
}

// ---------- Counter bookings that paid a payment ----------

/**
 * Counter booking `counterId` paid payment `paymentId` (plans/herkunft-schritt-4b-5-6.md, B): it moves to the
 * payment's day, within its account; the balance stays as it is.
 */
export function linkPaid(db: Db, counterId: number, paymentId: number): void {
    insertPaidLink(db, counterId, paymentId);
    const { day } = db.prepare("SELECT booking_date AS day FROM transactions WHERE id = ?").get(paymentId) as { day: string };
    setBookingValues(db, counterId, { booking_date: day });
}

/**
 * Takes the payment of counter booking `counterId` away. It goes back to the day of the booking it
 * counters, unless the user changed it. `released`: the user took it away, the search never gives
 * it one again.
 */
export function unlinkPaid(db: Db, counterId: number, released: boolean): void {
    if (!removePaidLink(db, counterId, released)) return;
    const origin = db
        .prepare("SELECT o.booking_date AS day FROM transaction_links l JOIN transactions o ON o.id = l.to_id WHERE l.kind = 'counter' AND l.from_id = ? AND l.edited = 0")
        .get(counterId) as { day: string } | undefined;
    if (origin) setBookingValues(db, counterId, { booking_date: origin.day });
}

// ---------- Settling with an unknown booking ----------

/** Counterparty and kind of booking of a settling booking. */
export const SETTLE_COUNTERPARTY = "Unbekannt";
export const SETTLE_TEXT = "Ausgleich";

const SETTLE_REFUSALS: Record<SettleSkipReason, () => Error> = {
    not_found: () => notFound("Umsatz"),
    deleted: () => conflict("Dieser Umsatz ist gelöscht. Stelle ihn zuerst wieder her.", "deleted"),
    pending: () => conflict("Vorgemerkte Umsätze lassen sich erst ausgleichen, wenn sie gebucht sind.", "pending"),
    zero: () => badRequest("Ein Umsatz über 0,00 € lässt sich nicht ausgleichen.", "zero"),
    has_counter: () => conflict(HAS_COUNTER, "has_counter"),
    returned: () => conflict("Dieser Umsatz gehört zu einer Rückbuchung.", "returned"),
    no_bank_balance: () => badRequest("Ausgleichen geht nur bei Konten mit Saldo von der Bank. In einem Offline-Konto gleichst du den Saldo ab.", "no_bank_balance"),
    closed: () => accountClosed("Dieses Konto ist aufgelöst."),
};

/** Why `b` cannot be settled; null if it can. */
function settleBlocker(db: Db, b: Booking): SettleSkipReason | null {
    if (b.deletedAt) return "deleted";
    if (b.status === "pending") return "pending";
    if (b.amount === 0) return "zero";
    if (b.counter) return "has_counter";
    if (b.returned) return "returned";
    const account = db.prepare("SELECT a.closed_on, b.has_bank_balance AS bank FROM accounts a JOIN account_balances b ON b.account_id = a.id WHERE a.id = ?").get(b.accountId) as
        | { closed_on: string | null; bank: number }
        | undefined;
    if (!account?.bank) return "no_bank_balance";
    if (account.closed_on !== null) return "closed";
    return null;
}

/** Books the settling booking of `b`, which can be settled; returns its id. */
function insertSettlement(db: Db, b: Booking, userId: number | null, categoryId: number | null): number {
    const id = insertCounter(db, b, b.accountId, userId, "user", null, { counterparty: SETTLE_COUNTERPARTY, bookingText: SETTLE_TEXT });
    // Only the settling booking: the settled one is what it is (a payment stays an expense)
    if (categoryId !== null) setCategory(db, id, categoryId, "auto");
    return id;
}

/**
 * Settles a booking without evidence: the money came from a source MBM does not know, or went to
 * one. Books the opposite amount in the same account ("Unbekannt", "Ausgleich", on the day of the
 * booking) and links both. Only on an account with a bank balance, which stays the bank's: the
 * settling booking moves the amount in the history before its day. `categoryId` goes to the
 * settling booking only. Returns the settling booking.
 */
export function settleWithUnknown(db: Db, txId: number, userId: number | null, categoryId: number | null): Transaction {
    const b = requireBooking(db, txId);
    const blocker = settleBlocker(db, b);
    if (blocker) throw SETTLE_REFUSALS[blocker]();
    if (categoryId !== null) requireCategory(db, categoryId);
    return getTransaction(db, insertSettlement(db, b, userId, categoryId));
}

// ---------- Bookings of the matcher ----------

/** Kind of booking of a credit the matcher books (plans/herkunft-zuordner.md, F1 a). */
export const CREDIT_TEXT = "Kredit";

/**
 * Books what the matcher decided for booking `txId`: the opposite amount in the same account, on its
 * day, linked, with its counterparty, the kind "Kredit" or "Ausgleich", `categoryId` and decision
 * `decisionId`. Returns its id; null where the booking cannot be settled (pending, linked already …).
 */
export function insertFundingEntry(db: Db, txId: number, kind: "credit" | "settle", decisionId: number, categoryId: number | null): number | null {
    const b = readBookingsById(db, [txId])[0];
    if (!b || settleBlocker(db, b)) return null;
    const entry = insertCounter(db, b, b.accountId, null, "matcher", null, { counterparty: b.counterpartyName, bookingText: kind === "credit" ? CREDIT_TEXT : SETTLE_TEXT });
    setEntry(db, entry, decisionId);
    if (categoryId !== null) setCategory(db, entry, categoryId, "auto");
    return entry;
}

/** Takes away a booking of the matcher that no longer follows from its decisions; the balance stays the bank's. */
export function removeFundingEntry(db: Db, entryId: number): void {
    if (!db.prepare(`SELECT 1 FROM transactions t WHERE t.id = ? AND ${entryOf("t")} IS NOT NULL`).get(entryId)) return;
    separateCounter(db, entryId);
    deleteBookings(db, [entryId]);
}

/**
 * The user deletes or separates a booking of the matcher: its decision counts as thrown out, and the
 * booking it was for gets nothing from the matcher any more (it does not come back).
 */
function userDropsFundingEntry(db: Db, entryId: number): void {
    const entry = readBookingsById(db, [entryId])[0];
    // Without the link it goes along with its booking (deleted by the user): nothing to learn
    if (!entry || entry.entryOf === null || !entry.counter) return;
    clearEntry(db, entryId);
    setDecisionState(db, entry.entryOf, "rejected", [`entry:${entry.counter.transactionId}`]);
}

/** Settles each of `ids` on its own; skips those that cannot be settled, with the reason. */
export function settleMany(db: Db, ids: number[], userId: number | null, categoryId: number | null): SettleManyResponse {
    if (categoryId !== null) requireCategory(db, categoryId);
    const unique = [...new Set(ids)];
    const found = new Map(readBookingsById(db, unique).map((b) => [b.id, b]));
    let settled = 0;
    const skipped: SettleManyResponse["skipped"] = [];
    for (const id of unique) {
        const b = found.get(id);
        const blocker = b ? settleBlocker(db, b) : "not_found";
        if (blocker) {
            skipped.push({ id, reason: blocker });
            continue;
        }
        insertSettlement(db, b!, userId, categoryId);
        settled++;
    }
    return { settled, skipped };
}

const cleanIbanSql = (column: string) => `UPPER(REPLACE(${column}, ' ', ''))`;

/** The bank's day of booking `t`: the one it came with, also once the user changed it. */
export const BANK_DAY = "t.bank_date";

/**
 * Bookings `t` that "Mit Umsatz verknüpfen" offers as the other side, and the extended search of a
 * link run takes: booked, live, without a counter booking, not 0 and not part of a linked return.
 */
export const LINK_CANDIDATE = `t.status = 'booked' AND t.${LIVE} AND ${noCounter("t")} AND t.amount <> 0 AND ${NOT_RETURNED}`;

/**
 * Bookings `txId` can be linked to, on any account including its own: opposite amount, booked,
 * without a counter booking, with `days` at most that many days before or after it by the bank's
 * day. First those where one side names the IBAN of the other's account, then by distance in days.
 */
export function counterCandidates(db: Db, txId: number, userId: number, days?: number): Transaction[] {
    const b = requireBooking(db, txId);
    requireLinkable(b);
    const day = b.recordDate;
    const rows = readApiBookings(
        db,
        {
            joins: "JOIN accounts other ON other.id = t.account_id JOIN accounts own ON own.id = ?",
            where: `t.id <> ? AND t.amount = ? AND ${LINK_CANDIDATE} AND (? IS NULL OR abs(julianday(${BANK_DAY}) - julianday(?)) <= ?)`,
            order: `COALESCE(${cleanIbanSql("t.counterparty_iban")} = ${cleanIbanSql("own.iban")}, 0) OR COALESCE(${cleanIbanSql("?")} = ${cleanIbanSql("other.iban")}, 0) DESC,
                    abs(julianday(${BANK_DAY}) - julianday(?)), t.booking_date DESC, t.id DESC`,
            limit: 50,
        },
        userId,
        b.accountId,
        b.id,
        -b.amount,
        days ?? null,
        day,
        days ?? null,
        b.counterpartyIban,
        day,
    );
    return toTransactions(db, rows);
}

/** Refuses a booking that cannot be linked to any other. */
function requireLinkable(b: Booking): void {
    requireLive(b);
    if (b.counter) throw conflict(HAS_COUNTER, "has_counter");
    if (b.status === "pending") throw conflict("Vorgemerkte Umsätze lassen sich erst verknüpfen, wenn sie gebucht sind.", "pending");
    if (b.amount === 0) throw badRequest("Ein Umsatz über 0,00 € lässt sich nicht verknüpfen.");
    if (b.returned) throw conflict("Dieser Umsatz gehört zu einer Rückbuchung.", "returned");
}

/**
 * Links two existing bookings with opposite amounts, on two accounts or on the same one. Their
 * categories stay: those are a matter of the rules. `origin`: by hand, found by MBM itself, or by
 * the action of rule `ruleId`.
 */
export function linkBookings(db: Db, txId: number, otherId: number, origin: Exclude<CounterOrigin, "matcher">, ruleId: number | null = null): void {
    if (txId === otherId) throw badRequest("Ein Umsatz lässt sich nicht mit sich selbst verknüpfen.");
    const [b, other] = [requireBooking(db, txId), requireBooking(db, otherId)];
    requireLinkable(b);
    requireLinkable(other);
    if (b.amount !== -other.amount) throw badRequest("Verknüpfen lassen sich nur Umsätze mit genau entgegengesetztem Betrag.");
    insertCounterLink(db, { fromId: Math.min(b.id, other.id), toId: Math.max(b.id, other.id), created: false, origin, ruleId });
}

/** Links two bookings by hand (`linkBookings`) and answers with the first. */
export function linkCounter(db: Db, txId: number, otherId: number): Transaction {
    linkBookings(db, txId, otherId, "user");
    return getTransaction(db, txId);
}

/**
 * Takes away the link of a booking and its other side; both stay as they are. A side MBM made
 * (counter booking, booking of the matcher) is an ordinary one by hand from then on.
 */
export function separateCounter(db: Db, id: number): void {
    const made = db.prepare("SELECT from_id AS id FROM transaction_links WHERE kind = 'counter' AND created = 1 AND (from_id = ? OR to_id = ?)").get(id, id) as { id: number } | undefined;
    removeCounterLink(db, id);
    if (made) setRecordSource(db, made.id, "manual");
}

/**
 * The booking a counter booking was made from loses the category it got from that, unless either of
 * the two was recategorised since. Rules do not run on it again.
 */
function dropCounterCategory(db: Db, origin: number, counter: number): void {
    // Both still carry the same automatic category: it came from the counter booking
    db.prepare(
        `DELETE FROM transaction_categories WHERE transaction_id = ? AND source = 'auto'
           AND category_id IN (SELECT category_id FROM transaction_categories WHERE transaction_id = ? AND source = 'auto')`,
    ).run(origin, counter);
}

/**
 * Before a booking is deleted: one linked by hand leaves the other side as it is, a counter booking
 * MBM made leaves its origin, an origin takes the counter booking along.
 */
export function releaseCounter(db: Db, b: Booking): void {
    const counter = b.counter;
    if (!counter) return;
    separateCounter(db, b.id);
    if (counter.made === null) return;
    const [origin, made] = counter.made === "self" ? [counter.transactionId, b.id] : [b.id, counter.transactionId];
    dropCounterCategory(db, origin, made);
    if (counter.made === "other") deleteBooking(db, made);
}

/**
 * Separates a booking from its other side. `keep` leaves both as they are, also a counter booking
 * MBM made: it is an ordinary one by hand from then on. `delete` also deletes one of the two, as
 * `deleteTransaction` does, and returns it: the counter booking MBM made, whichever side is asked,
 * or the other side of bookings linked by hand.
 */
export function unlinkCounter(db: Db, txId: number, mode: "keep" | "delete"): Transaction | null {
    const b = requireBooking(db, txId);
    if (!b.counter) throw conflict("Dieser Umsatz hat keine Gegenbuchung.", "no_counter");
    const side = b.counter.made === "self" ? b.id : b.counter.transactionId;
    if (mode === "keep") {
        userDropsFundingEntry(db, side);
        separateCounter(db, b.id);
        return null;
    }
    return deleteTransaction(db, side);
}

// ---------- Reconcile ----------

export function reconcile(db: Db, accountId: number, date: string, counted: number, userId: number | null): { difference: number; transactionId: number | null } {
    if (requireOffline(db, accountId).closed_on !== null) throw accountClosed("Dieses Konto ist aufgelöst und hat keinen Saldo mehr.");
    const expected = balanceAt(db, accountId, date);
    const difference = counted - expected;
    if (difference === 0) return { difference, transactionId: null };
    const tx = createManual(
        db,
        accountId,
        {
            bookingDate: date,
            amount: difference,
            counterpartyName: BALANCE_ADJUSTMENT,
            remittance: `Gezählt ${formatCents(counted)}, erwartet ${formatCents(expected)}`,
            status: "booked",
            categoryId: null,
        },
        userId,
        "adjustment",
    );
    return { difference, transactionId: tx.id };
}

// ---------- Counterparties used before ----------

export function payees(db: Db, accountId?: number): { name: string; iban: string | null; uses: number }[] {
    const rows = db
        .prepare(
            `SELECT counterparty_name AS name, MAX(counterparty_iban) AS iban, count(*) AS uses, MAX(booking_date) AS last
             FROM transactions_full WHERE ${LIVE} AND counterparty_name <> '' AND record_source <> 'adjustment' ${accountId ? "AND account_id = ?" : ""}
             GROUP BY counterparty_name COLLATE NOCASE ORDER BY uses DESC, last DESC LIMIT 200`,
        )
        .all(...(accountId ? [accountId] : [])) as { name: string; iban: string | null; uses: number }[];
    return rows.map(({ name, iban, uses }) => ({ name, iban, uses }));
}

/**
 * The SEPA mandates of the stored bookings, one per mandate, creditor and account, most used first:
 * the counterparty their debits name most often and the days of the first and last one.
 */
export function mandates(db: Db): Mandate[] {
    return db
        .prepare(
            `SELECT t.mandate_id AS mandateId, t.creditor_id AS creditorId, t.account_id AS accountId, count(*) AS count,
                    MIN(${BANK_DAY}) AS first, MAX(${BANK_DAY}) AS last,
                    (SELECT COALESCE(NULLIF(x.ultimate_party, ''), x.counterparty_name) AS name FROM transactions_full x
                     WHERE x.mandate_id = t.mandate_id AND x.creditor_id = t.creditor_id AND x.account_id = t.account_id AND x.${LIVE}
                     GROUP BY name ORDER BY count(*) DESC, name LIMIT 1) AS counterparty
             FROM transactions_full t WHERE t.mandate_id <> '' AND t.${LIVE}
             GROUP BY t.mandate_id, t.creditor_id, t.account_id ORDER BY count DESC, last DESC LIMIT 500`,
        )
        .all() as Mandate[];
}

// ---------- Figures ----------

const SERIES_MAX_DAYS = 730;

type SeriesSpan = { from?: string; to?: string };

/**
 * First and last day of a series: the last `days` days, the days of `range` ("all" from the first booking) or a span
 * from the search (open ends from the first booking to today, at most 730 days). Undefined when the span is empty.
 */
function seriesBounds(db: Db, ids: number[], days: number, range: TxRange | undefined, today: string, span?: SeriesSpan): { from: string; to: string } | undefined {
    const firstBooking = () => {
        const first = ids.length
            ? (db.prepare(`SELECT MIN(booking_date) AS d FROM transactions WHERE account_id IN (${ids.map(() => "?").join(",")}) AND ${LIVE}`).get(...ids) as { d: string | null }).d
            : null;
        return first && first < today ? first : addDaysIso(today, -29);
    };
    if (span && (span.from || span.to)) {
        const to = span.to && span.to < today ? span.to : today;
        let from = span.from ?? firstBooking();
        if (from < addDaysIso(to, -(SERIES_MAX_DAYS - 1))) from = addDaysIso(to, -(SERIES_MAX_DAYS - 1));
        return from > to ? undefined : { from, to };
    }
    if (range) {
        const b = rangeBounds(range, today);
        return { from: b.from ?? firstBooking(), to: b.to ?? today };
    }
    return { from: addDaysIso(today, -(days - 1)), to: today };
}

/**
 * Daily end-of-day balance over the last `days` days, or over `range` when given. A closed account
 * counts until the day before it was closed; with closed accounts alone the series ends there.
 */
export function balanceSeries(db: Db, scope: AccountScope, days: number, range?: TxRange, today = todayIso(), span?: SeriesSpan): { date: string; balance: number }[] {
    const ids = accountsInScope(db, scope);
    const bounds = seriesBounds(db, ids, days, range, today, span);
    if (!bounds) return [];
    const accounts = ids.map((id) => getAccount(db, id));
    const closed = accounts.filter((a) => a.closedOn !== null);
    const { from } = bounds;
    let { to } = bounds;
    if (closed.length && closed.length === accounts.length) {
        const last = addDaysIso(closed.map((a) => a.closedOn!).sort().at(-1)!, -1);
        if (last < to) to = last;
    }
    const current = accounts.reduce((s, a) => s + (a.closedOn === null ? a.balance : 0), 0);
    // Bookings after a day lower the balance of that day when going backwards
    const deltas = new Map<string, number>();
    if (ids.length) {
        const rows = db
            .prepare(
                `SELECT t.booking_date AS d, SUM(t.amount) AS s FROM transactions t JOIN accounts a ON a.id = t.account_id
                 WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND t.${LIVE} AND t.booking_date > ? AND (a.closed_on IS NULL OR t.booking_date < a.closed_on) GROUP BY t.booking_date`,
            )
            .all(...ids, from) as { d: string; s: number }[];
        for (const r of rows) deltas.set(r.d, r.s);
    }
    // On the day it was closed, a closed account leaves with the balance of the day before
    for (const a of closed) {
        if (a.closedOn! <= from) continue;
        deltas.set(a.closedOn!, (deltas.get(a.closedOn!) ?? 0) - balanceAt(db, a.id, addDaysIso(a.closedOn!, -1)));
    }
    let later = 0;
    for (const [d, s] of deltas) if (d > to) later += s;
    const points: { date: string; balance: number }[] = [];
    let balance = current - later;
    for (let date = to; date >= from; date = addDaysIso(date, -1)) {
        points.push({ date, balance });
        balance -= deltas.get(date) ?? 0;
    }
    return points.reverse();
}

/**
 * Income and expenses of the bookings of `ids` between `from` and `to` as they count in figures: per share (a split
 * booking counts with each share in its category), without returns and excluded categories such as own transfers.
 * `filter` narrows them like the list: only the shares in the picked categories (which then count even if excluded),
 * or only bookings in or out. Its arguments follow those of `ids`, `from` and `to`.
 */
function flowQuery(db: Db, ids: number[], select: string, tail = "", filter: FlowFilter = {}): { sql: string; args: number[] } {
    const where: string[] = [];
    const args: number[] = [];
    if (filter.category && filter.category !== "all") {
        const picked = pickedCategories(db, filter.category);
        const parts: string[] = [];
        if (picked.ids.length) parts.push(`tc.category_id IN (${picked.ids.map(() => "?").join(",")})`);
        if (picked.none) parts.push("tc.category_id IS NULL");
        where.push(parts.length ? `(${parts.join(" OR ")})` : "0");
        args.push(...picked.ids);
    } else {
        where.push(REPORTABLE_SHARE);
    }
    if (filter.dir === "in") where.push("t.amount > 0");
    if (filter.dir === "out") where.push("t.amount < 0");
    const sql = `SELECT ${select},
                COALESCE(SUM(CASE WHEN COALESCE(tc.amount, t.amount) > 0 THEN COALESCE(tc.amount, t.amount) END), 0) AS income,
                COALESCE(SUM(CASE WHEN COALESCE(tc.amount, t.amount) < 0 THEN COALESCE(tc.amount, t.amount) END), 0) AS expenses
            FROM transactions t
            LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id
            WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND t.booking_date BETWEEN ? AND ?
              AND t.${LIVE}
              AND ${NOT_RETURNED}
              AND ${where.join(" AND ")}
            ${tail}`;
    return { sql, args };
}

/** What narrows the income and expenses of a flow series, as the filters of the list do. */
export interface FlowFilter {
    category?: string;
    dir?: "all" | "in" | "out";
}

export function cashflow(db: Db, scope: AccountScope, from: string, to: string): { income: number; expenses: number; count: number } {
    const ids = accountsInScope(db, scope);
    if (!ids.length) return { income: 0, expenses: 0, count: 0 };
    const q = flowQuery(db, ids, "count(DISTINCT t.id) AS count");
    return db.prepare(q.sql).get(...ids, from, to, ...q.args) as { income: number; expenses: number; count: number };
}

/** Income and expenses per day over the days of the balance series, as the cashflow counts them or narrowed by `filter`; every day has a point. */
export function flowSeries(
    db: Db,
    scope: AccountScope,
    days: number,
    range?: TxRange,
    today = todayIso(),
    span?: SeriesSpan,
    filter?: FlowFilter,
): { date: string; income: number; expenses: number }[] {
    const ids = accountsInScope(db, scope);
    const bounds = seriesBounds(db, ids, days, range, today, span);
    if (!bounds) return [];
    const byDay = new Map<string, { income: number; expenses: number }>();
    if (ids.length) {
        const q = flowQuery(db, ids, "t.booking_date AS d", "GROUP BY t.booking_date", filter);
        const rows = db.prepare(q.sql).all(...ids, bounds.from, bounds.to, ...q.args) as { d: string; income: number; expenses: number }[];
        for (const r of rows) byDay.set(r.d, { income: r.income, expenses: r.expenses });
    }
    const points: { date: string; income: number; expenses: number }[] = [];
    for (let date = bounds.from; date <= bounds.to; date = addDaysIso(date, 1)) points.push({ date, ...(byDay.get(date) ?? { income: 0, expenses: 0 }) });
    return points;
}

export function categorySums(db: Db, scope: AccountScope, from: string, to: string): { categoryId: number | null; amount: number; count: number }[] {
    const ids = accountsInScope(db, scope);
    if (!ids.length) return [];
    return db
        .prepare(
            `SELECT tc.category_id AS categoryId, SUM(COALESCE(tc.amount, t.amount)) AS amount, count(*) AS count
             FROM transactions t LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id
             WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND t.booking_date BETWEEN ? AND ? AND t.${LIVE}
               AND ${NOT_RETURNED}
             GROUP BY tc.category_id`,
        )
        .all(...ids, from, to) as { categoryId: number | null; amount: number; count: number }[];
}
