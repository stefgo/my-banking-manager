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
    type CounterRole,
    type Mandate,
    type Settlement,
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
    type Declined,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { badRequest, conflict, notFound } from "../http/errors.js";
import { accountClosed, accountsInScope, balanceAt, getAccount, keepBankBalance, requireAccount, requireCounterTarget, requireOffline } from "./accounts.js";
import { descendantIds, getSlot } from "./categories.js";
import { queryTargets } from "./querytarget.js";
import { clearEntry, entryOf, REFUND_IDS, setDecisionState, setEntry } from "./fundingstore.js";

interface TxRow {
    id: number;
    account_id: number;
    booking_date: string;
    value_date: string | null;
    amount: number;
    counterparty_name: string;
    ultimate_party: string;
    counterparty_iban: string | null;
    remittance: string;
    booking_text: string;
    reference: string;
    customer_reference: string;
    bank_reference: string;
    mandate_id: string;
    creditor_id: string;
    counterparty_bic: string;
    counterparty_account: string;
    counterparty_bank_code: string;
    status: "booked" | "pending";
    source: "bank" | "manual" | "import";
    import_id: number | null;
    counter_transaction_id: number | null;
    counter_created: number;
    counter_auto: number;
    counter_rule_id: number | null;
    counter_edited: number;
    counter_dropped_at: string | null;
    counter_dropped_account_id: number | null;
    /** Name of the rule that linked the pair, or its query when it has none. */
    counter_rule_name: string | null;
    /** counter_created of the other side; null without one. */
    partner_created: number | null;
    /** Account of the other side; null without one. */
    partner_account_id: number | null;
    /** The connector's mark `declined`; "" without one. */
    declined: string;
    /** The connector's mark `refund`: 1 for a refund. */
    refund: number;
    /** 1 when the other side carries the mark `declined` or `refund`; null without one. */
    partner_marked: number | null;
    /** At a credit or settling booking the matcher made: its decision (funding_decisions). */
    counter_match_id: number | null;
    /** counter_match_id of the other side; null without one. */
    partner_match: number | null;
    /** JSON of the active decision of the matcher this booking belongs to (FUNDING); null without one. */
    funding_json: string | null;
    /** At a counter booking: the payment it paid. */
    paid_tx_id: number | null;
    /** At a payment: the counter booking that paid it (PAID_BY). */
    paid_by: number | null;
    is_return: number;
    return_reason: string;
    return_of_id: number | null;
    returned_by_id: number | null;
    first_seen_at: string;
    deleted_at: string | null;
    original_amount: number | null;
    original_booking_date: string | null;
    category_id: number | null;
    category_source: "rule" | "manual" | "auto" | null;
    edit_counterparty: string | null;
    edit_counterparty_source: TxEdit["source"] | null;
    edit_remittance: string | null;
    edit_remittance_source: TxEdit["source"] | null;
    /** 1 when new for the user asking; missing where no user asks. */
    unread?: number;
}

const RETURNED_BY = "(SELECT rb.id FROM transactions rb WHERE rb.return_of_id = t.id AND rb.deleted_at IS NULL) AS returned_by_id";
/** The counter booking that paid a payment (plans/herkunft-schritt-4b-5-6.md, B). */
const PAID_BY = "(SELECT pb.id FROM transactions pb WHERE pb.paid_tx_id = t.id AND pb.deleted_at IS NULL LIMIT 1) AS paid_by";

/** The other side of a move between own accounts. */
const PARTNER =
    "(SELECT cp.counter_created FROM transactions cp WHERE cp.id = t.counter_transaction_id) AS partner_created, (SELECT cp.account_id FROM transactions cp WHERE cp.id = t.counter_transaction_id) AS partner_account_id, (SELECT cp.declined <> '' OR cp.refund = 1 FROM transactions cp WHERE cp.id = t.counter_transaction_id) AS partner_marked, (SELECT em.decision_id FROM funding_decision_members em WHERE em.transaction_id = t.counter_transaction_id AND em.role = 'entry') AS partner_match, (SELECT CASE WHEN rl.name <> '' THEN rl.name ELSE rl.query END FROM rules rl WHERE rl.id = t.counter_rule_id) AS counter_rule_name";

/**
 * The active decision of the matcher a booking belongs to (plans/herkunft-zuordner.md): as its
 * payment, repayment or one of its refunds, or as the credit or settlement it booked. Only bookings
 * that can belong to one look (a refund among the refunds of its account's decisions).
 */
