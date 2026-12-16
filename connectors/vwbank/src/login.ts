// Signing in at the VW Bank: user name and password, then an approval in the bank's app, then the
// session opens (plans/vwbank-konnektor.md, Schritt 0 and D4). Every fetch signs in anew; nothing of
// the session outlives it. After a refused login or approval nothing is retried on its own.

import { VwBankError, type AllowedCall, type BankHttp, type BankResponse } from "./http.js";
import { parseAnswer, safeCode, StatusAnswer } from "./schemas.js";

const CHECK = "POST /AuthenticationService/authentication/check" satisfies AllowedCall;
const AUTHORIZE = "POST /TransactionAuthorizationService/pushtan/transaction/authorize" satisfies AllowedCall;
const CHECKSTATE = "POST /TransactionAuthorizationService/pushtan/transaction/checkstate" satisfies AllowedCall;
const EXECUTE = "POST /AuthenticationService/authentication/execute" satisfies AllowedCall;
const REFRESH = "GET /AuthenticationService/refreshsession" satisfies AllowedCall;
const LOGOUT = "POST /AuthenticationService/logout" satisfies AllowedCall;

export interface LoginData {
    /** User name or account number. */
    userName: string;
    password: string;
}

/** After the password: the approval in the app is pending (`requestKey` names it), or none was needed. */
export type LoginStart = { state: "approval"; requestKey: string } | { state: "open" };

export type ApprovalState = "pending" | "confirmed";

const ok = (res: BankResponse) => res.status >= 200 && res.status < 300;

/** A status other than 2xx where the bank should have answered: the page changed under us. */
function unexpected(call: AllowedCall, res: BankResponse): VwBankError {
    return new VwBankError("site_changed", `${call}: unexpected HTTP ${res.status}.`, res.status);
}

/** The answer of the approval steps; `Status` decides. */
function approvalState(call: AllowedCall, res: BankResponse): ApprovalState {
    if (!ok(res)) throw unexpected(call, res);
    const { Status } = parseAnswer(StatusAnswer, res.json, call);
    if (Status === "AuthorizationPending") return "pending";
    if (Status === "TransactionConfirmed") return "confirmed";
    if (/reject|declin|cancel|denied|abort/i.test(Status)) throw new VwBankError("approval_rejected", `The approval was refused in the app (${safeCode(Status)}).`);
    if (/expir|timeout|timedout/i.test(Status)) throw new VwBankError("approval_expired", `The approval ran out (${safeCode(Status)}).`);
    throw new VwBankError("site_changed", `${call}: unknown status ${safeCode(Status)}.`);
}

/** Steps 1 and 2: user name and password, then the approval is sent to the app. */
export async function startLogin(http: BankHttp, login: LoginData): Promise<LoginStart> {
    http.clear();
    const res = await http.request(CHECK, { body: { UserName: login.userName, Password: login.password } });
    // A refusal is never retried: the bank locks the access after a few.
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new VwBankError("login_refused", `The bank refused the login (HTTP ${res.status}).`, res.status);
    if (!ok(res)) throw unexpected(CHECK, res);
    const { Status } = parseAnswer(StatusAnswer, res.json, CHECK);
    if (Status === "Success") return { state: "open" };
    if (Status !== "SecondFactorAuthenticationRequired") throw new VwBankError("login_refused", `The bank refused the login (${safeCode(Status)}).`);
    const requestKey = res.headers.get("x-request-key")?.trim();
    if (!requestKey) throw new VwBankError("site_changed", `${CHECK}: no request key.`);

    const auth = await http.request(AUTHORIZE, { body: { RequestKey: requestKey, WaitForUserInteraction: false } });
    approvalState(AUTHORIZE, auth);
    return { state: "approval", requestKey };
}

/** Step 3, once: whether the approval in the app is still pending or given. Throws if it was refused or ran out. */
export async function checkApproval(http: BankHttp, requestKey: string): Promise<ApprovalState> {
    return approvalState(CHECKSTATE, await http.request(CHECKSTATE, { body: { RequestKey: requestKey } }));
}

/** Step 4 after the approval: the session opens. */
export async function completeLogin(http: BankHttp, requestKey: string): Promise<void> {
    const res = await http.request(EXECUTE, { body: {}, headers: { "x-request-key": requestKey } });
    if (res.status === 401 || res.status === 403) throw new VwBankError("session_ended", "The bank did not open the session after the approval.", res.status);
    if (!ok(res)) throw unexpected(EXECUTE, res);
    const { Status } = parseAnswer(StatusAnswer, res.json, EXECUTE);
    if (Status !== "Success") throw new VwBankError("login_refused", `The bank did not open the session (${safeCode(Status)}).`);
}

export interface WaitOptions {
    intervalMs?: number;
    /** How long the user has for the approval. */
    timeoutMs?: number;
    signal?: AbortSignal;
    /** Called before each look at the state (for the probe). */
    onPoll?: () => void;
}

const sleep = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        signal?.addEventListener(
            "abort",
            () => {
                clearTimeout(t);
                reject(new VwBankError("approval_expired", "Waiting for the approval was cancelled."));
            },
            { once: true },
        );
    });

/** Step 3 until the approval is given (for the probe; the server asks step by step through its operation). */
export async function waitForApproval(http: BankHttp, requestKey: string, o: WaitOptions = {}): Promise<void> {
    const until = Date.now() + (o.timeoutMs ?? 300_000);
    for (;;) {
        o.onPoll?.();
        if ((await checkApproval(http, requestKey)) === "confirmed") return;
        if (Date.now() >= until) throw new VwBankError("approval_expired", "The approval was not given in time.");
        await sleep(o.intervalMs ?? 2_000, o.signal);
    }
}

/** Keeps the session open. */
export async function refreshSession(http: BankHttp): Promise<void> {
    const res = await http.request(REFRESH);
    if (res.status === 401 || res.status === 403) throw new VwBankError("session_ended", "The bank has ended the session.", res.status);
    if (!ok(res)) throw unexpected(REFRESH, res);
}

/** Signs out and forgets the cookies; never throws: the session ends at the bank on its own anyway. */
export async function logout(http: BankHttp): Promise<boolean> {
    try {
        const res = await http.request(LOGOUT, { body: {} });
        return ok(res);
    } catch {
        return false;
    } finally {
        http.clear();
    }
}
