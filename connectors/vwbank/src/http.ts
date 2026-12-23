// HTTPS calls to the online banking of the VW Bank: only services.banking.volkswagenbank.de, only the
// method and path pairs of ALLOWED (read-only), no redirects, a time
// limit on every call. The session is a token the bank sends in the header `authorization` (probe
// 2026-12-16: the sign-in sets no cookie); it lives in memory for one session, as do cookies, and is
// never written anywhere.
// Nothing of requests or answers is logged here or anywhere else.

import { AnswerTooLargeError, readAnswer } from "@mbm/shared";

export const API_BASE = "https://services.banking.volkswagenbank.de";

/** The online banking the API belongs to; its origin goes along as a browser would send it (CORS). */
export const WEB_ORIGIN = "https://banking.volkswagenbank.de";

/**
 * Every call the connector may make. Payments, orders, mailbox and documents are not on the list:
 * a request for anything else throws before it reaches the network.
 */
export const ALLOWED = Object.freeze([
    "POST /AuthenticationService/authentication/check",
    "POST /TransactionAuthorizationService/pushtan/transaction/authorize",
    "POST /TransactionAuthorizationService/pushtan/transaction/checkstate",
    "POST /AuthenticationService/authentication/execute",
    "GET /AuthenticationService/refreshsession",
    "POST /AuthenticationService/logout",
    "GET /AccountListService/accountlist",
    "POST /CashFlowService/cashflow/list/get",
] as const);

export type AllowedCall = (typeof ALLOWED)[number];
const ALLOWED_SET: ReadonlySet<string> = new Set(ALLOWED);

/**
 * Why a call or a step failed:
 * - `login_refused`: user name or password refused, or the access is locked; never retried on its own
 * - `no_push_approval`: the bank does not offer the approval in its app for this access
 * - `approval_rejected`, `approval_expired`: the approval in the app was refused or ran out
 * - `session_ended`: the bank no longer knows the session (signed out, timed out)
 * - `site_changed`: an answer is not as expected; the message names the call and the field, no value
 * - `bank_error`: the bank answered with a server error
 * - `unreachable`, `timeout`: no answer
 * - `too_large`: an answer beyond the upper bound, not read to its end
 */
export type VwBankErrorCode = "login_refused" | "no_push_approval" | "approval_rejected" | "approval_expired" | "session_ended" | "site_changed" | "bank_error" | "unreachable" | "timeout" | "too_large";

export class VwBankError extends Error {
    constructor(
        readonly code: VwBankErrorCode,
        message: string,
        /** HTTP status of the answer; 0 if there was none. */
        readonly status = 0,
    ) {
        super(message);
        this.name = "VwBankError";
    }
}

/** A call outside ALLOWED: a fault of the connector, never of the bank. */
export class ForbiddenCallError extends Error {
    constructor(call: string) {
        super(`Call not allowed: ${call}`);
        this.name = "ForbiddenCallError";
    }
}

export interface BankResponse {
    status: number;
    headers: Headers;
    /** The parsed JSON body; null if there was none or it was no JSON. */
    json: unknown;
}

export interface HttpOptions {
    timeoutMs?: number;
    /** Only for tests: a simulated bank instead of the real one. */
    fetch?: typeof fetch;
    /**
     * Called after every answer: for the probe, which shows only the form of headers and body. The
     * connector itself never sets it, so nothing of an answer reaches a log.
     */
    onResponse?: (call: AllowedCall, status: number, answer: { headers: Headers; json: unknown }) => void;
}

export interface BankHttp {
    request(call: AllowedCall, options?: { body?: unknown; headers?: Record<string, string> }): Promise<BankResponse>;
    /** Forgets the token and all cookies: the session is gone on this side. */
    clear(): void;
    /** Number of cookies held (for tests and the probe). */
    readonly cookieCount: number;
    /** Whether the bank has handed out a session token (for tests and the probe). */
    readonly hasToken: boolean;
}

