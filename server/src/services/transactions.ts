import {
    type AccountScope,
    addDaysIso,
    cleanValue,
    formatCents,
    madeInMbm,
    matchTxQuery,
    parseTxQuery,
    RULE_FIELD_LIMITS,
    todayIso,
    toIsoDate,
    type Transaction,
    type TransactionList,
    type TxEdit,
    type TxEditField,
    type TxFunding,
    type TxQueryNode,
    type TxRange,
    type TxTechnical,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { badRequest, conflict, notFound } from "../errors.js";
import { notReturned } from "./bookingsql.js";
import { accountFilter, SYSTEM, type Viewer } from "./access.js";
import { accountClosed, accountsInScope, balanceAt, requireAccount, requireOffline } from "./accounts.js";
import { readBookings, readBookingsById, requireBooking, type Booking, type BookingQuery } from "./bookingview.js";
import { categoryFlows, descendantIds, getSlot } from "./categories.js";
import { queryTargets, type QueryState } from "./querytarget.js";
import { clearEntry, notEntry, REFUND_IDS, setDecisionState } from "./fundingstore.js";
import { markCounterEdited, removeCounterLink, removePaidLink } from "./linkstore.js";
import { ruleNames } from "./rulestore.js";
import { deleteBookings, insertBooking, setBookingValues, setRecordSource } from "./bookingstore.js";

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
 * The active decision of the matcher a booking belongs to: as its
 * payment, repayment or one of its refunds, or as the credit or settlement it booked. Only bookings
 * that can belong to one look (a refund among the refunds of its account's decisions).
 */
const FUNDING = `(SELECT json_object('id', d.id, 'paymentId', dp.transaction_id, 'repaymentId', (SELECT dr.transaction_id FROM funding_decision_members dr WHERE dr.decision_id = d.id AND dr.role = 'repayment'),
        'refundIds', json(${REFUND_IDS}), 'source', d.source,
        'madeBy', d.made_by, 'open', d.open, 'stale', d.stale, 'repaymentDays', COALESCE(fs.repayment_days, 60),
        'paymentDay', (SELECT pp.record_date FROM transactions_full pp WHERE pp.id = dp.transaction_id),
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
export function readApiBookings(db: Db, query: BookingQuery, userId: number | null, ...args: unknown[]): ApiBooking[] {
    const columns = [API_COLUMNS, userId !== null ? UNREAD : null, query.columns ?? null].filter((c) => c !== null).join(", ");
    return readBookings<ApiExtras>(db, { ...query, columns, joins: `${API_JOINS} ${query.joins ?? ""}` }, ...(userId !== null ? [userId] : []), ...args);
}

/** Counterparty of the bookings that set the balance of an offline account. */
export const BALANCE_ADJUSTMENT = "Saldo-Abgleich";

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
        role: b.entryOf === d.id ? "entry" : d.paymentId === b.id ? "payment" : d.repaymentId === b.id ? "repayment" : "refund",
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

function toTransaction(b: ApiBooking, viewer: Viewer, names: ReadonlyMap<number, string>): Transaction {
    const counter = b.counter;
    const ruleName = counter?.ruleId != null ? names.get(counter.ruleId) : undefined;
    return {
        id: b.id,
        accountId: b.accountId,
        bookingDate: b.bookingDate,
        valueDate: b.valueDate,
        amount: b.amount,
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
        source: b.source,
        importId: b.importId,
        marks: { declined: b.declined, refund: b.refund, transfer: b.transfer },
        counter: counter && {
            transactionId: counter.transactionId,
            accountId: counter.accountId,
            made: counter.made,
            origin: counter.origin,
            // The rules are the administrators', and their names may tell of other accounts
            rule: viewer.all && counter.ruleId !== null && ruleName !== undefined ? { id: counter.ruleId, name: ruleName } : null,
            edited: counter.edited,
            paidReleased: counter.paidReleased,
        },
        funding: fundingOf(b),
        paidId: b.paidId,
        paidById: b.paidById,
        counterDropped: b.counterDropped,
        isReturn: b.isReturn,
        returnReason: b.returnReason,
        returnOfId: b.returnOfId,
        returnedById: b.returnedById,
        categoryId: b.categoryId,
        categorySource: b.categorySource,
        firstSeenAt: b.firstSeenAt,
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

/**
 * Bookings as the API shows them; the names of the rules are read once. The other side of a pair may lie in an
 * account the viewer does not see: they get its ids and nothing else.
 */
export function toTransactions(db: Db, viewer: Viewer, list: readonly ApiBooking[]): Transaction[] {
    const names = list.some((b) => b.counter?.ruleId != null) ? ruleNames(db) : new Map<number, string>();
    return list.map((b) => toTransaction(b, viewer, names));
}

/**
 * The accounts of bookings `ids` and of everything linked to them (other side, paid payment or
 * counter booking), deleted ones too: where a change of these bookings may concern the matcher.
 */
export function accountsAround(db: Db, ids: readonly number[]): number[] {
    if (!ids.length) return [];
    // One parameter however many bookings (a run of the links, an import)
    const list = "(SELECT value FROM json_each(@ids))";
    const rows = db
        .prepare(
            `SELECT account_id AS id FROM transactions WHERE id IN ${list}
             UNION SELECT t.account_id FROM transaction_links l JOIN transactions t ON t.id = l.to_id WHERE l.from_id IN ${list}
             UNION SELECT t.account_id FROM transaction_links l JOIN transactions t ON t.id = l.from_id WHERE l.to_id IN ${list}`,
        )
        .all({ ids: JSON.stringify(ids) }) as { id: number }[];
    return rows.map((r) => r.id);
}

/** One booking as the API shows it to `viewer`, with a user also whether it is new for them. */
export function getTransaction(db: Db, id: number, viewer: Viewer): Transaction {
    const booking = readApiBookings(db, { where: "t.id = ?" }, viewer.userId, id)[0];
    if (!booking) throw notFound("Umsatz");
    return toTransactions(db, viewer, [booking])[0]!;
}

/** Bookings as the API shows them, by id, in the order of `ids`; those that do not exist are left out. */
export function getTransactions(db: Db, ids: readonly number[], viewer: Viewer): Transaction[] {
    if (!ids.length) return [];
    const byId = new Map(toTransactions(db, viewer, readApiBookings(db, { where: `t.id IN (SELECT value FROM json_each(?)) AND ${accountFilter(viewer, "t.account_id")}` }, null, JSON.stringify(ids))).map((t) => [t.id, t]));
    return ids.flatMap((id) => byId.get(id) ?? []);
}

type DbRow = Record<string, string | number | null>;

/** Everything stored about a booking, as it is: its rows in the tables, raw parsed. */
export function transactionTechnical(db: Db, id: number): TxTechnical {
    const booking = db.prepare("SELECT * FROM transactions WHERE id = ?").get(id) as DbRow | undefined;
    if (!booking) throw notFound("Umsatz");
    const { raw: rawText, ...record } = db.prepare("SELECT * FROM transaction_records WHERE id = ?").get(booking.record_id) as DbRow;
    let raw: unknown = null;
    if (typeof rawText === "string" && rawText !== "") {
        try {
            raw = JSON.parse(rawText);
        } catch {
            raw = rawText;
        }
    }
    const user = booking.created_by === null ? undefined : (db.prepare("SELECT name FROM users WHERE id = ?").get(booking.created_by) as { name: string } | undefined);
    return {
        booking,
        record,
        raw,
        createdByName: user?.name ?? null,
        links: db.prepare("SELECT * FROM transaction_links WHERE from_id = ? OR to_id = ? ORDER BY id").all(id, id) as DbRow[],
        fundingMembers: db.prepare("SELECT * FROM funding_decision_members WHERE transaction_id = ? ORDER BY decision_id, role").all(id) as DbRow[],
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
        case "year":
            return { from: `${y}-01-01`, to: null };
        case "lastYear":
            return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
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

/** The categories that count in a way of their own (own setting or inherited, `categoryFlows`), by how they count. */
function flowIds(db: Db): Record<"income" | "expense" | "none", number[]> {
    const ids = { income: [] as number[], expense: [] as number[], none: [] as number[] };
    for (const [id, flow] of categoryFlows(db)) if (flow !== "sign") ids[flow].push(id);
    return ids;
}

// Ids are integers from the database, so they go into the statements as they are
const inList = (column: string, ids: number[]): string => (ids.length ? `${column} IN (${ids.join(",")})` : "0");

/**
 * A share (`tc`) that counts in figures: not in a category that does not count, by its own setting or its parent's.
 * Bookings without a category always count, wherever "Ohne Kategorie" sits in the tree.
 */
export const reportableShare = (db: Db, tc = "tc"): string => `(${tc}.category_id IS NULL OR NOT ${inList(`${tc}.category_id`, flowIds(db).none)})`;

/** A booking (`t`) that counts in figures with at least one share; a booking of the matcher never does. */
const reportable = (db: Db): string =>
    `(${notReturned("t")} AND ${notEntry("t")} AND t.id IN (SELECT x.id FROM transactions x LEFT JOIN transaction_categories tc ON tc.transaction_id = x.id WHERE ${reportableShare(db)}))`;

/**
 * The side a share (`tc` of booking `t`) counts on in income and expenses: 'in' or 'out', NULL for 0. A category that
 * counts as income or expenses decides; else the sign of the share does, as it always does for bookings without a
 * category and for a category that does not count but was picked in a filter.
 */
export function shareSide(db: Db, t = "t", tc = "tc"): string {
    const ids = flowIds(db);
    const amount = `COALESCE(${tc}.amount, ${t}.amount)`;
    const of = (list: number[], side: string) => (list.length ? `WHEN ${inList(`${tc}.category_id`, list)} THEN '${side}' ` : "");
    return `(CASE ${of(ids.income, "in")}${of(ids.expense, "out")}WHEN ${amount} > 0 THEN 'in' WHEN ${amount} < 0 THEN 'out' END)`;
}

/** A booking (`t`) with a share on `side` in income and expenses ("Eingänge" or "Ausgaben" in the list). */
const onSide = (db: Db, side: "in" | "out"): string =>
    `EXISTS (SELECT 1 FROM transactions sx LEFT JOIN transaction_categories sc ON sc.transaction_id = sx.id WHERE sx.id = t.id AND ${shareSide(db, "sx", "sc")} = '${side}')`;

/**
 * The categories a category filter ("none" or ids, comma-separated, not "all") picks: each with its subcategories,
 * and whether bookings without a category belong to it.
 */
export function pickedCategories(db: Db, category: string): { ids: number[]; none: boolean } {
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
    /** Read `q` as a stored search, like `matchingIds`: without the names, groups and read state of the viewer. */
    stored?: boolean;
    limit: number;
}

/** Bookings matching the filter; `unread` and `ist:neu` are those of the viewer. */
export function listTransactions(db: Db, f: TxFilter, viewer: Viewer): TransactionList {
    const accountIds = accountsInScope(db, viewer, f.scope);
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
    if (f.dir === "in" || f.dir === "out") where.push(onSide(db, f.dir));
    if (f.stats === "reportable") where.push(reportable(db));
    if (f.stats === "internal") where.push(`NOT ${reportable(db)}`);
    if (f.pending) where.push("t.status = 'pending'");
    const parsed = f.q ? parseTxQuery(f.q.trim()) : null;
    if (parsed && !parsed.ok) throw badRequest(parsed.error);
    const found: BookingQuery = { where: where.join(" AND "), order: "t.booking_date DESC, t.id DESC" };
    if (!parsed?.query) {
        // Nothing to search: the database counts and adds up, and only what is shown is read
        const { count, total } = db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(t.amount), 0) AS total FROM transactions_full t WHERE ${found.where}`).get(...args) as { count: number; total: number };
        const items = count ? toTransactions(db, viewer, readApiBookings(db, { ...found, limit: f.limit }, viewer.userId, ...args)) : [];
        return { items, total, count, truncated: count > f.limit };
    }
    const query = parsed.query;
    const target = queryTargets(db, f.stored ? SYSTEM : viewer);
    const rows = readApiBookings(db, found, f.stored ? null : viewer.userId, ...args).filter((b) => matchTxQuery(query, target(b, queryState(b))));
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return {
        items: toTransactions(db, viewer, rows.slice(0, f.limit)),
        total,
        count: rows.length,
        truncated: rows.length > f.limit,
    };
}

