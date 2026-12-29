// Pure: the rows of the transaction list and the order the keyboard walks through.

import type { Transaction } from "@mbm/shared";
import { monthYearLong } from "../lib/format";

/** Where a booking stands in its day: `day` on the first booking of it, `daySum` on the last of several. */
export type DayMark = {
    day?: string;
    daySum?: number;
    /** Booked balance at the end of the day, on its first booking. */
    balance?: number;
};
export type DayRow = DayMark & { key: string; tx: Transaction; inPending: boolean; /** First booked one below pending ones. */ booked: boolean; /** Right below the head of its block. */ top?: boolean };

/** `sum` only for the pending ones when there are several. */
export type ListRow = { type: "head"; key: string; label: string; sum?: number; /** First head: names the columns. */ first: boolean } | (DayRow & { type: "tx" });

/** Pure: the bookings in display order (pending first) with the day in the margin; `balances` gives a day its balance at the end of the day. */
export function buildDayRows(items: Transaction[], balances?: ReadonlyMap<string, number>): DayRow[] {
    const blocks = [items.filter((t) => t.status === "pending"), items.filter((t) => t.status !== "pending")];
    const sums = new Map<string, number>();
    for (const t of blocks[1]!) sums.set(t.bookingDate, (sums.get(t.bookingDate) ?? 0) + t.amount);
    return blocks.flatMap((txs, b) =>
        txs.map((tx, i): DayRow => {
            const row: DayRow = { key: `t${tx.id}`, tx, inPending: b === 0, booked: b === 1 && i === 0 && blocks[0]!.length > 0 };
            if (txs[i - 1]?.bookingDate !== tx.bookingDate) {
                row.day = tx.bookingDate;
                const balance = b === 1 ? balances?.get(tx.bookingDate) : undefined;
                if (balance !== undefined) row.balance = balance;
            } else if (b === 1 && txs[i + 1]?.bookingDate !== tx.bookingDate) row.daySum = sums.get(tx.bookingDate);
            return row;
        }),
    );
}

/** Pure: rows of heads (the pending block, then one per month) and bookings in display order. */
export function buildRows(items: Transaction[], balances?: ReadonlyMap<string, number>): ListRow[] {
    const rows: ListRow[] = [];
    let block: string | null = null;
    const days = buildDayRows(items, balances);
    const pending = days.filter((r) => r.inPending);
    for (const r of days) {
        const key = r.inPending ? "h-pending" : `h${r.tx.bookingDate.slice(0, 7)}`;
        if (key !== block) {
            const first = block === null;
            if (r.inPending) rows.push({ type: "head", key, label: "Vorgemerkt", first, ...(pending.length > 1 && { sum: pending.reduce((s, p) => s + p.tx.amount, 0) }) });
            else rows.push({ type: "head", key, label: monthYearLong(r.tx.bookingDate), first });
            block = key;
        }
        rows.push(rows.at(-1)?.type === "head" ? { type: "tx", ...r, top: true } : { type: "tx", ...r });
    }
    return rows;
}

/**
 * Pure: index of the row that starts the newest booked day on or before `to`, where a period ending on `to`
 * starts in the newest-first list; for the first day of a month its head. A period older than every booking
 * gets the oldest day, the end of the list; -1 without booked days. Pending bookings never count.
 */
export function dayRowAtOrBefore(rows: readonly ListRow[], to: string): number {
    let oldest = -1;
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i]!;
        if (r.type !== "tx" || r.inPending || r.day === undefined) continue;
        oldest = rows[i - 1]?.type === "head" ? i - 1 : i;
        if (r.day <= to) return oldest;
    }
    return oldest;
}

/** Bookings in the order of the list (pending first), for keyboard navigation. */
export const listOrder = (items: Transaction[]): Transaction[] => [...items.filter((t) => t.status === "pending"), ...items.filter((t) => t.status !== "pending")];

