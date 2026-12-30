// Fetch runs: one per bank login, in the background, only when a user starts them. A run lists
// the accounts (to notice new and missing ones), fetches balances and bookings and takes them
// over. When the bank asks for an approval, the run waits: for a decoupled approval it asks the
// connector every few seconds; for a TAN it waits for the user. Standing orders and scheduled
// transfers come along, unless the bank wants an approval for them every time: then only a run
// for the orders alone fetches them. Progress goes to the user's
// clients as a "sync" event. The user key and a PIN that is not stored live in memory only,
// for as long as the run does. PSD2 logins (Enable Banking) fetch the same way over their own
// connector routes, with the user's browser named to the bank (PSU), and without approvals. Web
// logins (a bank's online banking, read only) too, over theirs: the first call signs in with an
// approval in the bank's app, the connector holds the session for the run, and the run signs out
// at its end.

import { randomUUID } from "node:crypto";
import { ConnectorTransaction, isEuro, type BankConnectionKind, type ConnectorAccount, type ConnectorAccountRef, type ConnectorBalance, type ConnectorLogin, type ConnectorOutcome, type ConnectorScheduledTransfer, type ConnectorStandingOrder, type SyncRun, type WebSite } from "@mbm/shared";
import { ConnectorCallError, type ConnectorClient, type ConnectorRegistry } from "../connectors/client.js";
import { bankCodeText, Cancelled, Expired, pollDecoupled, sleep, UserWait, WAIT_MS } from "../connectors/operations.js";
import type { Db } from "../db/database.js";
import { AppError } from "../errors.js";
import type { Clock } from "../clock.js";
import type { Notifier } from "../notify.js";
import type { Vault } from "../vault.js";
import * as bank from "./bankaccess.js";
import { can, requireAccess, viewerOf } from "./access.js";
import { accountClosed, accountsInScope, isOpen } from "./accounts.js";
import { requireGroup } from "./accountviews.js";
import { applyFetch } from "./fetchimport.js";
import { markOrdersFetched, replaceScheduledTransfers, replaceStandingOrders } from "./orders.js";
import { hasBalances, markTransactionsFetched, markTransactionsIncomplete, newestBankDay, oldestBankDay, syncState } from "./syncstate.js";
import { resolveOrderTransfers } from "./transferlinks.js";
import { logActivity } from "./users.js";

type Outcome = ConnectorOutcome;

type Route = "accounts" | "balances" | "transactions" | "cardTransactions" | "standingOrders" | "scheduledTransfers";

/** One connector call of a run; waits through approvals. */
type Call = <T>(route: Route, extra: object) => Promise<T>;

/** An account a run fetches, with how to address it and what the bank allows there. */
interface Target {
    id: number;
    /** How the connector names the account in its answers. */
    externalId: string | null;
    kind: string;
    ref: ConnectorAccountRef;
    caps: ConnectorAccount["capabilities"];
}

/** What is missing from the bookings of an answer (connector contract); older connectors say nothing. */
interface Losses {
    unreadable?: number;
    incomplete?: boolean;
}

/** The result of a finished run for the activity log: numbers only. */
const summaryOf = (r: SyncRun): string =>
    [
        `${r.newTransactions} neue Umsätze`,
        r.unreadable > 0 && `${r.unreadable} nicht lesbar`,
        r.foreignCurrency > 0 && `${r.foreignCurrency} in anderer Währung ausgelassen`,
        r.incompleteAccounts.length > 0 && `bei ${r.incompleteAccounts.length} Konto/Konten unvollständig`,
    ].filter(Boolean).join(", ");

interface Run {
    api: SyncRun;
    userId: number;
    userName: string;
    loginId: number;
    /** The connector of the run's access, so that it can be reached without the database. */
    connector: string;
    key: Buffer;
    pin: string | undefined;
    cancelled: boolean;
    /** The wait for the user's TAN, with a time limit. */
    wait: UserWait<Outcome, "tan">;
    /** Operation the connector holds while the run waits, to cancel it. */
    operationId: string | null;
    /** PSD2: the browser of the user who started the run, so the bank counts the fetch as attended. */
    psu: { ipAddress: string; userAgent: string } | undefined;
    /** Web access: the online banking, to sign out at the end of the run. */
    site: WebSite | undefined;
}

