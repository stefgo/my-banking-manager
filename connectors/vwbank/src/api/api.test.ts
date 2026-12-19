import { afterEach, describe, expect, it } from "vitest";
import { ConnectorAccount, ConnectorError, ConnectorTransaction } from "@mbm/shared";
import { ALLOWED } from "../http.js";
import { FAKE_PASSWORD, FAKE_USER, fakeBooking, fakeVwBank, type FakeVwBank } from "../testing/index.js";
import { buildApi } from "./server.js";

const login = { userName: FAKE_USER, password: FAKE_PASSWORD };
const site = "vwbank";
const TAGESGELD = { accountNumber: "0001234567", iban: "DE02120300000000202051" };
const FESTGELD = { accountNumber: "0007654321", iban: "DE02500105170137075030" };

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
    await close?.();
    close = null;
});

function setup(o: { approvalMs?: number; idleMs?: number } = {}) {
    const bank = fakeVwBank();
    const clock = { t: Date.parse("2026-12-16T10:00:00Z") };
    const { app, store } = buildApi({ version: "1.2.3", fetch: bank.fetch, now: () => clock.t, pollMs: 0, ...o });
    close = () => app.close();
    const post = async (url: string, payload: unknown) => {
        const res = await app.inject({ method: "POST", url, payload: payload as object });
        return { status: res.statusCode, body: res.json() as Record<string, unknown> };
    };
    const get = async (url: string) => {
        const res = await app.inject({ method: "GET", url });
        return { status: res.statusCode, body: res.json() as Record<string, unknown> };
    };
    const del = async (url: string) => (await app.inject({ method: "DELETE", url })).statusCode;
    const checks = (b: FakeVwBank) => b.calls.filter((c) => c.path.endsWith("/check")).length;
    /** Signs in with the approval and returns the state of the open session. */
    const signIn = async (): Promise<string> => {
        const first = await post("/v1/web/accounts", { site, login });
        bank.approve();
        const res = await get(`/v1/operations/${String(first.body.operationId)}`);
        return String(res.body.state);
    };
    return { app, bank, clock, store, post, get, del, checks: () => checks(bank), signIn };
}

describe("info", () => {
    it("names the site and that it only reads", async () => {
        const { get } = setup();
        expect((await get("/v1/info")).body).toEqual({ name: "vwbank", version: "1.2.3", productConfigured: true, capabilities: ["accounts", "balances", "transactions", "web"], sites: ["vwbank"] });
    });

    it("has no route to pay or for orders", async () => {
        const { post } = setup();
        for (const url of ["/v1/transfers", "/v1/standing-orders/list", "/v1/scheduled-transfers/create", "/v1/accounts", "/v1/psd2/accounts"]) expect((await post(url, {})).status).toBe(404);
    });
});

