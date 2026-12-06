// What the bank reported about a payment and its refund. PayPal reports a payment as booked first
// and as rejected once it is refunded, in full or in part. These are facts; what MBM books about
// them the matcher decides (plans/herkunft-zuordner.md), the details show it under "Herkunft".

import type { Declined } from "@mbm/shared";

/** The heading of the section in the details. */
export function declinedTitle(d: Declined): string {
    return d === "cancelled" ? "Als abgebrochen gemeldet." : "Als abgelehnt gemeldet.";
}

/** What the bank reported; `decided`: the matcher has a decision about it. */
export function declinedText(d: Declined, bank: string, decided: boolean): string {
    const what = d === "cancelled" ? "als abgebrochen" : "als abgelehnt";
    return `${bank} meldet eine Zahlung so, wenn sie ganz oder teilweise erstattet wurde, und hat diese ${what} gemeldet. In Auswertungen zählt sie mit ihrer Kategorie.${decided ? FOLLOWS : ""}`;
}

/** The heading of the section for a refund. */
export const REFUND_TITLE = "Als Erstattung gemeldet.";

/** What the bank reported about a refund; `decided`: the matcher has a decision about it. */
export function refundText(bank: string, decided: boolean): string {
    return `${bank} hat diese Gutschrift als Erstattung einer Zahlung gemeldet. In Auswertungen zählt sie mit ihrer Kategorie.${decided ? FOLLOWS : ""}`;
}

const FOLLOWS = " Was MBM dazu bucht, steht unter „Herkunft“.";
