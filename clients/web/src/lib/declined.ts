// A payment the bank reported as rejected or cancelled (plans/paypal-abgelehnte-zahlungen.md). MBM
// keeps it as booked, as the bank sent it; the details tell so, and the user decides.

import type { Declined } from "@mbm/shared";

/** The heading of the section in the details. */
export function declinedTitle(d: Declined): string {
    return d === "cancelled" ? "Als abgebrochen gemeldet." : "Als abgelehnt gemeldet.";
}

/** What the bank reported and what the user can do about it. */
export function declinedText(d: Declined, bank: string): string {
    const what = d === "cancelled" ? "als abgebrochen" : "als abgelehnt";
    return `${bank} hat diese Zahlung ${what} gemeldet. MBM führt sie trotzdem als Ausgabe, wie die Bank sie geschickt hat. Hat sie kein Geld bewegt, lösche sie.`;
}
