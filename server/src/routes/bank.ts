// Routes for bank accesses: directory, connections, the own login, TAN method, taking over
// accounts, and bank operations waiting for an approval.

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { routes, type BankConnectionKind, type ConnectorAccount, type ConnectorOutcome, type Psd2Credentials } from "@mbm/shared";
import { ConnectorCallError } from "../connectors/client.js";
import type { Db } from "../db/database.js";
import { connectorHttpError } from "../http/connectorErrors.js";
import { AppError, notFound } from "../errors.js";
import { originAllowed } from "../http/origin.js";
import { handle, type AppContext } from "../http/route.js";
import { can, viewerOf, type Viewer } from "../services/access.js";
import * as bank from "../services/bankaccess.js";
import type { OfferedList, PendingOperation } from "../services/banksessions.js";
import * as orders from "../services/orders.js";
import * as bankCases from "../usecases/bank.js";
import type { Change } from "../services/change.js";

/** `change` of a request (`Req`): one use case as one transaction. */
type ChangeFn = <T>(fn: (c: Change) => T) => T;

/** Path of the client page the bank sends the browser back to. */
const CALLBACK_PATH = "/bank-callback";
/** Always allowed as redirect: nothing listens there, the user pastes the address by hand. */
const LOCALHOST_CALLBACK = "https://localhost";