/** Days a fetch reaches back before its starting point: banks book some payments late. */
const OVERLAP_DAYS = 14;

/**
 * Where a fetch of an account starts: the more recent of its last fetch and its newest booked
 * booking, less the overlap. With neither, nothing: as far back as the bank goes. The last fetch
 * keeps an account with rare bookings from reaching months back (and the bank from asking for an
 * approval each time); the newest booking stands in until an account was fetched once.
 */
export function fetchFrom(newestBooking: string | null, fetchedAt: string | null): string | undefined {
    const points = [newestBooking, fetchedAt].filter((p): p is string => !!p).map((p) => Date.parse(p));
    if (points.length === 0) return undefined;
    return new Date(Math.max(...points) - OVERLAP_DAYS * 86_400_000).toISOString().slice(0, 10);
}

const KEEP_FINISHED_MS = 60 * 60_000;

/** What a fetch needs of the server. */
export interface SyncDeps {
    vault: Vault;
    notify: Notifier;
    connectors: ConnectorRegistry;
    clock: Clock;
}

export class SyncManager {
    private readonly runs = new Map<string, Run>();

    constructor(
        private readonly deps: SyncDeps,
        private readonly pollMs = 2000,
        /** How long a run waits for the user's TAN. */
        private readonly waitMs = WAIT_MS,
    ) {}

    /** True while a run of this user (or of anybody) is going on. */
    active(userId?: number): boolean {
        return [...this.runs.values()].some((r) => (r.api.status === "running" || r.api.status === "approval") && (userId === undefined || r.userId === userId));
    }

    list(userId: number): SyncRun[] {
        this.prune();
        return [...this.runs.values()].filter((r) => r.userId === userId).map((r) => r.api);
    }

    /** Starts runs for the logins the request covers; a login with a run going on keeps it. */
    start(
        db: Db,
        user: { id: number; name: string },
        userKey: Buffer,
        req: { accountId?: number; connectionId?: number; groupId?: number; accountIds?: number[]; pins?: Record<string, string>; ordersOnly?: boolean; psu?: { ipAddress: string; userAgent: string } },
    ): SyncRun[] {
        const targets = this.targets(db, user.id, req);
        return targets.map(({ login, accountIds }) => {
            const going = [...this.runs.values()].find((r) => r.loginId === login.id && (r.api.status === "running" || r.api.status === "approval"));
            if (going) return going.api;
            const conn = bank.requireConnection(db, login.connection_id);
            const run: Run = {
                api: {
                    id: randomUUID(), connectionId: conn.id, connectionName: conn.name, status: "running", challenge: null, accountIds,
                    newTransactions: 0, newAccounts: [], missingAccounts: [], consentEndedAccounts: [], ordersOnly: req.ordersOnly === true, ordersMessage: null, foreignCurrency: 0, unreadable: 0, incompleteAccounts: [], foreignAccounts: [], noBalanceAccounts: [], error: null, message: null, startedAt: new Date().toISOString(), finishedAt: null,
                },
                userId: user.id,
                userName: user.name,
                loginId: login.id,
                connector: bank.connectorOf(conn),
                key: Buffer.from(userKey),
                pin: req.pins?.[String(conn.id)],
                cancelled: false,
                wait: new UserWait<Outcome, "tan">(),
                operationId: null,
                psu: req.psu,
                site: conn.kind === "web" ? conn.web.site : undefined,
            };
            this.runs.set(run.api.id, run);
            void this.execute(run);
            return run.api;
        });
    }

    async tan(id: string, userId: number, tan: string): Promise<SyncRun> {
        const run = this.own(id, userId);
        const operationId = run.operationId;
        const w = operationId ? run.wait.take("tan") : null;
        if (!w || !operationId) throw new AppError("conflict", "no_tan_needed", "Dieser Abruf wartet auf keine TAN.");
        // The time limit is for the user; the bank's answer to the TAN may take longer
        w.stop();
        try {
            w.resolve((await this.client(run).call("operationTan", { id: operationId, body: { tan } })) as Outcome);
        } catch (e) {
            w.reject(e);
        }
        await sleep(0);
        return run.api;
    }

