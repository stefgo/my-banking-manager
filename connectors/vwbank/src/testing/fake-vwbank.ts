// A simulated online banking of the VW Bank for tests, as a fetch function: the calls the connector
// makes, with made-up data in the form found in Schritt 0 (plans/vwbank-konnektor.md). How the bank
// answers a wrong password or a refused approval was not recorded; the fake picks plausible forms.
// As the probe of 2026-12-16 showed, the session is a token in the header `authorization` (no cookie),
// and X-CHALLENGES names the ways of approval; the key of PushTan there equals X-REQUEST-KEY.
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
    /** The bank's today (default 2026-12-16). */
    today?: string;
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

/** An empty counterparty, as the bank sends it for interest and taxes. */
const NO_ACCOUNT = { Iban: "", Bic: "", AccountNumber: "", BankCode: "", AccountHolder: "" };

/** A note as the bank sends it: with an id and, for the end-to-end ID, a description. */
const note = (id: number, type: "Standard" | "EndToEndReference", text: string) => ({ Id: String(id), Type: type, Text: text, TypeDescription: type === "Standard" ? "" : "End-to-End-Referenz" });

/** A booking in the form of the bank: days as UTC instants with seven decimals, the other side empty. */
export const fakeBooking = (b: Partial<VwCashflow> & Pick<VwCashflow, "PostingDate">): VwCashflow => ({
    Id: "1",
    DocumentNumber: "1",
    ValueDate: b.PostingDate,
    CreditAmount: "",
    DebitAmount: "",
    Currency: "EUR",
    TransactionTypeDescription: "",
    ReferenceAccount: NO_ACCOUNT,
    PaymentNotes: [],
    MandateId: "",
    UniqueCreditorId: "",
    PaymentMethod: "National",
    OriginatorBankConnection: null,
    ...b,
});

/** An account in the form of the bank, with a part of the fields it sends beside those read. */
const account = (a: Partial<VwAccount> & Pick<VwAccount, "Category" | "AccountNumber">): VwAccount => ({
    Ownership: "Owner",
    Iban: "",
    Bic: "VOWADE2BXXX",
    BankCode: "27020000",
    ProductName: "",
    Description: "",
    Owners: [{ Id: "1", Title: "", FirstName: "Alex", LastName: "Beispiel", CompleteName: "" }],
    Balance: "0.00",
    DateOfAccountBalance: "2026-12-14T23:00:00.0000000Z",
    ContractExpirationDate: null,
    Currency: "EUR",
    Features: { CashFlow: true, Transfer: false, StandingOrder: false, InstantTransfer: false },
    ...a,
});

export const callMoneyAccount = (): FakeVwAccount => ({
    account: account({ Category: "CallMoneyAccount", AccountNumber: "0001234567", Iban: "DE02120300000000202051", ProductName: "Tagesgeld Plus", Balance: "5012.34" }),
    cashflow: [
        fakeBooking({
            PostingDate: "2026-11-30T23:00:00.0000000Z",
            CreditAmount: "12.34",
            TransactionTypeDescription: "Habenzinsen",
            PaymentNotes: [note(1, "Standard", "Zinsen November")],
        }),
        fakeBooking({
            PostingDate: "2026-07-14T22:00:00.0000000Z",
            CreditAmount: "1000.00",
            TransactionTypeDescription: "Gutschrift Echtzeit",
            ReferenceAccount: { Iban: "DE89370400440532013000", Bic: "COBADEFFXXX", AccountNumber: "", BankCode: "", AccountHolder: "Alex Beispiel" },
            PaymentNotes: [note(2, "Standard", "Sparen"), note(3, "EndToEndReference", "E2E-SPAREN-07")],
            PaymentMethod: "Sepa",
        }),
        fakeBooking({
            PostingDate: "2026-12-01T23:00:00.0000000Z",
            DebitAmount: "250.5",
            TransactionTypeDescription: "Belastung",
            ReferenceAccount: { Iban: "DE89 3704 0044 0532 0130 00", Bic: "COBADEFFXXX", AccountNumber: "532013000", BankCode: "37040044", AccountHolder: "Alex Beispiel" },
            PaymentNotes: [note(4, "Standard", "Umbuchung")],
        }),
    ],
});

export const savingAccount = (): FakeVwAccount => ({
    account: account({
        Category: "SavingAccount",
        Ownership: "Disposal",
        AccountNumber: "0007654321",
        Iban: "DE02500105170137075030",
        ProductName: "",
        Owners: [{ Id: "2", Title: "", FirstName: "Kim", LastName: "Beispiel", CompleteName: "" }],
        Balance: "10000.00",
        DateOfAccountBalance: "2026-07-31T22:00:00.0000000Z",
        ContractExpirationDate: "2027-07-31T22:00:00.0000000Z",
    }),
    cashflow: [],
});

