// Use cases of bookings: by hand, read state, categories, texts, counter bookings and links.

import { formatSignedCents, type AccountScope } from "@mbm/shared";
import { can, noPermission, requireAccess, requireRecords, SYSTEM, type Viewer } from "../services/access.js";
import { accountTag } from "../services/accountviews.js";
import { getCategory } from "../services/categories.js";
import type { Change } from "../services/change.js";
import * as counterlink from "../services/counterlink.js";
import { releasePaid as releasePaidCounter } from "../services/rulepaid.js";
import * as counters from "../services/counters.js";
import * as tx from "../services/transactions.js";
import * as unread from "../services/unread.js";
import { bookingLabel, bookingLabelOf } from "./labels.js";

/** Sets the read state of this user; only their other devices need to hear of it. */
export function markRead(c: Change, viewer: Viewer, input: { scope?: AccountScope | undefined; ids?: number[] | undefined; unread: boolean }) {
    if (input.ids) requireRecords(c.db, viewer, "transaction", input.ids, "read");
    const changed = input.scope ? unread.markScopeRead(c.db, viewer, input.scope) : unread.setUnread(c.db, viewer.userId!, input.ids ?? [], input.unread);
    if (changed) c.touchOwn("unread");
    return { changed };
}

/**
 * Bookings `ids` changed (amount, day, links, texts): the matcher looks again at their accounts and at
 * those of everything linked to them. `before`: accounts linked before the change, which it may have ended.
 */
function bookingsChanged(c: Change, ids: readonly number[], before: readonly number[] = []): void {
    for (const accountId of new Set([...before, ...tx.accountsAround(c.db, ids)])) c.assessFunding(accountId);
}

export function createTransaction(c: Change, accountId: number, input: tx.ManualInput) {
    c.touch("accounts", "transactions", "categories");
    const created = tx.createManual(c.db, accountId, input, c.actor.userId);
    c.made([created.id]);
    bookingsChanged(c, [created.id]);
    c.log("transaction_created", ...bookingLabel(c.db, created), { bookings: [created.id] });
    return created;
}

/**
 * Booking `id` changes or goes together with the other side of its pair: that takes the level on the account of
 * the other side too, or a member could change bookings in an account that is kept from them.
 */
function requireOtherSides(c: Change, id: number): void {
    if (c.viewer.all) return;
    const t = tx.getTransaction(c.db, id, SYSTEM);
    const partners = [t.paidId, t.paidById].flatMap((other) => (other === null ? [] : [tx.getTransaction(c.db, other, SYSTEM).accountId]));
    if (t.counter) partners.push(t.counter.accountId);
    if (!partners.every((accountId) => can(c.viewer, accountId, "edit"))) throw noPermission("Die Gegenbuchung liegt in einem Konto, das du nicht bearbeiten darfst.");
}

/** Whether `input` gives the booking another amount or day; a counter booking MBM made follows both. */
function moves(c: Change, id: number, input: Partial<tx.ManualInput>): boolean {
    const t = tx.getTransaction(c.db, id, SYSTEM);
    return (input.amount !== undefined && input.amount !== t.amount) || (input.bookingDate !== undefined && input.bookingDate !== t.bookingDate);
}

export function updateTransaction(c: Change, id: number, input: Partial<tx.ManualInput>) {
    if (moves(c, id, input)) requireOtherSides(c, id);
    c.touch("accounts", "transactions", "categories");
    c.watch([id]);
    const before = tx.accountsAround(c.db, [id]);
    tx.updateTransaction(c.db, id, input);
    bookingsChanged(c, [id], before);
    // Read after the matcher: it may have booked or taken away a settlement of this booking
    const changed = tx.getTransaction(c.db, id, c.viewer);
    c.log("transaction_changed", ...bookingLabel(c.db, changed), { bookings: [id] });
    return changed;
}

export function deleteTransaction(c: Change, id: number): void {
    requireOtherSides(c, id);
    c.watch([id]);
    const t = tx.deleteTransaction(c.db, id);
    c.assessFunding(t.accountId);
    c.log("transaction_deleted", ...bookingLabel(c.db, t), { bookings: [id] });
    c.touch("unread");
}

export function purgeTransaction(c: Change, id: number): void {
    c.watch([id]);
    const t = tx.purgeTransaction(c.db, id);
    c.log("transaction_purged", ...bookingLabel(c.db, t), { bookings: [id] });
    c.touch("transactions", "imports");
}