const FUNDING = `(SELECT json_object('id', d.id, 'paymentId', dp.transaction_id, 'repaymentId', (SELECT dr.transaction_id FROM funding_decision_members dr WHERE dr.decision_id = d.id AND dr.role = 'repayment'),
        'refundIds', json(${REFUND_IDS}), 'source', d.source,
        'madeBy', d.made_by, 'open', d.open, 'stale', d.stale, 'repaymentDays', COALESCE(fs.repayment_days, 60),
        'paymentDay', (SELECT COALESCE(pp.original_booking_date, pp.booking_date) FROM transactions pp WHERE pp.id = dp.transaction_id),
        'level', CASE WHEN d.made_by = 'user' OR d.confidence >= COALESCE(fs.level_sure, 950) THEN 'sure' WHEN d.confidence >= COALESCE(fs.level_likely, 700) THEN 'likely'
                      WHEN d.confidence >= COALESCE(fs.level_possible, 300) THEN 'possible' ELSE 'low' END)
    FROM funding_decision_members fm JOIN funding_decisions d ON d.id = fm.decision_id LEFT JOIN funding_settings fs ON fs.account_id = d.account_id
        LEFT JOIN funding_decision_members dp ON dp.decision_id = d.id AND dp.role = 'payment'
    WHERE fm.transaction_id = t.id AND fm.active = 1 AND (fm.role <> 'refund' OR (t.refund = 1 AND d.account_id = t.account_id))
    LIMIT 1) AS funding_json`;

/** Counterparty of the bookings that set the balance of an offline account. */
export const BALANCE_ADJUSTMENT = "Saldo-Abgleich";

/** Bookings left out of lists and figures: those the user deleted. */
export const LIVE = "deleted_at IS NULL";

/**
 * Bookings that count in figures: neither a linked return nor the booking it gave back. A pair
 * whose other half was deleted counts again.
 */
export const NOT_RETURNED =
    "NOT EXISTS (SELECT 1 FROM transactions ro WHERE ro.id = t.return_of_id AND ro.deleted_at IS NULL) AND NOT EXISTS (SELECT 1 FROM transactions rb WHERE rb.return_of_id = t.id AND rb.deleted_at IS NULL)";

const EDIT_COLUMNS = "ec.value AS edit_counterparty, ec.source AS edit_counterparty_source, er.value AS edit_remittance, er.source AS edit_remittance_source";
// One row per booking: a split booking shows its largest share
const TX_JOINS = `transactions t
    LEFT JOIN transaction_categories c ON c.rowid = (
        SELECT x.rowid FROM transaction_categories x WHERE x.transaction_id = t.id ORDER BY abs(x.amount) DESC, x.category_id LIMIT 1)
    LEFT JOIN transaction_edits ec ON ec.transaction_id = t.id AND ec.field = 'counterparty'
    LEFT JOIN transaction_edits er ON er.transaction_id = t.id AND er.field = 'remittance'`;

const TX_SELECT = `
    SELECT t.*, ${entryOf("t")} AS counter_match_id, ${RETURNED_BY}, ${PAID_BY}, ${PARTNER}, ${FUNDING}, c.category_id, c.source AS category_source, ${EDIT_COLUMNS}
    FROM ${TX_JOINS}`;

/** Like TX_SELECT, with `unread` for the user given as the first parameter; a deleted booking is never new. */
const TX_SELECT_FOR_USER = `
    SELECT t.*, ${entryOf("t")} AS counter_match_id, ${RETURNED_BY}, ${PAID_BY}, ${PARTNER}, ${FUNDING}, c.category_id, c.source AS category_source, ${EDIT_COLUMNS},
           (t.deleted_at IS NULL AND EXISTS (SELECT 1 FROM transaction_unread u WHERE u.transaction_id = t.id AND u.user_id = ?)) AS unread
    FROM ${TX_JOINS}`;

function counterRole(r: TxRow): CounterRole | null {
    if (r.counter_transaction_id === null) return null;
    if (r.counter_created) return "created";
    return r.partner_created ? "origin" : "linked";
}

/**
 * A counter booking MBM made in the same account is a settling booking ("Unbekannt"): neither
 * `createCounter` nor a rule makes one there. `settled` is the booking it settles.
 */
export function settlementOf(r: Pick<TxRow, "account_id" | "counter_transaction_id" | "counter_created" | "partner_created" | "partner_account_id">): Settlement | null {
    if (r.counter_transaction_id === null || r.partner_account_id !== r.account_id) return null;
    if (r.counter_created) return "entry";
    return r.partner_created ? "settled" : null;
}

/**
 * MBM made the settlement: the matcher (plans/herkunft-zuordner.md), or before it, at a booking the
 * bank reported as rejected, cancelled or a refund (plans/paypal-ausgleich-abgelehnt-erstattung.md).
 */
function autoSettledOf(r: TxRow): boolean {
    const settlement = settlementOf(r);
    if (settlement === "settled") return r.partner_match !== null || ((declinedOf(r.declined) !== null || r.refund === 1) && r.partner_created === 1);
    return settlement === "entry" && (r.counter_match_id !== null || r.partner_marked === 1);
}

