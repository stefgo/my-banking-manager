// What the bank reported about a payment and its refund (plans/paypal-ausgleich-abgelehnt-erstattung.md).
// PayPal reports a payment as booked first and as rejected once it is refunded, in full or in part.
// MBM settles both in the balance; in figures they count with their categories.

import type { Declined } from "@mbm/shared";

/** The heading of the section in the details. */
export function declinedTitle(d: Declined): string {
    return d === "cancelled" ? "Als abgebrochen gemeldet." : "Als abgelehnt gemeldet.";
}

/** What the bank reported and what MBM did about it. */
export function declinedText(d: Declined, bank: string): string {
    const what = d === "cancelled" ? "als abgebrochen" : "als abgelehnt";
    return `${bank} meldet eine Zahlung so, wenn sie ganz oder teilweise erstattet wurde, und hat diese ${what} gemeldet. MBM gleicht sie und ihre Erstattung im Saldo aus. In Auswertungen zählen beide mit ihrer Kategorie.`;
}

/** The heading of the section for a refund. */
export const REFUND_TITLE = "Als Erstattung gemeldet.";

/** What MBM did about a refund. */
export function refundText(bank: string): string {
    return `${bank} hat diese Gutschrift als Erstattung einer Zahlung gemeldet. MBM gleicht sie im Saldo aus, ebenso die Zahlung, die ${bank} seither als abgelehnt meldet. In Auswertungen zählen beide mit ihrer Kategorie.`;
}