export function fakeVwBank(o: FakeVwOptions = {}) {
    const userName = o.userName ?? FAKE_USER;
    const password = o.password ?? FAKE_PASSWORD;
    const accounts = o.accounts ?? [callMoneyAccount(), savingAccount()];
    const today = o.today ?? "2026-12-16";
    const calls: RecordedCall[] = [];
    const logins = new Map<string, { state: ApprovalState; token: string }>(); // request key → login
    const sessions = new Set<string>(); // session tokens
    const overrides = new Map<string, () => Response>();

    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
        const h = new Headers({ "content-type": "application/json" });
        for (const [k, v] of Object.entries(headers)) h.append(k, v);
        return new Response(JSON.stringify(body), { status, headers: h });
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
        const call = `${method} ${url.pathname}`;
        const override = overrides.get(call);
        if (override) return override();
        const token = headers.authorization ?? "";
        const inSession = sessions.has(token);
        // As the real bank answers a call without the right token (ASP.NET).
        const denied = () => json(401, { Message: "Authorization has been denied for this request." });
        /** The login of steps 2 and 3: by its token and its key, in the body and as header. */
        const loginOf = () => {
            for (const [requestKey, l] of logins) if (l.token === token && body?.RequestKey === requestKey && headers["x-request-key"] === requestKey) return l;
            return null;
        };

        switch (call) {
            case "POST /AuthenticationService/authentication/check": {
                if (body?.UserName !== userName || body?.Password !== password) return json(o.refusedStatus ?? 401, { Status: "InvalidCredentials" });
                const key = randomUUID();
                const login = { state: "pending" as ApprovalState, token: `bearer ${randomUUID()}` };
                logins.set(key, login);
                const challenges = {
                    PhotoTan: { ChallengeImageKey: randomUUID(), ImageCreationChallenge: "x".repeat(108) },
                    PushTan: { AuthorizationChallengeKey: key },
                    TrustedFactor: { Description: "Gerät von Alex" },
                };
                return json(200, { Status: "SecondFactorAuthenticationRequired", ProtectionKey: "p".repeat(32), ProtectionUser: "u".repeat(64) }, { authorization: login.token, "x-request-key": key, "x-challenges": JSON.stringify(challenges) });
            }
            case "POST /TransactionAuthorizationService/pushtan/transaction/authorize":
                if (!logins.size || ![...logins.values()].some((l) => l.token === token)) return denied();
                return loginOf() ? json(200, { Status: "AuthorizationPending" }) : json(400, { Message: "Unknown request key" });
            case "POST /TransactionAuthorizationService/pushtan/transaction/checkstate": {
                const login = loginOf();
                if (!login) return denied();
                const status = { pending: "AuthorizationPending", confirmed: "TransactionConfirmed", rejected: "TransactionRejected", expired: "TransactionExpired" }[login.state];
                return json(200, { Status: status });
            }
            case "POST /AuthenticationService/authentication/execute": {
                const key = headers["x-request-key"] ?? "";
                const login = logins.get(key);
                if (!login || login.token !== token || login.state !== "confirmed") return denied();
                logins.delete(key);
                // A new token for the open session.
                const session = `bearer ${randomUUID()}`;
                sessions.add(session);
                return json(200, { Status: "Success" }, { authorization: session });
            }
            case "GET /AuthenticationService/refreshsession":
                return inSession ? json(200, {}) : denied();
            case "POST /AuthenticationService/logout":
                sessions.delete(token);
                return json(200, {});
            case "GET /AccountListService/accountlist":
                if (!inSession) return denied();
                return json(200, { Accounts: accounts.map((a) => a.account) });
            case "POST /CashFlowService/cashflow/list/get": {
                if (!inSession) return denied();
                const account = accounts.find((a) => a.account.AccountNumber === body?.accountNumber);
                const from = dayOf(body?.dateFrom);
                const to = dayOf(body?.dateTo);
                if (!account || !from || !to) return json(400, { Message: "Bad request" });
                const dayOfBooking = (t: VwCashflow) => berlinDay(t.PostingDate) ?? "";
                const list = account.cashflow.filter((t) => dayOfBooking(t) >= from && dayOfBooking(t) <= to);
                // As the probe of 2026-12-19 found: the balance of the list holds the bookings dated
                // after today; the end balance is the one at the end of the period; a period without
                // bookings has no start and end balance; the flag names bookings after today in the answer.
                const cents = (v: unknown) => Math.round(Number(v || 0) * 100);
                const sum = (ts: VwCashflow[]) => ts.reduce((s, t) => s + cents(t.CreditAmount) - cents(t.DebitAmount), 0);
                const end = cents(account.account.Balance) - sum(account.cashflow.filter((t) => dayOfBooking(t) > to));
                const decimal = (c: number) => (c / 100).toFixed(2);
                return json(200, {
                    Status: "Success",
                    DateToday: `${today}T00:00:00`,
                    BalanceCurrency: "EUR",
                    StartBalance: list.length ? decimal(end - sum(list)) : "",
                    EndBalance: list.length ? decimal(end) : "",
                    HasFuturePostingItems: list.some((t) => dayOfBooking(t) > today),
                    CashflowList: list.map((t, i) => ({ ...t, Id: String(i + 1) })),
                });
            }
            default:
                return json(404, { Message: `No route ${call}` });
        }
    }) as typeof globalThis.fetch;

    const setAll = (state: ApprovalState) => {
        for (const l of logins.values()) if (l.state === "pending") l.state = state;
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
