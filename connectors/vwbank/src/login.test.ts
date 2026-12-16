import { describe, expect, it } from "vitest";
import { fetchAccounts, fetchCashflow } from "./bank.js";
import { ALLOWED, createHttp, VwBankError } from "./http.js";
import { checkApproval, checkPassword, completeLogin, logout, refreshSession, requestApproval, startLogin, waitForApproval, type LoginStart, type PendingLogin } from "./login.js";
import { FAKE_PASSWORD, FAKE_USER, fakeVwBank } from "./testing/index.js";

const login = { userName: FAKE_USER, password: FAKE_PASSWORD };

function setup(options: Parameters<typeof fakeVwBank>[0] = {}) {
    const bank = fakeVwBank(options);
    const http = createHttp({ fetch: bank.fetch });
    return { bank, http };
}

function pending(start: LoginStart): PendingLogin {
    if (start.state !== "approval") throw new Error("No approval pending");
    return start;
}

const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof VwBankError ? e.code : String(e)));

describe("login", () => {
    it("signs in with the approval, reads accounts and bookings, signs out", async () => {
        const { bank, http } = setup();
        const start = await startLogin(http, login);
        expect(start.state).toBe("approval");
        expect(http.hasToken).toBe(true);
        expect(http.cookieCount).toBe(0);
        const key = pending(start);
        expect(await checkApproval(http, key)).toBe("pending");
        bank.approve();
        expect(await checkApproval(http, key)).toBe("confirmed");
        await completeLogin(http, key);
        expect(bank.openSessions()).toBe(1);
        await refreshSession(http);

        const accounts = await fetchAccounts(http);
        expect(accounts.map((a) => a.Category)).toEqual(["CallMoneyAccount", "SavingAccount"]);
        const cashflow = await fetchCashflow(http, "0001234567", "2026-11-01", "2026-12-15");
        expect(cashflow.CashflowList).toHaveLength(2);

        expect(await logout(http)).toBe(true);
        expect(bank.openSessions()).toBe(0);
        expect(http.hasToken).toBe(false);
        // Every call stayed on the list.
        for (const c of bank.calls) expect(ALLOWED as readonly string[]).toContain(`${c.method} ${c.path}`);
    });

    it("sends the period as midnight in Berlin", async () => {
        const { bank, http } = setup();
        const start = await startLogin(http, login);
        bank.approve();
        await completeLogin(http, pending(start));
        await fetchCashflow(http, "0001234567", "2026-07-15", "2026-12-15");
        expect(bank.calls.at(-1)!.body).toEqual({ accountNumber: "0001234567", dateFrom: "2026-07-14T22:00:00.000Z", dateTo: "2026-12-14T23:00:00.000Z" });
        expect((await fetchCashflow(http, "0001234567", "2026-07-15", "2026-07-15")).CashflowList).toHaveLength(1);
    });

    it("sends the token of the bank at every step after the password", async () => {
        const { bank, http } = setup();
        const start = await startLogin(http, login);
        bank.approve();
        await completeLogin(http, pending(start));
        await fetchAccounts(http);
        const [check, ...rest] = bank.calls;
        expect(check!.headers.authorization).toBeUndefined();
        for (const c of rest) expect(c.headers.authorization).toMatch(/^bearer /);
        // The open session has a token of its own.
        expect(bank.calls.at(-1)!.headers.authorization).not.toBe(rest[0]!.headers.authorization);
    });

    it("is refused at the approval without the token", async () => {
        const { http } = setup();
        const checked = await checkPassword(http, login);
        http.clear();
        const err = (await requestApproval(http, checked.state === "approval" ? checked : { requestKey: "" }).catch((e: unknown) => e)) as VwBankError;
        expect([err.code, err.status]).toEqual(["site_changed", 401]);
    });

    it("stops when the bank offers no approval in the app", async () => {
        const { bank, http } = setup();
        bank.override("POST /AuthenticationService/authentication/check", () =>
            Response.json({ Status: "SecondFactorAuthenticationRequired" }, { headers: { "x-request-key": "0f8fad5b-d9cb-469f-a165-70867728950e", "x-challenges": '{"PhotoTan":{}}' } }),
        );
        expect(await codeOf(startLogin(http, login))).toBe("no_push_approval");
    });

    it("tries the app when X-CHALLENGES is missing", async () => {
        const { bank, http } = setup();
        bank.override("POST /AuthenticationService/authentication/check", () => Response.json({ Status: "SecondFactorAuthenticationRequired" }, { headers: { "x-request-key": "0f8fad5b-d9cb-469f-a165-70867728950e" } }));
        expect(await checkPassword(http, login)).toEqual({ state: "approval", requestKey: "0f8fad5b-d9cb-469f-a165-70867728950e" });
    });

    it("waits for the approval", async () => {
        const { bank, http } = setup();
        const start = await startLogin(http, login);
        let polls = 0;
        await waitForApproval(http, pending(start), {
            intervalMs: 1,
            onPoll: () => {
                if (++polls === 3) bank.approve();
            },
        });
        expect(polls).toBe(3);
    });

    it("gives up waiting after the time allowed", async () => {
        const { http } = setup();
        const start = await startLogin(http, login);
        expect(await codeOf(waitForApproval(http, pending(start), { intervalMs: 1, timeoutMs: 5 }))).toBe("approval_expired");
    });

    it.each([401, 403, 400])("takes HTTP %i for the password as refused and tries no further", async (status) => {
        const { bank, http } = setup({ refusedStatus: status });
        expect(await codeOf(startLogin(http, { ...login, password: "falsch" }))).toBe("login_refused");
        expect(bank.calls).toHaveLength(1);
    });

    it("takes another status than the approval as refused, naming only the code", async () => {
        const { bank, http } = setup();
        bank.override("POST /AuthenticationService/authentication/check", () => Response.json({ Status: "AccountLocked" }));
        const err = (await startLogin(http, login).catch((e: unknown) => e)) as VwBankError;
        expect(err.code).toBe("login_refused");
        expect(err.message).toContain("AccountLocked");
        bank.override("POST /AuthenticationService/authentication/check", () => Response.json({ Status: "Ihr Zugang ist gesperrt, Alex Beispiel" }));
        const free = (await startLogin(http, login).catch((e: unknown) => e)) as VwBankError;
        expect(free.message).not.toContain("Alex");
    });

    it("reports a refused or expired approval", async () => {
        for (const [act, code] of [
            ["reject", "approval_rejected"],
            ["expire", "approval_expired"],
        ] as const) {
            const { bank, http } = setup();
            const start = await startLogin(http, login);
            bank[act]();
            expect(await codeOf(checkApproval(http, pending(start)))).toBe(code);
        }
    });

    it("needs the request key of the bank", async () => {
        const { bank, http } = setup();
        bank.override("POST /AuthenticationService/authentication/check", () => Response.json({ Status: "SecondFactorAuthenticationRequired" }));
        expect(await codeOf(startLogin(http, login))).toBe("site_changed");
    });

    it("does not open the session without the approval", async () => {
        const { http } = setup();
        const start = await startLogin(http, login);
        expect(await codeOf(completeLogin(http, pending(start)))).toBe("session_ended");
    });

    it("takes a login without approval as open", async () => {
        const { bank, http } = setup();
        bank.override("POST /AuthenticationService/authentication/check", () => Response.json({ Status: "Success" }));
        expect(await startLogin(http, login)).toEqual({ state: "open" });
    });
});

