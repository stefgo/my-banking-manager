// Figures over the bookings of a scope: balance series, flows, cash flow and sums by category.

import { addDaysIso, todayIso, type AccountScope, type TxRange } from "@mbm/shared";
import type { Db } from "../db/database.js";
import type { Viewer } from "./access.js";
import { accountsInScope, balancesOf } from "./accounts.js";
import { live, notReturned } from "./bookingsql.js";
import { notEntry } from "./fundingstore.js";
import { pickedCategories, rangeBounds, reportableShare, shareSide } from "./transactions.js";

// ---------- Figures ----------

const SERIES_MAX_DAYS = 730;

type SeriesSpan = { from?: string; to?: string };

/**
 * The last day of figures that end now: today, or the newest booking of `ids` when the bank dated it later. A transfer
 * made today is often booked for tomorrow, yet the balance of the bank holds it already. A closed account counts only
 * before the day it was closed.
 */
export function lastDay(db: Db, ids: number[], today = todayIso()): string {
    if (!ids.length) return today;
    const newest = (
        db
            .prepare(
                `SELECT MAX(t.booking_date) AS d FROM transactions t JOIN accounts a ON a.id = t.account_id
                 WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND ${live("t")} AND (a.closed_on IS NULL OR t.booking_date < a.closed_on)`,
            )
            .get(...ids) as { d: string | null }
    ).d;
    return newest && newest > today ? newest : today;
}

/**
 * First and last day of a series: the last `days` days, the days of `range` ("all" from the first booking) or a span
 * from the search (open start from the first booking, at most 730 days). What ends today runs on to the newest
 * booking (`lastDay`), so that its last day has the balance of the bank. Undefined when the span is empty.
 */
function seriesBounds(db: Db, ids: number[], days: number, range: TxRange | undefined, today: string, span?: SeriesSpan): { from: string; to: string } | undefined {
    const firstBooking = () => {
        const first = ids.length
            ? (db.prepare(`SELECT MIN(booking_date) AS d FROM transactions WHERE account_id IN (${ids.map(() => "?").join(",")}) AND ${live()}`).get(...ids) as { d: string | null }).d
            : null;
        return first && first < today ? first : addDaysIso(today, -29);
    };
    const last = lastDay(db, ids, today);
    if (span && (span.from || span.to)) {
        const to = span.to && span.to < last ? span.to : last;
        let from = span.from ?? firstBooking();
        if (from < addDaysIso(to, -(SERIES_MAX_DAYS - 1))) from = addDaysIso(to, -(SERIES_MAX_DAYS - 1));
        return from > to ? undefined : { from, to };
    }
    if (range) {
        const b = rangeBounds(range, today);
        return { from: b.from ?? firstBooking(), to: b.to ?? last };
    }
    return { from: addDaysIso(today, -(days - 1)), to: last };
}

/** The two balances of a day: `balance` with pending bookings, `booked` without them. */
type DayBalance = { balance: number; booked: number };

/**
 * What the balances of `ids` hold of pending bookings: all of them, except next to a balance of the bank,
 * which is only added the bank's own (view `account_balances`).
 */
function pendingInBalance(db: Db, ids: number[]): Map<number, number> {
    const rows = db
        .prepare(
            `SELECT t.account_id AS id, SUM(t.amount) AS s FROM transactions t JOIN transaction_records r ON r.id = t.record_id JOIN account_balances b ON b.account_id = t.account_id
             WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND ${live("t")} AND r.status = 'pending' AND (b.has_bank_balance = 0 OR r.source = 'bank') GROUP BY t.account_id`,
        )
        .all(...ids) as { id: number; s: number }[];
    return new Map(rows.map((r) => [r.id, r.s]));
}

/**
 * Daily end-of-day balance over the last `days` days, or over `range` when given, with and without
 * pending bookings. A closed account counts until the day before it was closed; with closed accounts
 * alone the series ends there.
 */