/** A cookie of `set-cookie` that removes itself (Max-Age=0 or an expiry in the past). */
function expires(attributes: string[], now: number): boolean {
    for (const a of attributes) {
        const [k, v = ""] = a.split("=", 2).map((s) => s.trim());
        if (k!.toLowerCase() === "max-age" && Number(v) <= 0) return true;
        if (k!.toLowerCase() === "expires" && Date.parse(v) <= now) return true;
    }
    return false;
}

function noAnswer(call: AllowedCall, e: unknown): VwBankError {
    if ((e as { name?: string } | null)?.name === "TimeoutError") return new VwBankError("timeout", `${call}: the bank did not answer in time.`);
    return new VwBankError("unreachable", `${call}: the bank is not reachable.`);
}

export function createHttp(options: HttpOptions = {}): BankHttp {
    const timeoutMs = options.timeoutMs ?? 60_000;
    const doFetch = options.fetch ?? fetch;
    const cookies = new Map<string, string>();
    let token: string | null = null;

    function remember(headers: Headers): void {
        // Each answer may bring a new token; the latest one counts.
        const auth = headers.get("authorization")?.trim();
        if (auth) token = auth;
        for (const line of headers.getSetCookie()) {
            const [pair = "", ...attributes] = line.split(";");
            const eq = pair.indexOf("=");
            if (eq <= 0) continue;
            const name = pair.slice(0, eq).trim();
            if (expires(attributes, Date.now())) cookies.delete(name);
            else cookies.set(name, pair.slice(eq + 1).trim());
        }
    }

    async function request(call: AllowedCall, o: { body?: unknown; headers?: Record<string, string> } = {}): Promise<BankResponse> {
        // Checked at run time as well: the type alone does not stop a cast or a string from outside.
        if (!ALLOWED_SET.has(call)) throw new ForbiddenCallError(String(call));
        const [method, path] = call.split(" ") as [string, string];
        const url = new URL(path, API_BASE);
        if (url.origin !== API_BASE || url.pathname !== path || url.search || url.hash) throw new ForbiddenCallError(call);
        const headers: Record<string, string> = {
            ...o.headers,
            accept: "application/json",
            "x-client-info": JSON.stringify({ ClientType: "Browser" }),
            origin: WEB_ORIGIN,
            referer: `${WEB_ORIGIN}/`,
        };
        if (token) headers.authorization = token;
        if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
        if (o.body !== undefined) headers["content-type"] = "application/json";
        let res: Response;
        try {
            res = await doFetch(url, {
                method,
                headers,
                ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
                // A redirect is never followed: its target would be a call outside the list.
                redirect: "manual",
                signal: AbortSignal.timeout(timeoutMs),
            });
        } catch (e) {
            throw noAnswer(call, e);
        }
        remember(res.headers);
        let text = "";
        try {
            text = (await readAnswer(res)).toString("utf8");
        } catch (e) {
            if (e instanceof AnswerTooLargeError) throw new VwBankError("too_large", `${call}: the answer is too large.`, res.status);
            // Of an error the status is enough
            if (res.ok) throw noAnswer(call, e);
        }
        let json: unknown;
        try {
            json = text ? JSON.parse(text) : null;
        } catch {
            json = null;
        }
        options.onResponse?.(call, res.status, { headers: res.headers, json });
        if (res.status >= 300 && res.status < 400) throw new VwBankError("site_changed", `${call}: the bank redirects (HTTP ${res.status}).`, res.status);
        if (res.status >= 500) throw new VwBankError("bank_error", `${call}: the bank answered HTTP ${res.status}.`, res.status);
        return { status: res.status, headers: res.headers, json };
    }

    return {
        request,
        clear: () => {
            cookies.clear();
            token = null;
        },
        get cookieCount() {
            return cookies.size;
        },
        get hasToken() {
            return token !== null;
        },
    };
}