export function registerBankRoutes(app: FastifyInstance, ctx: AppContext): void {
    // Operations, account lists, TAN method names and approvals between two requests (memory only)
    const sessions = ctx.bankSessions;

    /** Maps a connector error to an answer for the client; a wrong PIN (or key, or password), an ended approval and a refusal mark the login. */
    const fromConnector = (change: ChangeFn, loginId: number | null, e: unknown, kind: BankConnectionKind = "fints"): never => {
        if (!(e instanceof ConnectorCallError)) throw e;
        if (loginId) change((c) => bankCases.loginFailed(c, loginId, e, kind));
        throw connectorHttpError(e, kind);
    };

    /** Stores the state of a finished call, or registers the paused operation. */
    const settle = <T>(db: Db, userKey: Buffer, userId: number, loginId: number, connector: string, out: ConnectorOutcome, finish: (db: Db, data: unknown) => T) => {
        if (out.status === "approval") {
            sessions.addOperation(out.operationId, { userId, loginId, connector, finish });
            return { status: "approval" as const, operationId: out.operationId, challenge: out.challenge };
        }
        return { status: "done" as const, data: finish(db, bank.takeOutcome(db, loginId, userKey, out)) };
    };

    /** The name of an access, unless the viewer does not see it. */
    const nameFor = (db: Db, viewer: Viewer, name: string | null): string | null =>
        name === null || viewer.all || bank.listConnections(db, viewer).some((c) => c.name === name) ? name : "anderer Bankzugang";

    // An access a member added again and that was there already: they may set their login although they do not
    // see it otherwise. In memory only; who comes back later adds it again.
    const added = new Set<string>();
    const noteAdded = (viewer: Viewer, id: number) => void added.add(`${viewer.userId}:${id}`);
    /** Setting a login shows the access: only one the member sees or just added. */
    const requireVisible = (db: Db, viewer: Viewer, id: number): void => {
        if (viewer.all || added.has(`${viewer.userId}:${id}`) || bank.listConnections(db, viewer).some((c) => c.id === id)) return;
        throw notFound("Bankzugang");
    };

    const toOffered = (db: Db, viewer: Viewer, connectionId: number, loginId: number, { accounts, fetchedAt }: OfferedList) => ({
        fetchedAt,
        accounts: accounts.map((a) => {
            const accountId = bank.accountIdOf(db, connectionId, a.externalId);
            return {
                externalId: a.externalId,
                name: a.name,
                iban: a.iban,
                cardNumber: a.kind === "credit_card" ? a.accountNumber : null,
                owner: a.owner,
                currency: a.currency,
                kind: a.kind,
                supported: bank.isSupported(a),
                capabilities: a.capabilities,
                accountId,
                linked: accountId !== null && bank.isLinked(db, loginId, accountId),
                ignored: bank.isIgnored(db, connectionId, a.externalId),
                heldBy: accountId === null ? nameFor(db, viewer, bank.heldBy(db, connectionId, a)) : null,
                noAccess: accountId !== null && !can(viewer, accountId, "read"),
            };
        }),
    });

    /** FinTS-only steps refuse a PSD2 access. */
    const requireFints = (conn: bank.Connection) => void bank.fintsBank(conn);
    const requirePsd2 = (conn: bank.Connection) => void bank.psd2Bank(conn);
    const psd2 = () => ctx.connectors.get(bank.PSD2_CONNECTOR);

    /** Typed-in credentials, or those of the own login at another PSD2 access. */
    const psd2Credentials = (db: Db, userId: number, key: () => Buffer, body: { credentials?: Psd2Credentials; fromConnection?: number }): Psd2Credentials => {
        if (body.credentials) return body.credentials;
        const conn = bank.requireConnection(db, body.fromConnection!);
        requirePsd2(conn);
        return bank.readPsd2Credentials(bank.requireLogin(db, conn.id, userId), key());
    };

    /** Ends the session of a PSD2 login at Enable Banking; never fails the step it belongs to. */
    const closePsd2Session = async (row: bank.LoginRow, key: Buffer) => {
        if (!row.sealed_connector_state) return;
        try {
            await psd2().call("psd2CloseSession", { body: { login: bank.psd2Login(row, key) } });
        } catch {
            // Enable Banking ends it on its own when the approval runs out
        }
    };

    /**
     * Signs a web login out of the online banking once its step is done: the connector holds the
     * session only for one step or one fetch. Never fails the step; the session also ends on its own.
     */
    const closeWebSession = async (db: Db, loginId: number, key: Buffer) => {
        try {
            const row = bank.loginById(db, loginId);
            const conn = bank.requireConnection(db, row.connection_id);
            if (!bank.isWeb(conn)) return;
            const state = bank.readState(row, key);
            bank.clearConnectorState(db, loginId);
            if (state) await ctx.connectors.get(bank.connectorOf(conn)).call("webClose", { body: { site: conn.web.site, state } });
        } catch {
            // the connector ends an unused session after a few minutes
        }
    };

    // ---------- Directory and connections ----------

    handle(app, ctx, routes.searchBanks, ({ query }) => ctx.bankDirectory.search(query.q));

    handle(app, ctx, routes.bankDirectory, () => ctx.bankDirectory.status());

    handle(app, ctx, routes.checkBankDirectory, async () => {
        if (!ctx.bankDirectory.status().autoUpdate) throw new AppError("conflict", "disabled", "Der Abruf des BLZ-Verzeichnisses ist abgeschaltet (bankDirectoryUpdate).");
        await ctx.bankDirectory.check();
        return ctx.bankDirectory.status();
    });

    handle(app, ctx, routes.connectorStatus, async () => {
        await ctx.connectors.refresh();
        return ctx.connectors.status();
    });

    handle(app, ctx, routes.listConnections, ({ db, viewer }) => bank.listConnections(db, viewer));

    handle(app, ctx, routes.createConnection, async ({ db, session, viewer, body, change }) => {
        let checked: { bankName: string; pinTan: boolean };
        try {
            checked = await ctx.connectors.get("fints").call("checkBank", { body: { bank: { blz: body.blz, url: body.fintsUrl } } });
        } catch (e) {
            fromConnector(change, null, e);
            throw e;
        }
        if (!checked.pinTan) throw new AppError("unprocessable", "not_supported", "Diese Bank bietet über FinTS kein PIN/TAN-Verfahren an.");
        const id = change((c) => bankCases.createConnection(c, { ...body, bankName: checked.bankName }, ctx.bankDirectory.byBlz(body.blz), session.userId));
        noteAdded(viewer, id);
        return bank.getConnection(db, id, viewer);
    });

    handle(app, ctx, routes.renameConnection, ({ db, viewer, params, body, change }) => {
        change((c) => bankCases.renameConnection(c, params.id, body.name));
        return bank.getConnection(db, params.id, viewer);
    });

    handle(app, ctx, routes.deleteConnection, async (req) => {
        const { session, params, query, body, userKey, change } = req;
        // As with detaching: a run holds the accounts it fetches, a transfer the account it pays from
        const refuseWhileRunning = () => {
            if (ctx.sync.active()) throw new AppError("conflict", "sync_running", "Während eines Abrufs geht das nicht. Bitte warte, bis er fertig ist.");
            if (ctx.transfers.activeFor({ connectionId: params.id })) throw new AppError("conflict", "transfer_running", "Während eine Überweisung läuft, geht das nicht. Bitte warte, bis sie fertig ist.");
        };
        bank.requireConnection(req.db, params.id);
        refuseWhileRunning();
        await ctx.reauth.passwordOrPasskey(req, body);
        // Either may have started while the password was checked
        refuseWhileRunning();
        const conn = bank.requireConnection(req.db, params.id);
        // Only the own login can be opened; the approvals of other users run out on their own
        const own = bank.isPsd2(conn) ? bank.findLogin(req.db, conn.id, session.userId) : undefined;
        if (own) await closePsd2Session(own, userKey());
        change((c) => bankCases.deleteConnection(c, params.id, query.accounts));
        return { ok: true as const };
    });

    // ---------- The own login ----------

    handle(app, ctx, routes.setLogin, async ({ db, session, viewer, params, body, userKey, change }) => {
        requireVisible(db, viewer, params.id);
        const key = userKey();
        const conn = bank.requireConnection(db, params.id);
        requireFints(conn);
        // A PIN that should not be stored is used for this call only
        const row = bank.setLogin(db, conn.id, session.userId, key, { loginName: body.loginName, customerId: body.customerId, pin: body.savePin ? body.pin : null }, body.savePin);
        let out: ConnectorOutcome;
        try {
            out = await ctx.connectors.get(bank.connectorOf(conn)).call("tanMethods", { body: { bank: bank.fintsBank(conn), login: bank.connectorLogin(row, key, body.pin) } });
        } catch (e) {
            return fromConnector(change, row.id, e);
        }
        if (out.status === "approval") throw new AppError("bank", "connector_error", "Unerwartete Freigabe beim Abruf der TAN-Verfahren.");
        const answer = out;
        const { methods } = change((c) => {
            bankCases.loginSet(c, conn.name);
            return bank.takeOutcome(c.db, row.id, key, answer) as { methods: { id: string; name: string; decoupled: boolean; needsMedium: boolean }[] };
        });
        sessions.setMethodNames(row.id, session.userId, new Map(methods.map((m) => [m.id, m.name])));
        return { login: bank.loginToApi(db, row.id), tanMethods: methods };
    });

    handle(app, ctx, routes.changePin, ({ db, session, params, body, userKey, change }) => {
        const key = userKey();
        requireFints(bank.requireConnection(db, params.id));
        const row = bank.requireLogin(db, params.id, session.userId);
        change((c) => bankCases.changePin(c, row, key, body.pin, body.savePin ?? row.save_pin === 1));
        return bank.loginToApi(db, row.id);
    });

    handle(app, ctx, routes.deleteLogin, async ({ db, session, params, userKey, change }) => {
        const row = bank.requireLogin(db, params.id, session.userId);
        if (bank.isPsd2(bank.requireConnection(db, params.id))) await closePsd2Session(row, userKey());
        change((c) => bankCases.deleteLogin(c, row, bank.requireConnection(c.db, params.id).name));
        sessions.dropOffered(row.id);
        return { ok: true as const };
    });

    handle(app, ctx, routes.setLoginFetchAll, ({ db, session, params, body, change }) => {
        const conn = bank.requireConnection(db, params.id);
        const row = bank.requireLogin(db, conn.id, session.userId);
        change((c) => bankCases.setLoginFetchAll(c, row.id, conn.name, body.inFetchAll));
        return bank.loginToApi(db, row.id);
    });

    handle(app, ctx, routes.chooseTanMethod, ({ db, session, params, body, change }) => {
        requireFints(bank.requireConnection(db, params.id));
        const row = bank.requireLogin(db, params.id, session.userId);
        const name = sessions.methodName(row.id, body.tanMethod) ?? row.tan_method_name ?? body.tanMethod;
        change((c) => bankCases.chooseTanMethod(c, row.id, { id: body.tanMethod, name, medium: body.tanMedium ?? null }));
        return bank.loginToApi(db, row.id);
    });

    handle(app, ctx, routes.tanMedia, async ({ db, session, params, body, userKey, change }) => {
        const key = userKey();
        const conn = bank.requireConnection(db, params.id);
        requireFints(conn);
        const row = bank.requireLogin(db, conn.id, session.userId);
        try {
            const out = await ctx.connectors.get(bank.connectorOf(conn)).call("tanMedia", { body: { bank: bank.fintsBank(conn), login: bank.connectorLogin(row, key, body.pin) } });
            return settle(db, key, session.userId, row.id, bank.connectorOf(conn), out, (_db, data) => data as { media: { name: string; active: boolean }[] });
        } catch (e) {
            return fromConnector(change, row.id, e);
        }
    });

    handle(app, ctx, routes.lastOfferedAccounts, ({ db, session, viewer, params }) => {
        const row = bank.findLogin(db, bank.requireConnection(db, params.id).id, session.userId);
        const list = row && sessions.offered(row.id);
        return list ? toOffered(db, viewer, params.id, row.id, list) : null;
    });

    handle(app, ctx, routes.offeredAccounts, async ({ db, session, params, body, userKey, change }) => {
        const key = userKey();
        const conn = bank.requireConnection(db, params.id);
        const row = bank.requireLogin(db, conn.id, session.userId);
        const finish = (d: Db, data: unknown) => {
            const list = { accounts: (data as { accounts: ConnectorAccount[] }).accounts, fetchedAt: new Date().toISOString() };
            sessions.setOffered(row.id, session.userId, list);
            // The rights of now: the approval may have taken a while
            return toOffered(d, viewerOf(d, session.userId), conn.id, row.id, list);
        };
        try {
            const client = ctx.connectors.get(bank.connectorOf(conn));
            const out =
                conn.kind === "psd2"
                    ? await client.call("psd2Accounts", { body: { bank: conn.psd2, login: bank.psd2Login(row, key) } })
                    : conn.kind === "web"
                      ? await client.call("webAccounts", { body: { site: conn.web.site, login: bank.webLogin(row, key) } })
                      : await client.call("accounts", { body: { bank: bank.fintsBank(conn), login: bank.connectorLogin(row, key, body.pin) } });
            const answer = settle(db, key, session.userId, row.id, bank.connectorOf(conn), out, finish);
            if (answer.status === "done") await closeWebSession(db, row.id, key);
            return answer;
        } catch (e) {
            return fromConnector(change, row.id, e, conn.kind);
        }
    });

    handle(app, ctx, routes.importAccounts, ({ db, session, params, body, change }) => {
        const conn = bank.requireConnection(db, params.id);
        const row = bank.requireLogin(db, conn.id, session.userId);
        const list = sessions.offered(row.id)?.accounts;
        if (!list) throw new AppError("conflict", "accounts_not_fetched", "Bitte zuerst die Konten bei der Bank abrufen.");
        return change((c) => bankCases.importAccounts(c, conn, row.id, list, body.accounts, body.ignore));
    });

    handle(app, ctx, routes.detachAccount, ({ params, body, change }) => {
        // A run holds the accounts it fetches; detaching one under it would write into an offline account
        if (ctx.sync.active()) throw new AppError("conflict", "sync_running", "Während eines Abrufs geht das nicht. Bitte warte, bis er fertig ist.");
        if (ctx.transfers.active()) throw new AppError("conflict", "transfer_running", "Während eine Überweisung läuft, geht das nicht. Bitte warte, bis sie fertig ist.");
        change((c) => bankCases.detachAccount(c, params.id, body.mode));
        return { ok: true as const };
    });

    // ---------- PSD2 through Enable Banking ----------

    handle(app, ctx, routes.psd2Banks, async ({ db, session, body, userKey, change }) => {
        try {
            return await psd2().call("psd2Banks", { body: { credentials: psd2Credentials(db, session.userId, userKey, body), country: body.country } });
        } catch (e) {
            return fromConnector(change, null, e, "psd2");
        }
    });

    handle(app, ctx, routes.createPsd2Connection, ({ db, viewer, body, change }) => {
        // Only with the connector at hand: otherwise the access could never fetch
        try {
            psd2();
        } catch (e) {
            fromConnector(change, null, e, "psd2");
        }
        const id = change((c) => bankCases.createPsd2Connection(c, body));
        noteAdded(viewer, id);
        return bank.getConnection(db, id, viewer);
    });

    handle(app, ctx, routes.setPsd2Login, async ({ db, session, viewer, params, body, userKey, change }) => {
        requireVisible(db, viewer, params.id);
        const key = userKey();
        const conn = bank.requireConnection(db, params.id);
        requirePsd2(conn);
        const creds = psd2Credentials(db, session.userId, () => key, body);
        // Checks application and key, and that Enable Banking offers this bank
        let banks: { name: string }[];
        try {
            banks = (await psd2().call("psd2Banks", { body: { credentials: creds, country: bank.psd2Bank(conn).country } })).banks;
        } catch (e) {
            return fromConnector(change, null, e, "psd2");
        }
        const { aspsp, country } = bank.psd2Bank(conn);
        if (!banks.some((b) => b.name === aspsp)) throw new AppError("unprocessable", "not_supported", `Enable Banking bietet „${aspsp}“ (${country}) nicht mehr an.`);
        // A new application ends the approval of the old one
        const previous = bank.findLogin(db, conn.id, session.userId);
        if (previous) await closePsd2Session(previous, key);
        const row = change((c) => {
            bankCases.loginSet(c, conn.name);
            return bank.setPsd2Login(c.db, conn.id, session.userId, key, creds);
        });
        sessions.dropOffered(row.id);
        return bank.loginToApi(db, row.id);
    });

    handle(app, ctx, routes.startConsent, async ({ db, session, params, body, userKey, request, change }) => {
        const conn = bank.requireConnection(db, params.id);
        requirePsd2(conn);
        const row = bank.requireLogin(db, conn.id, session.userId);
        // Back only to MBM itself, or to localhost for the address pasted by hand
        const target = new URL(body.redirectUrl);
        if (target.pathname !== CALLBACK_PATH || target.search || target.hash || (target.origin !== LOCALHOST_CALLBACK && !originAllowed(target.origin, request.host, ctx.config.allowedOrigins))) {
            throw new AppError("unprocessable", "redirect_not_allowed", `Die Rückleitung muss auf ${CALLBACK_PATH} dieser MBM-Adresse oder von ${LOCALHOST_CALLBACK} zeigen.`);
        }
        const state = randomBytes(24).toString("base64url");
        let url: string;
        try {
            url = (await psd2().call("psd2Consent", { body: { bank: bank.psd2Bank(conn), login: bank.readPsd2Credentials(row, userKey()), redirectUrl: target.href, state } })).url;
        } catch (e) {
            return fromConnector(change, row.id, e, "psd2");
        }
        sessions.addConsent(state, { userId: session.userId, loginId: row.id, connectionId: conn.id });
        return { url };
    });

    handle(app, ctx, routes.completeConsent, async ({ db, session, viewer, body, userKey, change }) => {
        // Once only, and only by the user who started it
        const pendingConsent = sessions.takeConsent(body.state, session.userId);
        if (!pendingConsent) throw new AppError("not_found", "consent_unknown", "Diese Freigabe ist unbekannt oder abgelaufen. Bitte noch einmal freigeben.");
        const key = userKey();
        const conn = bank.requireConnection(db, pendingConsent.connectionId);
        const row = bank.loginById(db, pendingConsent.loginId);
        if (!row || row.user_id !== session.userId) throw new AppError("not_found", "consent_unknown", "Diese Freigabe ist unbekannt oder abgelaufen. Bitte noch einmal freigeben.");
        let out: { state: string; validUntil: string; accounts: ConnectorAccount[] };
        try {
            // With the approvals so far: the new one joins them (several PayPal accounts at one access)
            out = await psd2().call("psd2Session", { body: { bank: bank.psd2Bank(conn), login: bank.psd2Login(row, key), code: body.code } });
        } catch (e) {
            return fromConnector(change, row.id, e, "psd2");
        }
        const answer = out;
        change((c) => bankCases.consentGiven(c, row.id, key, conn.name, answer));
        return { ...bank.getConnection(db, conn.id, viewer), newAccounts: bank.newAccountCount(db, viewer, row.id, out.accounts) };
    });

    // ---------- Web access: online banking, read only ----------

    handle(app, ctx, routes.createWebConnection, ({ db, viewer, body, change }) => {
        // Only with the connector at hand: otherwise the access could never fetch
        try {
            ctx.connectors.get(bank.WEB_CONNECTORS[body.site]);
        } catch (e) {
            fromConnector(change, null, e, "web");
        }
        const id = change((c) => bankCases.createWebConnection(c, body));
        noteAdded(viewer, id);
        return bank.getConnection(db, id, viewer);
    });

    handle(app, ctx, routes.setWebLogin, ({ db, session, viewer, params, body, userKey, change }) => {
        requireVisible(db, viewer, params.id);
        const key = userKey();
        const conn = bank.requireConnection(db, params.id);
        bank.webSite(conn);
        // Checked at the first fetch: each sign-in asks for the approval in the bank's app
        const row = change((c) => {
            bankCases.loginSet(c, conn.name);
            return bank.setWebLogin(c.db, conn.id, session.userId, key, body);
        });
        sessions.dropOffered(row.id);
        return bank.loginToApi(db, row.id);
    });

    // ---------- Fetching ----------

    /** The browser of the user who starts a fetch: PSD2 banks then count it as attended. */
    const psuOf = (request: { ip: string; headers: Record<string, string | string[] | undefined> }) => {
        const ua = request.headers["user-agent"];
        return { ipAddress: request.ip.slice(0, 45), userAgent: ((Array.isArray(ua) ? ua[0] : ua) ?? "").slice(0, 500) };
    };

    handle(app, ctx, routes.startSync, ({ db, session, body, userKey, request }) => {
        return ctx.sync.start(db, { id: session.userId, name: session.userName }, userKey(), { ...body, psu: psuOf(request) });
    });

    handle(app, ctx, routes.fetchOrders, ({ db, session, body, userKey, request }) => {
        return ctx.sync.start(db, { id: session.userId, name: session.userName }, userKey(), { ...body, ordersOnly: true, psu: psuOf(request) });
    });

    handle(app, ctx, routes.listOrders, ({ db, viewer, query }) => orders.listOrders(db, viewer, query.scope));
    handle(app, ctx, routes.upcomingOrders, ({ db, viewer, query }) => ({ items: orders.upcomingOrders(db, viewer, query.scope, query.days, query.count) }));

    handle(app, ctx, routes.listSync, ({ session }) => ctx.sync.list(session.userId));
    handle(app, ctx, routes.syncTan, ({ session, params, body }) => ctx.sync.tan(params.id, session.userId, body.tan));
    handle(app, ctx, routes.cancelSync, async ({ session, params }) => {
        await ctx.sync.cancel(params.id, session.userId);
        return { ok: true as const };
    });

    // ---------- Operations waiting for an approval ----------

    const operationOf = (id: string, userId: number): PendingOperation => {
        const op = sessions.operation(id, userId);
        if (!op) throw new AppError("not_found", "operation_unknown", "Der Vorgang ist unbekannt oder abgelaufen.");
        return op;
    };

    /** The kind of access of a login; FinTS if it is gone meanwhile. */
    const kindOfLogin = (db: Db, loginId: number): BankConnectionKind => {
        const row = bank.loginById(db, loginId) as bank.LoginRow | undefined;
        return row ? bank.requireConnection(db, row.connection_id).kind : "fints";
    };

    const advance = async (db: Db, change: ChangeFn, userKey: Buffer, id: string, op: PendingOperation, call: () => Promise<ConnectorOutcome>) => {
        let out: ConnectorOutcome;
        try {
            out = await call();
        } catch (e) {
            sessions.dropOperation(id);
            return fromConnector(change, op.loginId, e, kindOfLogin(db, op.loginId));
        }
        if (out.status === "approval") return { status: "approval" as const, operationId: id, challenge: out.challenge };
        sessions.dropOperation(id);
        const data = op.finish(db, bank.takeOutcome(db, op.loginId, userKey, out));
        await closeWebSession(db, op.loginId, userKey);
        return { status: "done" as const, data };
    };

    handle(app, ctx, routes.bankOperation, ({ db, session, params, userKey, change }) => {
        const op = operationOf(params.id, session.userId);
        return advance(db, change, userKey(), params.id, op, () => ctx.connectors.get(op.connector).call("operation", { id: params.id }));
    });

    handle(app, ctx, routes.bankOperationTan, ({ db, session, params, body, userKey, change }) => {
        const op = operationOf(params.id, session.userId);
        return advance(db, change, userKey(), params.id, op, () => ctx.connectors.get(op.connector).call("operationTan", { id: params.id, body: { tan: body.tan } }));
    });

    handle(app, ctx, routes.cancelBankOperation, async ({ session, params }) => {
        const op = operationOf(params.id, session.userId);
        sessions.dropOperation(params.id);
        try {
            await ctx.connectors.get(op.connector).call("cancelOperation", { id: params.id });
        } catch {
            // expired at the connector already: nothing to cancel
        }
        return { ok: true as const };
    });
}