export function balanceSeries(db: Db, viewer: Viewer, scope: AccountScope, days: number, range?: TxRange, today = todayIso(), span?: SeriesSpan): ({ date: string } & DayBalance)[] {
    const ids = accountsInScope(db, viewer, scope);
    const bounds = seriesBounds(db, ids, days, range, today, span);
    if (!bounds) return [];
    const accounts = balancesOf(db, ids);
    const closed = accounts.filter((a) => a.closedOn !== null);
    const { from } = bounds;
    let { to } = bounds;
    if (closed.length && closed.length === accounts.length) {
        const last = addDaysIso(closed.map((a) => a.closedOn!).sort().at(-1)!, -1);
        if (last < to) to = last;
    }
    const pending = pendingInBalance(db, ids);
    let balance = 0;
    let booked = 0;
    for (const a of accounts) {
        if (a.closedOn !== null) continue;
        balance += a.balance;
        booked += a.balance - (pending.get(a.id) ?? 0);
    }
    // Bookings after a day lower the balance of that day when going backwards
    const deltas = new Map<string, DayBalance>();
    const addDelta = (day: string, d: DayBalance) => {
        const sum = deltas.get(day) ?? { balance: 0, booked: 0 };
        deltas.set(day, { balance: sum.balance + d.balance, booked: sum.booked + d.booked });
    };
    const amounts = "COALESCE(SUM(t.amount), 0) AS balance, COALESCE(SUM(CASE WHEN r.status = 'booked' THEN t.amount END), 0) AS booked";
    if (ids.length) {
        const rows = db
            .prepare(
                `SELECT t.booking_date AS d, ${amounts} FROM transactions t JOIN accounts a ON a.id = t.account_id JOIN transaction_records r ON r.id = t.record_id
                 WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND ${live("t")} AND t.booking_date > ? AND (a.closed_on IS NULL OR t.booking_date < a.closed_on) GROUP BY t.booking_date`,
            )
            .all(...ids, from) as ({ d: string } & DayBalance)[];
        for (const r of rows) addDelta(r.d, r);
    }
    // On the day it was closed, a closed account leaves with the balance of the day before
    for (const a of closed) {
        if (a.closedOn! <= from) continue;
        const after = db
            .prepare(`SELECT ${amounts} FROM transactions t JOIN transaction_records r ON r.id = t.record_id WHERE t.account_id = ? AND ${live("t")} AND t.booking_date >= ?`)
            .get(a.id, a.closedOn!) as DayBalance;
        addDelta(a.closedOn!, { balance: after.balance - a.balance, booked: after.booked - (a.balance - (pending.get(a.id) ?? 0)) });
    }
    for (const [d, s] of deltas) {
        if (d <= to) continue;
        balance -= s.balance;
        booked -= s.booked;
    }
    const points: ({ date: string } & DayBalance)[] = [];
    for (let date = to; date >= from; date = addDaysIso(date, -1)) {
        points.push({ date, balance, booked });
        const d = deltas.get(date);
        if (!d) continue;
        balance -= d.balance;
        booked -= d.booked;
    }
    return points.reverse();
}

/**
 * Income and expenses of the bookings of `ids` between `from` and `to` as they count in figures: per share (a split
 * booking counts with each share in its category), without returns, bookings of the matcher and excluded categories
 * such as own transfers. A share counts on the side of its category (`shareSide`): a refund in a category of expenses
 * lowers the expenses, a share without such a category counts by its sign.
 * `filter` narrows them like the list: only the shares in the picked categories (which then count even if excluded),
 * or only the shares on one side. Its arguments follow those of `ids`, `from` and `to`.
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
        where.push(reportableShare(db));
    }
    const side = shareSide(db);
    if (filter.dir === "in" || filter.dir === "out") where.push(`${side} = '${filter.dir}'`);
    const sql = `SELECT ${select},
                COALESCE(SUM(CASE WHEN ${side} = 'in' THEN COALESCE(tc.amount, t.amount) END), 0) AS income,
                COALESCE(SUM(CASE WHEN ${side} = 'out' THEN COALESCE(tc.amount, t.amount) END), 0) AS expenses
            FROM transactions t
            LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id
            WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND t.booking_date BETWEEN ? AND ?
              AND ${live("t")}
              AND ${notReturned("t")}
              AND ${notEntry("t")}
              AND ${where.join(" AND ")}
            ${tail}`;
    return { sql, args };
}

/** What narrows the income and expenses of a flow series, as the filters of the list do. */
export interface FlowFilter {
    category?: string;
    dir?: "all" | "in" | "out";
}

/** The last day of a period of the figures: one that ends today runs on to the newest booking, as the list does. */
const statsEnd = (db: Db, ids: number[], to: string, today: string): string => (to === today ? lastDay(db, ids, today) : to);

export function cashflow(db: Db, viewer: Viewer, scope: AccountScope, from: string, to: string, today = todayIso()): { income: number; expenses: number; count: number } {
    const ids = accountsInScope(db, viewer, scope);
    if (!ids.length) return { income: 0, expenses: 0, count: 0 };
    const q = flowQuery(db, ids, "count(DISTINCT t.id) AS count");
    return db.prepare(q.sql).get(...ids, from, statsEnd(db, ids, to, today), ...q.args) as { income: number; expenses: number; count: number };
}

/** Income and expenses per day over the days of the balance series, as the cashflow counts them or narrowed by `filter`; every day has a point. */
export function flowSeries(
    db: Db,
    viewer: Viewer,
    scope: AccountScope,
    days: number,
    range?: TxRange,
    today = todayIso(),
    span?: SeriesSpan,
    filter?: FlowFilter,
): { date: string; income: number; expenses: number }[] {
    const ids = accountsInScope(db, viewer, scope);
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

export function categorySums(db: Db, viewer: Viewer, scope: AccountScope, from: string, to: string, today = todayIso()): { categoryId: number | null; amount: number; count: number }[] {
    const ids = accountsInScope(db, viewer, scope);
    if (!ids.length) return [];
    const end = statsEnd(db, ids, to, today);
    return db
        .prepare(
            `SELECT tc.category_id AS categoryId, SUM(COALESCE(tc.amount, t.amount)) AS amount, count(*) AS count
             FROM transactions t LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id
             WHERE t.account_id IN (${ids.map(() => "?").join(",")}) AND t.booking_date BETWEEN ? AND ? AND ${live("t")}
               AND ${notReturned("t")} AND ${notEntry("t")}
             GROUP BY tc.category_id`,
        )
        .all(...ids, from, end) as { categoryId: number | null; amount: number; count: number }[];
}
