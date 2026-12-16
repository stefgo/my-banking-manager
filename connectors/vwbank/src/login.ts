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

/**
 * A login waiting for the approval in the app. `requestKey` (X-REQUEST-KEY of step 1) goes back as
 * that header at every later step and as `RequestKey` at steps 2 and 3; the AuthorizationChallengeKey
 * of PushTan in X-CHALLENGES is the same value (probe 2026-12-16).
 */
export interface PendingLogin {
    requestKey: string;
}

/** After the password: the approval waits, or none was needed. */
export type LoginStart = ({ state: "approval" } & PendingLogin) | { state: "open" };

export type ApprovalState = "pending" | "confirmed";

const ok = (res: BankResponse) => res.status >= 200 && res.status < 300;

/** The key of the login goes back as the header it came in, at every later step. */
const keyHeader = (p: PendingLogin) => ({ "x-request-key": p.requestKey });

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

/**
 * Whether X-CHALLENGES offers the approval in the app, e.g. {"PushTan": {...}, "PhotoTan": {...},
 * "TrustedFactor": {...}}. Null if the header is missing or no JSON object: then the app is tried.
 */
function pushOffered(header: string | null): boolean | null {
    if (!header) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(header);
    } catch {
        return null;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const push = (parsed as Record<string, unknown>).PushTan;
    return !!push && typeof push === "object";
}

/** Step 1: user name and password. Afterwards the bank's session token is held (http.ts). */
export async function checkPassword(http: BankHttp, login: LoginData): Promise<({ state: "approval" } & PendingLogin) | { state: "open" }> {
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
    if (pushOffered(res.headers.get("x-challenges")) === false) throw new VwBankError("no_push_approval", "The bank offers no approval in its app for this access.");
    return { state: "approval", requestKey };
}

/** Step 2: the approval is sent to the app. */
export async function requestApproval(http: BankHttp, pending: PendingLogin): Promise<void> {
    approvalState(AUTHORIZE, await http.request(AUTHORIZE, { body: { RequestKey: pending.requestKey, WaitForUserInteraction: false }, headers: keyHeader(pending) }));
}

/** Steps 1 and 2: user name and password, then the approval is sent to the app. */
export async function startLogin(http: BankHttp, login: LoginData): Promise<LoginStart> {
    const checked = await checkPassword(http, login);
    if (checked.state === "approval") await requestApproval(http, checked);
    return checked;
}

/** Step 3, once: whether the approval in the app is still pending or given. Throws if it was refused or ran out. */
export async function checkApproval(http: BankHttp, pending: PendingLogin): Promise<ApprovalState> {
    return approvalState(CHECKSTATE, await http.request(CHECKSTATE, { body: { RequestKey: pending.requestKey }, headers: keyHeader(pending) }));
}

/** Step 4 after the approval: the session opens. */
export async function completeLogin(http: BankHttp, pending: PendingLogin): Promise<void> {
    const res = await http.request(EXECUTE, { body: {}, headers: keyHeader(pending) });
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
export async function waitForApproval(http: BankHttp, pending: PendingLogin, o: WaitOptions = {}): Promise<void> {
    const until = Date.now() + (o.timeoutMs ?? 300_000);
    for (;;) {
        o.onPoll?.();
        if ((await checkApproval(http, pending)) === "confirmed") return;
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

/** Signs out and forgets token and cookies; never throws: the session ends at the bank on its own anyway. */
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