    async cancel(id: string, userId: number): Promise<void> {
        const run = this.own(id, userId);
        run.cancelled = true;
        run.wait.take()?.reject(new Cancelled());
        if (run.operationId) await this.client(run).call("cancelOperation", { id: run.operationId }).catch(() => undefined);
    }

    /**
     * The server locked: running fetches stop as if cancelled (their operation at the connector
     * ends too), and the runs, finished ones included, are forgotten.
     */
    clearOnLock(): void {
        for (const run of this.runs.values()) {
            if (run.api.status !== "running" && run.api.status !== "approval") continue;
            run.cancelled = true;
            run.wait.take()?.reject(new Cancelled());
            if (run.operationId) void this.client(run).call("cancelOperation", { id: run.operationId }).catch(() => undefined);
        }
        this.runs.clear();
    }

    // ---------- Inside a run ----------

    private own(id: string, userId: number): Run {
        const run = this.runs.get(id);
        if (!run || run.userId !== userId) throw new AppError("not_found", "not_found", "Abruf nicht gefunden");
        return run;
    }

    private client(run: Run): ConnectorClient {
        return this.deps.connectors.get(run.connector);
    }

    private kindOf(run: Run): BankConnectionKind {
        try {
            return bank.requireConnection(this.deps.vault.database, run.api.connectionId).kind;
        } catch {
            return "fints";
        }
    }

    private emit(run: Run): void {
        this.deps.notify.toUser(run.userId, { type: "sync", runs: this.list(run.userId) });
    }

    /**
     * Which logins and accounts a request covers, without closed accounts; refuses a closed account
     * and one without an own login. Web accesses have no orders: a run for the orders alone leaves
     * them out.
     */
    private targets(db: Db, userId: number, req: { accountId?: number; connectionId?: number; groupId?: number; accountIds?: number[]; ordersOnly?: boolean }): { login: bank.LoginRow; accountIds: number[] }[] {
        const all = this.loginTargets(db, userId, req);
        return req.ordersOnly ? all.filter((t) => !bank.isWeb(bank.requireConnection(db, t.login.connection_id))) : all;
    }

    private loginTargets(db: Db, userId: number, req: { accountId?: number; connectionId?: number; groupId?: number; accountIds?: number[]; ordersOnly?: boolean }): { login: bank.LoginRow; accountIds: number[] }[] {
        // The own login may reach accounts that are not released for the user
        const viewer = viewerOf(db, userId);
        if (req.accountId !== undefined) {
            requireAccess(viewer, req.accountId, "read");
            const row = bank.loginOfAccount(db, req.accountId, userId);
            if (!row) {
                const name = bank.connectionNameOf(db, req.accountId);
                if (name === undefined) throw new AppError("unprocessable", "not_bank_account", "Offline-Konten haben keinen Abruf.");
                throw new AppError("conflict", "no_own_login", `Keine eigene Anmeldung bei ${name}.`);
            }
            if (!isOpen(db, req.accountId)) throw accountClosed("Aufgelöste Konten werden nicht abgerufen.");
            return [{ login: row, accountIds: [req.accountId] }];
        }
        // A fetch without a target ("Alle abrufen") leaves out the logins the user took out of it
        const untargeted = req.groupId === undefined && req.accountIds === undefined;
        const logins =
            req.connectionId !== undefined
                ? [bank.requireLogin(db, req.connectionId, userId)]
                : bank.fetchableLogins(db, userId, req.ordersOnly !== true).filter((l) => !untargeted || l.in_fetch_all === 1);
        // A group or a list narrows each login to its accounts in it; bank accounts without an own login stay out
        let inGroup: (id: number) => boolean = () => true;
        if (req.groupId !== undefined && req.connectionId === undefined) {
            requireGroup(db, viewer, req.groupId);
            const ids = new Set(accountsInScope(db, viewer, `group:${req.groupId}`));
            inGroup = (id) => ids.has(id);
        } else if (req.accountIds !== undefined && req.connectionId === undefined) {
            const ids = new Set(req.accountIds);
            inGroup = (id) => ids.has(id);
        }
        return logins.map((login) => ({ login, accountIds: bank.fetchableAccountIds(db, login.id).filter((id) => inGroup(id) && can(viewer, id, "read")) })).filter((t) => t.accountIds.length > 0);
    }

