// Use cases of bank accesses: what is written after (or without) a call to the connector. The call
// itself runs before, in the route: a change is one synchronous transaction.

import type { BankConnectionKind, ConnectorAccount } from "@mbm/shared";
import { AppError } from "../errors.js";
import { can, grantCreator, noPermission } from "../services/access.js";
import { accountTag } from "../services/accountviews.js";
import { placeNew } from "./accounts.js";
import * as bank from "../services/bankaccess.js";
import type { Change } from "../services/change.js";

export function createConnection(c: Change, input: Parameters<typeof bank.createConnection>[1], dir: Parameters<typeof bank.createConnection>[2], userId: number): number {
    const { id, created } = bank.createConnection(c.db, input, dir, userId);
    if (created) c.log("bank_connection_created", input.additional && input.name ? input.name : input.bankName);
    c.touch("connections", "activity");
    return id;
}

export function createPsd2Connection(c: Change, input: Parameters<typeof bank.createPsd2Connection>[1]): number {
    const { id, created } = bank.createPsd2Connection(c.db, input);
    if (created) c.log("bank_connection_created", input.aspsp, "PSD2 über Enable Banking");
    c.touch("connections", "activity");
    return id;
}

export function createWebConnection(c: Change, input: Parameters<typeof bank.createWebConnection>[1]): number {
    const { id, created, bankName } = bank.createWebConnection(c.db, input);
    if (created) c.log("bank_connection_created", bankName, "Online-Banking, nur Umsätze");
    c.touch("connections", "activity");
    return id;
}

export function renameConnection(c: Change, id: number, name: string): void {
    const { name: before } = bank.requireConnection(c.db, id);
    if (before === name) return;
    bank.renameConnection(c.db, id, name);
    c.log("bank_connection_renamed", name, `vorher „${before}“`);
    c.touch("connections", "accounts", "activity");
}

/** The caller makes sure no fetch or transfer runs and ended the own PSD2 session. */
export function deleteConnection(c: Change, id: number, accounts: "keep" | "delete"): void {
    const { name } = bank.requireConnection(c.db, id);
    bank.deleteConnection(c.db, id, accounts);
    c.log("bank_connection_deleted", name, accounts === "keep" ? "Konten als Offline-Konten behalten" : "Konten gelöscht");
    c.touch("connections", "accounts", "transactions", "rules");
}

/** A call to the connector failed; a wrong PIN (or key, or password), an ended approval or a refusal mark the login. */
export function loginFailed(c: Change, loginId: number, e: { code: string; message: string }, kind: BankConnectionKind): void {
    if (bank.markLoginAfterError(c.db, loginId, e, kind)) c.touch("connections");
}

/** The own login was set; the call that checked it is done. */
export function loginSet(c: Change, connectionName: string): void {
    c.log("bank_login_set", connectionName);
    c.touch("connections");
}

export function changePin(c: Change, row: bank.LoginRow, userKey: Buffer, pin: string, savePin: boolean): void {
    const creds = bank.readCredentials(row, userKey);
    bank.writeCredentials(c.db, row, userKey, { ...creds, pin: savePin ? pin : null });
    c.db.prepare("UPDATE bank_logins SET save_pin = ? WHERE id = ?").run(savePin ? 1 : 0, row.id);
    if (row.status === "pin_wrong") bank.setLoginStatus(c.db, row.id, row.tan_method ? "ready" : "setup");
    c.touch("connections");
}

/** The caller ended the own PSD2 session before. */
export function deleteLogin(c: Change, row: bank.LoginRow, connectionName: string): void {
    c.db.prepare("DELETE FROM bank_logins WHERE id = ?").run(row.id);
    c.log("bank_login_deleted", connectionName);
    c.touch("connections");
}

/** Whether "Alle abrufen" (a fetch without a target) takes the own login along. */
export function setLoginFetchAll(c: Change, loginId: number, connectionName: string, inFetchAll: boolean): void {
    c.db.prepare("UPDATE bank_logins SET in_fetch_all = ? WHERE id = ?").run(inFetchAll ? 1 : 0, loginId);
    c.log("bank_login_fetch_all", connectionName, inFetchAll ? "Bei „Alle abrufen“ mitnehmen" : "Bei „Alle abrufen“ auslassen");
    c.touch("connections", "activity");
}

export function chooseTanMethod(c: Change, loginId: number, method: { id: string; name: string; medium: string | null }): void {
    c.db.prepare("UPDATE bank_logins SET tan_method = ?, tan_method_name = ?, tan_medium = ? WHERE id = ?").run(method.id, method.name, method.medium, loginId);
    c.touch("connections");
}

/** Takes over and ignores accounts of the list the bank reported last. */
export function importAccounts(
    c: Change,
    conn: { id: number; name: string },
    loginId: number,
    offered: ConnectorAccount[],
    choices: (Parameters<typeof bank.takeOverAccount>[4] & { externalId: string; groupId: number | null })[],
    ignore: string[],
): { created: number[]; linked: number[] } {
    const created: number[] = [];
    const linked: number[] = [];
    for (const choice of choices) {
        const acc = offered.find((a) => a.externalId === choice.externalId);
        if (!acc) throw new AppError("not_found", "not_found", "Dieses Konto hat die Bank nicht gemeldet.");
        const known = bank.accountIdOf(c.db, conn.id, acc.externalId);
        // That the own login reaches it is no release: an administrator decides
        if (known !== null && !can(c.viewer, known, "read")) throw noPermission(`„${acc.name}“ ist schon in MBM. Bitte einen Verwalter um Zugriff.`);
        const r = bank.takeOverAccount(c.db, conn.id, loginId, acc, choice);
        if (r.created) {
            placeNew(c, r.accountId, choice.groupId);
            grantCreator(c.db, c.actor.userId, r.accountId);
        }
        (r.created ? created : linked).push(r.accountId);
    }
    for (const externalId of ignore) {
        if (!offered.some((a) => a.externalId === externalId)) throw new AppError("not_found", "not_found", "Dieses Konto hat die Bank nicht gemeldet.");
        // An account in MBM is detached on its own, with the choice what happens to it
        if (bank.accountIdOf(c.db, conn.id, externalId) === null) bank.ignoreAccount(c.db, conn.id, externalId);
    }
    bank.setLoginStatus(c.db, loginId, "ready");
    if (created.length) c.log("accounts_taken_over", conn.name, `${created.length} Konto/Konten`);
    c.touch("accounts", "connections", "activity");
    return { created, linked };
}

/** The caller makes sure no fetch or transfer runs. */
export function detachAccount(c: Change, accountId: number, mode: "keep" | "delete"): void {
    const account = accountTag(c.db, accountId);
    const { connectionName } = bank.detachAccount(c.db, accountId, mode);
    c.log(
        mode === "keep" ? "account_detached" : "account_deleted",
        account,
        mode === "keep" ? `von ${connectionName} gelöst, als Offline-Konto behalten` : `von ${connectionName} gelöst und gelöscht`,
    );
    c.touch("accounts", "connections", "transactions", "categories", "rules");
}

/** A PSD2 approval came back from the bank and was confirmed by the connector. */
export function consentGiven(c: Change, loginId: number, userKey: Buffer, connectionName: string, out: Parameters<typeof bank.setConsent>[3]): void {
    bank.setConsent(c.db, loginId, userKey, out);
    const until = out.accounts.map((a) => a.consentUntil).find(Boolean) ?? out.validUntil;
    c.log("bank_consent_given", connectionName, `gültig bis ${until.slice(0, 10)}`);
    c.touch("connections", "accounts");
}
