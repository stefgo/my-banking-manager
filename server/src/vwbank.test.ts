// Web accesses (online banking, read only): the real VW Bank connector embedded in the server,
// against the simulated VW Bank (made-up data in the form the bank sends), never the real bank.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectorClient } from "./connectors/client.js";
import { createEmbeddedConnector } from "@mbm/connector-vwbank/embedded";
import { FAKE_PASSWORD, FAKE_USER, fakeBooking, fakeVwBank, type FakeVwBank } from "@mbm/connector-vwbank/testing";
import type { Account, BankConnection, BankLogin, OfferedAccount, SyncRun } from "@mbm/shared";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

type Api = Awaited<ReturnType<typeof setUpSignedIn>>["api"];

const NOW = Date.parse("2026-12-16T10:00:00Z");
const login = { userName: FAKE_USER, password: FAKE_PASSWORD };

let t: TestApp;
let vw: FakeVwBank;
let api: Api;
/** The connector's clock. */
let now = NOW;

beforeEach(async () => {
    now = NOW;
    vw = fakeVwBank();
    t = await createTestApp(
        { connectors: { vwbank: { embedded: true } }, bankPollMs: 50 },
        { loadEmbeddedConnectors: { vwbank: () => createEmbeddedConnector({}, { fetch: vw.fetch, now: () => now, pollMs: 0 }) } },
    );
    ({ api } = await setUpSignedIn(t));
});
afterEach(() => t.close());

/** The VW Bank access with the own login; answers with the connection id. */
async function access(): Promise<number> {
    const conn = await api<BankConnection>("POST", "/api/web/connections", { site: "vwbank" });
    expect(conn.status, JSON.stringify(conn.body)).toBe(200);
    const set = await api<BankLogin>("PUT", `/api/bank-connections/${conn.body.id}/web-login`, login);
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    return conn.body.id;
}

type Step = { status: "approval"; operationId: string } | { status: "done"; data: { accounts: OfferedAccount[] } };

/** Lists the accounts with the approval in the app, and takes over all of them. */
async function takeOverAll(id: number): Promise<number[]> {
    const first = await api<Step>("POST", `/api/bank-connections/${id}/login/accounts`);
    expect(first.body.status).toBe("approval");
    if (first.body.status !== "approval") throw new Error("no approval");
    vw.approve();
    const done = await api<Step>("GET", `/api/bank-operations/${first.body.operationId}`);
    expect(done.body.status, JSON.stringify(done.body)).toBe("done");
    if (done.body.status !== "done") throw new Error("not done");
    const taken = await api<{ created: number[] }>("POST", `/api/bank-connections/${id}/accounts`, { accounts: done.body.data.accounts.map((a) => ({ externalId: a.externalId })) });
    expect(taken.status).toBe(200);
    return taken.body.created;
}