/** The decision of the matcher a booking belongs to, from `FUNDING`. */
function fundingOf(r: TxRow): TxFunding | null {
    if (!r.funding_json) return null;
    const d = JSON.parse(r.funding_json) as {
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
    };
    // A credit still without its repayment after the window: a proof may be missing
    const age = d.paymentDay ? Math.round((Date.parse(`${todayIso()}T00:00:00Z`) - Date.parse(`${d.paymentDay}T00:00:00Z`)) / 86_400_000) : 0;
    const overdue = d.source === "credit" && d.repaymentId === null && d.open === 0 && age > d.repaymentDays;
    return {
        decisionId: d.id,
        role: r.counter_match_id === d.id ? "booking" : d.paymentId === r.id ? "payment" : d.repaymentId === r.id ? "repayment" : "refund",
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

/** The connector's mark `declined` as stored; anything else than its two values counts as none. */
export function declinedOf(value: string | null | undefined): Declined | null {
    return value === "rejected" || value === "cancelled" ? value : null;
}

export const toTransaction = (r: TxRow): Transaction => ({
    id: r.id,
    accountId: r.account_id,
    bookingDate: r.booking_date,
    valueDate: r.value_date,
    amount: r.amount,
    currency: "EUR",
    counterpartyName: r.counterparty_name,
    ultimateParty: r.ultimate_party,
    counterpartyIban: r.counterparty_iban,
    remittance: r.remittance,
    bookingText: r.booking_text,
    reference: r.reference,
    customerReference: r.customer_reference,
    bankReference: r.bank_reference,
    mandateId: r.mandate_id,
    creditorId: r.creditor_id,
    counterpartyBic: r.counterparty_bic,
    counterpartyAccount: r.counterparty_account,
    counterpartyBankCode: r.counterparty_bank_code,
    status: r.status,
    source: r.source,
    importId: r.import_id,
    counterTransactionId: r.counter_transaction_id,
    counterRole: counterRole(r),
    counterAccountId: r.partner_account_id,
    counterAuto: r.counter_transaction_id !== null && r.counter_auto === 1,
    counterRule: r.counter_transaction_id !== null && r.counter_rule_id !== null && r.counter_rule_name !== null ? { id: r.counter_rule_id, name: r.counter_rule_name } : null,
    counterEdited: r.counter_transaction_id !== null && r.counter_created === 1 && r.counter_edited === 1,
    settlement: settlementOf(r),
    declined: declinedOf(r.declined),
    refund: r.refund === 1,
    autoSettled: autoSettledOf(r),
    funding: fundingOf(r),
    paidTxId: r.paid_tx_id,
    paidBy: r.paid_by,
    counterDropped: r.counter_dropped_at === null ? null : { at: r.counter_dropped_at, accountId: r.counter_dropped_account_id },
    isReturn: r.is_return === 1,
    returnReason: r.return_reason,
    returnOfId: r.return_of_id,
    returnedById: r.returned_by_id,
    categoryId: r.category_id,
    categorySource: r.category_source,
    createdAt: r.first_seen_at,
    unread: r.unread === 1,
    edits: {
        counterparty: r.edit_counterparty_source ? { value: r.edit_counterparty, source: r.edit_counterparty_source } : null,
        remittance: r.edit_remittance_source ? { value: r.edit_remittance, source: r.edit_remittance_source } : null,
    },
    original: r.original_amount !== null && r.original_booking_date !== null ? { amount: r.original_amount, bookingDate: r.original_booking_date } : null,
    deletedAt: r.deleted_at,
});

export function getTransaction(db: Db, id: number): Transaction {
    const row = db.prepare(`${TX_SELECT} WHERE t.id = ?`).get(id) as TxRow | undefined;
    if (!row) throw notFound("Umsatz");
    return toTransaction(row);
}

type DbRow = Record<string, string | number | null>;

/** Everything stored about a booking, as it is: its row with raw parsed, its shares and its edits. */
export function transactionTechnical(db: Db, id: number): TxTechnical {
    const row = db.prepare("SELECT * FROM transactions WHERE id = ?").get(id) as DbRow | undefined;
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
    let rows = db.prepare(`${TX_SELECT_FOR_USER} WHERE ${where.join(" AND ")} ORDER BY t.booking_date DESC, t.id DESC`).all(userId, ...args) as TxRow[];

    const parsed = f.q ? parseTxQuery(f.q.trim()) : null;
    if (parsed && !parsed.ok) throw badRequest(parsed.error);
    if (parsed?.query) {
        const query = parsed.query;
        const target = queryTargets(db);
        rows = rows.filter((r) => matchTxQuery(query, target(r)));
    }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return {
        items: rows.slice(0, f.limit).map(toTransaction),
        total,
        count: rows.length,
        truncated: rows.length > f.limit,
    };
}

/** The live bookings of account `accountId` search `query` finds (no user: `ist:neu` finds none). */
export function matchingIds(db: Db, accountId: number, query: TxQueryNode): Set<number> {
    const rows = db.prepare(`${TX_SELECT} WHERE t.account_id = ? AND t.deleted_at IS NULL`).all(accountId) as TxRow[];
    const target = queryTargets(db);
    return new Set(rows.filter((r) => matchTxQuery(query, target(r))).map((r) => r.id));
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
export function createManual(db: Db, accountId: number, input: ManualInput, userId: number | null): Transaction {
    requireAccount(db, accountId);
    if (input.categoryId) requireCategory(db, input.categoryId);
    const id = Number(
        db.prepare(
            `INSERT INTO transactions (account_id, booking_date, value_date, amount, counterparty_name, counterparty_iban, remittance, status, first_seen_at, source, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)`,
        ).run(
            accountId,
            input.bookingDate,
            input.valueDate ?? input.bookingDate,
            input.amount,
            input.counterpartyName,
            input.counterpartyIban || null,
            input.remittance,
            input.status,
            nowIso(),
            userId,
        ).lastInsertRowid,
    );
    // Rules never run on a booking by hand by themselves
    if (input.categoryId != null) setCategory(db, id, input.categoryId, "manual");
    keepBankBalance(db, accountId, input.amount);
    return getTransaction(db, id);
}

function requireLive(tx: Transaction): void {
    if (tx.deletedAt) throw conflict("Dieser Umsatz ist gelöscht. Stelle ihn zuerst wieder her.", "deleted");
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
 * Gives a booking from the bank, an import or MBM the amount and booking date that count. The
 * values it came with are kept as the original once one of them differs, and go again when both
 * are the same as the original.
 */
export function setCountingValues(db: Db, id: number, amount: number, bookingDate: string): void {
    const row = db.prepare("SELECT amount, booking_date, original_amount, original_booking_date FROM transactions WHERE id = ?").get(id) as {
        amount: number;
        booking_date: string;
        original_amount: number | null;
        original_booking_date: string | null;
    };
    const originalAmount = row.original_amount ?? row.amount;
    const originalDate = row.original_booking_date ?? row.booking_date;
    const unchanged = amount === originalAmount && bookingDate === originalDate;
    db.prepare("UPDATE transactions SET amount = ?, booking_date = ?, original_amount = ?, original_booking_date = ? WHERE id = ?").run(
        amount,
        bookingDate,
        unchanged ? null : originalAmount,
        unchanged ? null : originalDate,
        id,
    );
    if (amount !== row.amount) followAmount(db, id, amount);
}

/**
 * Changes a booking. One entered by hand changes as a whole; of one from the bank or an import
 * only amount and booking date, and not while it is pending. On an account with a bank
 * balance, the balance stays the bank's.
 */
export function updateTransaction(db: Db, id: number, input: Partial<ManualInput>): Transaction {
    const tx = getTransaction(db, id);
    requireLive(tx);
    markCounterEdited(db, id);
    const moves = (input.amount !== undefined && input.amount !== tx.amount) || (input.bookingDate !== undefined && input.bookingDate !== tx.bookingDate);
    // A counter booking the user moves, or a payment of another amount, no longer pays or is paid
    if (tx.paidTxId !== null && moves) unlinkPaid(db, id, false);
    if (tx.paidBy !== null && input.amount !== undefined && input.amount !== tx.amount) unlinkPaid(db, tx.paidBy, false);
    if (tx.source === "manual") updateManual(db, tx, input);
    else {
        if (MANUAL_ONLY.some((k) => input[k] !== undefined)) throw badRequest("Bei diesem Umsatz lassen sich nur Datum und Betrag ändern.", "not_manual");
        if (tx.status === "pending") throw conflict("Vorgemerkte Umsätze lassen sich erst ändern, wenn sie gebucht sind.", "pending");
        const amount = input.amount ?? tx.amount;
        const bookingDate = input.bookingDate ?? tx.bookingDate;
        setCountingValues(db, id, amount, bookingDate);
        followCounter(db, tx, input);
    }
    keepBankBalance(db, tx.accountId, (input.amount ?? tx.amount) - tx.amount);
    return getTransaction(db, id);
}

function updateManual(db: Db, tx: Transaction, input: Partial<ManualInput>): void {
    const id = tx.id;
    if (input.categoryId) requireCategory(db, input.categoryId);
    db.prepare(
        `UPDATE transactions SET booking_date = ?, value_date = ?, amount = ?, counterparty_name = ?, counterparty_iban = ?, remittance = ?, status = ?
         WHERE id = ?`,
    ).run(
        input.bookingDate ?? tx.bookingDate,
        input.valueDate === undefined ? (input.bookingDate ?? tx.valueDate) : input.valueDate,
        input.amount ?? tx.amount,
        input.counterpartyName ?? tx.counterpartyName,
        input.counterpartyIban === undefined ? tx.counterpartyIban : input.counterpartyIban || null,
        input.remittance ?? tx.remittance,
        input.status ?? tx.status,
        id,
    );
    if (input.categoryId !== undefined) setCategory(db, id, input.categoryId, "manual");
    else followAmount(db, id, input.amount ?? tx.amount);
    // A new text by hand is what the booking says now; an older adjustment of it is obsolete
    const dropEdit = db.prepare("DELETE FROM transaction_edits WHERE transaction_id = ? AND field = ?");
    if (input.counterpartyName !== undefined && input.counterpartyName !== tx.counterpartyName) dropEdit.run(id, "counterparty");
    if (input.remittance !== undefined && input.remittance !== tx.remittance) dropEdit.run(id, "remittance");
    followCounter(db, tx, input);
}

/**
 * A counter booking MBM made (always one by hand, in an offline account) follows its partner's amount
 * and date. Bookings linked by hand each keep their own.
 */
function followCounter(db: Db, tx: Transaction, input: Partial<ManualInput>): void {
    if (!tx.counterTransactionId || tx.counterRole === "linked" || (input.amount === undefined && input.bookingDate === undefined)) return;
    const before = db.prepare("SELECT account_id, amount FROM transactions WHERE id = ? AND source = 'manual'").get(tx.counterTransactionId) as { account_id: number; amount: number } | undefined;
    if (!before) return;
    const amount = -(input.amount ?? tx.amount);
    // A counter booking that paid a payment stays on its day; of another amount it pays it no longer
    const paid = db.prepare("SELECT paid_tx_id FROM transactions WHERE id = ? AND paid_tx_id IS NOT NULL").get(tx.counterTransactionId) !== undefined;
    if (paid && amount !== before.amount) unlinkPaid(db, tx.counterTransactionId, false);
    if (paid && amount === before.amount) db.prepare("UPDATE transactions SET amount = ? WHERE id = ?").run(amount, tx.counterTransactionId);
    else db.prepare("UPDATE transactions SET amount = ?, booking_date = ?, value_date = ? WHERE id = ?").run(amount, input.bookingDate ?? tx.bookingDate, input.bookingDate ?? tx.bookingDate, tx.counterTransactionId);
    followAmount(db, tx.counterTransactionId, amount);
    // In an account with a bank balance (PayPal, a settling booking) the balance stays the bank's
    keepBankBalance(db, before.account_id, amount - before.amount);
}

/**
 * Deletes a booking. One entered by hand goes for good. All others stay as deleted, with their
 * fingerprint, so that neither a fetch nor an import brings them back. On an account with a bank
 * balance, the balance stays the bank's.
 * A deleted booking from an import can then go for good with `purgeTransaction`.
 */
export function deleteTransaction(db: Db, id: number): Transaction {
    const tx = getTransaction(db, id);
    requireLive(tx);
    userDropsFundingEntry(db, id);
    if (tx.source === "manual") {
        releaseCounter(db, tx);
        db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
        keepBankBalance(db, tx.accountId, -tx.amount);
        return tx;
    }
    releaseCounter(db, tx);
    db.prepare("UPDATE transactions SET deleted_at = ? WHERE id = ?").run(nowIso(), id);
    db.prepare("DELETE FROM transaction_unread WHERE transaction_id = ?").run(id);
    keepBankBalance(db, tx.accountId, -tx.amount);
    return getTransaction(db, id);
}

/**
 * Removes a deleted booking from an import for good, with all it holds; returns it as it was. Its
 * fingerprint goes too, so a new import of the file or a fetch brings it back as a new booking.
 * Not for bookings of the bank (the next fetch would bring them back at once). The balance stays: a
 * deleted booking no longer counts.
 */
export function purgeTransaction(db: Db, id: number): Transaction {
    const tx = getTransaction(db, id);
    if (!tx.deletedAt) throw conflict("Lösche den Umsatz zuerst.", "not_deleted");
    if (tx.source !== "import") throw conflict("Nur gelöschte Umsätze aus einem Import lassen sich endgültig löschen. Bank-Umsätze brächte der nächste Abruf wieder.", "not_purgeable");
    db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
    return tx;
}

/** Brings back a deleted booking. */
export function restoreTransaction(db: Db, id: number): Transaction {
    const tx = getTransaction(db, id);
    if (!tx.deletedAt) throw conflict("Dieser Umsatz ist nicht gelöscht.", "not_deleted");
    db.prepare("UPDATE transactions SET deleted_at = NULL WHERE id = ?").run(id);
    keepBankBalance(db, tx.accountId, tx.amount);
    return getTransaction(db, id);
}

/** Shows an own text for a field; null shows the bank's value and keeps rules from filling it. */
export function setTransactionEdit(db: Db, id: number, field: TxEditField, value: string | null): Transaction {
    const tx = getTransaction(db, id);
    const bank = field === "counterparty" ? tx.ultimateParty || tx.counterpartyName : tx.remittance;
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
    getTransaction(db, id);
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

const HAS_COUNTER = "Dieser Umsatz hat schon eine Gegenbuchung.";

/** A counter booking MBM made counts as changed by hand from now on (see `dropCountersOfReturns`). */
function markCounterEdited(db: Db, id: number): void {
    db.prepare("UPDATE transactions SET counter_edited = 1 WHERE id = ? AND counter_created = 1 AND counter_transaction_id IS NOT NULL").run(id);
}

/**
 * Books the opposite amount of `tx` in `target` and links the two: on the day of `tx`, with the
 * name of its account as counterparty and its purpose (the bank's) as purpose. On an account with a
 * bank balance, the balance stays the bank's. Returns the id of the counter booking.
 */
function insertCounter(db: Db, tx: Transaction, targetId: number, userId: number | null, ruleId: number | null, texts?: { counterparty: string; bookingText: string }): number {
    const source = requireAccount(db, tx.accountId);
    const id = Number(
        db.prepare(
            `INSERT INTO transactions (account_id, booking_date, value_date, amount, counterparty_name, remittance, booking_text, status, first_seen_at, source, counter_transaction_id, counter_created, counter_rule_id, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?, 'manual', ?, 1, ?, ?)`,
        ).run(
            targetId,
            tx.bookingDate,
            tx.bookingDate,
            -tx.amount,
            texts?.counterparty ?? source.name,
            tx.remittance || tx.counterpartyName,
            texts?.bookingText ?? "",
            nowIso(),
            tx.id,
            ruleId,
            userId,
        ).lastInsertRowid,
    );
    db.prepare("UPDATE transactions SET counter_transaction_id = ?, counter_created = 0, counter_auto = 0, counter_rule_id = ?, counter_dropped_at = NULL, counter_dropped_account_id = NULL WHERE id = ?").run(
        id,
        ruleId,
        tx.id,
    );
    keepBankBalance(db, targetId, -tx.amount);
    return id;
}

/**
 * Books the opposite amount of `txId` in `targetId`, an account that accepts counter bookings
 * (e.g. a cash withdrawal from the current account → cash). Both get `categoryId`; without one the
 * booking keeps its own and the counter booking has none.
 */
export function createCounter(db: Db, txId: number, targetId: number, userId: number | null, categoryId: number | null): Transaction {
    const tx = getTransaction(db, txId);
    requireLive(tx);
    const target = requireCounterTarget(db, targetId);
    if (tx.accountId === targetId) throw badRequest("Die Gegenbuchung muss in einem anderen Konto liegen.");
    if (tx.counterTransactionId) throw conflict(HAS_COUNTER, "has_counter");
    if (categoryId) requireCategory(db, categoryId);
    const id = insertCounter(db, tx, target.id, userId, null);
    if (categoryId !== null) {
        setCategory(db, id, categoryId, "auto");
        setCategory(db, tx.id, categoryId, "auto");
    }
    return getTransaction(db, id);
}

/**
 * The action "Gegenbuchung anlegen" of rule `ruleId`: books the counter booking of `txId` in
 * `targetId` with the rule's category, which the booking has from the same rule already. The caller
 * has checked that the booking and the account fit (`rulecreate.ts`).
 */
export function createCounterByRule(db: Db, txId: number, targetId: number, ruleId: number, categoryId: number | null): number {
    const id = insertCounter(db, getTransaction(db, txId), targetId, null, ruleId);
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
    db.prepare("UPDATE transactions SET paid_tx_id = ?, booking_date = (SELECT p.booking_date FROM transactions p WHERE p.id = ?) WHERE id = ?").run(paymentId, paymentId, counterId);
}

/**
 * Takes the payment of counter booking `counterId` away. It goes back to the day of the booking it
 * counters, unless the user changed it. `released`: the user took it away, the search never gives
 * it one again.
 */
export function unlinkPaid(db: Db, counterId: number, released: boolean): void {
    db.prepare(
        `UPDATE transactions SET paid_tx_id = NULL, paid_released = MAX(paid_released, ?),
             booking_date = CASE WHEN counter_edited = 0 THEN COALESCE((SELECT o.booking_date FROM transactions o WHERE o.id = transactions.counter_transaction_id), booking_date) ELSE booking_date END
         WHERE id = ? AND paid_tx_id IS NOT NULL`,
    ).run(released ? 1 : 0, counterId);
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

/** Why `tx` cannot be settled; null if it can. */
function settleBlocker(db: Db, tx: Transaction): SettleSkipReason | null {
    if (tx.deletedAt) return "deleted";
    if (tx.status === "pending") return "pending";
    if (tx.amount === 0) return "zero";
    if (tx.counterTransactionId) return "has_counter";
    if (!db.prepare(`SELECT 1 FROM transactions t WHERE t.id = ? AND ${NOT_RETURNED}`).get(tx.id)) return "returned";
    const account = db.prepare("SELECT closed_on, EXISTS (SELECT 1 FROM balances b WHERE b.account_id = accounts.id) AS bank FROM accounts WHERE id = ?").get(tx.accountId) as
        | { closed_on: string | null; bank: number }
        | undefined;
    if (!account?.bank) return "no_bank_balance";
    if (account.closed_on !== null) return "closed";
    return null;
}

/** Books the settling booking of `tx`, which can be settled; returns its id. */
function insertSettlement(db: Db, tx: Transaction, userId: number | null, categoryId: number | null): number {
    const id = insertCounter(db, tx, tx.accountId, userId, null, { counterparty: SETTLE_COUNTERPARTY, bookingText: SETTLE_TEXT });
    // Only the settling booking: the settled one is what it is (a payment stays an expense)
    if (categoryId !== null) setCategory(db, id, categoryId, "auto");
    return id;
}

/**
 * Settles a booking without evidence: the money came from a source MBM does not know, or went to
 * one. Books the opposite amount in the same account ("Unbekannt", "Ausgleich", on the day of the
 * booking) and links both. Only on an account with a bank balance, which stays the bank's: the
 * settling booking moves the amount out of the opening balance to its day. `categoryId` goes to the
 * settling booking only. Returns the settling booking.
 */
export function settleWithUnknown(db: Db, txId: number, userId: number | null, categoryId: number | null): Transaction {
    const tx = getTransaction(db, txId);
    const blocker = settleBlocker(db, tx);
    if (blocker) throw SETTLE_REFUSALS[blocker]();
    if (categoryId !== null) requireCategory(db, categoryId);
    return getTransaction(db, insertSettlement(db, tx, userId, categoryId));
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
    const row = db.prepare(`${TX_SELECT} WHERE t.id = ?`).get(txId) as TxRow | undefined;
    if (!row) return null;
    const tx = toTransaction(row);
    if (settleBlocker(db, tx)) return null;
    const entry = insertCounter(db, tx, tx.accountId, null, null, { counterparty: tx.counterpartyName, bookingText: kind === "credit" ? CREDIT_TEXT : SETTLE_TEXT });
    setEntry(db, entry, decisionId);
    if (categoryId !== null) setCategory(db, entry, categoryId, "auto");
    return entry;
}

/** Takes away a booking of the matcher that no longer follows from its decisions; the balance stays the bank's. */
export function removeFundingEntry(db: Db, entryId: number): void {
    const row = db.prepare(`SELECT t.account_id, t.amount FROM transactions t WHERE t.id = ? AND ${entryOf("t")} IS NOT NULL`).get(entryId) as { account_id: number; amount: number } | undefined;
    if (!row) return;
    separateCounter(db, entryId);
    db.prepare("DELETE FROM transactions WHERE id = ?").run(entryId);
    keepBankBalance(db, row.account_id, -row.amount);
}

/**
 * The user deletes or separates a booking of the matcher: its decision counts as thrown out, and the
 * booking it was for gets nothing from the matcher any more (it does not come back).
 */
function userDropsFundingEntry(db: Db, entryId: number | null): void {
    if (entryId === null) return;
    const row = db.prepare(`SELECT ${entryOf("t")} AS decision, t.counter_transaction_id AS forId FROM transactions t WHERE t.id = ?`).get(entryId) as { decision: number | null; forId: number | null } | undefined;
    // Without the link it goes along with its booking (deleted by the user): nothing to learn
    if (!row || row.decision === null || row.forId === null) return;
    clearEntry(db, entryId);
    setDecisionState(db, row.decision, "rejected", [`entry:${row.forId}`]);
}

/** Settles each of `ids` on its own; skips those that cannot be settled, with the reason. */
export function settleMany(db: Db, ids: number[], userId: number | null, categoryId: number | null): SettleManyResponse {
    if (categoryId !== null) requireCategory(db, categoryId);
    let settled = 0;
    const skipped: SettleManyResponse["skipped"] = [];
    for (const id of new Set(ids)) {
        const row = db.prepare(`${TX_SELECT} WHERE t.id = ?`).get(id) as TxRow | undefined;
        if (!row) {
            skipped.push({ id, reason: "not_found" });
            continue;
        }
        const tx = toTransaction(row);
        const blocker = settleBlocker(db, tx);
        if (blocker) {
            skipped.push({ id, reason: blocker });
            continue;
        }
        insertSettlement(db, tx, userId, categoryId);
        settled++;
    }
    return { settled, skipped };
}

const cleanIbanSql = (column: string) => `UPPER(REPLACE(${column}, ' ', ''))`;

/** The bank's day of booking `t`: the one it came with, also once the user changed it. */
export const BANK_DAY = "COALESCE(t.original_booking_date, t.booking_date)";

/**
 * Bookings `t` that "Mit Umsatz verknüpfen" offers as the other side, and the extended search of a
 * link run takes: booked, live, without a counter booking, not 0 and not part of a linked return.
 */
export const LINK_CANDIDATE = `t.status = 'booked' AND t.${LIVE} AND t.counter_transaction_id IS NULL AND t.amount <> 0 AND ${NOT_RETURNED}`;

/**
 * Bookings `txId` can be linked to, on any account including its own: opposite amount, booked,
 * without a counter booking, with `days` at most that many days before or after it by the bank's
 * day. First those where one side names the IBAN of the other's account, then by distance in days.
 */
export function counterCandidates(db: Db, txId: number, userId: number, days?: number): Transaction[] {
    const tx = getTransaction(db, txId);
    requireLinkable(db, tx);
    const day = tx.original?.bookingDate ?? tx.bookingDate;
    const rows = db
        .prepare(
            `${TX_SELECT_FOR_USER} JOIN accounts other ON other.id = t.account_id JOIN accounts own ON own.id = ?
             WHERE t.id <> ? AND t.amount = ? AND ${LINK_CANDIDATE}
               AND (? IS NULL OR abs(julianday(${BANK_DAY}) - julianday(?)) <= ?)
             ORDER BY COALESCE(${cleanIbanSql("t.counterparty_iban")} = ${cleanIbanSql("own.iban")}, 0) OR COALESCE(${cleanIbanSql("?")} = ${cleanIbanSql("other.iban")}, 0) DESC,
                      abs(julianday(${BANK_DAY}) - julianday(?)), t.booking_date DESC, t.id DESC
             LIMIT 50`,
        )
        .all(userId, tx.accountId, tx.id, -tx.amount, days ?? null, day, days ?? null, tx.counterpartyIban, day) as TxRow[];
    return rows.map(toTransaction);
}

/** Refuses a booking that cannot be linked to any other. */
function requireLinkable(db: Db, tx: Transaction): void {
    requireLive(tx);
    if (tx.counterTransactionId) throw conflict(HAS_COUNTER, "has_counter");
    if (tx.status === "pending") throw conflict("Vorgemerkte Umsätze lassen sich erst verknüpfen, wenn sie gebucht sind.", "pending");
    if (tx.amount === 0) throw badRequest("Ein Umsatz über 0,00 € lässt sich nicht verknüpfen.");
    if (!db.prepare(`SELECT 1 FROM transactions t WHERE t.id = ? AND ${NOT_RETURNED}`).get(tx.id)) throw conflict("Dieser Umsatz gehört zu einer Rückbuchung.", "returned");
}

/**
 * Links two existing bookings with opposite amounts, on two accounts or on the same one. Their
 * categories stay: those are a matter of the rules. `auto`: MBM found the pair itself; `ruleId`: the
 * rule whose action found it.
 */
export function linkCounter(db: Db, txId: number, otherId: number, auto = false, ruleId: number | null = null): Transaction {
    if (txId === otherId) throw badRequest("Ein Umsatz lässt sich nicht mit sich selbst verknüpfen.");
    const tx = getTransaction(db, txId);
    const other = getTransaction(db, otherId);
    requireLinkable(db, tx);
    requireLinkable(db, other);
    if (tx.amount !== -other.amount) throw badRequest("Verknüpfen lassen sich nur Umsätze mit genau entgegengesetztem Betrag.");
    const link = db.prepare("UPDATE transactions SET counter_transaction_id = ?, counter_created = 0, counter_auto = ?, counter_rule_id = ? WHERE id = ?");
    link.run(other.id, auto ? 1 : 0, ruleId, tx.id);
    link.run(tx.id, auto ? 1 : 0, ruleId, other.id);
    return getTransaction(db, tx.id);
}

/** Takes away the link of a booking and its other side; both stay as they are. */
export function separateCounter(db: Db, id: number): void {
    db.prepare("UPDATE transactions SET counter_transaction_id = NULL, counter_created = 0, counter_auto = 0, counter_rule_id = NULL WHERE id = ? OR counter_transaction_id = ?").run(id, id);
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
export function releaseCounter(db: Db, tx: Transaction): void {
    const other = tx.counterTransactionId;
    if (!other) return;
    separateCounter(db, tx.id);
    if (tx.counterRole === "linked") return;
    const [origin, counter] = tx.counterRole === "created" ? [other, tx.id] : [tx.id, other];
    dropCounterCategory(db, origin, counter);
    if (tx.counterRole === "origin") deleteTransaction(db, counter);
}

/**
 * Separates a booking from its other side. `keep` leaves both as they are, also a counter booking
 * MBM made: it is an ordinary one by hand from then on. `delete` also deletes one of the two, as
 * `deleteTransaction` does, and returns it: the counter booking MBM made, whichever side is asked,
 * or the other side of bookings linked by hand.
 */
export function unlinkCounter(db: Db, txId: number, mode: "keep" | "delete"): Transaction | null {
    const tx = getTransaction(db, txId);
    if (!tx.counterTransactionId) throw conflict("Dieser Umsatz hat keine Gegenbuchung.", "no_counter");
    if (mode === "keep") {
        userDropsFundingEntry(db, tx.counterRole === "created" ? tx.id : tx.counterTransactionId);
        separateCounter(db, tx.id);
        return null;
    }
    return deleteTransaction(db, tx.counterRole === "created" ? tx.id : tx.counterTransactionId);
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
    );
    return { difference, transactionId: tx.id };
}

// ---------- Counterparties used before ----------

export function payees(db: Db, accountId?: number): { name: string; iban: string | null; uses: number }[] {
    const rows = db
        .prepare(
            `SELECT counterparty_name AS name, MAX(counterparty_iban) AS iban, count(*) AS uses, MAX(booking_date) AS last
             FROM transactions WHERE ${LIVE} AND counterparty_name <> '' AND counterparty_name <> '${BALANCE_ADJUSTMENT}' ${accountId ? "AND account_id = ?" : ""}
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
                    (SELECT COALESCE(NULLIF(x.ultimate_party, ''), x.counterparty_name) AS name FROM transactions x
                     WHERE x.mandate_id = t.mandate_id AND x.creditor_id = t.creditor_id AND x.account_id = t.account_id AND x.${LIVE}
                     GROUP BY name ORDER BY count(*) DESC, name LIMIT 1) AS counterparty
             FROM transactions t WHERE t.mandate_id <> '' AND t.${LIVE}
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
