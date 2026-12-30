// Bank accesses: connections (shared), logins (per user, sealed with the user key), and taking
// over accounts. The bank directory is in bankdirectory.ts.

import { isEuro, type BankConnection, type BankConnectionKind, type BankLogin, type ConnectorAccount, type ConnectorAccountCapabilities, type ConnectorAccountRef, type ConnectorLogin, type ConnectorOutcome, type FintsBank, type Psd2Bank, type Psd2Credentials, type Psd2Login, type WebLogin, type WebSite } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { AppError, notFound } from "../errors.js";
import { accountFilter, can, type Viewer } from "./access.js";
import { deleteAccount, isOpen, requireAccount } from "./accounts.js";
import { accountViews } from "./accountviews.js";
import { openForUser, sealForUser } from "./userkey.js";
import { clearOrders } from "./orders.js";
import { forgetTransactionsFetched } from "./syncstate.js";
import { releaseRuleRefs } from "./rulestore.js";
import { acceptCountersIfPaypal } from "./paypal.js";
import { cleanIban } from "./returns.js";

// ---------- Connections and logins ----------

/** What every bank access has, whatever its connector. */
interface ConnectionCommon {
    id: number;
    name: string;
    bankName: string;
    icon: string;
    color: string;
}

/** A bank access with what its connector's table holds (migrations 0039, 0052): a FinTS or a PSD2 bank, or an online banking. */
export type Connection = ConnectionCommon & ({ kind: "fints"; fints: FintsBank } | { kind: "psd2"; psd2: Psd2Bank } | { kind: "web"; web: { site: WebSite } });

/** A row of CONNECTION_SELECT: the columns of the other connector's table are NULL. */
interface ConnectionRow {
    id: number;
    name: string;
    connector: BankConnectionKind;
    bank_name: string;
    icon: string;
    color: string;
    blz: string | null;
    bic: string | null;
    fints_url: string | null;
    aspsp: string | null;
    country: string | null;
    site: WebSite | null;
}

export interface LoginRow {
    id: number;
    connection_id: number;
    user_id: number;
    login_hint: string;
    sealed_credentials: string | null;
    sealed_connector_state: string | null;
    save_pin: number;
    tan_method: string | null;
    tan_method_name: string | null;
    tan_medium: string | null;
    status: BankLogin["status"];
    last_sync_at: string | null;
    last_error: string | null;
    /** 0: "Alle abrufen" leaves the login out. */
    in_fetch_all: number;
    /** PSD2: when the latest approval ends (bank_consents); null for FinTS and without an approval. */
    consent_until: string | null;
}

const CONNECTION_SELECT = `SELECT c.id, c.name, c.connector, c.bank_name, c.icon, c.color, f.blz, f.bic, f.fints_url, p.aspsp, p.country, w.site
    FROM bank_connections c LEFT JOIN fints_connections f ON f.connection_id = c.id LEFT JOIN psd2_connections p ON p.connection_id = c.id
    LEFT JOIN web_connections w ON w.connection_id = c.id`;

/** The columns of a LoginRow for a query over bank_logins as `l`. */
export const LOGIN_COLUMNS = "l.*, (SELECT MAX(bc.valid_until) FROM bank_consents bc WHERE bc.login_id = l.id) AS consent_until";

export interface Credentials {
    loginName: string;
    customerId?: string;
    /** Null when the PIN is not stored. */
    pin: string | null;
}

const nowIso = () => new Date().toISOString();
const credAad = (loginId: number) => `bank_logins:${loginId}:credentials`;
const stateAad = (loginId: number) => `bank_logins:${loginId}:state`;

export const loginHint = (name: string): string => (name.length > 4 ? `••••${name.slice(-4)}` : "••••");

function toLogin(db: Db, kind: BankConnectionKind, r: LoginRow): BankLogin {
    const common = { id: r.id, loginHint: r.login_hint, status: r.status, lastSyncAt: r.last_sync_at, lastError: r.last_error, inFetchAll: r.in_fetch_all === 1 };
    if (kind === "fints") {
        return {
            ...common,
            kind,
            fints: { tanMethod: r.tan_method ? { id: r.tan_method, name: r.tan_method_name ?? r.tan_method } : null, tanMedium: r.tan_medium, savePin: r.save_pin === 1 },
        };
    }
    if (kind === "web") return { ...common, kind };
    return {
        ...common,
        kind,
        psd2: {
            consentUntil: r.consent_until,
            // The approval of a closed account needs no renewing
            accountConsents: db
                .prepare(
                    `SELECT bla.account_id AS accountId, bc.valid_until AS until FROM bank_login_accounts bla JOIN accounts a ON a.id = bla.account_id
                     JOIN bank_consents bc ON bc.id = bla.consent_id
                     WHERE bla.login_id = ? AND a.closed_on IS NULL ORDER BY bla.account_id`,
                )
                .all(r.id) as { accountId: number; until: string }[],
        },
    };
}

function toConnection(r: ConnectionRow): Connection {
    const common = { id: r.id, name: r.name, bankName: r.bank_name, icon: r.icon, color: r.color };
    if (r.connector === "psd2") return { ...common, kind: "psd2", psd2: { aspsp: r.aspsp!, country: r.country! } };
    if (r.connector === "web") return { ...common, kind: "web", web: { site: r.site! } };
    return { ...common, kind: "fints", fints: { blz: r.blz!, fintsUrl: r.fints_url!, bic: r.bic } };
}

export function requireConnection(db: Db, id: number): Connection {
    const row = db.prepare(`${CONNECTION_SELECT} WHERE c.id = ?`).get(id) as ConnectionRow | undefined;
    if (!row) throw notFound("Bankzugang");
    return toConnection(row);
}

