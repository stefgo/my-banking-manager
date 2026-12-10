// Pieces of SQL that pick bookings, by the alias the query gives the booking. They hold no data
// access of their own, so every service can use them without depending on another.

import { noCounter, returnedBy } from "./linkstore.js";

/** Bookings left out of lists and figures: those the user deleted. Without alias: the bare column. */
export const live = (alias?: string): string => `${alias ? `${alias}.` : ""}deleted_at IS NULL`;

/** The source's day of booking `alias`: the one its record came with, also once the user changed it. */
export const recordDay = (alias: string): string => `${alias}.record_date`;

/**
 * Bookings that count in figures: neither a linked return nor the booking it gave back. A pair
 * whose other half was deleted counts again.
 */
export const notReturned = (alias: string): string =>
    `NOT EXISTS (SELECT 1 FROM transaction_links nr JOIN transactions ro ON ro.id = nr.to_id WHERE nr.kind = 'return' AND nr.from_id = ${alias}.id AND ro.deleted_at IS NULL)
    AND ${returnedBy(alias)} IS NULL`;

/**
 * Bookings that "Mit Umsatz verknüpfen" offers as the other side, and the extended search of a link
 * run takes: booked, live, without a counter booking, not 0 and not part of a linked return.
 */
export const linkCandidate = (alias: string): string =>
    `${alias}.status = 'booked' AND ${live(alias)} AND ${noCounter(alias)} AND ${alias}.amount <> 0 AND ${notReturned(alias)}`;
