import { describe, expect, it, vi } from "vitest";
import { ALLOWED, API_BASE, createHttp, ForbiddenCallError, VwBankError, type AllowedCall } from "./http.js";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("allow list", () => {
    it("holds only the sign-in calls, the account list and the bookings", () => {
        // A change here is a change of what the connector may do at the bank: read-only.
        expect([...ALLOWED].sort()).toEqual(
            [
                "GET /AccountListService/accountlist",
                "GET /AuthenticationService/refreshsession",
                "POST /AuthenticationService/authentication/check",
                "POST /AuthenticationService/authentication/execute",
                "POST /AuthenticationService/logout",
                "POST /CashFlowService/cashflow/list/get",
                "POST /TransactionAuthorizationService/pushtan/transaction/authorize",
                "POST /TransactionAuthorizationService/pushtan/transaction/checkstate",
            ].sort(),
        );
        for (const call of ALLOWED) expect(call).not.toMatch(/transfer|payment|order|standing|sepa|postbox|document/i);
    });

    it.each([
        "POST /TransferService/transfer/execute",
        "GET /AccountListService/accountlist?x=1",
        "GET /AccountListService/../TransferService/x",
        "POST /AccountListService/accountlist",
        "GET https://example.com/AccountListService/accountlist",
        "GET //example.com/AccountListService/accountlist",
    ])("refuses %s before it reaches the network", async (call) => {
        const fetch = vi.fn();
        const http = createHttp({ fetch });
        await expect(http.request(call as AllowedCall)).rejects.toBeInstanceOf(ForbiddenCallError);
        expect(fetch).not.toHaveBeenCalled();
    });

    it("never follows a redirect", async () => {
        const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://services.banking.volkswagenbank.de/TransferService/x" } }));
        const http = createHttp({ fetch });
        const err = await http.request("GET /AccountListService/accountlist").catch((e: unknown) => e);
        expect(err).toBeInstanceOf(VwBankError);
        expect((err as VwBankError).code).toBe("site_changed");
        expect(fetch).toHaveBeenCalledOnce();
        expect((fetch.mock.calls[0] as unknown as [URL, RequestInit])[1].redirect).toBe("manual");
    });
});

