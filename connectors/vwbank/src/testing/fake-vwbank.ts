// A simulated online banking of the VW Bank for tests, as a fetch function: the calls the connector
// makes, with made-up data in the form found in Schritt 0 (plans/vwbank-konnektor.md). How the bank
// answers a wrong password or a refused approval was not recorded; the fake picks plausible forms.
// Never talks to the real bank.

import { randomUUID } from "node:crypto";
import { berlinDay } from "../berlin.js";
import { API_BASE } from "../http.js";
import type { VwAccount, VwCashflow } from "../schemas.js";

export interface FakeVwAccount {
    account: VwAccount;
    cashflow: VwCashflow[];
}

export interface FakeVwOptions {
    userName?: string;
    password?: string;
    accounts?: FakeVwAccount[];
    /** HTTP status for a wrong password (default 401). */
    refusedStatus?: number;
}

export interface RecordedCall {
    method: string;
    path: string;
    headers: Record<string, string>;
    body: unknown;
}

type ApprovalState = "pending" | "confirmed" | "rejected" | "expired";

export const FAKE_USER = "alex.beispiel";
export const FAKE_PASSWORD = "geheim-123";

export const callMoneyAccount = (): FakeVwAccount => ({
    account: {
        Category: "CallMoneyAccount",
        Ownership: "Owner",
        AccountNumber: "0001234567",
        Iban: "DE02120300000000202051",
        Bic: "VOWADE2BXXX",
        ProductName: "Tagesgeld Plus",
        Owners: [{ Name: "Alex Beispiel" }],
        Balance: "5012.34",
        DateOfAccountBalance: "2026-12-14T23:00:00Z",
        ContractExpirationDate: null,
        Currency: "EUR",
    },
    cashflow: [
        {
            PostingDate: "2026-11-30T23:00:00Z",
            ValueDate: "2026-11-30T23:00:00Z",
            CreditAmount: "12.34",
            DebitAmount: null,
            TransactionTypeDescription: "Zinsgutschrift",
            ReferenceAccount: null,
            PaymentNotes: [{ Type: "Standard", Text: "Zinsen November" }],
            MandateId: null,
            UniqueCreditorId: null,
            PaymentMethod: "National",
        },
        {
            PostingDate: "2026-07-14T22:00:00Z",
            ValueDate: "2026-07-14T22:00:00Z",
            CreditAmount: "1000.00",
            DebitAmount: null,
            TransactionTypeDescription: "Überweisungsgutschrift",
            ReferenceAccount: { Iban: "DE89370400440532013000", Bic: "COBADEFFXXX", AccountNumber: null, BankCode: null, AccountHolder: "Alex Beispiel" },
            PaymentNotes: [
                { Type: "Standard", Text: "Sparen" },
                { Type: "EndToEndReference", Text: "E2E-SPAREN-07" },
            ],
            MandateId: "",
            UniqueCreditorId: "",
            PaymentMethod: "Sepa",
        },
        {
            PostingDate: "2026-12-01T23:00:00Z",
            ValueDate: "2026-12-01T23:00:00Z",
            CreditAmount: null,
            DebitAmount: "250.5",
            TransactionTypeDescription: "Überweisung",
            ReferenceAccount: { Iban: "DE89 3704 0044 0532 0130 00", Bic: "COBADEFFXXX", AccountNumber: "532013000", BankCode: "37040044", AccountHolder: "Alex Beispiel" },
            PaymentNotes: [{ Type: "Standard", Text: "Umbuchung" }],
            MandateId: null,
            UniqueCreditorId: null,
            PaymentMethod: "Sepa",
        },
    ],
});

export const savingAccount = (): FakeVwAccount => ({
    account: {
        Category: "SavingAccount",
        Ownership: "Disposal",
        AccountNumber: "0007654321",
        Iban: "DE02500105170137075030",
        Bic: "VOWADE2BXXX",
        ProductName: null,
        Owners: ["Kim Beispiel"],
        Balance: "10000.00",
        DateOfAccountBalance: "2026-07-31T22:00:00Z",
        ContractExpirationDate: "2027-07-31T22:00:00Z",
        Currency: "EUR",
    },
    cashflow: [],
});