describe("a fetch run", () => {
    it("asks for the approval once, then reads accounts, balances and bookings in the same session", async () => {
        const { bank, post, get, checks } = setup();
        const first = await post("/v1/web/accounts", { site, login });
        expect(first.body).toMatchObject({ status: "approval", challenge: { decoupled: true, text: "Bitte die Anmeldung in der App der VW Bank freigeben.", methodName: "Freigabe in der App" } });
        const op = `/v1/operations/${String(first.body.operationId)}`;
        expect((await get(op)).body.status).toBe("approval");

        bank.approve();
        const done = await get(op);
        expect(done.body.status).toBe("done");
        const state = String(done.body.state);
        expect(state).toMatch(/^[\w-]{32}$/);
        const accounts = ConnectorAccount.array().parse((done.body.data as { accounts: unknown }).accounts);
        expect(accounts.map((a) => [a.accountNumber, a.kind, a.capabilities.transfer, a.capabilities.standingOrders])).toEqual([
            ["0001234567", "savings", false, false],
            ["0007654321", "savings", false, false],
        ]);

        const balances = await post("/v1/web/balances", { site, login: { ...login, state }, accounts: [TAGESGELD, FESTGELD] });
        expect(balances.body).toMatchObject({ status: "done", state, data: { balances: [{ externalId: TAGESGELD.iban, booked: 501234 }, { externalId: FESTGELD.iban, booked: 1000000 }] } });

        const txs = await post("/v1/web/transactions", { site, login: { ...login, state }, account: TAGESGELD, from: "2026-11-01" });
        expect(txs.body.status).toBe("done");
        const list = ConnectorTransaction.array().parse((txs.body.data as { transactions: unknown }).transactions);
        expect(list.map((t) => [t.bookingDate, t.amount, t.remittance])).toEqual([
            ["2026-12-01", 1234, "Zinsen November"],
            ["2026-12-02", -25050, "Umbuchung"],
        ]);
        // One login for the whole run
        expect(checks()).toBe(1);

        expect((await post("/v1/web/close", { site, state })).body).toEqual({ ok: true });
        expect(bank.openSessions()).toBe(0);
        // Every call stayed on the list
        for (const c of bank.calls) expect(ALLOWED as readonly string[]).toContain(`${c.method} ${c.path}`);
    });

    it("signs in anew after the close", async () => {
        const { post, signIn, checks } = setup();
        const state = await signIn();
        await post("/v1/web/close", { site, state });
        expect((await post("/v1/web/balances", { site, login: { ...login, state }, accounts: [TAGESGELD] })).body.status).toBe("approval");
        expect(checks()).toBe(2);
    });

    it("reaches back at most 365 days, and 30 days ahead for bookings dated after today", async () => {
        const { bank, post, signIn } = setup();
        const state = await signIn();
        const cashflowCalls = () => bank.calls.filter((c) => c.path === "/CashFlowService/cashflow/list/get").map((c) => c.body);
        await post("/v1/web/transactions", { site, login: { ...login, state }, account: TAGESGELD, from: "2020-01-01" });
        expect(cashflowCalls()).toEqual([
            { accountNumber: TAGESGELD.accountNumber, dateFrom: "2025-12-15T23:00:00.000Z", dateTo: "2026-12-15T23:00:00.000Z" },
            { accountNumber: TAGESGELD.accountNumber, dateFrom: "2026-12-16T23:00:00.000Z", dateTo: "2027-01-14T23:00:00.000Z" },
        ]);
        // The days ahead once per session
        await post("/v1/web/transactions", { site, login: { ...login, state }, account: TAGESGELD });
        expect(cashflowCalls()).toHaveLength(3);
        expect(cashflowCalls()[2]).toMatchObject({ dateFrom: "2025-12-15T23:00:00.000Z" });
    });

    it("refuses an account the access does not reach", async () => {
        const { post, signIn } = setup();
        const state = await signIn();
        const res = await post("/v1/web/transactions", { site, login: { ...login, state }, account: { accountNumber: "999" } });
        expect([res.status, res.body.error]).toEqual([422, "not_supported"]);
    });
});

describe("bookings dated after today", () => {
    /** An instant credit today (2026-12-16) the bank dates two days ahead; its balance holds it at once. */
    function futureCredit(bank: FakeVwBank): void {
        const tagesgeld = bank.accounts[0]!;
        tagesgeld.account.Balance = "5112.34";
        tagesgeld.cashflow.push(
            fakeBooking({
                PostingDate: "2026-12-17T23:00:00.0000000Z",
                ValueDate: "2026-12-15T23:00:00.0000000Z",
                CreditAmount: "100.00",
                TransactionTypeDescription: "Gutschrift Echtzeit",
                ReferenceAccount: { Iban: "DE89370400440532013000", Bic: "COBADEFFXXX", AccountNumber: "", BankCode: "", AccountHolder: "Alex Beispiel" },
                PaymentMethod: "Sepa",
            }),
        );
    }

    it("come as pending, whatever the start; the booked balance leaves them out", async () => {
        const { bank, post, signIn } = setup();
        futureCredit(bank);
        const state = await signIn();
        const balances = await post("/v1/web/balances", { site, login: { ...login, state }, accounts: [TAGESGELD, FESTGELD] });
        expect(balances.body).toMatchObject({ data: { balances: [{ booked: 501234, pending: 10000 }, { booked: 1000000, pending: null }] } });
        const txs = await post("/v1/web/transactions", { site, login: { ...login, state }, account: TAGESGELD, from: "2026-12-10" });
        const list = ConnectorTransaction.array().parse((txs.body.data as { transactions: unknown }).transactions);
        expect(list.map((t) => [t.bookingDate, t.valueDate, t.amount, t.status])).toEqual([["2026-12-18", "2026-12-16", 10000, "pending"]]);
    });

    it("do not come for a period that ends before today", async () => {
        const { bank, post, signIn } = setup();
        futureCredit(bank);
        const state = await signIn();
        const txs = await post("/v1/web/transactions", { site, login: { ...login, state }, account: TAGESGELD, from: "2026-11-01", to: "2026-12-10" });
        expect((txs.body.data as { transactions: { status: string }[] }).transactions.map((t) => t.status)).toEqual(["booked", "booked"]);
    });
});