/** Waits until the run is no longer running; approves in the app when it asks (unless `approve` is false). */
async function runUntilDone(started: SyncRun, approve: (() => void) | null = () => vw.approve()): Promise<SyncRun> {
    for (let i = 0; i < 400; i++) {
        const { body: runs } = await api<SyncRun[]>("GET", "/api/sync");
        const run = runs.find((r) => r.id === started.id)!;
        if (run.status === "approval" && approve) approve();
        else if (run.status !== "running" && run.status !== "approval") return run;
        await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("run did not finish");
}

async function sync(body: object = {}, approve?: (() => void) | null): Promise<SyncRun[]> {
    const started = await api<SyncRun[]>("POST", "/api/sync", body);
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    return Promise.all(started.body.map((r) => runUntilDone(r, approve)));
}

const state = () => (t.vault.database.prepare("SELECT sealed_connector_state AS s FROM bank_logins").get() as { s: string | null }).s;

describe("web access", () => {
    it("creates one access per online banking and keeps FinTS and PSD2 steps away from it", async () => {
        const a = await api<BankConnection>("POST", "/api/web/connections", { site: "vwbank" });
        const b = await api<BankConnection>("POST", "/api/web/connections", { site: "vwbank" });
        expect(a.status).toBe(200);
        expect(b.body.id).toBe(a.body.id);
        expect(a.body).toMatchObject({ kind: "web", web: { site: "vwbank" }, name: "VW Bank", bankName: "Volkswagen Bank", myLogin: null });
        const db = t.vault.database;
        expect(db.prepare("SELECT connection_id AS id, site FROM web_connections").all()).toEqual([{ id: a.body.id, site: "vwbank" }]);
        expect(db.prepare("SELECT connector FROM bank_connections").all()).toEqual([{ connector: "web" }]);
        expect((await api("PUT", `/api/bank-connections/${a.body.id}/login`, { loginName: "x", pin: "1" })).status).toBe(409);
        expect((await api("PUT", `/api/bank-connections/${a.body.id}/login/tan-method`, { tanMethod: "942" })).status).toBe(409);
        expect((await api("POST", `/api/bank-connections/${a.body.id}/consent`, { redirectUrl: "http://localhost/bank-callback" })).status).toBe(409);
    });

    it("is refused without its connector", async () => {
        const bare = await createTestApp();
        try {
            const { api: other } = await setUpSignedIn(bare);
            const res = await other<{ error: string }>("POST", "/api/web/connections", { site: "vwbank" });
            expect(res.status).toBe(503);
            expect(res.body.error).toBe("connector_unavailable");
        } finally {
            await bare.close();
        }
    });

    it("keeps user name and password sealed and shows only a hint", async () => {
        const id = await access();
        const { body } = await api<BankConnection[]>("GET", "/api/bank-connections");
        expect(body[0]).toMatchObject({ kind: "web", myLogin: { kind: "web", loginHint: "••••piel", status: "setup" } });
        const row = t.vault.database.prepare("SELECT sealed_credentials AS c FROM bank_logins").get() as { c: string };
        expect(row.c).not.toContain(FAKE_PASSWORD);
        expect(row.c).not.toContain(FAKE_USER);
        // A FinTS step on a web login is refused
        expect((await api("PATCH", `/api/bank-connections/${id}/login`, { pin: "1" })).status).toBe(409);
    });

    it("lists the accounts with one approval and signs out afterwards", async () => {
        const id = await access();
        const first = await api<Step>("POST", `/api/bank-connections/${id}/login/accounts`);
        expect(first.body).toMatchObject({ status: "approval", challenge: { decoupled: true } });
        if (first.body.status !== "approval") throw new Error("no approval");
        // Not approved yet: still waiting
        expect((await api<Step>("GET", `/api/bank-operations/${first.body.operationId}`)).body.status).toBe("approval");
        vw.approve();
        const done = await api<Step>("GET", `/api/bank-operations/${first.body.operationId}`);
        expect(done.body.status).toBe("done");
        if (done.body.status !== "done") throw new Error("not done");
        expect(done.body.data.accounts.map((a) => ({ iban: a.iban, kind: a.kind, supported: a.supported }))).toEqual([
            { iban: "DE02120300000000202051", kind: "savings", supported: true },
            { iban: "DE02500105170137075030", kind: "savings", supported: true },
        ]);
        expect(done.body.data.accounts[0]!.capabilities).toMatchObject({ transactions: true, transfer: false, standingOrders: false });
        expect(vw.openSessions()).toBe(0);
        expect(state()).toBeNull();
    });

    it("fetches balances and bookings in one run with one approval, and signs out at its end", async () => {
        const id = await access();
        const [tagesgeld] = await takeOverAll(id);
        const checksBefore = vw.calls.filter((c) => c.path.endsWith("/check")).length;
        const [run] = await sync();
        expect(run).toMatchObject({ status: "done", error: null, newTransactions: 3, newAccounts: [], missingAccounts: [] });
        expect(vw.calls.filter((c) => c.path.endsWith("/check")).length).toBe(checksBefore + 1);
        expect(vw.openSessions()).toBe(0);
        expect(state()).toBeNull();
        const balance = (t.vault.database.prepare("SELECT amount FROM balance_points WHERE account_id = ? ORDER BY fetched_at DESC LIMIT 1").get(tagesgeld) as { amount: number }).amount;
        expect(balance).toBe(501_234);
        const { body: conns } = await api<BankConnection[]>("GET", "/api/bank-connections");
        expect(conns[0]!.myLogin).toMatchObject({ status: "ready", lastError: null });
        // Again: the same bookings are not taken over twice
        const [again] = await sync();
        expect(again).toMatchObject({ status: "done", newTransactions: 0 });
    });

    it("gives no account the balance of another when the bank sends none for the first", async () => {
        const id = await access();
        const [first, second] = await takeOverAll(id);
        const points = () => t.vault.database.prepare("SELECT account_id AS id, amount FROM balance_points ORDER BY account_id").all() as { id: number; amount: number }[];
        const account = vw.accounts[0]!.account;
        const balance = account.Balance;
        account.Balance = "";
        // No balance before: nothing to miss
        expect((await sync())[0]).toMatchObject({ status: "done", noBalanceAccounts: [] });
        expect(points().map((p) => p.id)).toEqual([second]);

        // Once it had one, the account keeps it and is named
        account.Balance = balance;
        await sync();
        const kept = points();
        expect(kept.map((p) => p.id)).toEqual([first, second]);
        expect(kept[0]!.amount).not.toBe(kept[1]!.amount);
        account.Balance = "";
        expect((await sync())[0]).toMatchObject({ status: "done", noBalanceAccounts: [first] });
        expect(points()).toEqual(kept);
    });

    it("takes a booking dated after today as pending, without counting it twice, and as booked on its day", async () => {
        const id = await access();
        const [tagesgeld] = await takeOverAll(id);
        await sync();
        // Saturday: an instant credit, in the balance at once, dated Monday
        now = Date.parse("2026-12-19T12:00:00Z");
        const account = vw.accounts[0]!;
        account.account.Balance = "5112.34";
        account.account.DateOfAccountBalance = "2026-12-18T23:00:00.0000000Z";
        account.cashflow.push(
            fakeBooking({
                PostingDate: "2026-12-20T23:00:00.0000000Z",
                ValueDate: "2026-12-18T23:00:00.0000000Z",
                CreditAmount: "100.00",
                TransactionTypeDescription: "Gutschrift Echtzeit",
                ReferenceAccount: { Iban: "DE89370400440532013000", Bic: "COBADEFFXXX", AccountNumber: "", BankCode: "", AccountHolder: "Alex Beispiel" },
                PaymentMethod: "Sepa",
            }),
        );
        const db = t.vault.database;
        const credit = () => db.prepare("SELECT id, status FROM transactions_full WHERE account_id = ? AND amount = 10000 AND deleted_at IS NULL").all(tagesgeld) as { id: number; status: string }[];
        const shown = async () => (await api<Account[]>("GET", "/api/accounts")).body.find((a) => a.id === tagesgeld)!;
        const point = () => db.prepare("SELECT day, amount FROM balance_points WHERE account_id = ? ORDER BY fetched_at DESC, day DESC LIMIT 1").get(tagesgeld);

        expect((await sync())[0]).toMatchObject({ status: "done" });
        const [pending] = credit();
        expect(pending).toMatchObject({ status: "pending" });
        expect(point()).toEqual({ day: "2026-12-19", amount: 501_234 });
        expect(await shown()).toMatchObject({ balance: 511_234, pendingSum: 10_000, pendingCount: 1 });

        // Monday: booked
        now = Date.parse("2026-12-21T10:00:00Z");
        account.account.DateOfAccountBalance = "2026-12-20T23:00:00.0000000Z";
        expect((await sync())[0]).toMatchObject({ status: "done" });
        expect(credit()).toEqual([{ id: pending!.id, status: "booked" }]);
        expect(point()).toEqual({ day: "2026-12-21", amount: 511_234 });
        expect(await shown()).toMatchObject({ balance: 511_234, pendingSum: 0, pendingCount: 0 });
    });

    it("takes part in fetching all, but not in fetching the orders alone; no transfers from it", async () => {
        const id = await access();
        await takeOverAll(id);
        const runs = await sync({});
        expect(runs).toHaveLength(1);
        const orders = await api<SyncRun[]>("POST", "/api/orders/fetch", {});
        expect(orders.status).toBe(200);
        expect(orders.body).toEqual([]);
        const transfers = await api<unknown[]>("GET", "/api/transfers/accounts");
        expect(transfers.body).toEqual([]);
    });

    it("marks the login when the bank refuses user name or password", async () => {
        const id = await access();
        await takeOverAll(id);
        expect((await api("PUT", `/api/bank-connections/${id}/web-login`, { userName: FAKE_USER, password: "falsch" })).status).toBe(200);
        const [run] = await sync({ connectionId: id }, null);
        expect(run).toMatchObject({ status: "error", error: "pin_wrong", message: expect.stringContaining("Benutzername und Passwort") });
        const { body: conns } = await api<BankConnection[]>("GET", "/api/bank-connections");
        expect(conns[0]!.myLogin).toMatchObject({ status: "pin_wrong" });
        // The refused password goes out no more
        const calls = vi.spyOn(ConnectorClient.prototype, "call");
        const [again] = await sync({}, null);
        expect(again).toMatchObject({ status: "error", error: "pin_wrong", message: expect.stringContaining("nicht noch einmal") });
        expect(await api<{ error: string }>("POST", `/api/bank-connections/${id}/login/accounts`, {})).toMatchObject({ status: 409, body: { error: "pin_wrong" } });
        expect(calls.mock.calls.filter(([route]) => route !== "webClose")).toEqual([]);
        calls.mockRestore();
        // Setting them anew makes the login ready again
        const set = await api<BankLogin>("PUT", `/api/bank-connections/${id}/web-login`, login);
        expect(set.body).toMatchObject({ status: "ready" });
    });

    it("ends the run when the approval is refused in the app", async () => {
        const id = await access();
        await takeOverAll(id);
        const [run] = await sync({ connectionId: id }, () => vw.reject());
        expect(run).toMatchObject({ status: "error", error: "bank_error" });
        expect(vw.openSessions()).toBe(0);
    });

    it("names the call and the field when the online banking answers differently, never a value", async () => {
        const id = await access();
        await takeOverAll(id);
        vw.override("GET /AccountListService/accountlist", () => new Response(JSON.stringify({ Konten: [{ Iban: "DE02120300000000202051" }] }), { status: 200, headers: { "content-type": "application/json" } }));
        const [run] = await sync({ connectionId: id });
        expect(run).toMatchObject({ status: "error", error: "site_changed" });
        expect(run!.message).toContain("accountlist");
        expect(run!.message).not.toContain("DE02120300000000202051");
        expect(vw.openSessions()).toBe(0);
    });

    it("deletes the access with its login and site", async () => {
        const id = await access();
        await takeOverAll(id);
        expect((await api("DELETE", `/api/bank-connections/${id}?accounts=keep`, { password: "sehr-geheimes-passwort" })).status).toBe(200);
        const db = t.vault.database;
        expect(db.prepare("SELECT (SELECT count(*) FROM web_connections) AS site, (SELECT count(*) FROM bank_logins) AS logins, (SELECT count(*) FROM accounts WHERE connection_id IS NULL) AS offline").get()).toEqual({ site: 0, logins: 0, offline: 2 });
    });
});