export function getConnection(db: Db, id: number, viewer: Viewer): BankConnection {
    const { userId } = viewer;
    const c = requireConnection(db, id);
    const logins = db.prepare(`SELECT ${LOGIN_COLUMNS}, u.name AS user_name FROM bank_logins l JOIN users u ON u.id = l.user_id WHERE l.connection_id = ? ORDER BY u.name`).all(id) as (LoginRow & {
        user_name: string;
    })[];
    const mine = logins.find((l) => l.user_id === userId);
    const accountCount = (db.prepare(`SELECT count(*) AS n FROM accounts WHERE connection_id = ? AND ${accountFilter(viewer, "id")}`).get(id) as { n: number }).n;
    const common = {
        id: c.id,
        name: c.name,
        bankName: c.bankName,
        icon: c.icon,
        color: c.color,
        otherLogins: !viewer.all ? [] : logins.filter((l) => l.user_id !== userId).map((l) => ({ userName: l.user_name, status: l.status })),
        accountCount,
    };
    if (c.kind === "psd2") return { ...common, kind: "psd2", psd2: c.psd2, myLogin: mine ? (toLogin(db, "psd2", mine) as Extract<BankLogin, { kind: "psd2" }>) : null };
    if (c.kind === "web") return { ...common, kind: "web", web: c.web, myLogin: mine ? (toLogin(db, "web", mine) as Extract<BankLogin, { kind: "web" }>) : null };
    return { ...common, kind: "fints", fints: c.fints, myLogin: mine ? (toLogin(db, "fints", mine) as Extract<BankLogin, { kind: "fints" }>) : null };
}

/**
 * The bank accesses the viewer sees: a member those with an own login or one of their accounts, and those nobody
 * uses yet (just added, the login comes next).
 */
export function listConnections(db: Db, viewer: Viewer): BankConnection[] {
    const seen = viewer.all
        ? "1"
        : `(EXISTS (SELECT 1 FROM bank_logins l WHERE l.connection_id = c.id AND l.user_id = ${Number(viewer.userId)})
            OR EXISTS (SELECT 1 FROM accounts a WHERE a.connection_id = c.id AND ${accountFilter(viewer, "a.id")})
            OR NOT (EXISTS (SELECT 1 FROM bank_logins l WHERE l.connection_id = c.id) OR EXISTS (SELECT 1 FROM accounts a WHERE a.connection_id = c.id)))`;
    return (db.prepare(`SELECT c.id FROM bank_connections c WHERE ${seen} ORDER BY c.name, c.id`).all() as { id: number }[]).map((r) => getConnection(db, r.id, viewer));
}

/**
 * Creates the connection, or returns the existing one for the same bank code and address (of several
 * the one with the user's login, else the oldest); `additional` always creates one, for a further
 * login at the same bank. The only way to a FinTS access.
 */
export function createConnection(
    db: Db,
    input: { blz: string; fintsUrl: string; bankName: string; name?: string; icon?: string; color?: string; additional?: boolean },
    dir: { name: string; bic: string } | null,
    userId: number | null = null,
): { id: number; created: boolean } {
    const existing = db
        .prepare(
            `SELECT f.connection_id AS id FROM fints_connections f LEFT JOIN bank_logins l ON l.connection_id = f.connection_id AND l.user_id = ?
             WHERE f.blz = ? AND f.fints_url = ? ORDER BY l.id IS NULL, f.connection_id LIMIT 1`,
        )
        .get(userId, input.blz, input.fintsUrl) as { id: number } | undefined;
    if (existing && !input.additional) return { id: existing.id, created: false };
    const id = db.transaction(() => {
        const id = insertConnection(db, "fints", input.name ?? dir?.name ?? input.bankName, input.bankName, input.icon ?? "landmark", input.color ?? "red");
        db.prepare("INSERT INTO fints_connections (connection_id, blz, fints_url, bic) VALUES (?, ?, ?, ?)").run(id, input.blz, input.fintsUrl, dir?.bic || null);
        return id;
    })();
    return { id, created: true };
}

export function renameConnection(db: Db, id: number, name: string): void {
    db.prepare("UPDATE bank_connections SET name = ? WHERE id = ?").run(name, id);
}

