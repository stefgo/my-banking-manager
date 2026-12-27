// Bank accesses over PSD2: the real Enable Banking connector embedded in the server, against the
// simulated Enable Banking (made-up data in the form PayPal sends), never the real service.

import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEmbeddedConnector } from "@mbm/connector-enablebanking/embedded";
import { fakeEnableBanking, PAYPAL, paypalAccount, secondPaypalAccount, type FakeEnableBanking } from "@mbm/connector-enablebanking/testing";
import type { BankConnection, OfferedAccount, SyncRun } from "@mbm/shared";
import { confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

/** The approvals of the own login at a PSD2 access. */
const approvals = (c: BankConnection | undefined) => {
    if (c?.kind !== "psd2" || !c.myLogin) throw new Error("no own PSD2 login");
    return c.myLogin.psd2;
};

type Api = Awaited<ReturnType<typeof setUpSignedIn>>["api"];

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const APP_ID = randomUUID();
const credentials = { applicationId: APP_ID, privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const CALLBACK = "http://localhost/bank-callback";

let t: TestApp;
let eb: FakeEnableBanking;
/** The PayPal account the simulated bank holds; a test may change what it sends. */
let paypal: ReturnType<typeof paypalAccount>;
let api: Api;
let secret: string;

beforeEach(async () => {
    paypal = paypalAccount();
    eb = fakeEnableBanking({ applicationId: APP_ID, publicKey, aspsps: [PAYPAL], accounts: [paypal], redirectUrls: [CALLBACK, "https://localhost/bank-callback"] });
    t = await createTestApp({ connectors: { enablebanking: { embedded: true } } }, { loadEmbeddedConnectors: { enablebanking: () => createEmbeddedConnector({}, { client: { fetch: eb.fetch } }) } });
    ({ api, secret } = await setUpSignedIn(t));
});
afterEach(() => t.close());

/** PayPal access with the own login, approved (`only`: the accounts approved at the bank); answers with the connection id. */
async function approvedAccess(who: Api = api, only?: number[]): Promise<number> {
    const conn = await who<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
    expect(conn.status, JSON.stringify(conn.body)).toBe(200);
    const id = conn.body.id;
    expect((await who("PUT", `/api/bank-connections/${id}/psd2-login`, { credentials })).status).toBe(200);
    const started = await who<{ url: string }>("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: CALLBACK });
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    const done = await who<BankConnection>("POST", "/api/psd2/consent", eb.approve(only));
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    return id;
}

/** A further approval at the access (`only`: the accounts approved at the bank). */
async function approveMore(id: number, only: number[]): Promise<BankConnection & { newAccounts: number }> {
    expect((await api("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: CALLBACK })).status).toBe(200);
    const done = await api<BankConnection & { newAccounts: number }>("POST", "/api/psd2/consent", eb.approve(only));
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    return done.body;
}

/** Takes over the account of the offered list at `index` that is not taken over yet. */
async function takeOver(id: number, index = 0): Promise<number> {
    const offered = await api<{ status: string; data: { accounts: OfferedAccount[] } }>("POST", `/api/bank-connections/${id}/login/accounts`);
    expect(offered.status, JSON.stringify(offered.body)).toBe(200);
    const taken = await api<{ created: number[] }>("POST", `/api/bank-connections/${id}/accounts`, { accounts: [{ externalId: offered.body.data.accounts[index]!.externalId }] });
    expect(taken.status).toBe(200);
    return taken.body.created[0]!;
}

/** The session id at Enable Banking, from the first session lookup (taking over or listing accounts). */
const sessionId = (): string => eb.calls.find((c) => c.method === "GET" && /^\/sessions\/[^/]+$/.test(c.path))!.path.split("/")[2]!;

async function syncDone(body: object = {}): Promise<SyncRun> {
    const started = await api<SyncRun[]>("POST", "/api/sync", body);
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    for (let i = 0; i < 200; i++) {
        const { body: runs } = await api<SyncRun[]>("GET", "/api/sync");
        const run = runs.find((r) => r.id === started.body[0]!.id);
        if (run && run.status !== "running") return run;
        await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("run did not finish");
}

describe("PSD2 bank access", () => {
    it("lists the banks with typed-in credentials and with those of an own access", async () => {
        const typed = await api<{ banks: { name: string; maxConsentDays: number }[] }>("POST", "/api/psd2/banks", { country: "DE", credentials });
        expect(typed.status).toBe(200);
        expect(typed.body.banks).toEqual([expect.objectContaining({ name: "PayPal", maxConsentDays: 180 })]);
        const id = await approvedAccess();
        const reused = await api("POST", "/api/psd2/banks", { country: "DE", fromConnection: id });
        expect(reused.status).toBe(200);
    });

    it("says so when Enable Banking refuses the application", async () => {
        const res = await api<{ error: string; message: string }>("POST", "/api/psd2/banks", { country: "DE", credentials: { ...credentials, applicationId: randomUUID() } });
        expect(res.status).toBe(422);
        expect(res.body).toMatchObject({ error: "pin_wrong", message: expect.stringContaining("Application-ID") });
    });

    it("creates one access per bank and keeps FinTS steps away from it", async () => {
        const a = await api<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
        const b = await api<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
        expect(b.body.id).toBe(a.body.id);
        expect(a.body).toMatchObject({ kind: "psd2", psd2: { aspsp: "PayPal", country: "DE" }, name: "PayPal", icon: "wallet", myLogin: null });
        expect(a.body).not.toHaveProperty("fints");
        // One row in the table of its connector, none in the other
        const db = t.vault.database;
        expect(db.prepare("SELECT connection_id AS id, aspsp, country FROM psd2_connections").all()).toEqual([{ id: a.body.id, aspsp: "PayPal", country: "DE" }]);
        expect(db.prepare("SELECT count(*) AS n FROM fints_connections").get()).toEqual({ n: 0 });
        expect((await api("PUT", `/api/bank-connections/${a.body.id}/login`, { loginName: "x", pin: "1" })).status).toBe(409);
        expect((await api("PUT", `/api/bank-connections/${a.body.id}/login/tan-method`, { tanMethod: "942" })).status).toBe(409);
    });

    it("sets the application, keeps the key sealed and shows only a hint", async () => {
        const conn = await api<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
        const login = await api<{ loginHint: string; status: string; psd2: { consentUntil: string | null } }>("PUT", `/api/bank-connections/${conn.body.id}/psd2-login`, { credentials });
        expect(login.status).toBe(200);
        expect(login.body).toMatchObject({ loginHint: `App ••••${APP_ID.slice(-4)}`, status: "setup", kind: "psd2", psd2: { consentUntil: null } });
        const row = t.vault.database.prepare("SELECT sealed_credentials AS c FROM bank_logins").get() as { c: string };
        expect(row.c).not.toContain("PRIVATE KEY");
        expect(row.c).not.toContain(APP_ID);
    });

    it("approves at the bank once, only for the user who started it", async () => {
        const conn = await api<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
        const id = conn.body.id;
        await api("PUT", `/api/bank-connections/${id}/psd2-login`, { credentials });
        // Back only to MBM itself or to localhost
        expect((await api<{ error: string }>("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: "https://evil.example/bank-callback" })).body).toMatchObject({ error: "redirect_not_allowed" });
        expect((await api("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: "http://localhost/other" })).status).toBe(422);
        expect((await api("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: "https://localhost/bank-callback" })).status).toBe(200);
        expect((await api("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: CALLBACK })).status).toBe(200);
        const back = eb.approve();

        const created = await api("POST", "/api/users", { role: "admin", name: "Ben", password: "bens-langes-passwort", code: confirmCode(t, secret) });
        expect(created.status).toBe(200);
        const ben = await signInCreatedUser(t, "Ben", "bens-langes-passwort");
        expect((await ben.api("POST", "/api/psd2/consent", back)).status).toBe(404);

        const done = await api<BankConnection>("POST", "/api/psd2/consent", back);
        expect(done.status).toBe(200);
        expect(Date.parse(approvals(done.body).consentUntil!)).toBeGreaterThan(Date.now() + 179 * 86_400_000);
        expect((await api("POST", "/api/psd2/consent", back)).status).toBe(404);
        // The first approval started was replaced by the second one
        expect((await api("POST", "/api/psd2/consent", { state: "x".repeat(32), code: "c" })).status).toBe(404);
    });

    it("takes over the PayPal account and fetches balance and bookings with the user's browser", async () => {
        const id = await approvedAccess();
        const accountId = await takeOver(id);
        const account = t.vault.database.prepare("SELECT kind, currency, icon, iban, name, accepts_counters AS counters FROM accounts WHERE id = ?").get(accountId);
        // PayPal never sends the debits it fetches: the rules book them here (services/paypal.ts)
        expect(account).toEqual({ kind: "giro", currency: "EUR", icon: "wallet", iban: null, name: "PayPal", counters: 1 });

        const run = await syncDone();
        expect(run).toMatchObject({ status: "done", newTransactions: 3, foreignCurrency: 1, error: null });
        const txs = t.vault.database
            .prepare("SELECT amount, booking_date AS d, NULLIF(declined, '') AS declined, refund FROM transactions_full WHERE account_id = ? AND source = 'bank' ORDER BY booking_date")
            .all(accountId);
        // The rejected payment comes as booked with its mark, the refund with its own
        expect(txs).toEqual([
            { amount: -750, d: "2026-11-17", declined: "rejected", refund: 0 },
            { amount: 500, d: "2026-11-18", declined: null, refund: 1 },
            { amount: -1999, d: "2026-11-20", declined: null, refund: 0 },
        ]);
        // Both are settled in the balance, with their counterparty
        const settling = t.vault.database
            .prepare("SELECT s.amount, s.booking_date AS d, s.booking_text AS text, s.counterparty_name = o.counterparty_name AS party FROM transaction_links l JOIN transactions_full s ON s.id = l.from_id JOIN transactions_full o ON o.id = l.to_id WHERE l.kind = 'counter' AND l.created = 1 AND s.account_id = ? ORDER BY s.booking_date")
            .all(accountId);
        expect(settling).toEqual([
            { amount: 750, d: "2026-11-17", text: "Ausgleich", party: 1 },
            { amount: -500, d: "2026-11-18", text: "Ausgleich", party: 1 },
        ]);
        // What the bank sent for each booking stays as it came
        const raws = (t.vault.database.prepare("SELECT raw FROM transactions_full WHERE account_id = ? AND source = 'bank' ORDER BY booking_date").all(accountId) as { raw: string }[]).map((r) => JSON.parse(r.raw));
        expect(raws.map((r) => r.format)).toEqual(["enablebanking", "enablebanking", "enablebanking"]);
        expect(raws[0].data).toMatchObject({ status: "RJCT" });
        expect(t.vault.database.prepare("SELECT p.amount FROM balance_points p WHERE p.account_id = ? ORDER BY p.fetched_at DESC, p.day DESC LIMIT 1").get(accountId)).toEqual({ amount: 12345 });
        const fetches = eb.calls.filter((c) => c.path.endsWith("/transactions"));
        expect(fetches[0]!.query).toEqual({ strategy: "longest" });
        expect(fetches[0]!.headers["psu-ip-address"]).toBe("127.0.0.1");
        expect(fetches[0]!.headers["psu-user-agent"]).toBeTruthy();

        // PayPal changes bookings later: the next fetch asks again for all it has
        await syncDone();
        expect(eb.calls.filter((c) => c.path.endsWith("/transactions")).at(-1)!.query).toEqual({ strategy: "longest" });
        expect(t.vault.database.prepare("SELECT COUNT(*) AS n FROM transaction_links l JOIN transactions_full s ON s.id = l.from_id WHERE l.kind = 'counter' AND l.created = 1 AND s.account_id = ?").get(accountId)).toEqual({ n: 2 });
    });

    it("names an account that got no balance this time, once it had one, and keeps the older balance", async () => {
        const id = await approvedAccess();
        const accountId = await takeOver(id);
        const balances = paypal.balances;
        paypal.balances = [];
        // No balance before: nothing to miss
        expect(await syncDone({ connectionId: id })).toMatchObject({ status: "done", noBalanceAccounts: [] });
        paypal.balances = balances;
        expect(await syncDone({ connectionId: id })).toMatchObject({ status: "done", noBalanceAccounts: [] });
        paypal.balances = [];
        expect(await syncDone({ connectionId: id })).toMatchObject({ status: "done", noBalanceAccounts: [accountId] });
        const account = (await api<{ id: number; bankBalance: { laterCount: number } | null }[]>("GET", "/api/accounts")).body.find((a) => a.id === accountId);
        expect(account?.bankBalance).toMatchObject({ laterCount: 0 });
    });

    it("marks the login when the approval has ended at the bank", async () => {
        const id = await approvedAccess();
        await takeOver(id);
        eb.setSessionStatus(sessionId(), "REVOKED");
        const run = await syncDone({ connectionId: id });
        expect(run).toMatchObject({ status: "error", error: "consent_expired" });
        const conns = await api<BankConnection[]>("GET", "/api/bank-connections");
        expect(conns.body[0]!.myLogin).toMatchObject({ status: "consent_needed" });

        // Approved again: ready, the account stays linked
        await api("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: CALLBACK });
        const again = await api<BankConnection>("POST", "/api/psd2/consent", eb.approve());
        expect(again.body.myLogin).toMatchObject({ status: "ready" });
        expect((await syncDone({ connectionId: id })).status).toBe("done");
    });

    it("does not ask Enable Banking once the approval is past its end", async () => {
        const id = await approvedAccess();
        await takeOver(id);
        // Every approval of the access ended in 2020, each at its own second
        t.vault.database.prepare("UPDATE bank_consents SET valid_until = strftime('%Y-%m-%dT%H:%M:%fZ', '2020-01-01', '+' || id || ' seconds')").run();
        const before = eb.calls.length;
        const run = await syncDone({ connectionId: id });
        expect(run).toMatchObject({ status: "error", error: "consent_expired" });
        expect(eb.calls.length).toBe(before);
    });

    it("fetches PSD2 logins along with all others, but not before the first approval", async () => {
        const conn = await api<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
        await api("PUT", `/api/bank-connections/${conn.body.id}/psd2-login`, { credentials });
        expect((await api<SyncRun[]>("POST", "/api/sync", {})).body).toEqual([]);
    });

    it("ends the session at Enable Banking when the login goes", async () => {
        const id = await approvedAccess();
        await api("POST", `/api/bank-connections/${id}/login/accounts`);
        const sid = sessionId();
        expect((await api("DELETE", `/api/bank-connections/${id}/login`)).status).toBe(200);
        expect(eb.sessionStatus(sid)).toBe("CLOSED");
    });

    it("replaces the application and ends the approval of the old one", async () => {
        const id = await approvedAccess();
        await api("POST", `/api/bank-connections/${id}/login/accounts`);
        const sid = sessionId();
        const again = await api<{ status: string; psd2: { consentUntil: string | null } }>("PUT", `/api/bank-connections/${id}/psd2-login`, { credentials });
        expect(again.body).toMatchObject({ status: "setup", psd2: { consentUntil: null } });
        expect(eb.sessionStatus(sid)).toBe("CLOSED");
    });
});

describe("several approvals at one PSD2 access", () => {
    beforeEach(async () => {
        t.close();
        paypal = paypalAccount();
        eb = fakeEnableBanking({ applicationId: APP_ID, publicKey, aspsps: [PAYPAL], accounts: [paypal, secondPaypalAccount()], redirectUrls: [CALLBACK] });
        t = await createTestApp({ connectors: { enablebanking: { embedded: true } } }, { loadEmbeddedConnectors: { enablebanking: () => createEmbeddedConnector({}, { client: { fetch: eb.fetch } }) } });
        ({ api, secret } = await setUpSignedIn(t));
    });

    const sessions = () => eb.sessionIds();

    it("adds a second PayPal account to the access and keeps fetching the first", async () => {
        const id = await approvedAccess(api, [0]);
        const first = await takeOver(id);
        const more = await approveMore(id, [1]);
        // The first approval stays; the new account waits to be taken over
        expect(more.newAccounts).toBe(1);
        expect(more.myLogin).toMatchObject({ status: "ready" });
        expect(eb.sessionStatus(sessions()[0]!)).toBe("AUTHORIZED");

        const offered = await api<{ data: { accounts: OfferedAccount[] } }>("POST", `/api/bank-connections/${id}/login/accounts`);
        expect(offered.body.data.accounts.map((a) => [a.externalId, a.linked])).toEqual([
            ["PAYPALACCOUNT00000000000001", true],
            ["PAYPALACCOUNT00000000000002", false],
        ]);
        const second = await takeOver(id, 1);
        expect(t.vault.database.prepare("SELECT name, accepts_counters AS counters FROM accounts WHERE id = ?").get(second)).toEqual({ name: "PayPal · Kim Beispiel", counters: 1 });

        const run = await syncDone({ connectionId: id });
        expect(run).toMatchObject({ status: "done", consentEndedAccounts: [], error: null });
        expect(t.vault.database.prepare("SELECT account_id AS id, amount FROM balance_points ORDER BY account_id").all()).toEqual([{ id: first, amount: 12345 }, { id: second, amount: 5000 }]);
        const conn = (await api<BankConnection[]>("GET", "/api/bank-connections")).body[0]!;
        expect(approvals(conn).accountConsents.map((c) => c.accountId)).toEqual([first, second]);
    });

    it("gives no account the balance of another when the bank sends none for the first", async () => {
        const id = await approvedAccess(api, [0]);
        const first = await takeOver(id);
        await approveMore(id, [1]);
        const second = await takeOver(id, 1);
        const points = () => t.vault.database.prepare("SELECT account_id AS id, amount FROM balance_points ORDER BY account_id").all();
        const balances = paypal.balances;
        paypal.balances = [];
        expect(await syncDone({ connectionId: id })).toMatchObject({ status: "done", noBalanceAccounts: [] });
        expect(points()).toEqual([{ id: second, amount: 5000 }]);

        // Once it had one, the account keeps it and is named
        paypal.balances = balances;
        await syncDone({ connectionId: id });
        paypal.balances = [];
        expect(await syncDone({ connectionId: id })).toMatchObject({ status: "done", noBalanceAccounts: [first] });
        expect(points()).toEqual([{ id: first, amount: 12345 }, { id: second, amount: 5000 }]);
    });

    it("renews the approval of one account without touching the other", async () => {
        const id = await approvedAccess(api, [0]);
        await takeOver(id);
        await approveMore(id, [1]);
        await takeOver(id, 1);
        const [s1, s2] = sessions();
        const renewed = await approveMore(id, [0]);
        expect(renewed.newAccounts).toBe(0);
        expect(eb.sessionStatus(s1!)).toBe("CLOSED");
        expect(eb.sessionStatus(s2!)).toBe("AUTHORIZED");
        expect((await syncDone({ connectionId: id })).status).toBe("done");
    });

    it("skips the account whose approval has ended and fetches the other", async () => {
        const id = await approvedAccess(api, [0]);
        const first = await takeOver(id);
        await approveMore(id, [1]);
        const second = await takeOver(id, 1);
        eb.setSessionStatus(sessions()[0]!, "REVOKED");

        const run = await syncDone({ connectionId: id });
        expect(run).toMatchObject({ status: "done", consentEndedAccounts: [first], missingAccounts: [], error: null });
        expect(t.vault.database.prepare("SELECT DISTINCT account_id AS id FROM balance_points").all()).toEqual([{ id: second }]);
        const access = (await api<BankConnection[]>("GET", "/api/bank-connections")).body[0];
        expect(access?.myLogin?.status).toBe("ready");
        const login = approvals(access);
        const ended = login.accountConsents.find((c) => c.accountId === first)!;
        expect(Date.parse(ended.until)).toBeLessThanOrEqual(Date.now());

        // A closed account needs no approval: neither pointed out nor missed by the fetch
        await api("POST", `/api/accounts/${first}/close`, { date: "2026-11-01" });
        expect(await syncDone({ connectionId: id })).toMatchObject({ status: "done", consentEndedAccounts: [], missingAccounts: [] });
        expect(approvals((await api<BankConnection[]>("GET", "/api/bank-connections")).body[0]).accountConsents.map((c) => c.accountId)).toEqual([second]);
        await api("POST", `/api/accounts/${first}/reopen`);

        // Approved again with the first account: both are fetched again
        await approveMore(id, [0]);
        expect((await syncDone({ connectionId: id })).consentEndedAccounts).toEqual([]);
    });

    it("keeps one row per approval and end, and drops those no account names any more", async () => {
        const db = t.vault.database;
        const consents = () => db.prepare("SELECT id, valid_until AS until FROM bank_consents ORDER BY id").all() as { id: number; until: string }[];
        const consentOf = (account: number) => (db.prepare("SELECT consent_id AS c FROM bank_login_accounts WHERE account_id = ?").get(account) as { c: number | null }).c;

        const id = await approvedAccess(api, [0]);
        const first = await takeOver(id);
        await approveMore(id, [1]);
        const second = await takeOver(id, 1);
        const [a, b] = consents();
        expect([consentOf(first), consentOf(second)]).toEqual([a!.id, b!.id]);
        // The login's end is the latest one
        let login = approvals((await api<BankConnection[]>("GET", "/api/bank-connections")).body[0]);
        expect(login.consentUntil).toBe(b!.until);

        // Renewed for the first account: its old approval goes, the other stays
        await approveMore(id, [0]);
        const [kept, renewed] = consents();
        expect(kept).toEqual(b);
        expect(renewed!.until > b!.until).toBe(true);
        expect([consentOf(first), consentOf(second)]).toEqual([renewed!.id, b!.id]);
        login = approvals((await api<BankConnection[]>("GET", "/api/bank-connections")).body[0]);
        expect(login.consentUntil).toBe(renewed!.until);
        expect(login.accountConsents).toEqual([
            { accountId: first, until: renewed!.until },
            { accountId: second, until: b!.until },
        ]);

        // A new application: no approval of the old one is left
        expect((await api("PUT", `/api/bank-connections/${id}/psd2-login`, { credentials })).status).toBe(200);
        expect(consents()).toEqual([]);
        expect([consentOf(first), consentOf(second)]).toEqual([null, null]);
        login = approvals((await api<BankConnection[]>("GET", "/api/bank-connections")).body[0]);
        expect(login).toMatchObject({ consentUntil: null, accountConsents: [] });
    });

    it("ends all approvals when the login goes", async () => {
        const id = await approvedAccess(api, [0]);
        await approveMore(id, [1]);
        expect((await api("DELETE", `/api/bank-connections/${id}/login`)).status).toBe(200);
        expect(sessions().map((s) => eb.sessionStatus(s))).toEqual(["CLOSED", "CLOSED"]);
    });
});
