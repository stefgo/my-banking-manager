// Use cases of groups and accounts.

import { formatIsoDay, formatSignedCents } from "@mbm/shared";
import { grantCreator } from "../services/access.js";
import * as accounts from "../services/accounts.js";
import type { Change } from "../services/change.js";
import * as orders from "../services/orders.js";
import * as tx from "../services/transactions.js";

export function createGroup(c: Change, input: Parameters<typeof accounts.createGroup>[1]) {
    c.touch("groups");
    return accounts.createGroup(c.db, input);
}

export function updateGroup(c: Change, id: number, input: Parameters<typeof accounts.updateGroup>[2]) {
    c.touch("groups");
    return accounts.updateGroup(c.db, id, input);
}

export function deleteGroup(c: Change, id: number): void {
    const { name } = accounts.requireGroup(c.db, id);
    accounts.deleteGroup(c.db, id);
    c.log("group_deleted", name);
    // What it held took its place in the rules
    c.touch("groups", "accounts", "rules");
}

export function moveTreeNode(c: Change, input: Parameters<typeof accounts.moveTreeNode>[1]): void {
    accounts.moveTreeNode(c.db, input);
    // Rules limited to a group may hit other bookings now
    c.touch("groups", "accounts", "rules");
}

export function createOfflineAccount(c: Change, input: Parameters<typeof accounts.createOfflineAccount>[1]) {
    if (input.groupId !== null) accounts.requireVisibleGroup(c.db, c.viewer, input.groupId);
    const account = accounts.createOfflineAccount(c.db, input);
    grantCreator(c.db, c.actor.userId, account.id);
    c.log("account_created", account.name, "Offline-Konto");
    c.touch("accounts");
    return account;
}

export function updateAccount(c: Change, id: number, input: Parameters<typeof accounts.updateAccount>[2]) {
    c.touch("accounts", "transactions");
    return accounts.updateAccount(c.db, id, input);
}

export function deleteAccount(c: Change, id: number): void {
    const row = accounts.deleteAccount(c.db, id);
    c.log("account_deleted", row.name);
    // A rule may have lost its account
    c.touch("accounts", "transactions", "categories", "rules");
}

/** The caller makes sure no transfer runs from the account. */
export function closeAccount(c: Change, id: number, date: string) {
    const closed = accounts.closeAccount(c.db, id, date);
    // The bank's orders would go on in the preview; a fetch after reopening brings them back
    orders.clearOrders(c.db, id);
    c.log("account_closed", closed.name, `zum ${formatIsoDay(date)}`);
    c.touch("accounts", "transactions", "orders", "connections");
    return closed;
}

export function reopenAccount(c: Change, id: number) {
    const opened = accounts.reopenAccount(c.db, id);
    c.log("account_reopened", opened.name);
    c.touch("accounts", "transactions", "orders", "connections");
    return opened;
}

/** Books the difference to a counted balance on an offline account. */
export function reconcile(c: Change, id: number, date: string, balance: number) {
    const result = tx.reconcile(c.db, id, date, balance, c.actor.userId);
    if (result.transactionId) {
        c.log("reconcile", accounts.getAccount(c.db, id).name, `Differenz ${formatSignedCents(result.difference)}`);
        c.touch("accounts", "transactions", "categories");
    }
    return result;
}