    private async execute(run: Run): Promise<void> {
        let failed: { code: string; message: string } | null = null;
        try {
            await this.fetch(run);
        } catch (e) {
            failed = e instanceof Cancelled || run.cancelled ? { code: "cancelled", message: "Abgebrochen." } : errorOf(e, this.kindOf(run));
            // Nobody gave the TAN in time: end the operation (and its dialog) at the connector
            if (e instanceof Expired && run.operationId) await this.client(run).call("cancelOperation", { id: run.operationId }).catch(() => undefined);
        }
        await this.closeWeb(run);
        run.key.fill(0);
        run.pin = undefined;
        run.psu = undefined;
        run.wait.take()?.stop();
        run.operationId = null;
        Object.assign(run.api, { status: failed ? "error" : "done", challenge: null, error: failed?.code ?? null, message: failed?.message ?? null, finishedAt: new Date().toISOString() });
        try {
            const db = this.deps.vault.database;
            if (failed && failed.code !== "cancelled") {
                const status = failed.code === "pin_wrong" ? "pin_wrong" : failed.code === "consent_expired" ? "consent_needed" : failed.code === "pin_required" ? bank.loginById(db, run.loginId).status : "error";
                bank.setLoginStatus(db, run.loginId, status, failed.message.slice(0, 300));
            }
            logActivity(db, { userId: run.userId, userName: run.userName, deviceId: null }, failed ? "sync_failed" : "sync", run.api.connectionName, failed ? failed.message.slice(0, 200) : run.api.ordersOnly ? "Aufträge abgerufen" : summaryOf(run.api));
            // Rules give new bookings their categories, whose counts the category list shows
            this.deps.notify.changed("accounts", "transactions", "categories", "connections", "activity", "orders", "unread");
        } catch {
            // the database was locked meanwhile; the run's state is still reported
        }
        this.emit(run);
    }

    private async fetch(run: Run): Promise<void> {
        const db = () => this.deps.vault.database;
        const conn = bank.requireConnection(db(), run.api.connectionId);
        const client = this.deps.connectors.get(bank.connectorOf(conn));
        const kind = conn.kind;
        const psd2 = kind === "psd2";
        if (psd2) {
            // An approval past its end: no need to ask Enable Banking
            const until = bank.loginById(db(), run.loginId).consent_until;
            if (!until || Date.parse(until) <= this.deps.clock.now()) throw new AppError("conflict", "consent_expired", `Die Freigabe bei ${conn.name} ist abgelaufen. Bitte neu freigeben.`);
        }
        const login = (): ConnectorLogin | ReturnType<typeof bank.psd2Login> | ReturnType<typeof bank.webLogin> => {
            const row = bank.loginById(db(), run.loginId);
            if (kind === "psd2") return bank.psd2Login(row, run.key);
            if (kind === "web") return bank.webLogin(row, run.key);
            if (row.save_pin === 0 && !run.pin) throw new AppError("conflict", "pin_required", "Bitte die PIN eingeben.");
            return bank.connectorLogin(row, run.key, run.pin);
        };
        /** PSD2 and web accesses have their own routes for the same data, and no card or order routes. */
        const OWN_ROUTES = {
            psd2: { accounts: "psd2Accounts", balances: "psd2Balances", transactions: "psd2Transactions" },
            web: { accounts: "webAccounts", balances: "webBalances", transactions: "webTransactions" },
        } as const;
        const routes = kind === "fints" ? null : OWN_ROUTES[kind];
        const head = (): object =>
            conn.kind === "web"
                ? { site: conn.web.site, login: login() }
                : { bank: conn.kind === "psd2" ? conn.psd2 : bank.fintsBank(conn), login: login(), ...(psd2 && run.psu ? { psu: run.psu } : {}) };

        /** One connector call; waits through approvals; stores the state it returns. */
        const call: Call = async <T>(route: Route, extra: object): Promise<T> => {
            if (run.cancelled) throw new Cancelled();
            if (routes && !(route in routes)) throw new AppError("bank", "connector_error", psd2 ? "Über PSD2 gibt es diesen Abruf nicht." : "Über das Online-Banking gibt es diesen Abruf nicht.");
            const target = routes ? routes[route as keyof typeof routes] : route;
            const body = { ...head(), ...extra };
            let out = (await client.call(target, { body: body as never })) as Outcome;
            while (out.status === "approval") out = await this.approval(run, client, out);
            return bank.takeOutcome(db(), run.loginId, run.key, out) as T;
        };

        const targets = await this.syncAccounts(run, conn, psd2, call);
        if (!run.api.ordersOnly) await this.fetchBookings(run, targets, call);
        await this.fetchOrders(run, targets, call);
        bank.markLoginFetched(db(), run.loginId, run.api.ordersOnly, new Date().toISOString());
    }

