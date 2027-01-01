// Several FinTS accesses to the same bank, each with its own login, and the rule that an account is
// in MBM through one access only.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Account, ActivityEntry, BankConnection, OfferedAccount, SyncRun } from "@mbm/shared";
import { createPsd2Connection, heldBy } from "./services/bankaccess.js";
import { insertTestBooking } from "./testing/bookings.js";
import { startFakeConnector, type FakeConnector } from "./testing/fakeConnector.js";
import { countedRules } from "./testing/rules.js";
import { confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

type Api = Awaited<ReturnType<typeof setUpSignedIn>>["api"];

const BLZ = "37050299";
const URL_ = "https://banking.example.invalid/fints30";
const caps = { balance: true, transactions: true, cardTransactions: false, transfer: true, instantTransfer: true, standingOrders: false, scheduledTransfers: false };
const account = (n: string) => ({
    accountNumber: n, subAccount: "", iban: `DE0237050299000${n}`, bic: "COKSDE33XXX", externalId: `DE0237050299000${n}`,
    name: `Giro ${n}`, owner: "Anna", currency: "EUR", kind: "giro", capabilities: caps,
});
const PRIVATE = account("1111111");
const BUSINESS = account("2222222");
const SHARED = account("3333333");
const CARD = { ...account("4444444"), accountNumber: "4111000000001234", iban: null, externalId: "4111000000001234", name: "Karte", kind: "credit_card" };

let t: TestApp;
let fc: FakeConnector;
let api: Api;
let secret: string;
/** What each login name reaches at the bank. */
let reach: Record<string, unknown[]>;

beforeEach(async () => {
    fc = await startFakeConnector();
    t = await createTestApp({ connectors: { fints: { socket: fc.socket } }, bankPollMs: 20 });
    ({ api, secret } = await setUpSignedIn(t));
    reach = { privat: [PRIVATE, SHARED, CARD], firma: [BUSINESS, SHARED, CARD] };
    fc.on("checkBank", () => ({ bankName: "Kreissparkasse Köln", bpdVersion: 12, pinTan: true, jobs: ["HKSAL"] }));
    fc.on("tanMethods", () => ({ status: "done", data: { methods: [{ id: "923", name: "pushTAN 2.0", decoupled: true, needsMedium: false }] }, state: "S" }));
    fc.on("accounts", (body) => ({ status: "done", data: { accounts: reach[(body as { login: { userId: string } }).login.userId] }, state: "S" }));
});
afterEach(async () => {
    await t.close();
    await fc.close();
});

const create = async (who: Api, extra: object = {}) => {
    const r = await who<BankConnection>("POST", "/api/bank-connections", { blz: BLZ, fintsUrl: URL_, ...extra });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
};
const signIn = (who: Api, id: number, loginName: string) => who<{ error?: string }>("PUT", `/api/bank-connections/${id}/login`, { loginName, pin: `pin-${loginName}` });
const take = (who: Api, id: number, ...ids: string[]) => who<{ created: number[]; error?: string }>("POST", `/api/bank-connections/${id}/accounts`, { accounts: ids.map((externalId) => ({ externalId })) });
const offer = async (who: Api, id: number) => {
    const r = await who<{ data: { accounts: OfferedAccount[] } }>("POST", `/api/bank-connections/${id}/login/accounts`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return Object.fromEntries(r.body.data.accounts.map((a) => [a.externalId, a.heldBy]));
};
/** An access with its login and TAN method. */
async function access(who: Api, loginName: string, extra: object = {}): Promise<number> {
    const { id } = await create(who, extra);
    expect((await signIn(who, id, loginName)).status).toBe(200);
    expect((await who("PUT", `/api/bank-connections/${id}/login/tan-method`, { tanMethod: "923" })).status).toBe(200);
    return id;
}
const second = { additional: true, name: "Sparkasse geschäftlich" };

describe("several accesses to one bank", () => {
    it("adds a further one only when asked, and keeps the first login", async () => {
        const first = await access(api, "privat");
        expect((await create(api)).id).toBe(first);
        const further = await create(api, second);
        expect(further).toMatchObject({ name: "Sparkasse geschäftlich", myLogin: null });
        expect(further.id).not.toBe(first);
        const hint = async () => (await api<BankConnection[]>("GET", "/api/bank-connections")).body.find((c) => c.id === first)!.myLogin!.loginHint;
        const before = await hint();
        expect((await signIn(api, further.id, "firma")).status).toBe(200);
        expect(await hint()).toBe(before);
    });

    it("returns the access with the own login first, else the oldest", async () => {
        const first = await create(api);
        const own = await access(api, "firma", second);
        expect((await create(api)).id).toBe(own);
        await api("POST", "/api/users", { role: "admin", name: "Ben", password: "bens-langes-passwort", code: confirmCode(t, secret) });
        const ben = await signInCreatedUser(t, "Ben", "bens-langes-passwort");
        expect((await create(ben.api)).id).toBe(first.id);
    });

    it("refuses the login name of another own access, but not to set up the same one again", async () => {
        const first = await access(api, "privat");
        const { id } = await create(api, second);
        expect(await signIn(api, id, "privat")).toMatchObject({ status: 409, body: { error: "login_exists" } });
        expect((await api<BankConnection[]>("GET", "/api/bank-connections")).body.find((c) => c.id === id)!.myLogin).toBeNull();
        expect((await signIn(api, first, "privat")).status).toBe(200);
        expect((await signIn(api, id, "firma")).status).toBe(200);
    });

    it("fetches each account with the login of its access, and removing one leaves the other", async () => {
        const a = await access(api, "privat");
        const b = await access(api, "firma", second);
        await offer(api, a);
        await offer(api, b);
        const one = (await take(api, a, PRIVATE.externalId)).body.created[0]!;
        const two = (await take(api, b, BUSINESS.externalId)).body.created[0]!;
        const users = async (accountId: number) => {
            const from = fc.received.length;
            const started = await api<SyncRun[]>("POST", "/api/sync", { accountId });
            expect(started.body).toHaveLength(1);
            for (let i = 0; i < 200; i++) {
                const run = (await api<SyncRun[]>("GET", "/api/sync")).body.find((r) => r.id === started.body[0]!.id)!;
                if (run.status !== "running") break;
                await new Promise((r) => setTimeout(r, 10));
            }
            return new Set(fc.received.slice(from).map((r) => (r.body as { login?: { userId: string } } | undefined)?.login?.userId).filter(Boolean));
        };
        expect(await users(one)).toEqual(new Set(["privat"]));
        expect(await users(two)).toEqual(new Set(["firma"]));

        expect((await api("DELETE", `/api/bank-connections/${a}?accounts=delete`, { password: "sehr-geheimes-passwort" })).status).toBe(200);
        expect((await api<BankConnection[]>("GET", "/api/bank-connections")).body).toMatchObject([{ id: b, accountCount: 1, myLogin: { fints: { tanMethod: { id: "923" } } } }]);
        expect(await users(two)).toEqual(new Set(["firma"]));
    });

    it("renames an access", async () => {
        const { id } = await create(api);
        expect(await api("PATCH", `/api/bank-connections/${id}`, { name: "  Privat " })).toMatchObject({ status: 200, body: { id, name: "Privat" } });
        expect((await api("PATCH", `/api/bank-connections/${id}`, { name: " " })).status).toBe(400);
        expect((await api("PATCH", "/api/bank-connections/999", { name: "X" })).status).toBe(404);
    });
});

describe("one source per account", () => {
    it("refuses an IBAN and, without one, the same id at the same bank code", async () => {
        const a = await access(api, "privat");
        const b = await access(api, "firma", second);
        const name = (await api<BankConnection[]>("GET", "/api/bank-connections")).body.find((c) => c.id === a)!.name;
        await offer(api, a);
        expect((await take(api, a, SHARED.externalId, CARD.externalId)).status).toBe(200);
        expect(await offer(api, b)).toEqual({ [BUSINESS.externalId]: null, [SHARED.externalId]: name, [CARD.externalId]: name });
        expect(await take(api, b, SHARED.externalId)).toMatchObject({ status: 409, body: { error: "account_held" } });
        expect(await take(api, b, CARD.externalId)).toMatchObject({ status: 409, body: { error: "account_held" } });
        expect((await take(api, b, BUSINESS.externalId)).status).toBe(200);
        // Its own access still knows it as its account
        expect((await offer(api, a))[SHARED.externalId]).toBeNull();

        // A fetch does not report held accounts as new
        const started = await api<SyncRun[]>("POST", "/api/sync", { connectionId: b });
        let run = started.body[0]!;
        for (let i = 0; i < 200 && run.status === "running"; i++) {
            await new Promise((r) => setTimeout(r, 10));
            run = (await api<SyncRun[]>("GET", "/api/sync")).body.find((r) => r.id === run.id)!;
        }
        expect(run.newAccounts).toEqual([]);

        // As an offline account it holds nothing back
        expect((await api("DELETE", `/api/bank-connections/${a}?accounts=keep`, { password: "sehr-geheimes-passwort" })).status).toBe(200);
        expect((await offer(api, b))[SHARED.externalId]).toBeNull();
        expect((await take(api, b, SHARED.externalId)).status).toBe(200);
    });

    it("leaves an account without an IBAN its number at the bank when it goes offline: rules still find it", async () => {
        const [a, b] = [await access(api, "privat"), await access(api, "firma")];
        await offer(api, a);
        await take(api, a, CARD.externalId, SHARED.externalId);
        const list = async () => (await api<Account[]>("GET", "/api/accounts")).body;
        const card = (await list()).find((x) => x.name === "Karte")!;
        expect(card).toMatchObject({ iban: null, bankId: CARD.externalId });
        expect((await list()).find((x) => x.id !== card.id)!.bankId).toBeNull();
        insertTestBooking(t.vault.database, { account_id: card.id, booking_date: "2026-11-02", amount: -1000, source: "bank" });
        const categoryId = (await api<{ id: number }>("POST", "/api/categories", { name: "Test" })).body.id;
        await api("POST", "/api/rules", { query: `konto:${CARD.externalId}`, categoryId });
        const hits = async () => (await countedRules(api))[0]!.hits;
        expect(await hits()).toBe(1);

        expect((await api("POST", `/api/accounts/${card.id}/detach`, { mode: "keep" })).status).toBe(200);
        expect((await list()).find((x) => x.id === card.id)).toMatchObject({ connectionId: null, bankId: CARD.externalId });
        expect(await hits()).toBe(1);
        expect((await api<ActivityEntry[]>("GET", "/api/activity")).body.find((e) => e.action === "account_detached")).toMatchObject({ target: "Karte", targetIdent: card.ident });

        // The same with the whole access
        await offer(api, b);
        await take(api, b, CARD.externalId);
        expect(await list()).toHaveLength(3);
        expect((await api("DELETE", `/api/bank-connections/${b}?accounts=keep`, { password: "sehr-geheimes-passwort" })).status).toBe(200);
        expect((await list()).filter((x) => x.bankId === CARD.externalId && x.connectionId === null)).toHaveLength(2);
    });

    it("compares the IBAN across kinds of access, an id without IBAN only between FinTS accesses", async () => {
        const db = t.vault.database;
        const a = await access(api, "privat");
        await offer(api, a);
        await take(api, a, SHARED.externalId, CARD.externalId);
        const psd2 = createPsd2Connection(db, { aspsp: "Beispielbank", country: "DE", name: "Über PSD2" }).id;
        const spaced = SHARED.iban.replace(/(.{4})/g, "$1 ");
        expect(heldBy(db, psd2, { iban: spaced, externalId: "x" })).not.toBeNull();
        expect(heldBy(db, psd2, { iban: null, externalId: CARD.externalId })).toBeNull();
        // The other way round: the PSD2 access has it first
        db.prepare("UPDATE accounts SET connection_id = ? WHERE external_id IN (?, ?)").run(psd2, SHARED.externalId, CARD.externalId);
        expect(await offer(api, a)).toEqual({ [PRIVATE.externalId]: null, [SHARED.externalId]: "Über PSD2", [CARD.externalId]: null });
        // Another bank code: the same number is another account
        const other = (await create(api, { blz: "12030000", fintsUrl: "https://andere.example.invalid/" })).id;
        db.prepare("UPDATE accounts SET connection_id = ? WHERE external_id = ?").run(other, CARD.externalId);
        expect((await offer(api, a))[CARD.externalId]).toBeNull();
    });
});