/** The part of an access every connector has; its connector's row follows in the same transaction. */
function insertConnection(db: Db, connector: BankConnectionKind, name: string, bankName: string, icon: string, color: string): number {
    return Number(
        db.prepare("INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(name, connector, bankName, icon, color, nowIso()).lastInsertRowid,
    );
}

// ---------- PSD2 through Enable Banking ----------

/** The connector service that talks to PSD2 banks; FinTS banks have the service "fints". */
export const PSD2_CONNECTOR = "enablebanking";
/** The connector service that reads an online banking (web access). */
export const WEB_CONNECTORS: Record<WebSite, string> = { vwbank: "vwbank" };
/** The connector service that talks to the bank of an access. */
export const connectorOf = (c: Connection): string => (c.kind === "psd2" ? PSD2_CONNECTOR : c.kind === "web" ? WEB_CONNECTORS[c.web.site] : "fints");
export const isPsd2 = (c: Connection): c is Extract<Connection, { kind: "psd2" }> => c.kind === "psd2";
export const isWeb = (c: Connection): c is Extract<Connection, { kind: "web" }> => c.kind === "web";

/** How an access reaches its bank, for messages that refuse a step of another kind. */
const KIND_TEXT: Record<BankConnectionKind, string> = { fints: "FinTS", psd2: "PSD2 (Enable Banking)", web: "das Online-Banking der Bank (nur Umsätze)" };

/** The bank of a PSD2 access as the connector needs it; refuses another access. */
export function psd2Bank(c: Connection): Psd2Bank {
    if (c.kind !== "psd2") throw new AppError("conflict", "not_psd2", `Dieser Bankzugang läuft über ${KIND_TEXT[c.kind]}, nicht über PSD2.`);
    return c.psd2;
}

/** The bank of a FinTS access as the connector needs it; refuses another access. */
export function fintsBank(c: Connection): { blz: string; url: string } {
    if (c.kind !== "fints") throw new AppError("conflict", "not_fints", `Dieser Bankzugang läuft über ${KIND_TEXT[c.kind]}, nicht über FinTS.`);
    return { blz: c.fints.blz, url: c.fints.fintsUrl };
}

/** The online banking of a web access; refuses another access. */
export function webSite(c: Connection): WebSite {
    if (c.kind !== "web") throw new AppError("conflict", "not_web", `Dieser Bankzugang läuft über ${KIND_TEXT[c.kind]}, nicht über das Online-Banking.`);
    return c.web.site;
}

/** Creates the PSD2 access, or returns the existing one for the same bank. The only way to a PSD2 access. */
export function createPsd2Connection(db: Db, input: Psd2Bank & { name?: string; icon?: string; color?: string }): { id: number; created: boolean } {
    const existing = db.prepare("SELECT connection_id AS id FROM psd2_connections WHERE aspsp = ? AND country = ?").get(input.aspsp, input.country) as { id: number } | undefined;
    if (existing) return { id: existing.id, created: false };
    const id = db.transaction(() => {
        const id = insertConnection(db, "psd2", input.name ?? input.aspsp, input.aspsp, input.icon ?? (/paypal/i.test(input.aspsp) ? "wallet" : "landmark"), input.color ?? "blue");
        db.prepare("INSERT INTO psd2_connections (connection_id, aspsp, country) VALUES (?, ?, ?)").run(id, input.aspsp, input.country);
        return id;
    })();
    return { id, created: true };
}

const psd2Hint = (applicationId: string): string => `App ••••${applicationId.slice(-4)}`;

/**
 * Sets (or replaces) the user's Enable Banking application for this access. A new application
 * needs a new approval: the state and every approval of the old one go.
 */
export function setPsd2Login(db: Db, connectionId: number, userId: number, userKey: Buffer, creds: Psd2Credentials): LoginRow {
    const conn = requireConnection(db, connectionId);
    psd2Bank(conn);
    let row = findLogin(db, connectionId, userId);
    if (!row) {
        db.prepare("INSERT INTO bank_logins (connection_id, user_id, login_hint, created_at) VALUES (?, ?, ?, ?)").run(connectionId, userId, psd2Hint(creds.applicationId), nowIso());
        row = findLogin(db, connectionId, userId)!;
    }
    const sealed = sealForUser(userKey, JSON.stringify({ applicationId: creds.applicationId, privateKey: creds.privateKey }), credAad(row.id));
    const loginId = row.id;
    db.transaction(() => {
        db.prepare(
            "UPDATE bank_logins SET login_hint = ?, sealed_credentials = ?, sealed_connector_state = NULL, save_pin = 1, tan_method = NULL, tan_method_name = NULL, tan_medium = NULL, status = 'setup', last_error = NULL WHERE id = ?",
        ).run(psd2Hint(creds.applicationId), sealed, loginId);
        db.prepare("DELETE FROM bank_consents WHERE login_id = ?").run(loginId);
    })();
    return loginById(db, row.id);
}

export function readPsd2Credentials(row: LoginRow, userKey: Buffer): Psd2Credentials {
    const lost = () => new AppError("conflict", "credentials_lost", "Bitte Application-ID und Schlüssel für diesen Bankzugang neu eingeben.");
    if (!row.sealed_credentials) throw lost();
    try {
        const c = JSON.parse(openForUser(userKey, row.sealed_credentials, credAad(row.id))) as Partial<Psd2Credentials>;
        if (typeof c.applicationId !== "string" || typeof c.privateKey !== "string") throw new Error("not a PSD2 login");
        return { applicationId: c.applicationId, privateKey: c.privateKey };
    } catch {
        throw lost();
    }
}

/** What the connector needs for one PSD2 call: the application and the state of the approval. */
export function psd2Login(row: LoginRow, userKey: Buffer): Psd2Login {
    const state = readState(row, userKey);
    return { ...readPsd2Credentials(row, userKey), ...(state === undefined ? {} : { state }) };
}

// ---------- Web access: a bank's online banking, read only ----------

/** The bank behind an online banking, as an access shows it. */
const WEB_SITES: Record<WebSite, { bankName: string; name: string; icon: string; color: string }> = {
    vwbank: { bankName: "Volkswagen Bank", name: "VW Bank", icon: "landmark", color: "blue" },
};

/** Creates the web access, or returns the existing one for the same online banking. The only way to a web access. */
export function createWebConnection(db: Db, input: { site: WebSite; name?: string; icon?: string; color?: string }): { id: number; created: boolean; bankName: string } {
    const site = WEB_SITES[input.site];
    const existing = db.prepare("SELECT connection_id AS id FROM web_connections WHERE site = ?").get(input.site) as { id: number } | undefined;
    if (existing) return { id: existing.id, created: false, bankName: site.bankName };
    const id = db.transaction(() => {
        const id = insertConnection(db, "web", input.name ?? site.name, site.bankName, input.icon ?? site.icon, input.color ?? site.color);
        db.prepare("INSERT INTO web_connections (connection_id, site) VALUES (?, ?)").run(id, input.site);
        return id;
    })();
    return { id, created: true, bankName: site.bankName };
}

/**
 * Sets (or replaces) the user's user name and password of the online banking, sealed. They are
 * checked at the next fetch: each sign-in needs the approval in the bank's app. Ready if the login
 * already reaches accounts.
 */
export function setWebLogin(db: Db, connectionId: number, userId: number, userKey: Buffer, creds: { userName: string; password: string }): LoginRow {
    webSite(requireConnection(db, connectionId));
    let row = findLogin(db, connectionId, userId);
    if (!row) {
        db.prepare("INSERT INTO bank_logins (connection_id, user_id, login_hint, created_at) VALUES (?, ?, ?, ?)").run(connectionId, userId, loginHint(creds.userName), nowIso());
        row = findLogin(db, connectionId, userId)!;
    }
    const linked = db.prepare("SELECT 1 FROM bank_login_accounts WHERE login_id = ? LIMIT 1").get(row.id) !== undefined;
    db.prepare(
        "UPDATE bank_logins SET login_hint = ?, sealed_credentials = ?, sealed_connector_state = NULL, save_pin = 1, tan_method = NULL, tan_method_name = NULL, tan_medium = NULL, status = ?, last_error = NULL WHERE id = ?",
    ).run(loginHint(creds.userName), sealForUser(userKey, JSON.stringify({ userName: creds.userName, password: creds.password }), credAad(row.id)), linked ? "ready" : "setup", row.id);
    return loginById(db, row.id);
}

/** What the web connector needs for one call: user name, password and the key of the open session. */
export function webLogin(row: LoginRow, userKey: Buffer): WebLogin {
    requireNotRefused(row, "web");
    const lost = () => new AppError("conflict", "credentials_lost", "Bitte Benutzername und Passwort für diesen Bankzugang neu eingeben.");
    if (!row.sealed_credentials) throw lost();
    let creds: Partial<{ userName: string; password: string }>;
    try {
        creds = JSON.parse(openForUser(userKey, row.sealed_credentials, credAad(row.id))) as typeof creds;
    } catch {
        throw lost();
    }
    if (typeof creds.userName !== "string" || typeof creds.password !== "string") throw lost();
    const state = readState(row, userKey);
    return { userName: creds.userName, password: creds.password, ...(state === undefined ? {} : { state }) };
}

/** Forgets the connector state of a login (a web access: its session ended). */
export function clearConnectorState(db: Db, loginId: number): void {
    db.prepare("UPDATE bank_logins SET sealed_connector_state = NULL WHERE id = ?").run(loginId);
}

/**
 * Stores a new approval: the state of all approvals, when the last one ends (`validUntil`), and the
 * approval of each account of the new one the login already reaches; ready if the login already
 * reaches accounts. Approvals no account names any more go, apart from the latest end.
 */
export function setConsent(db: Db, loginId: number, userKey: Buffer, out: { state: string; validUntil: string; accounts: ConnectorAccount[] }): void {
    const row = loginById(db, loginId);
    db.transaction(() => {
        for (const acc of out.accounts) {
            const accountId = accountIdOf(db, row.connection_id, acc.externalId);
            if (accountId === null || !acc.consentUntil) continue;
            db.prepare("UPDATE bank_login_accounts SET consent_id = ?, missing_since = NULL WHERE login_id = ? AND account_id = ?").run(consentId(db, loginId, acc.consentUntil), loginId, accountId);
        }
        const latest = consentId(db, loginId, out.validUntil);
        db.prepare(
            "DELETE FROM bank_consents WHERE login_id = ? AND id <> ? AND id NOT IN (SELECT consent_id FROM bank_login_accounts WHERE login_id = ? AND consent_id IS NOT NULL)",
        ).run(loginId, latest, loginId);
        const linked = db.prepare("SELECT 1 FROM bank_login_accounts WHERE login_id = ? LIMIT 1").get(loginId) !== undefined;
        db.prepare("UPDATE bank_logins SET sealed_connector_state = ?, status = ?, last_error = NULL WHERE id = ?").run(sealForUser(userKey, out.state, stateAad(loginId)), linked ? "ready" : "setup", loginId);
    })();
}

/** The approval of a login that ends at `until`, made if there is none yet. Null without an end (FinTS). */
function consentId(db: Db, loginId: number, until: string | undefined): number | null {
    if (!until) return null;
    db.prepare("INSERT INTO bank_consents (login_id, valid_until, created_at) VALUES (?, ?, ?) ON CONFLICT (login_id, valid_until) DO NOTHING").run(loginId, until, nowIso());
    return (db.prepare("SELECT id FROM bank_consents WHERE login_id = ? AND valid_until = ?").get(loginId, until) as { id: number }).id;
}

/** Accounts of the list the login does not reach yet and that are neither hidden, closed, held by another access, kept from the viewer nor beyond MBM. */
export function newAccountCount(db: Db, viewer: Viewer, loginId: number, accounts: ConnectorAccount[]): number {
    const row = loginById(db, loginId);
    return accounts.filter((a) => {
        if (!isSupported(a) || isIgnored(db, row.connection_id, a.externalId)) return false;
        const accountId = accountIdOf(db, row.connection_id, a.externalId);
        if (accountId === null) return heldBy(db, row.connection_id, a) === null;
        return !isLinked(db, loginId, accountId) && isOpen(db, accountId) && can(viewer, accountId, "read");
    }).length;
}

/** Removes the connection; its accounts become offline accounts (balance kept) or are deleted. */
export function deleteConnection(db: Db, id: number, accounts: "keep" | "delete"): void {
    requireConnection(db, id);
    db.transaction(() => {
        if (accounts === "delete") {
            releaseRuleRefs(db, { accounts: (db.prepare("SELECT id FROM accounts WHERE connection_id = ?").all(id) as { id: number }[]).map((r) => r.id) });
            db.prepare("DELETE FROM accounts WHERE connection_id = ?").run(id);
        } else {
            const rows = db.prepare("SELECT id FROM accounts WHERE connection_id = ?").all(id) as { id: number }[];
            for (const r of rows) toOffline(db, r.id);
        }
        db.prepare("DELETE FROM bank_connections WHERE id = ?").run(id);
    })();
}

/**
 * Turns a bank account into an offline account; its kind, bookings and last bank balance stay. The
 * balances the bank sent stay as its history (the reconciling with the bank's balance reads them), and so
 * do its IBAN or bank_number: rules find it by them.
 */
function toOffline(db: Db, accountId: number): void {
    const balance = (db.prepare("SELECT amount FROM balance_points WHERE account_id = ? ORDER BY fetched_at DESC, day DESC LIMIT 1").get(accountId) as { amount: number } | undefined)?.amount;
    const sum = (db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE account_id = ? AND deleted_at IS NULL").get(accountId) as { s: number }).s;
    // An offline balance is opening balance plus bookings: keep the last bank balance
    // Without the time of the last fetch: attached again, it starts from its newest booking
    db.prepare("UPDATE accounts SET connection_id = NULL, external_id = NULL, opening_balance = ? WHERE id = ?").run((balance ?? sum) - sum, accountId);
    forgetTransactionsFetched(db, accountId);
    db.prepare("DELETE FROM bank_login_accounts WHERE account_id = ?").run(accountId);
    clearOrders(db, accountId);
}

/**
 * Detaches one account from its bank access: it stays as an offline account, or goes with its
 * bookings. The bank keeps reporting it, so it is ignored from now on. Call inside a transaction.
 */
export function detachAccount(db: Db, accountId: number, mode: "keep" | "delete"): { connectionName: string } {
    const row = requireAccount(db, accountId);
    if (row.connection_id === null || row.external_id === null) throw new AppError("conflict", "not_bank_account", "Das Konto gehört zu keinem Bankzugang.");
    const conn = requireConnection(db, row.connection_id);
    ignoreAccount(db, conn.id, row.external_id);
    toOffline(db, accountId);
    if (mode === "delete") deleteAccount(db, accountId);
    return { connectionName: conn.name };
}

export function findLogin(db: Db, connectionId: number, userId: number): LoginRow | undefined {
    return db.prepare(`SELECT ${LOGIN_COLUMNS} FROM bank_logins l WHERE l.connection_id = ? AND l.user_id = ?`).get(connectionId, userId) as LoginRow | undefined;
}

export function requireLogin(db: Db, connectionId: number, userId: number): LoginRow {
    requireConnection(db, connectionId);
    const row = findLogin(db, connectionId, userId);
    if (!row) throw new AppError("not_found", "no_login", "Du hast für diesen Bankzugang noch keine eigene Anmeldung.");
    return row;
}

export const loginById = (db: Db, id: number): LoginRow => db.prepare(`SELECT ${LOGIN_COLUMNS} FROM bank_logins l WHERE l.id = ?`).get(id) as LoginRow;
export function loginToApi(db: Db, id: number): BankLogin {
    const row = loginById(db, id);
    return toLogin(db, requireConnection(db, row.connection_id).kind, row);
}

/**
 * Refuses a login name the user has at another access to the same bank already: both would reach the
 * same accounts. Only own logins can be opened, so only they are compared.
 */
function requireNewLoginName(db: Db, conn: Connection, userId: number, userKey: Buffer, creds: Credentials): void {
    if (conn.kind !== "fints") return;
    const same = (row: LoginRow): boolean => {
        try {
            const other = readCredentials(row, userKey);
            return other.loginName === creds.loginName && (other.customerId || "") === (creds.customerId || "");
        } catch {
            return false; // cannot be opened any more: it asks for its credentials anew
        }
    };
    // Set up again with the login name it has: nothing new
    const current = findLogin(db, conn.id, userId);
    if (current && same(current)) return;
    const others = db
        .prepare(
            `SELECT ${LOGIN_COLUMNS}, c.name AS connection_name FROM bank_logins l JOIN fints_connections f ON f.connection_id = l.connection_id JOIN bank_connections c ON c.id = l.connection_id
             WHERE l.user_id = ? AND f.blz = ? AND l.connection_id <> ? AND l.sealed_credentials IS NOT NULL`,
        )
        .all(userId, conn.fints.blz, conn.id) as (LoginRow & { connection_name: string })[];
    const taken = others.find(same);
    if (taken) throw new AppError("conflict", "login_exists", `Mit diesem Anmeldenamen bist du bei dieser Bank schon über „${taken.connection_name}“ angemeldet.`);
}

/** Sets (or replaces) the user's login; the TAN method is chosen afresh afterwards. */
export function setLogin(db: Db, connectionId: number, userId: number, userKey: Buffer, creds: Credentials, savePin: boolean): LoginRow {
    requireNewLoginName(db, requireConnection(db, connectionId), userId, userKey, creds);
    let row = findLogin(db, connectionId, userId);
    if (!row) {
        db.prepare("INSERT INTO bank_logins (connection_id, user_id, login_hint, save_pin, created_at) VALUES (?, ?, ?, ?, ?)").run(connectionId, userId, loginHint(creds.loginName), savePin ? 1 : 0, nowIso());
        row = findLogin(db, connectionId, userId)!;
    }
    db.prepare(
        "UPDATE bank_logins SET login_hint = ?, sealed_credentials = ?, sealed_connector_state = NULL, save_pin = ?, tan_method = NULL, tan_method_name = NULL, tan_medium = NULL, status = 'setup', last_error = NULL WHERE id = ?",
    ).run(loginHint(creds.loginName), sealForUser(userKey, JSON.stringify(creds), credAad(row.id)), savePin ? 1 : 0, row.id);
    return loginById(db, row.id);
}

export function readCredentials(row: LoginRow, userKey: Buffer): Credentials {
    if (!row.sealed_credentials) throw new AppError("conflict", "credentials_lost", "Bitte Anmeldename und PIN für diesen Bankzugang neu eingeben.");
    try {
        return JSON.parse(openForUser(userKey, row.sealed_credentials, credAad(row.id))) as Credentials;
    } catch {
        throw new AppError("conflict", "credentials_lost", "Bitte Anmeldename und PIN für diesen Bankzugang neu eingeben.");
    }
}

export function writeCredentials(db: Db, row: LoginRow, userKey: Buffer, creds: Credentials): void {
    db.prepare("UPDATE bank_logins SET sealed_credentials = ?, login_hint = ? WHERE id = ?").run(sealForUser(userKey, JSON.stringify(creds), credAad(row.id)), loginHint(creds.loginName), row.id);
}

/**
 * Stored credentials the bank refused never go to it again: it blocks the access after a few tries. New
 * ones (also the same again, once the bank lifted its block) end this. A PIN that is not stored is
 * entered each time, so the user decides.
 */
function requireNotRefused(row: LoginRow, kind: "fints" | "web"): void {
    if (row.status !== "pin_wrong" || row.save_pin === 0) return;
    const [what, how] =
        kind === "web" ? ["Benutzername oder Passwort", "sie unter Bankzugänge neu eintragen"] : ["die gespeicherte PIN", "die PIN unter Bankzugänge neu eintragen"];
    throw new AppError("conflict", "pin_wrong", `Die Bank hat ${what} abgelehnt. MBM sendet sie nicht noch einmal, damit die Bank den Zugang nicht sperrt. Bitte ${how}.`);
}

/** What the connector needs for one call; `pin` overrides a PIN that is not stored. */
export function connectorLogin(row: LoginRow, userKey: Buffer, pin?: string): ConnectorLogin {
    requireNotRefused(row, "fints");
    const creds = readCredentials(row, userKey);
    const usePin = pin ?? creds.pin;
    if (!usePin) throw new AppError("conflict", "pin_required", "Bitte die PIN eingeben.");
    return {
        userId: creds.loginName,
        customerId: creds.customerId || undefined,
        pin: usePin,
        state: readState(row, userKey),
        tanMethod: row.tan_method ?? undefined,
        tanMedium: row.tan_medium ?? undefined,
    };
}

/** The connector state of a login; undefined if there is none or it cannot be opened (the connector starts afresh). */
export function readState(row: LoginRow, userKey: Buffer): string | undefined {
    if (!row.sealed_connector_state) return undefined;
    try {
        return openForUser(userKey, row.sealed_connector_state, stateAad(row.id));
    } catch {
        return undefined;
    }
}

export function saveConnectorState(db: Db, loginId: number, userKey: Buffer, state: string): void {
    db.prepare("UPDATE bank_logins SET sealed_connector_state = ? WHERE id = ?").run(sealForUser(userKey, state, stateAad(loginId)), loginId);
}

export function setLoginStatus(db: Db, loginId: number, status: BankLogin["status"], error: string | null = null): void {
    db.prepare("UPDATE bank_logins SET status = ?, last_error = ? WHERE id = ?").run(status, error, loginId);
}

/**
 * A finished call to the connector: stores the state it returned for the login and gives its
 * data. A "confirm" where the step knows none is an error; an approval is the caller's to follow.
 */
export function takeOutcome<T>(db: Db, loginId: number, userKey: Buffer, out: Exclude<ConnectorOutcome<T>, { status: "approval" }>): T {
    if (out.status === "confirm") throw new AppError("bank", "connector_error", "Der Konnektor wartet unerwartet auf eine Bestätigung.");
    saveConnectorState(db, loginId, userKey, out.state);
    return out.data;
}

/**
 * What a connector error tells about the login of a setup step: a wrong PIN (or, for PSD2, a
 * refused application or key; for a web access, a refused user name or password), an ended
 * approval, a refusal of the bank. True when its status changed.
 */
const PIN_REFUSED: Record<BankConnectionKind, string> = { fints: "PIN abgelehnt", psd2: "Application-ID oder Schlüssel abgelehnt", web: "Benutzername oder Passwort abgelehnt" };

export function markLoginAfterError(db: Db, loginId: number, e: { code: string; message: string }, kind: BankConnectionKind): boolean {
    switch (e.code) {
        case "pin_wrong":
            setLoginStatus(db, loginId, "pin_wrong", PIN_REFUSED[kind]);
            return true;
        case "consent_expired":
            setLoginStatus(db, loginId, "consent_needed", e.message.slice(0, 300));
            return true;
        case "bank_error":
            setLoginStatus(db, loginId, "error", e.message.slice(0, 300));
            return true;
        default:
            return false;
    }
}

// ---------- Taking over accounts ----------

const SUPPORTED_KINDS = new Set(["giro", "savings", "credit_card", "loan"]);
const isSupportedKind = (kind: string): boolean => SUPPORTED_KINDS.has(kind);
/** Whether MBM can keep the account: a kind it knows, in euro (all sums are in euro). */
export const isSupported = (acc: Pick<ConnectorAccount, "kind" | "currency">): boolean => isSupportedKind(acc.kind) && isEuro(acc.currency);

export function isIgnored(db: Db, connectionId: number, externalId: string): boolean {
    return db.prepare("SELECT 1 FROM bank_ignored_accounts WHERE connection_id = ? AND external_id = ?").get(connectionId, externalId) !== undefined;
}

/** A fetch no longer reports the account as new; taking it over ends this. */
export function ignoreAccount(db: Db, connectionId: number, externalId: string): void {
    db.prepare("INSERT OR IGNORE INTO bank_ignored_accounts (connection_id, external_id, created_at) VALUES (?, ?, ?)").run(connectionId, externalId, nowIso());
}

/** True when the own login reaches the account (it is fetched with that login). */
export function isLinked(db: Db, loginId: number, accountId: number): boolean {
    return db.prepare("SELECT 1 FROM bank_login_accounts WHERE login_id = ? AND account_id = ?").get(loginId, accountId) !== undefined;
}

export function accountIdOf(db: Db, connectionId: number, externalId: string): number | null {
    return (db.prepare("SELECT id FROM accounts WHERE connection_id = ? AND external_id = ?").get(connectionId, externalId) as { id: number } | undefined)?.id ?? null;
}

/**
 * An account has one source: the name of another access it is in MBM through already, else null. The
 * IBAN tells it across all kinds of access. Without one there is no id all kinds share, so only
 * FinTS accesses with the same bank code are compared: their connector forms the id the same way.
 */
export function heldBy(db: Db, connectionId: number, acc: Pick<ConnectorAccount, "iban" | "externalId">): string | null {
    const iban = cleanIban(acc.iban);
    const row = iban
        ? db
              .prepare(
                  `SELECT c.name FROM accounts a JOIN bank_connections c ON c.id = a.connection_id
                   WHERE a.connection_id <> ? AND upper(replace(a.iban, ' ', '')) = ? ORDER BY a.id LIMIT 1`,
              )
              .get(connectionId, iban)
        : db
              .prepare(
                  `SELECT c.name FROM accounts a JOIN bank_connections c ON c.id = a.connection_id
                   JOIN fints_connections f ON f.connection_id = a.connection_id JOIN fints_connections own ON own.connection_id = ? AND own.blz = f.blz
                   WHERE a.connection_id <> own.connection_id AND a.external_id = ? ORDER BY a.id LIMIT 1`,
              )
              .get(connectionId, acc.externalId);
    return (row as { name: string } | undefined)?.name ?? null;
}

const ICONS: Record<string, string> = { giro: "landmark", savings: "piggy-bank", credit_card: "credit-card", loan: "percent" };


/** The holder the connector reports, trimmed; null when it reports none. */
const ownerOf = (acc: ConnectorAccount): string | null => acc.owner.replace(/\s+/g, " ").trim() || null;

/** Links the login to the account (creating it if needed) and remembers how to address it. */
export function takeOverAccount(
    db: Db,
    connectionId: number,
    loginId: number,
    acc: ConnectorAccount,
    choice: { name?: string; icon?: string; color?: string },
): { accountId: number; created: boolean } {
    let accountId = accountIdOf(db, connectionId, acc.externalId);
    const created = accountId === null;
    if (accountId === null) {
        if (!isSupportedKind(acc.kind)) throw new AppError("unprocessable", "not_supported", `„${acc.name}“ kann MBM noch nicht übernehmen.`);
        if (!isEuro(acc.currency)) throw new AppError("unprocessable", "not_supported", `„${acc.name}“ wird in ${acc.currency} geführt. MBM führt nur Konten in Euro.`);
        const other = heldBy(db, connectionId, acc);
        if (other !== null) throw new AppError("conflict", "account_held", `„${acc.name}“ ist schon über „${other}“ in MBM. Ein Konto läuft immer über genau einen Bankzugang.`);
        const conn = requireConnection(db, connectionId);
        accountId = Number(
            db
                .prepare(
                    `INSERT INTO accounts (connection_id, external_id, iban, card_number, name, currency, kind, icon, color, created_at, owner, bank_number)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                )
                .run(
                    connectionId,
                    acc.externalId,
                    acc.iban,
                    acc.kind === "credit_card" ? acc.accountNumber : null,
                    choice.name ?? acc.name,
                    acc.currency,
                    acc.kind,
                    choice.icon ?? acc.icon ?? ICONS[acc.kind] ?? "landmark",
                    choice.color ?? conn.color,
                    nowIso(),
                    ownerOf(acc),
                    acc.iban === null ? acc.externalId : null,
                ).lastInsertRowid,
        );
        acceptCountersIfPaypal(db, accountId);
    } else {
        if (acc.kind === "credit_card") db.prepare("UPDATE accounts SET card_number = ? WHERE id = ? AND kind = 'credit_card'").run(acc.accountNumber, accountId);
        // The holder as the bank reports it now; an empty one keeps what is known
        const owner = ownerOf(acc);
        if (owner !== null) db.prepare("UPDATE accounts SET owner = ? WHERE id = ?").run(owner, accountId);
    }
    db.prepare("DELETE FROM bank_ignored_accounts WHERE connection_id = ? AND external_id = ?").run(connectionId, acc.externalId);
    const ref = JSON.stringify({ accountNumber: acc.accountNumber, subAccount: acc.subAccount, iban: acc.iban, bic: acc.bic });
    db.prepare(
        `INSERT INTO bank_login_accounts (login_id, account_id, account_ref, allowed_operations, last_seen_at, consent_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (login_id, account_id) DO UPDATE SET account_ref = excluded.account_ref, allowed_operations = excluded.allowed_operations, last_seen_at = excluded.last_seen_at, missing_since = NULL, consent_id = excluded.consent_id`,
    ).run(loginId, accountId, ref, JSON.stringify(acc.capabilities), nowIso(), consentId(db, loginId, acc.consentUntil));
    return { accountId, created };
}

// ---------- What a fetch and a transfer reach ----------

/** The accounts the login has, with how the bank names them; missing and closed ones included. */
export function linkedAccounts(db: Db, loginId: number): { accountId: number; externalId: string }[] {
    return db
        .prepare("SELECT bla.account_id AS accountId, a.external_id AS externalId FROM bank_login_accounts bla JOIN accounts a ON a.id = bla.account_id WHERE bla.login_id = ?")
        .all(loginId) as { accountId: number; externalId: string }[];
}

/** The accounts of the login a fetch covers: listed by the bank and not closed. */
export function fetchableAccountIds(db: Db, loginId: number): number[] {
    return (db.prepare("SELECT bla.account_id FROM bank_login_accounts bla JOIN accounts a ON a.id = bla.account_id WHERE bla.login_id = ? AND bla.missing_since IS NULL AND a.closed_on IS NULL ORDER BY bla.account_id").all(loginId) as { account_id: number }[]).map(
        (r) => r.account_id,
    );
}

/** The own login of the user for the account, if there is one. */
export function loginOfAccount(db: Db, accountId: number, userId: number): LoginRow | undefined {
    return db.prepare(`SELECT ${LOGIN_COLUMNS} FROM bank_login_accounts bla JOIN bank_logins l ON l.id = bla.login_id WHERE bla.account_id = ? AND l.user_id = ?`).get(accountId, userId) as LoginRow | undefined;
}

/** The name of the bank access of the account; undefined for an offline account. */
export function connectionNameOf(db: Db, accountId: number): string | undefined {
    return (db.prepare("SELECT c.name FROM accounts a JOIN bank_connections c ON c.id = a.connection_id WHERE a.id = ?").get(accountId) as { name: string } | undefined)?.name;
}

/**
 * The logins of the user a fetch of all can use: with a TAN method, a PSD2 approval, or (a web
 * access) user name and password; those of web accesses only when `web` is true.
 */
export function fetchableLogins(db: Db, userId: number, web: boolean): LoginRow[] {
    return db
        .prepare(
            `SELECT ${LOGIN_COLUMNS} FROM bank_logins l JOIN bank_connections c ON c.id = l.connection_id
             WHERE l.user_id = ? AND l.status != 'credentials_lost'
               AND (l.tan_method IS NOT NULL OR (c.connector = 'psd2' AND EXISTS (SELECT 1 FROM bank_consents bc WHERE bc.login_id = l.id))
                    OR (? AND c.connector = 'web' AND l.sealed_credentials IS NOT NULL))
             ORDER BY l.id`,
        )
        .all(userId, web ? 1 : 0) as LoginRow[];
}

/** What a fetch needs of an account of the login; undefined when the login does not have it. */
export interface FetchTarget {
    /** How the connector names the account in its answers. */
    externalId: string | null;
    kind: string;
    currency: string;
    ref: ConnectorAccountRef;
    caps: ConnectorAccount["capabilities"];
    /** PSD2: end of the approval of this account. */
    consentUntil: string | null;
}

export function fetchTarget(db: Db, loginId: number, accountId: number): FetchTarget | undefined {
    const row = db
        .prepare(
            "SELECT a.external_id, a.kind, a.currency, bla.account_ref, bla.allowed_operations, bc.valid_until AS consent_until FROM accounts a JOIN bank_login_accounts bla ON bla.account_id = a.id LEFT JOIN bank_consents bc ON bc.id = bla.consent_id WHERE a.id = ? AND bla.login_id = ?",
        )
        .get(accountId, loginId) as { external_id: string | null; kind: string; currency: string; account_ref: string; allowed_operations: string; consent_until: string | null } | undefined;
    if (!row) return undefined;
    return { externalId: row.external_id, kind: row.kind, currency: row.currency, ref: JSON.parse(row.account_ref) as ConnectorAccountRef, caps: JSON.parse(row.allowed_operations) as ConnectorAccount["capabilities"], consentUntil: row.consent_until };
}

/** The bank no longer lists the account: since when, kept from the first time. */
export function markMissing(db: Db, loginId: number, accountId: number, now: string): void {
    db.prepare("UPDATE bank_login_accounts SET missing_since = COALESCE(missing_since, ?) WHERE login_id = ? AND account_id = ?").run(now, loginId, accountId);
}

/** A fetch of the login went through. One for the orders alone fetched no bookings: the time of the last fetch stays. */
export function markLoginFetched(db: Db, loginId: number, ordersOnly: boolean, now: string): void {
    if (ordersOnly) db.prepare("UPDATE bank_logins SET status = 'ready', last_error = NULL WHERE id = ?").run(loginId);
    else db.prepare("UPDATE bank_logins SET last_sync_at = ?, status = 'ready', last_error = NULL WHERE id = ?").run(now, loginId);
}

/** What the bank allows for the account through the login; empty when it does not have it. */
export function accountCapabilities(db: Db, loginId: number, accountId: number): Partial<ConnectorAccountCapabilities> {
    const row = db.prepare("SELECT allowed_operations FROM bank_login_accounts WHERE login_id = ? AND account_id = ?").get(loginId, accountId) as { allowed_operations: string } | undefined;
    return row ? (JSON.parse(row.allowed_operations) as Partial<ConnectorAccountCapabilities>) : {};
}

/** An account the user reaches with an own login, with what the bank allows there. */
export interface ReachableAccount {
    id: number;
    name: string;
    iban: string | null;
    connectionName: string;
    caps: Partial<ConnectorAccountCapabilities>;
    savePin: boolean;
}

/** The open accounts the user reaches with an own login that has a TAN method, by the names they use. */
export function reachableAccounts(db: Db, userId: number): ReachableAccount[] {
    const rows = db
        .prepare(
            `SELECT a.id, a.name, a.iban, c.name AS connection_name, bla.allowed_operations, l.save_pin
             FROM bank_login_accounts bla
             JOIN bank_logins l ON l.id = bla.login_id
             JOIN accounts a ON a.id = bla.account_id
             JOIN bank_connections c ON c.id = a.connection_id
             WHERE l.user_id = ? AND bla.missing_since IS NULL AND l.tan_method IS NOT NULL AND l.status != 'credentials_lost'
               AND a.closed_on IS NULL
             ORDER BY a.id`,
        )
        .all(userId) as { id: number; name: string; iban: string | null; connection_name: string; allowed_operations: string; save_pin: number }[];
    const view = accountViews(db, { self: userId });
    const named = rows.map((r) => ({ ...r, name: view(r.id).name ?? r.name, hidden: view(r.id).hidden })).sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.name.localeCompare(b.name, "de"));
    return named.map((r) => ({
        id: r.id,
        name: r.name,
        iban: r.iban,
        connectionName: r.connection_name,
        caps: JSON.parse(r.allowed_operations) as Partial<ConnectorAccountCapabilities>,
        savePin: r.save_pin === 1,
    }));
}