export function fakeVwBank(o: FakeVwOptions = {}) {
    const userName = o.userName ?? FAKE_USER;
    const password = o.password ?? FAKE_PASSWORD;
    const accounts = o.accounts ?? [callMoneyAccount(), savingAccount()];
    const calls: RecordedCall[] = [];
    const logins = new Map<string, ApprovalState>(); // request key → state of the approval
    const sessions = new Set<string>();
    const overrides = new Map<string, () => Response>();

    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
        const h = new Headers({ "content-type": "application/json" });
        for (const [k, v] of Object.entries(headers)) h.append(k, v);
        return new Response(JSON.stringify(body), { status, headers: h });
    };
    const withCookies = (res: Response, cookies: string[]) => {
        for (const c of cookies) res.headers.append("set-cookie", c);
        return res;
    };

    /** Days the connector sent: UTC instants of midnight in Berlin, or plain days. */
    const dayOf = (v: unknown) => (typeof v === "string" ? berlinDay(v) : null);

    const fetch = (async (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
        const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
        calls.push({ method, path: url.pathname, headers, body });
        if (url.origin !== API_BASE) throw new TypeError("fetch failed");
        if (init?.redirect !== "manual") return json(500, { Message: "The connector must not follow redirects" });
        if (headers["x-client-info"] !== '{"ClientType":"Browser"}') return json(400, { Message: "Client info missing" });
        const cookies = new Map((headers.cookie ?? "").split(";").map((c) => c.trim().split("=", 2) as [string, string]).filter(([k]) => k));
        const call = `${method} ${url.pathname}`;
        const override = overrides.get(call);
        if (override) return override();
        const inSession = sessions.has(cookies.get("SESSION") ?? "");

        switch (call) {
            case "POST /AuthenticationService/authentication/check": {
                if (body?.UserName !== userName || body?.Password !== password) return json(o.refusedStatus ?? 401, { Status: "InvalidCredentials" });
                const key = randomUUID();
                logins.set(key, "pending");
                return withCookies(json(200, { Status: "SecondFactorAuthenticationRequired" }, { "x-request-key": key, "x-challenges": '["PushTan"]' }), [`PRELOGIN=${key}; Path=/; Secure; HttpOnly`]);
            }
            case "POST /TransactionAuthorizationService/pushtan/transaction/authorize": {
                const key = String(body?.RequestKey);
                if (!logins.has(key) || cookies.get("PRELOGIN") !== key) return json(401, { Status: "Unauthorized" });
                return json(200, { Status: "AuthorizationPending" });
            }
            case "POST /TransactionAuthorizationService/pushtan/transaction/checkstate": {
                const state = logins.get(String(body?.RequestKey));
                if (!state || cookies.get("PRELOGIN") !== body?.RequestKey) return json(401, { Status: "Unauthorized" });
                const status = { pending: "AuthorizationPending", confirmed: "TransactionConfirmed", rejected: "TransactionRejected", expired: "TransactionExpired" }[state];
                return json(200, { Status: status });
            }
            case "POST /AuthenticationService/authentication/execute": {
                const key = headers["x-request-key"] ?? "";
                if (logins.get(key) !== "confirmed" || cookies.get("PRELOGIN") !== key) return json(401, { Status: "Unauthorized" });
                logins.delete(key);
                const session = randomUUID();
                sessions.add(session);
                return withCookies(json(200, { Status: "Success" }), [`SESSION=${session}; Path=/; Secure; HttpOnly`, "PRELOGIN=; Path=/; Max-Age=0"]);
            }
            case "GET /AuthenticationService/refreshsession":
                return inSession ? json(200, {}) : json(401, {});
            case "POST /AuthenticationService/logout":
                sessions.delete(cookies.get("SESSION") ?? "");
                return withCookies(json(200, {}), ["SESSION=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT"]);
            case "GET /AccountListService/accountlist":
                if (!inSession) return json(401, {});
                return json(200, { Accounts: accounts.map((a) => a.account) });
            case "POST /CashFlowService/cashflow/list/get": {
                if (!inSession) return json(401, {});
                const account = accounts.find((a) => a.account.AccountNumber === body?.accountNumber);
                const from = dayOf(body?.dateFrom);
                const to = dayOf(body?.dateTo);
                if (!account || !from || !to) return json(400, { Message: "Bad request" });
                const list = account.cashflow.filter((t) => {
                    const d = berlinDay(t.PostingDate) ?? "";
                    return d >= from && d <= to;
                });
                return json(200, { StartBalance: "0.00", EndBalance: account.account.Balance, CashflowList: list.map((t, i) => ({ Id: i + 1, DocumentNumber: "1", ...t })) });
            }
            default:
                return json(404, { Message: `No route ${call}` });
        }
    }) as typeof globalThis.fetch;

    const setAll = (state: ApprovalState) => {
        for (const [k, v] of logins) if (v === "pending") logins.set(k, state);
    };

    return {
        fetch,
        calls,
        accounts,
        /** The user approves the pending login in the app. */
        approve: () => setAll("confirmed"),
        reject: () => setAll("rejected"),
        expire: () => setAll("expired"),
        /** The bank ends every session (timeout). */
        endSessions: () => sessions.clear(),
        openSessions: () => sessions.size,
        /** Answers `call` ("METHOD /path") with `respond` from now on: for answers that changed. */
        override: (call: string, respond: () => Response) => overrides.set(call, respond),
    };
}

export type FakeVwBank = ReturnType<typeof fakeVwBank>;
