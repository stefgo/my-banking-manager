// Orders (standing orders and scheduled transfers) in the web client.

import { daysBetween, fromIsoDate, recurrenceLabel, singleAccount, singleGroup, todayIso, type AccountScope, type Order, type OrderAccount, type OrderSnapshot } from "@mbm/shared";
import { dateText } from "./format";

/** Standing orders and scheduled transfers have separate ids; this names one of either. */
export const orderKey = (o: { kind: "standing" | "scheduled"; id: number }): string => `${o.kind}:${o.id}`;
export const upcomingKey = (i: { kind: "standing" | "scheduled"; orderId: number }): string => `${i.kind}:${i.orderId}`;

/**
 * What "Abrufen" on the orders page fetches: what is picked, nothing more. One account by itself (so
 * a missing own login is asked for), one group with its subgroups, else the accounts of the pick that
 * offer orders; with nothing picked, all accounts.
 */
export function orderFetchTarget(scope: AccountScope, reachable: number[]): { accountId?: number; groupId?: number; accountIds?: number[] } {
    if (scope === "all") return {};
    const account = singleAccount(scope);
    if (account !== null) return { accountId: account };
    const group = singleGroup(scope);
    return group !== null ? { groupId: group } : { accountIds: reachable };
}

/** "monatlich am 1." for a standing order, "einmalig am 05.12.2026" for a scheduled transfer. */
export const orderRhythm = (o: Order): string => (o.kind === "standing" ? recurrenceLabel(o) : `einmalig am ${dateText(o.executionDate)}`);

const fMonth = new Intl.DateTimeFormat("de-DE", { month: "short" });

/** Day and short month of a date, for the date chip: ["01", "Dez"]. */
export function chipDate(iso: string): [string, string] {
    const d = fromIsoDate(iso);
    return [String(d.getDate()).padStart(2, "0"), fMonth.format(d).replace(".", "")];
}

/** Farthest day whose distance is worth reading; beyond it the date says enough. */
const DUE_DAYS = 14;

/** How long until a day: "heute", "morgen", "in 5 Tagen"; null for a past one and for more than two weeks (as MBMCore). */
export function dueText(iso: string, today = todayIso()): string | null {
    const days = daysBetween(today, iso);
    if (days < 0 || days > DUE_DAYS) return null;
    return days === 0 ? "heute" : days === 1 ? "morgen" : `in ${days} Tagen`;
}

/** An order as the transfer dialog takes it to change or delete it. */
export const snapshotOfOrder = (o: Order): OrderSnapshot => ({
    bankOrderId: o.bankOrderId ?? "",
    payeeName: o.payeeName,
    payeeIban: o.payeeIban,
    payeeBic: o.payeeBic,
    amount: o.amount,
    remittance: o.remittance,
    executionDate: o.kind === "scheduled" ? o.executionDate : null,
    recurrence: o.kind === "standing" ? { firstDate: o.firstDate, unit: o.unit, every: o.every, executionDay: o.executionDay, lastDate: o.lastDate } : null,
});

/**
 * Whether the user may change or delete the order through MBM: an own login whose bank offers it
 * for the account, an order identification, the bank does not forbid it, and the order still runs.
 */
export function orderWrites(o: Order, a: OrderAccount | undefined): { change: boolean; remove: boolean } {
    if (!a || !o.bankOrderId || o.nextDate === null) return { change: false, remove: false };
    const standing = o.kind === "standing";
    return {
        change: o.canChange !== false && (standing ? a.changeStanding : a.changeScheduled),
        remove: o.canDelete !== false && (standing ? a.deleteStanding : a.deleteScheduled),
    };
}