    /** Accounts: notices new and missing ones, refreshes how to address them; returns the ones to fetch. */
    private async syncAccounts(run: Run, conn: bank.Connection, psd2: boolean, call: Call): Promise<Target[]> {
        const db = () => this.deps.vault.database;
        const { accounts } = await call<{ accounts: ConnectorAccount[] }>("accounts", {});
        const now = new Date().toISOString();
        for (const r of bank.linkedAccounts(db(), run.loginId)) {
            const acc = accounts.find((a) => a.externalId === r.externalId);
            if (acc) bank.takeOverAccount(db(), conn.id, run.loginId, acc, {});
            // That the bank no longer lists a closed account is no news
            else if (isOpen(db(), r.accountId)) {
                bank.markMissing(db(), run.loginId, r.accountId, now);
                run.api.missingAccounts.push(r.accountId);
            }
        }
        run.api.newAccounts = accounts
            .filter((a) => bank.isSupported(a) && bank.accountIdOf(db(), conn.id, a.externalId) === null && !bank.isIgnored(db(), conn.id, a.externalId) && bank.heldBy(db(), conn.id, a) === null)
            .map((a) => a.name);
        this.emit(run);

        const targets = run.api.accountIds
            .filter((id) => !run.api.missingAccounts.includes(id) && isOpen(db(), id))
            .map((id) => {
                const row = bank.fetchTarget(db(), run.loginId, id);
                if (!row) return null;
                // Taken over by an earlier version: its amounts would count as euro
                if (!isEuro(row.currency)) {
                    run.api.foreignAccounts.push(id);
                    return null;
                }
                // PSD2: the approval of this account has ended, while another one of the access holds
                if (psd2 && row.consentUntil && Date.parse(row.consentUntil) <= this.deps.clock.now()) {
                    run.api.consentEndedAccounts.push(id);
                    return null;
                }
                return { id, externalId: row.externalId, kind: row.kind, ref: row.ref, caps: row.caps };
            })
            .filter((t): t is NonNullable<typeof t> => t !== null);
        if (run.api.consentEndedAccounts.length || run.api.foreignAccounts.length) this.emit(run);
        return targets;
    }