/** The live bookings of account `accountId` search `query` finds (no user: `ist:neu` finds none). */
export function matchingIds(db: Db, accountId: number, query: TxQueryNode): Set<number> {
    const target = queryTargets(db, SYSTEM);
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

export function setCategory(db: Db, txId: number, categoryId: number | null, source: "manual" | "auto"): void {
    db.prepare("DELETE FROM transaction_categories WHERE transaction_id = ?").run(txId);
    if (categoryId === null) return;
    const amount = (db.prepare("SELECT amount FROM transactions WHERE id = ?").get(txId) as { amount: number }).amount;
    db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, ?, ?)").run(txId, categoryId, amount, source);
}

export function requireCategory(db: Db, id: number): void {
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
    return getTransaction(db, id, SYSTEM);
}

export function requireLive(b: Pick<Booking, "deletedAt">): void {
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
    return getTransaction(db, id, SYSTEM);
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
    const gone = madeInMbm(b.source) ? getTransaction(db, id, SYSTEM) : null;
    removeBooking(db, b);
    return gone ?? getTransaction(db, id, SYSTEM);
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
    const gone = getTransaction(db, id, SYSTEM);
    deleteBookings(db, [id]);
    return gone;
}

/** Brings back a deleted booking. */
export function restoreTransaction(db: Db, id: number): Transaction {
    if (!requireBooking(db, id).deletedAt) throw conflict("Dieser Umsatz ist nicht gelöscht.", "not_deleted");
    db.prepare("UPDATE transactions SET deleted_at = NULL WHERE id = ?").run(id);
    return getTransaction(db, id, SYSTEM);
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
    return getTransaction(db, id, SYSTEM);
}

/** Takes back the decision for a field: it shows the bank's value and counts as not set again. */
export function clearTransactionEdit(db: Db, id: number, field: TxEditField): Transaction {
    requireBooking(db, id);
    db.prepare("DELETE FROM transaction_edits WHERE transaction_id = ? AND field = ?").run(id, field);
    markCounterEdited(db, id);
    return getTransaction(db, id, SYSTEM);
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

// ---------- Pairs and entries a booking leaves when it goes ----------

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
 * The user deletes or separates a booking of the matcher: its decision counts as thrown out, and the
 * booking it was for gets nothing from the matcher any more (it does not come back).
 */
export function userDropsFundingEntry(db: Db, entryId: number): void {
    const entry = readBookingsById(db, [entryId])[0];
    // Without the link it goes along with its booking (deleted by the user): nothing to learn
    if (!entry || entry.entryOf === null || !entry.counter) return;
    clearEntry(db, entryId);
    setDecisionState(db, entry.entryOf, "rejected", [{ part: "entry", transactionId: entry.counter.transactionId }]);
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
