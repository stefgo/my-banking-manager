// Use cases of accounts and of the tree each user has of them.

import { formatIsoDay, formatSignedCents } from "@mbm/shared";
import { grantCreator } from "../services/access.js";
import * as accounts from "../services/accounts.js";
import * as views from "../services/accountviews.js";
import type { Change } from "../services/change.js";
import * as orders from "../services/orders.js";
import * as tx from "../services/transactions.js";

// The tree of accounts is each user's own: only their own clients hear of a change, and the log says nothing. A new place renumbers
// groups and accounts beside it, so both reload.

export function createGroup(c: Change, input: Parameters<typeof views.createGroup>[2]) {
    c.touchUser("groups", "accounts");
    return views.createGroup(c.db, c.viewer, input);
}

export function updateGroup(c: Change, id: number, input: Parameters<typeof views.updateGroup>[3]) {
    c.touchUser("groups");
    return views.updateGroup(c.db, c.viewer, id, input);
}

export function deleteGroup(c: Change, id: number): void {
    views.deleteGroup(c.db, c.viewer, id);
    c.touchUser("groups", "accounts");
}

export function moveTreeNode(c: Change, input: Parameters<typeof views.moveTreeNode>[2]): void {
    views.moveTreeNode(c.db, c.viewer, input);
    c.touchUser("groups", "accounts");
}

/** The account as the user who changed it sees it. */
const answer = (c: Change, id: number) => accounts.getAccount(c.db, c.viewer, id);

export function createOfflineAccount(c: Change, input: Parameters<typeof accounts.createOfflineAccount>[1] & { groupId: number | null }) {
    const id = accounts.createOfflineAccount(c.db, input);
    placeNew(c, id, input.groupId);
    grantCreator(c.db, c.actor.userId, id);
    c.log("account_created", views.accountTag(c.db, id), "Offline-Konto");
    c.touch("accounts");
    return answer(c, id);
}

/** Whoever adds an account sees it in the group they chose, others at the end. */
export function placeNew(c: Change, id: number, groupId: number | null): void {
    views.placeAccount(c.db, c.viewer, id, groupId);
    c.touchUser("groups");
}

export function updateAccount(c: Change, id: number, input: Parameters<typeof accounts.updateAccount>[2]) {
    accounts.updateAccount(c.db, id, input);
    c.touch("accounts", "transactions");
    return answer(c, id);
}

/** What only the user sees of an account: their own clients hear of it, nobody else. */
export function setAccountView(c: Change, userId: number, id: number, input: Parameters<typeof views.setAccountView>[3]) {
    views.setAccountView(c.db, userId, id, input);
    c.touchUser("accounts");
    // The search finds an account by the own name too, and the log names it so
    if (input.name !== undefined) c.touchUser("transactions", "activity");
    return answer(c, id);
}

export function deleteAccount(c: Change, id: number): void {
    const row = accounts.deleteAccount(c.db, id);
    c.log("account_deleted", { ident: row.ident, name: row.name });
    // A rule may have lost its account
    c.touch("accounts", "transactions", "categories", "rules");
}

/** The caller makes sure no transfer runs from the account. */
export function closeAccount(c: Change, id: number, date: string) {
    accounts.closeAccount(c.db, id, date);
    // The bank's orders would go on in the preview; a fetch after reopening brings them back
    orders.clearOrders(c.db, id);
    c.log("account_closed", views.accountTag(c.db, id), `zum ${formatIsoDay(date)}`);
    c.touch("accounts", "transactions", "orders", "connections");
    return answer(c, id);
}

export function reopenAccount(c: Change, id: number) {
    accounts.reopenAccount(c.db, id);
    c.log("account_reopened", views.accountTag(c.db, id));
    c.touch("accounts", "transactions", "orders", "connections");
    return answer(c, id);
}

/** Books the difference to a counted balance on an offline account. */
export function reconcile(c: Change, id: number, date: string, balance: number) {
    const result = tx.reconcile(c.db, id, date, balance, c.actor.userId);
    if (result.transactionId) {
        c.log("reconcile", views.accountTag(c.db, id), `Differenz ${formatSignedCents(result.difference)}`);
        c.touch("accounts", "transactions", "categories");
    }
    return result;
}
