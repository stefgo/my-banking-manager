// A payment the bank reported as rejected or cancelled (plans/paypal-abgelehnte-zahlungen.md). MBM
// keeps it as booked, as the bank sent it; the details tell so, and the user decides. PayPal reports
// payments refunded in full or in part this way (plans/paypal-belege.md, run of 2026-12-05): without
// the payment, its refund would stand as income, so the details advise to keep both.

import type { Declined } from "@mbm/shared";

/** The heading of the section in the details. */
export function declinedTitle(d: Declined): string {
    return d === "cancelled" ? "Als abgebrochen gemeldet." : "Als abgelehnt gemeldet.";
}

/** What the bank reported and what the user can do about it. */
export function declinedText(d: Declined, bank: string): string {
    const what = d === "cancelled" ? "als abgebrochen" : "als abgelehnt";
    return `${bank} hat diese Zahlung ${what} gemeldet. Geld kann trotzdem geflossen sein: Banken melden so auch Zahlungen, die ganz oder teilweise erstattet wurden. MBM führt sie deshalb als Ausgabe. Gibt es eine Erstattung dazu, lass beide stehen. Lösche die Zahlung nur, wenn es keine Erstattung gibt und sie kein Geld bewegt hat.`;
}
