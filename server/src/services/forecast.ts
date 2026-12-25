// Reads what the forecast of the balance is made from; it is worked out in shared/src/forecast.ts.

import {
    type AccountScope,
    addDaysIso,
    forecast as work,
    FORECAST_DAYS,
    FORECAST_HISTORY_DAYS,
    type ForecastAccount,
    type ForecastBooking,
    type ForecastInput,
    type ForecastKnown,
    type ForecastResponse,
    seriesKey,
    settlementOf,
    todayIso,
    toIsoDate,
} from "@mbm/shared";
import type { Db } from "../db/database.js";
import { accountFilter, type Viewer } from "./access.js";
import { accountsInScope, balanceAt } from "./accounts.js";
import { knownRuns, normIban, ownIbans } from "./orders.js";
import { readBookings } from "./bookingview.js";
import { live, notReturned } from "./bookingsql.js";
import { lastDay } from "./figures.js";

/** Orders due in so many days before today may not have been fetched as bookings yet. */
const LOOK_BACK_DAYS = 14;
/** A transfer sent before so many days is booked, or will not be. */
const TRANSFER_DAYS = 5;

function loadAccounts(db: Db, ids: number[], today: string, start: string): ForecastAccount[] {
    const rows = db
        .prepare(
            `SELECT a.id, a.connection_id, s.transactions_fetched_at AS fetched, (SELECT MIN(t.booking_date) FROM transactions t WHERE t.account_id = a.id AND ${live("t")}) AS first
             FROM accounts a LEFT JOIN account_sync_state s ON s.account_id = a.id WHERE a.closed_on IS NULL AND a.id IN (${ids.map(() => "?").join(",")}) ORDER BY a.id`,
        )
        .all(...ids) as { id: number; connection_id: number | null; fetched: string | null; first: string | null }[];
    return rows.map((r) => {
        // Offline accounts are kept by hand and count as up to date
        const fetched = r.connection_id === null || r.fetched === null ? today : toIsoDate(new Date(r.fetched));
        return { id: r.id, balance: balanceAt(db, r.id, start), asOf: fetched < today ? fetched : today, first: r.first };
    });
}

function loadBookings(db: Db, ids: number[], own: ReadonlyMap<string, number>, from: string): ForecastBooking[] {
    const rows = readBookings<{ edited: string | null }>(
        db,
        {
            columns: "e.value AS edited",
            joins: "LEFT JOIN transaction_edits e ON e.transaction_id = t.id AND e.field = 'counterparty'",
            where: `t.account_id IN (${ids.map(() => "?").join(",")}) AND t.booking_date >= ? AND ${live("t")} AND ${notReturned("t")} AND t.source <> 'adjustment'`,
            order: "t.booking_date, t.id",
        },
        ...ids,
        from,
    );
    // A settled booking and its settling booking (same account) change nothing together
    return rows
        .filter((b) => settlementOf(b) === null)
        .map((b) => {
            const iban = b.counterpartyIban ? normIban(b.counterpartyIban) : null;
            const name = b.ultimateParty || b.counterpartyName;
            return {
                id: b.id,
                accountId: b.accountId,
                date: b.bookingDate,
                amount: b.amount,
                // The bank's name: a rule may have renamed only some of the payments
                key: seriesKey({ creditorId: b.creditorId, mandateId: b.mandateId, iban, name }),
                iban,
                name: b.edited ?? name,
                ownAccountId: b.counter?.accountId ?? (iban ? (own.get(iban) ?? null) : null),
            };
        });
}

/** Transfers sent with MBM, from accounts the viewer sees, that no fetch has found as a booking yet. */
function sentTransfers(db: Db, viewer: Viewer, own: ReadonlyMap<string, number>, today: string): ForecastKnown[] {
    const rows = db
        .prepare(
            `SELECT tr.account_id, tr.payee_name, tr.payee_iban, tr.amount, tr.finished_at, a.iban FROM transfers tr JOIN accounts a ON a.id = tr.account_id
             WHERE tr.status = 'executed' AND tr.execution = 'now' AND tr.action = 'create' AND tr.transaction_id IS NULL AND tr.finished_at IS NOT NULL AND ${accountFilter(viewer, "tr.account_id")} ORDER BY tr.id`,
        )
        .all() as { account_id: number; payee_name: string; payee_iban: string; amount: number; finished_at: string; iban: string | null }[];
    const out: ForecastKnown[] = [];
    for (const r of rows) {
        const date = toIsoDate(new Date(r.finished_at));
        if (date < addDaysIso(today, -TRANSFER_DAYS) || date > today) continue;
        const iban = normIban(r.payee_iban);
        const payee = own.get(iban);
        const payeeAccountId = payee === undefined || payee === r.account_id ? null : payee;
        out.push({ accountId: r.account_id, date, amount: -r.amount, iban, name: r.payee_name, ownAccountId: payeeAccountId, source: "transfer" });
        if (payeeAccountId !== null) out.push({ accountId: payeeAccountId, date, amount: r.amount, iban: r.iban ? normIban(r.iban) : null, name: r.payee_name, ownAccountId: r.account_id, source: "transfer" });
    }
    return out;
}

export function forecastInput(db: Db, viewer: Viewer, scope: AccountScope, today = todayIso()): ForecastInput {
    const inScope = accountsInScope(db, viewer, scope);
    // Where the balance series ends: the forecast goes on from there
    const start = lastDay(db, inScope, today);
    const accounts = inScope.length ? loadAccounts(db, inScope, today, start) : [];
    if (accounts.length === 0) return { today, accounts: [], bookings: [], known: [] };
    const own = ownIbans(db);
    return {
        today,
        ...(start > today && { start }),
        accounts,
        bookings: loadBookings(db, accounts.map((a) => a.id), own, addDaysIso(today, -FORECAST_HISTORY_DAYS)),
        known: [...sentTransfers(db, viewer, own, today), ...knownRuns(db, viewer, addDaysIso(today, -LOOK_BACK_DAYS), addDaysIso(today, FORECAST_DAYS))],
    };
}

/** The expected balance of the open accounts in scope for the next 30 days. */
export function forecast(db: Db, viewer: Viewer, scope: AccountScope, today = todayIso()): ForecastResponse {
    const input = forecastInput(db, viewer, scope, today);
    const f = work(input);
    const oldest = input.accounts.map((a) => a.asOf).sort()[0];
    const { rest } = f;
    const cents = (v: number | null): number | null => (v === null ? null : Math.round(v));
    return {
        ...f,
        rest: {
            ...rest,
            perDay: Math.round(rest.perDay),
            mean: Math.round(rest.mean),
            pastYear: cents(rest.pastYear),
            pastYearPlain: cents(rest.pastYearPlain),
            pastYearOneOff: cents(rest.pastYearOneOff),
            total: Math.round(rest.total),
        },
        asOf: oldest !== undefined && oldest < today ? oldest : null,
    };
}
