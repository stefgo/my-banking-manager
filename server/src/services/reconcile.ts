// The balance of the bank against the bookings (plans/herkunft-schritt-4b-5-6.md, C1), for every
// account with a balance history: the sections between two days with a balance, what is left over
// once differences around them cancelled out (reconcile in `@mbm/shared`), and the cents not proven
// for the hint at the account. The matcher gets the same sections without its own bookings (M5).
// Nothing here knows a bank; nothing about amounts goes into the log.

import { reconcile, reconcileTotals, todayIso, type Reconciliation, type ReconcileSection } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { notEntry } from "./fundingstore.js";
import { BANK_DAY } from "./transactions.js";

interface DaySum {
    account_id: number;
    date: string;
    amount: number;
    count: number;
}

/** Booked bookings per account and bank day after the first day with a balance; `own`: with the matcher's own bookings. */
function daySums(db: Db, accountId: number | null, own: boolean): DaySum[] {
    return db
        .prepare(
            `SELECT t.account_id, ${BANK_DAY} AS date, SUM(t.amount) AS amount, COUNT(*) AS count
             FROM transactions t
             WHERE t.deleted_at IS NULL AND t.status = 'booked' ${own ? "" : `AND ${notEntry("t")}`}
                 AND ${accountId === null ? "t.account_id IN (SELECT account_id FROM balance_history)" : "t.account_id = ?"}
                 AND ${BANK_DAY} > (SELECT MIN(h.day) FROM balance_history h WHERE h.account_id = t.account_id)
             GROUP BY t.account_id, date`,
        )
        .all(...(accountId === null ? [] : [accountId])) as DaySum[];
}

const historyOf = (db: Db, accountId: number) => db.prepare("SELECT day, amount FROM balance_history WHERE account_id = ? ORDER BY day").all(accountId) as { day: string; amount: number }[];

/** The sections of an account, oldest first; `own`: with the matcher's own bookings, as the bank sees the account. */
export function accountSections(db: Db, accountId: number, today = todayIso(), own = true): ReconcileSection[] {
    return reconcile(historyOf(db, accountId), daySums(db, accountId, own), today);
}

/** The sections the matcher reads M5 from: without its own bookings, or it would prove itself. */
export function fundingSections(db: Db, accountId: number, today = todayIso()): ReconcileSection[] {
    return accountSections(db, accountId, today, false);
}

/** The view "Abgleich mit dem Saldo der Bank": every section, newest first, with the sums of what counts. */
export function reconciliation(db: Db, accountId: number, today = todayIso()): Reconciliation {
    const sections = accountSections(db, accountId, today);
    // Sections where the matcher saw a gap over a payment's amount: it links to "Herkunft von Zahlungen"
    const gaps = (
        db
            .prepare(
                `SELECT COALESCE(p.original_booking_date, p.booking_date) AS day FROM funding_decisions d
                 JOIN funding_decision_members m ON m.decision_id = d.id AND m.role = 'payment' JOIN transactions p ON p.id = m.transaction_id
                 WHERE d.account_id = ? AND d.state = 'active' AND json_extract(d.features, '$.source.M5') = 'nodrop'`,
            )
            .all(accountId) as { day: string }[]
    ).map((r) => r.day);
    return {
        accountId,
        sections: sections.map((s) => ({ ...s, gap: gaps.some((day) => s.from < day && day <= s.to) })).reverse(),
        ...reconcileTotals(sections),
        pending: sections.filter((s) => s.status === "pending").length,
    };
}

/** Cents not proven per account, for the hint in its head; accounts without a history are missing (0). */
export function unprovenByAccount(db: Db, today = todayIso()): Map<number, number> {
    const history = db.prepare("SELECT account_id, day, amount FROM balance_history ORDER BY account_id, day").all() as { account_id: number; day: string; amount: number }[];
    const byAccount = new Map<number, { days: { day: string; amount: number }[]; sums: DaySum[] }>();
    for (const h of history) {
        const a = byAccount.get(h.account_id) ?? { days: [], sums: [] };
        a.days.push({ day: h.day, amount: h.amount });
        byAccount.set(h.account_id, a);
    }
    for (const s of daySums(db, null, true)) byAccount.get(s.account_id)?.sums.push(s);
    const out = new Map<number, number>();
    for (const [accountId, a] of byAccount) {
        const { unproven } = reconcileTotals(reconcile(a.days, a.sums, today));
        if (unproven) out.set(accountId, unproven);
    }
    return out;
}
