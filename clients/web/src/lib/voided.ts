// The connector's hint that a credit may give back a payment the bank reported as rejected or
// cancelled (plans/paypal-e9.md). Only shown: the details offer the payments of the same amount
// before it, so the user sees whether a booked payment belongs to it.

import { addDaysIso, type Transaction, type VoidedHint } from "@mbm/shared";
import { dateText } from "./format";

/** Days before the credit the connector looks for the payment. */
export const VOIDED_DAYS = 45;

/** An amount as the search compares it, with its sign: "-16,50" (`betrag:` alone would search the text). */
const searchAmount = (cents: number): string => `${cents < 0 ? "-" : ""}${(Math.abs(cents) / 100).toFixed(2).replace(".", ",")}`;

/**
 * The search for payments of the same amount in the days before the credit. Without the name: a
 * CSV file and the bank's fetch spell the counterparty differently.
 */
export function voidedSearch(tx: Pick<Transaction, "amount" | "bookingDate">): string {
    return `betrag=${searchAmount(-tx.amount)} datum>=${addDaysIso(tx.bookingDate, -VOIDED_DAYS)} datum<=${tx.bookingDate}`;
}

/** What the bank reported, on its day where the connector kept it. */
export function voidedText(v: VoidedHint, bank: string): string {
    const what = v.status === "cancelled" ? "als abgebrochen" : v.status === "rejected" ? "als abgelehnt" : "als abgelehnt oder abgebrochen";
    const when = v.date ? `am ${dateText(v.date)}` : `bis ${VOIDED_DAYS} Tage vorher`;
    return `${bank} hat ${when} eine Zahlung an diese Gegenseite über denselben Betrag ${what} gemeldet. MBM hat sie nicht übernommen.`;
}
