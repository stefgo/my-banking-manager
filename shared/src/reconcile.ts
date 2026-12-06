// The balance of the bank against the bookings (plans/herkunft-schritt-4b-5-6.md, C1): between two
// days with a balance, the change of the balance should be the sum of the bookings with a day in
// between. What is left over is a difference; differences of opposite sign at most 13 days apart
// are a question of when the bank counts a booking, and cancel out. Pure: the caller gives the
// balances per day and the bookings (or their sums per day). Nothing here knows a bank.

/** Days after its end before a section counts: until then a booking may still come or move. */
export const RECONCILE_WAIT_DAYS = 13;

/** The balance the bank reported for a day (the last fetch of that day). */
export interface ReconcileBalance {
    day: string;
    amount: number;
}

/** A booked booking, or the sum of several of one day (`count` of them). */
export interface ReconcileBooking {
    date: string;
    amount: number;
    count?: number;
}

/**
 * - pending: younger than the waiting time
 * - proven: nothing left over
 * - unproven: more money came than the bookings explain (rest positive)
 * - overproven: less money came than the bookings explain (rest negative)
 */
export type ReconcileStatus = "pending" | "proven" | "unproven" | "overproven";

export interface ReconcileSection {
    /** The day of the balance before; bookings of this day belong to the section before. */
    from: string;
    /** The day of the balance at the end; its bookings belong to this section. */
    to: string;
    startBalance: number;
    endBalance: number;
    /** Sum of the bookings with a day in (from, to]. */
    booked: number;
    count: number;
    /** endBalance − startBalance − booked. */
    diff: number;
    /** What is left of the difference once the differences around it cancelled out. */
    rest: number;
    status: ReconcileStatus;
}

const dayOf = (date: string): number => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

/** The sections between the days with a balance, oldest first, with what is left over and their status. */
export function reconcile(balances: readonly ReconcileBalance[], bookings: readonly ReconcileBooking[], today: string, wait = RECONCILE_WAIT_DAYS): ReconcileSection[] {
    const days = [...balances].sort((a, b) => a.day.localeCompare(b.day));
    if (days.length < 2) return [];
    const sorted = [...bookings].filter((b) => b.date > days[0]!.day && b.date <= days.at(-1)!.day).sort((a, b) => a.date.localeCompare(b.date));
    const sections: ReconcileSection[] = [];
    let at = 0;
    for (let i = 1; i < days.length; i++) {
        const start = days[i - 1]!;
        const end = days[i]!;
        let booked = 0;
        let count = 0;
        while (at < sorted.length && sorted[at]!.date <= end.day) {
            booked += sorted[at]!.amount;
            count += sorted[at]!.count ?? 1;
            at++;
        }
        const diff = end.amount - start.amount - booked;
        sections.push({ from: start.day, to: end.day, startBalance: start.amount, endBalance: end.amount, booked, count, diff, rest: diff, status: "pending" });
    }
    // Opposite differences cancel out, the nearest first (then the older)
    const pairs: [number, number, number][] = [];
    for (let i = 0; i < sections.length; i++) {
        if (sections[i]!.diff === 0) continue;
        for (let j = i + 1; j < sections.length; j++) {
            const apart = dayOf(sections[j]!.to) - dayOf(sections[i]!.to);
            if (apart > wait) break;
            if (Math.sign(sections[j]!.diff) === -Math.sign(sections[i]!.diff)) pairs.push([apart, i, j]);
        }
    }
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    for (const [, i, j] of pairs) {
        const a = sections[i]!;
        const b = sections[j]!;
        if (a.rest === 0 || b.rest === 0 || Math.sign(a.rest) === Math.sign(b.rest)) continue;
        const take = Math.min(Math.abs(a.rest), Math.abs(b.rest));
        a.rest -= Math.sign(a.rest) * take;
        b.rest -= Math.sign(b.rest) * take;
    }
    const now = dayOf(today);
    for (const s of sections) s.status = now - dayOf(s.to) < wait ? "pending" : s.rest === 0 ? "proven" : s.rest > 0 ? "unproven" : "overproven";
    return sections;
}

/** Cents left over in the sections that count: unproven (positive) and overproven (negative, as a positive sum). */
export function reconcileTotals(sections: readonly ReconcileSection[]): { unproven: number; overproven: number } {
    let unproven = 0;
    let overproven = 0;
    for (const s of sections) {
        if (s.status === "unproven") unproven += s.rest;
        if (s.status === "overproven") overproven -= s.rest;
    }
    return { unproven, overproven };
}