    /** Balances and bookings of the accounts. */
    private async fetchBookings(run: Run, targets: readonly Target[], call: Call): Promise<void> {
        const db = () => this.deps.vault.database;
        // Balances of all accounts in one call
        // A credit card whose bookings come with their own balance (FinTS card transactions) needs no call here
        const withBalance = targets.filter((t) => t.caps.balance && !(t.kind === "credit_card" && t.caps.cardTransactions));
        const balances = withBalance.length ? (await call<{ balances: ConnectorBalance[] }>("balances", { accounts: withBalance.map((t) => t.ref) })).balances : [];
        // By the account each one names, never by its place: a connector leaves out accounts without a balance
        const balanceOf = new Map(balances.map((b) => [b.externalId, b]));

        for (const t of targets) {
            // Closed while the run went on
            if (!isOpen(db(), t.id)) continue;
            const newest = newestBankDay(db(), t.id);
            const { transactionsFetchedAt: fetchedAt, refetch } = syncState(db(), t.id);
            const refetchAll = refetch === "all";
            const refetchFrom = refetchAll ? null : refetch;
            // Once from the start, when stored bookings are to learn something new (see migration 0016);
            // once from a day, when the connector brings something new for a time fetched before (0031).
            // A bank that changes the status of booked bookings later (PayPal: rejected once refunded) is
            // fetched from the oldest booking it delivered, each time: never into a time only an import covered.
            const oldest = t.caps.restatesBookings ? oldestBankDay(db(), t.id) : null;
            const regular = oldest ?? fetchFrom(newest, fetchedAt);
            const from = refetchAll ? undefined : refetchFrom && (!regular || refetchFrom < regular) ? refetchFrom : regular;
            let txs: ConnectorTransaction[] = [];
            let losses: Losses = {};
            let balance = (withBalance.includes(t) && t.externalId !== null && balanceOf.get(t.externalId)) || null;
            const fetchesBookings = (t.kind === "credit_card" && !!t.caps.cardTransactions) || !!t.caps.transactions;
            if (t.kind === "credit_card" && t.caps.cardTransactions) {
                const r = await call<{ transactions: ConnectorTransaction[]; balance: ConnectorBalance | null } & Losses>("cardTransactions", { account: t.ref, ...(from ? { from } : {}) });
                txs = r.transactions;
                losses = r;
                balance = r.balance;
            } else if (t.caps.transactions) {
                const r = await call<{ transactions: ConnectorTransaction[]; foreignCurrency?: number } & Losses>("transactions", { account: t.ref, ...(from ? { from } : {}) });
                txs = r.transactions;
                losses = r;
                run.api.foreignCurrency += r.foreignCurrency ?? 0;
            }
            // Data that comes after an approval has not been checked against the contract yet
            const checked = ConnectorTransaction.array().safeParse(txs);
            if (!checked.success) throw new ConnectorCallError("internal", "Die Antwort des Konnektors passt nicht zum Vertrag.");
            if (!isOpen(db(), t.id)) continue;
            // The account is kept in euro: nothing else may count in it
            const inEuro = checked.data.filter((x) => isEuro(x.currency));
            run.api.foreignCurrency += checked.data.length - inEuro.length;
            if (balance && !isEuro(balance.currency)) balance = null;
            const incomplete = losses.incomplete === true;
            const result = applyFetch(db(), t.id, inEuro, balance, run.userId, { refetchAll, byReference: !!t.caps.restatesBookings, incomplete });
            run.api.unreadable += losses.unreadable ?? 0;
            if (incomplete) {
                run.api.incompleteAccounts.push(t.id);
                markTransactionsIncomplete(db(), t.id, from);
            } else if (fetchesBookings) {
                // The start of the run: what the bank booked while it waited for an approval is not passed over
                markTransactionsFetched(db(), t.id, run.api.startedAt);
            }
            run.api.newTransactions += result.newTransactions;
            // A balance was asked for and did not come: the account keeps its older one. Only worth a
            // note where the bank gave one before; an account it never gives one for has none to miss.
            const asked = withBalance.includes(t) || (t.kind === "credit_card" && !!t.caps.cardTransactions);
            if (asked && balance === null && hasBalances(db(), t.id)) run.api.noBalanceAccounts.push(t.id);
            this.emit(run);
        }
    }