export function restoreTransaction(c: Change, id: number) {
    c.watch([id]);
    const restored = tx.restoreTransaction(c.db, id);
    c.assessFunding(restored.accountId);
    c.log("transaction_restored", ...bookingLabel(c.db, restored), { bookings: [id] });
    return tx.getTransaction(c.db, id, c.viewer);
}

export function assignCategory(c: Change, ids: number[], categoryId: number | null) {
    requireRecords(c.db, c.viewer, "transaction", ids, "edit");
    c.watch(ids);
    const changed = tx.assignCategory(c.db, ids, categoryId);
    if (changed) c.log("category_assigned", categoryId === null ? "Ohne Kategorie" : getCategory(c.db, categoryId).name, `${changed} ${changed === 1 ? "Umsatz" : "Umsätze"}`, { bookings: ids });
    c.touch("transactions", "categories");
    return { changed };
}

type EditField = Parameters<typeof tx.setTransactionEdit>[2];

export function setTransactionEdit(c: Change, id: number, field: EditField, value: string | null) {
    c.touch("transactions");
    c.watch([id]);
    tx.setTransactionEdit(c.db, id, field, value);
    bookingsChanged(c, [id]);
    return logText(c, value === null ? "transaction_text_cleared" : "transaction_text_set", id, field);
}

export function clearTransactionEdit(c: Change, id: number, field: EditField) {
    c.touch("transactions");
    c.watch([id]);
    tx.clearTransactionEdit(c.db, id, field);
    bookingsChanged(c, [id]);
    return logText(c, "transaction_text_cleared", id, field);
}

const FIELD_NAMES: Record<EditField, string> = { counterparty: "Gegenseite", remittance: "Verwendungszweck" };

/** Logs a text of the user's own (the field; the texts before and after are among the changes) and answers with the booking. */
function logText(c: Change, action: "transaction_text_set" | "transaction_text_cleared", id: number, field: EditField) {
    const t = tx.getTransaction(c.db, id, c.viewer);
    const [account, details] = bookingLabel(c.db, t);
    c.log(action, account, `${details}, ${FIELD_NAMES[field]}`, { bookings: [id] });
    return t;
}

export function createCounterBooking(c: Change, id: number, accountId: number, categoryId: number | null) {
    requireAccess(c.viewer, accountId, "edit");
    c.watch([id]);
    const t = counters.createCounter(c.db, id, accountId, c.actor.userId, categoryId);
    c.made([t.id]);
    c.log("counter_booking", accountTag(c.db, accountId), formatSignedCents(t.amount), { bookings: [t.id, id] });
    c.touch("accounts", "transactions", "categories");
    bookingsChanged(c, [t.id]);
    return tx.getTransaction(c.db, t.id, c.viewer);
}

export function linkCounterBooking(c: Change, id: number, otherId: number) {
    // A pair changes both sides
    requireRecords(c.db, c.viewer, "transaction", [otherId], "edit");
    c.watch([id, otherId]);
    const linked = counters.linkCounter(c.db, id, otherId);
    c.log("counter_linked", ...bookingLabel(c.db, linked), { bookings: [id, otherId] });
    c.touch("transactions");
    bookingsChanged(c, [id, otherId]);
    return tx.getTransaction(c.db, id, c.viewer);
}

export function deleteCounterBooking(c: Change, id: number, mode: "keep" | "delete"): void {
    requireOtherSides(c, id);
    const t = tx.getTransaction(c.db, id, c.viewer);
    c.watch([id]);
    const deleted = counters.unlinkCounter(c.db, id, mode);
    c.assessFunding(t.accountId);
    c.log("counter_unlinked", ...bookingLabel(c.db, t), { bookings: [id] });
    if (deleted) c.log("transaction_deleted", ...bookingLabel(c.db, deleted), { bookings: [deleted.id] });
    c.touch("unread");
}

/** A counter booking no longer pays its payment. */
export function releasePaid(c: Change, id: number): void {
    requireOtherSides(c, id);
    c.watch([id]);
    c.assessFunding(releasePaidCounter(c.db, id));
    c.log("paid_released", ...bookingLabelOf(c.db, id), { bookings: [id] });
}

export function applyCounterLinks(c: Change, input: Parameters<typeof counterlink.commitCounterLinks>[2]) {
    const { linked, ids } = counterlink.commitCounterLinks(c.db, c.viewer, input, (pairs) => c.watch(pairs));
    bookingsChanged(c, ids);
    if (linked) {
        c.log("counter_links", null, `${linked} ${linked === 1 ? "Paar" : "Paare"}`, { bookings: ids });
        c.touch("transactions");
    }
    return { linked };
}
