// Use cases of bookings: by hand, read state, categories, texts, counter bookings and links.

import { formatSignedCents, type AccountScope } from "@mbm/shared";
import { getAccount } from "../services/accounts.js";
import { getCategory } from "../services/categories.js";
import type { Change } from "../services/change.js";
import * as counterlink from "../services/counterlink.js";
import { releasePaid as releasePaidCounter } from "../services/rulepaid.js";
import * as counters from "../services/counters.js";
import * as tx from "../services/transactions.js";
import * as unread from "../services/unread.js";
import { bookingLabel, bookingLabelOf } from "./labels.js";

/** Sets the read state of this user; only their other devices need to hear of it. */
export function markRead(c: Change, userId: number, input: { scope?: AccountScope | undefined; ids?: number[] | undefined; unread: boolean }) {
    const changed = input.scope ? unread.markScopeRead(c.db, userId, input.scope) : unread.setUnread(c.db, userId, input.ids ?? [], input.unread);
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
    bookingsChanged(c, [created.id]);
    c.log("transaction_created", ...bookingLabel(c.db, created));
    return created;
}

export function updateTransaction(c: Change, id: number, input: Partial<tx.ManualInput>) {
    c.touch("accounts", "transactions", "categories");
    const before = tx.accountsAround(c.db, [id]);
    tx.updateTransaction(c.db, id, input);
    bookingsChanged(c, [id], before);
    // Read after the matcher: it may have booked or taken away a settlement of this booking
    const changed = tx.getTransaction(c.db, id);
    c.log("transaction_changed", ...bookingLabel(c.db, changed));
    return changed;
}

export function deleteTransaction(c: Change, id: number): void {
    const t = tx.deleteTransaction(c.db, id);
    c.assessFunding(t.accountId);
    c.log("transaction_deleted", ...bookingLabel(c.db, t));
    c.touch("unread");
}

export function purgeTransaction(c: Change, id: number): void {
    const t = tx.purgeTransaction(c.db, id);
    c.log("transaction_purged", ...bookingLabel(c.db, t));
    c.touch("transactions", "imports");
}

export function restoreTransaction(c: Change, id: number) {
    const restored = tx.restoreTransaction(c.db, id);
    c.assessFunding(restored.accountId);
    c.log("transaction_restored", ...bookingLabel(c.db, restored));
    return restored;
}

export function assignCategory(c: Change, ids: number[], categoryId: number | null) {
    const changed = tx.assignCategory(c.db, ids, categoryId);
    if (changed) c.log("category_assigned", categoryId === null ? "Ohne Kategorie" : getCategory(c.db, categoryId).name, `${changed} ${changed === 1 ? "Umsatz" : "Umsätze"}`);
    c.touch("transactions", "categories");
    return { changed };
}

type EditField = Parameters<typeof tx.setTransactionEdit>[2];

export function setTransactionEdit(c: Change, id: number, field: EditField, value: string | null) {
    c.touch("transactions");
    tx.setTransactionEdit(c.db, id, field, value);
    bookingsChanged(c, [id]);
    return logText(c, value === null ? "transaction_text_cleared" : "transaction_text_set", id, field);
}

export function clearTransactionEdit(c: Change, id: number, field: EditField) {
    c.touch("transactions");
    tx.clearTransactionEdit(c.db, id, field);
    bookingsChanged(c, [id]);
    return logText(c, "transaction_text_cleared", id, field);
}

const FIELD_NAMES: Record<EditField, string> = { counterparty: "Gegenseite", remittance: "Verwendungszweck" };

/** Logs a text of the user's own (which field, not the text) and answers with the booking. */
function logText(c: Change, action: "transaction_text_set" | "transaction_text_cleared", id: number, field: EditField) {
    const t = tx.getTransaction(c.db, id);
    const [account, details] = bookingLabel(c.db, t);
    c.log(action, account, `${details}, ${FIELD_NAMES[field]}`);
    return t;
}

export function createCounterBooking(c: Change, id: number, accountId: number, categoryId: number | null) {
    const t = counters.createCounter(c.db, id, accountId, c.actor.userId, categoryId);
    c.log("counter_booking", getAccount(c.db, accountId).name, formatSignedCents(t.amount));
    c.touch("accounts", "transactions", "categories");
    bookingsChanged(c, [t.id]);
    return tx.getTransaction(c.db, t.id);
}

export function linkCounterBooking(c: Change, id: number, otherId: number) {
    const linked = counters.linkCounter(c.db, id, otherId);
    c.log("counter_linked", ...bookingLabel(c.db, linked));
    c.touch("transactions");
    bookingsChanged(c, [id, otherId]);
    return tx.getTransaction(c.db, id);
}

export function deleteCounterBooking(c: Change, id: number, mode: "keep" | "delete"): void {
    const t = tx.getTransaction(c.db, id);
    const deleted = counters.unlinkCounter(c.db, id, mode);
    c.assessFunding(t.accountId);
    c.log("counter_unlinked", ...bookingLabel(c.db, t));
    if (deleted) c.log("transaction_deleted", ...bookingLabel(c.db, deleted));
    c.touch("unread");
}

/** A counter booking no longer pays its payment. */
export function releasePaid(c: Change, id: number): void {
    c.assessFunding(releasePaidCounter(c.db, id));
    c.log("paid_released", ...bookingLabelOf(c.db, id));
}

export function applyCounterLinks(c: Change, input: Parameters<typeof counterlink.commitCounterLinks>[1]) {
    const { linked, ids } = counterlink.commitCounterLinks(c.db, input);
    bookingsChanged(c, ids);
    if (linked) {
        c.log("counter_links", null, `${linked} ${linked === 1 ? "Paar" : "Paare"}`);
        c.touch("transactions");
    }
    return { linked };
}