    /**
     * Orders: the bank's list replaces ours. Along with the bookings only where the bank wants no
     * approval for it, and a failure here does not fail the run.
     */
    private async fetchOrders(run: Run, targets: readonly Target[], call: Call): Promise<void> {
        const db = () => this.deps.vault.database;
        const failures: string[] = [];
        for (const t of targets) {
            const lists = [
                {
                    on: !!t.caps.standingOrders && (run.api.ordersOnly || !t.caps.standingOrdersTan),
                    fetch: async () => {
                        const { orders } = await call<{ orders: ConnectorStandingOrder[] }>("standingOrders", { account: t.ref });
                        if (!isOpen(db(), t.id)) return;
                        replaceStandingOrders(db(), t.id, orders);
                        resolveOrderTransfers(db(), t.id, "standing", this.deps.clock.now());
                    },
                },
                {
                    on: !!t.caps.scheduledTransfers && (run.api.ordersOnly || !t.caps.scheduledTransfersTan),
                    fetch: async () => {
                        const { orders } = await call<{ orders: ConnectorScheduledTransfer[] }>("scheduledTransfers", { account: t.ref });
                        if (!isOpen(db(), t.id)) return;
                        replaceScheduledTransfers(db(), t.id, orders);
                        resolveOrderTransfers(db(), t.id, "scheduled", this.deps.clock.now());
                    },
                },
            ].filter((l) => l.on);
            if (lists.length === 0 || !isOpen(db(), t.id)) continue;
            try {
                for (const l of lists) await l.fetch();
                if (isOpen(db(), t.id)) markOrdersFetched(db(), t.id);
            } catch (e) {
                if (e instanceof Cancelled || run.cancelled || run.api.ordersOnly) throw e;
                failures.push(errorOf(e).message);
            }
            this.emit(run);
        }
        if (failures.length) run.api.ordersMessage = `Die Aufträge konnten nicht abgerufen werden: ${failures[0]}`;
    }

    /** Waits for an approval: queries a decoupled one, or waits for the user's TAN. */
    private async approval(run: Run, client: ConnectorClient, out: Extract<Outcome, { status: "approval" }>): Promise<Outcome> {
        run.operationId = out.operationId;
        Object.assign(run.api, { status: "approval", challenge: out.challenge });
        this.emit(run);
        const next = out.challenge.decoupled ? await pollDecoupled(client, out.operationId, this.pollMs, () => run.cancelled) : await run.wait.wait("tan", this.waitMs);
        if (next.status === "done") {
            run.operationId = null;
            Object.assign(run.api, { status: "running", challenge: null });
            this.emit(run);
        }
        return next;
    }

    /**
     * Web access: signs out of the online banking at the end of the run, and forgets the key of the
     * session. Never fails the run; the connector also ends an unused session on its own.
     */
    private async closeWeb(run: Run): Promise<void> {
        if (!run.site) return;
        try {
            const db = this.deps.vault.database;
            const state = bank.readState(bank.loginById(db, run.loginId), run.key);
            bank.clearConnectorState(db, run.loginId);
            if (state) await this.client(run).call("webClose", { body: { site: run.site, state } });
        } catch {
            // locked meanwhile, or the connector is gone: the session runs out at the bank
        }
    }

    private prune(): void {
        const limit = this.deps.clock.now() - KEEP_FINISHED_MS;
        for (const [id, r] of this.runs) if (r.api.finishedAt && Date.parse(r.api.finishedAt) < limit) this.runs.delete(id);
    }
}

function errorOf(e: unknown, kind: BankConnectionKind = "fints"): { code: string; message: string } {
    if (e instanceof AppError) return { code: e.code, message: e.message };
    if (e instanceof Expired) return { code: "expired", message: "Die Freigabe ist abgelaufen: Es kam keine TAN." };
    if (e instanceof ConnectorCallError) {
        const codes = bankCodeText(e);
        const bankText = codes ? ` (${codes})` : "";
        if (e.code === "pin_wrong") return { code: "pin_wrong", message: kind === "fints" ? `Die Bank hat die PIN abgelehnt oder den Zugang gesperrt${bankText}.` : e.message };
        // The call and the field the connector did not know, never a value
        if (e.code === "site_changed") return { code: e.code, message: `${e.message}${bankText}` };
        if (e.code === "operation_unknown") return { code: "expired", message: "Die Freigabe ist abgelaufen." };
        return { code: e.code, message: e.message };
    }
    return { code: "internal", message: "Der Abruf ist fehlgeschlagen." };
}