describe("requests", () => {
    it("sends the client info, JSON and the cookies the bank set", async () => {
        const seen: { url: string; headers: Record<string, string>; body?: unknown }[] = [];
        const fetch = vi.fn(async (url: URL | string | Request, init?: RequestInit) => {
            seen.push({ url: String(url), headers: init?.headers as Record<string, string>, body: init?.body });
            const res = json(200, { Status: "ok" });
            res.headers.append("set-cookie", "A=1; Path=/; Secure; HttpOnly");
            res.headers.append("set-cookie", "B=x=y; Path=/");
            return res;
        }) as unknown as typeof globalThis.fetch;
        const http = createHttp({ fetch });
        await http.request("POST /AuthenticationService/logout", { body: {} });
        await http.request("GET /AccountListService/accountlist");
        expect(seen[0]!.url).toBe(`${API_BASE}/AuthenticationService/logout`);
        expect(seen[0]!.headers["x-client-info"]).toBe('{"ClientType":"Browser"}');
        expect(seen[0]!.headers["content-type"]).toBe("application/json");
        expect(seen[0]!.body).toBe("{}");
        expect(seen[0]!.headers.cookie).toBeUndefined();
        expect(seen[1]!.headers.cookie).toBe("A=1; B=x=y");
        expect(seen[1]!.headers["content-type"]).toBeUndefined();
        expect(http.cookieCount).toBe(2);
    });

    it("drops cookies the bank expires, and all of them on clear", async () => {
        let n = 0;
        const fetch = vi.fn(async () => {
            const res = json(200, {});
            if (n++ === 0) {
                res.headers.append("set-cookie", "A=1");
                res.headers.append("set-cookie", "B=2");
            } else {
                res.headers.append("set-cookie", "A=; Max-Age=0");
                res.headers.append("set-cookie", "B=; Expires=Thu, 01 Jan 1970 00:00:00 GMT");
            }
            return res;
        }) as unknown as typeof globalThis.fetch;
        const http = createHttp({ fetch });
        await http.request("GET /AuthenticationService/refreshsession");
        expect(http.cookieCount).toBe(2);
        await http.request("GET /AuthenticationService/refreshsession");
        expect(http.cookieCount).toBe(0);
        await http.request("GET /AuthenticationService/refreshsession").catch(() => undefined);
        http.clear();
        expect(http.cookieCount).toBe(0);
    });

    it("keeps the latest token of the bank and sends it until cleared", async () => {
        const sent: (string | undefined)[] = [];
        let n = 0;
        const fetch = vi.fn(async (_url: URL | string | Request, init?: RequestInit) => {
            sent.push((init?.headers as Record<string, string>).authorization);
            n++;
            return json(200, {}, n === 1 ? { authorization: "Bearer a" } : n === 3 ? { authorization: "Bearer b" } : {});
        }) as unknown as typeof globalThis.fetch;
        const http = createHttp({ fetch });
        for (let i = 0; i < 4; i++) await http.request("GET /AuthenticationService/refreshsession");
        expect(sent).toEqual([undefined, "Bearer a", "Bearer a", "Bearer b"]);
        expect(http.hasToken).toBe(true);
        http.clear();
        expect(http.hasToken).toBe(false);
        await http.request("GET /AuthenticationService/refreshsession");
        expect(sent.at(-1)).toBeUndefined();
    });

    it("tells server errors, a missing network and a timeout apart", async () => {
        const code = (fetch: typeof globalThis.fetch) =>
            createHttp({ fetch, timeoutMs: 10 })
                .request("GET /AccountListService/accountlist")
                .catch((e: VwBankError) => e.code);
        expect(await code((async () => json(503, {})) as unknown as typeof globalThis.fetch)).toBe("bank_error");
        expect(await code((async () => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof globalThis.fetch)).toBe("unreachable");
        expect(await code((async () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" }))) as unknown as typeof globalThis.fetch)).toBe("timeout");
    });

    it("hands each answer to the probe's hook, also a refused one", async () => {
        const seen: [string, number, unknown][] = [];
        const http = createHttp({ fetch: (async () => json(401, { Status: "Unauthorized" })) as unknown as typeof globalThis.fetch, onResponse: (call, status, a) => seen.push([call, status, a.json]) });
        await http.request("GET /AccountListService/accountlist");
        expect(seen).toEqual([["GET /AccountListService/accountlist", 401, { Status: "Unauthorized" }]]);
    });
});

/** An answer that never ends, and whether the connector let go of it. */
function endless(): { body: ReadableStream<Uint8Array>; released: () => boolean } {
    let released = false;
    const body = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)), cancel: () => void (released = true) });
    return { body, released: () => released };
}
const broken = (e: Error) => new ReadableStream<Uint8Array>({ start: (c) => c.error(e) });

describe("the body of an answer", () => {
    const get = (body: ReadableStream<Uint8Array>, status = 200) => createHttp({ fetch: (async () => new Response(body, { status })) as typeof fetch }).request("GET /AccountListService/accountlist");

    it("is not read beyond the upper bound", async () => {
        const { body, released } = endless();
        await expect(get(body)).rejects.toMatchObject({ code: "too_large" });
        expect(released()).toBe(true);
    });

    it("that breaks off counts as no answer; of an error the status stays", async () => {
        await expect(get(broken(new TypeError("terminated")))).rejects.toMatchObject({ code: "unreachable" });
        await expect(get(broken(new DOMException("late", "TimeoutError")))).rejects.toMatchObject({ code: "timeout" });
        await expect(get(broken(new TypeError("terminated")), 503)).rejects.toMatchObject({ code: "bank_error", status: 503 });
    });
});
