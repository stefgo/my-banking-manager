// The user key a request unwraps is overwritten with zeros once the request is done
// (plans/vertikale-analyse.md, V3); a fetch keeps its own copy and still opens the login.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { startFakeConnector, type FakeConnector } from "./testing/fakeConnector.js";

/** Every copy of the user key a request got, in order. */
const handedOut = vi.hoisted(() => [] as Buffer[]);

vi.mock("./services/userkey.js", async (original) => {
    const mod = await original<typeof import("./services/userkey.js")>();
    return {
        ...mod,
        userKeyOfSession: (...args: Parameters<typeof mod.userKeyOfSession>) => {
            const key = mod.userKeyOfSession(...args);
            if (key) handedOut.push(key);
            return key;
        },
    };
});

let t: TestApp;
let fc: FakeConnector;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const GIRO = {
    accountNumber: "1234567", subAccount: "", iban: "DE02370502990001234567", bic: null, externalId: "DE02370502990001234567", name: "Girokonto", owner: "Anna", currency: "EUR", kind: "giro",
    capabilities: { balance: true, transactions: true, cardTransactions: false, transfer: false, instantTransfer: false, standingOrders: false, scheduledTransfers: false },
};

beforeEach(async () => {
    handedOut.length = 0;
    fc = await startFakeConnector();
    t = await createTestApp({ connectors: { fints: { socket: fc.socket } }, bankPollMs: 20 });
    ({ api } = await setUpSignedIn(t));
    fc.on("checkBank", () => ({ bankName: "Testbank", bpdVersion: 1, pinTan: true, jobs: [] }));
    fc.on("tanMethods", () => ({ status: "done", data: { methods: [{ id: "923", name: "pushTAN", decoupled: true, needsMedium: false }] }, state: "S0" }));
    fc.on("accounts", () => ({ status: "done", data: { accounts: [GIRO] }, state: "S1" }));
    fc.on("balances", () => ({ status: "done", data: { balances: [{ externalId: GIRO.iban, booked: 1000, currency: "EUR", date: "2026-11-15", pending: null, available: null, creditLine: null }] }, state: "S2" }));
    fc.on("transactions", () => ({ status: "done", data: { transactions: [] }, state: "S3" }));
});

afterEach(async () => {
    await t.close();
    await fc.close();
});

const zeroed = (key: Buffer) => key.every((b) => b === 0);

describe("the user key of a request", () => {
    it("is zeroed after each request that used it, and a fetch still opens the login with its own copy", async () => {
        const { body: conn } = await api<{ id: number }>("POST", "/api/bank-connections", { blz: "37050299", fintsUrl: "https://bank.example.invalid/fints" });
        expect((await api("PUT", `/api/bank-connections/${conn.id}/login`, { loginName: "anna1234567", pin: "1234", savePin: true })).status).toBe(200);
        expect((await api("PUT", `/api/bank-connections/${conn.id}/login/tan-method`, { tanMethod: "923" })).status).toBe(200);
        expect((await api("POST", `/api/bank-connections/${conn.id}/login/accounts`)).status).toBe(200);
        expect((await api("PATCH", `/api/bank-connections/${conn.id}/login`, { pin: "1234" })).status).toBe(200);
        expect((await api("POST", `/api/bank-connections/${conn.id}/accounts`, { accounts: [{ externalId: GIRO.externalId }] })).status).toBe(200);
        expect(handedOut.length).toBeGreaterThanOrEqual(3);
        expect(handedOut.filter((k) => !zeroed(k))).toEqual([]);

        expect((await api("POST", "/api/sync", {})).status).toBe(200);
        expect(handedOut.filter((k) => !zeroed(k))).toEqual([]);
        for (let i = 0; i < 200; i++) {
            const runs = (await api<{ status: string; error: string | null }[]>("GET", "/api/sync")).body;
            if (runs[0]?.status === "done") {
                expect(runs[0].error).toBeNull();
                return;
            }
            await new Promise((r) => setTimeout(r, 10));
        }
        throw new Error("timeout waiting for the fetch");
    });
});