describe("the session", () => {
    it("belongs to the login it was opened with", async () => {
        const { bank, post, signIn } = setup();
        const state = await signIn();
        const other = await post("/v1/web/accounts", { site, login: { userName: FAKE_USER, password: "anderes", state } });
        expect([other.status, other.body.error]).toEqual([422, "pin_wrong"]);
        expect(bank.openSessions()).toBe(1);
    });

    it("ends after a while without use and is signed out", async () => {
        const { bank, clock, post, signIn, checks } = setup({ idleMs: 60_000 });
        const state = await signIn();
        clock.t += 61_000;
        expect((await post("/v1/web/balances", { site, login: { ...login, state }, accounts: [TAGESGELD] })).body.status).toBe("approval");
        expect(checks()).toBe(2);
        await new Promise((r) => setTimeout(r, 0));
        expect(bank.openSessions()).toBe(0);
    });

    it("signs in anew when the bank has ended it", async () => {
        const { bank, post, signIn } = setup();
        const state = await signIn();
        bank.endSessions();
        // Balances ask the bank for the bookings dated after today, as do the bookings.
        expect((await post("/v1/web/balances", { site, login: { ...login, state }, accounts: [TAGESGELD] })).body.status).toBe("approval");
        expect((await post("/v1/web/transactions", { site, login: { ...login, state }, account: TAGESGELD })).body.status).toBe("approval");
    });

    it("is signed out on shutdown", async () => {
        const { app, bank, signIn } = setup();
        await signIn();
        await app.close();
        close = null;
        expect(bank.openSessions()).toBe(0);
    });
});

describe("refusals", () => {
    it("reports a wrong password and tries no further", async () => {
        const { bank, post } = setup();
        const res = await post("/v1/web/accounts", { site, login: { ...login, password: "falsch" } });
        expect(res.status).toBe(422);
        expect(ConnectorError.parse(res.body).error).toBe("pin_wrong");
        expect(bank.calls).toHaveLength(1);
    });

    it("reports a refused approval; the operation is gone then", async () => {
        const { bank, post, get } = setup();
        const first = await post("/v1/web/accounts", { site, login });
        bank.reject();
        const op = `/v1/operations/${String(first.body.operationId)}`;
        const res = await get(op);
        expect([res.status, res.body.error, res.body.message]).toEqual([422, "bank_error", "Die Anmeldung wurde in der App abgelehnt."]);
        expect((await get(op)).body.error).toBe("operation_unknown");
    });

    it("ends the wait for the approval after its time", async () => {
        const { clock, post, get } = setup({ approvalMs: 60_000 });
        const first = await post("/v1/web/accounts", { site, login });
        clock.t += 60_000;
        expect((await get(`/v1/operations/${String(first.body.operationId)}`)).status).toBe(404);
    });

    it("cancels a waiting login", async () => {
        const { post, get, del } = setup();
        const first = await post("/v1/web/accounts", { site, login });
        const op = `/v1/operations/${String(first.body.operationId)}`;
        expect(await del(op)).toBe(200);
        expect((await get(op)).status).toBe(404);
        expect(await del(op)).toBe(404);
    });

    it("stops at a changed answer, names the field, not a value, and signs out", async () => {
        const { bank, post, get } = setup();
        bank.override("GET /AccountListService/accountlist", () => Response.json({ Accounts: [{ Category: "CallMoneyAccount", Iban: "DE02120300000000202051" }] }));
        const first = await post("/v1/web/accounts", { site, login });
        bank.approve();
        const res = await get(`/v1/operations/${String(first.body.operationId)}`);
        expect(res.status).toBe(502);
        const err = ConnectorError.parse(res.body);
        expect(err.error).toBe("site_changed");
        expect(err.bankCodes?.[0]?.text).toContain("Accounts[].AccountNumber");
        expect(JSON.stringify(err)).not.toContain("DE02");
        expect(bank.openSessions()).toBe(0);
    });

    it("refuses a request outside the contract", async () => {
        const { post } = setup();
        expect((await post("/v1/web/accounts", { site: "andere", login })).body.error).toBe("invalid");
        expect((await post("/v1/web/accounts", { site, login: { userName: "x" } })).status).toBe(400);
    });
});