describe("after the login", () => {
    async function open() {
        const s = setup();
        const start = await startLogin(s.http, login);
        s.bank.approve();
        await completeLogin(s.http, pending(start));
        return s;
    }

    it("reports an ended session", async () => {
        const { bank, http } = await open();
        bank.endSessions();
        expect(await codeOf(fetchAccounts(http))).toBe("session_ended");
        expect(await codeOf(refreshSession(http))).toBe("session_ended");
    });

    it("reports a changed answer with the field, never a value", async () => {
        const { bank, http } = await open();
        bank.override("GET /AccountListService/accountlist", () => Response.json({ Accounts: [{ Category: "CallMoneyAccount", Iban: "DE02120300000000202051" }] }));
        const err = (await fetchAccounts(http).catch((e: unknown) => e)) as VwBankError;
        expect(err.code).toBe("site_changed");
        expect(err.message).toContain("Accounts[].AccountNumber");
        expect(err.message).not.toContain("DE02");

        bank.override("POST /CashFlowService/cashflow/list/get", () => Response.json({ CashflowList: [{ ValueDate: "2026-01-01", CreditAmount: "1.00" }] }));
        const cf = (await fetchCashflow(http, "0001234567", "2026-01-01", "2026-01-31").catch((e: unknown) => e)) as VwBankError;
        expect(cf.code).toBe("site_changed");
        expect(cf.message).toContain("CashflowList[].PostingDate");

        bank.override("POST /CashFlowService/cashflow/list/get", () => Response.json({ Message: "x" }, { status: 400 }));
        expect(await codeOf(fetchCashflow(http, "0001234567", "2026-01-01", "2026-01-31"))).toBe("site_changed");
    });

    it("signs out even when the bank does not answer", async () => {
        const { bank, http } = await open();
        bank.override("POST /AuthenticationService/logout", () => {
            throw new TypeError("fetch failed");
        });
        expect(await logout(http)).toBe(false);
        expect(http.hasToken).toBe(false);
    });
});
