import { addDaysIso, type Transaction } from "@mbm/shared";

/** Income and expenses of one day. */
export type FlowDay = { date: string; income: number; expenses: number };

/**
 * Income and expenses per day of the bookings of the list, each with its whole amount. The days run
 * from `from` to `to`, wider when a booking lies outside; days without bookings count zero.
 * `returns` false leaves out returned bookings and their returns.
 */
export function listFlows(items: readonly Transaction[], days: { from?: string; to?: string }, returns: boolean): FlowDay[] {
    let { from, to } = days;
    const byDay = new Map<string, { income: number; expenses: number }>();
    for (const t of items) {
        const d = t.bookingDate;
        if (!from || d < from) from = d;
        if (!to || d > to) to = d;
        if (!returns && (t.isReturn || t.returnedById !== null)) continue;
        const day = byDay.get(d) ?? { income: 0, expenses: 0 };
        if (t.amount > 0) day.income += t.amount;
        else day.expenses += t.amount;
        byDay.set(d, day);
    }
    const out: FlowDay[] = [];
    if (!from || !to) return out;
    for (let date = from; date <= to; date = addDaysIso(date, 1)) out.push({ date, ...(byDay.get(date) ?? { income: 0, expenses: 0 }) });
    return out;
}
