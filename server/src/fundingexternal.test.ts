// The origin "Andere Quelle" (plans/herkunft-andere-quelle.md): the money of a payment came from a
// source MBM does not fetch. MBM settles the payment and each refund in the balance, without a
// category; bookings of the matcher never count in figures. It replaces "Mit unbekannter Buchung
// ausgleichen": only in accounts the matcher works on, for one payment or a selection.

import { ConnectorTransaction, type Account, type CategoryList, type FundingSourcesResponse, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { balanceAt } from "./services/accounts.js";
import { applyFetch } from "./services/fetchimport.js";
import { createConnection } from "./services/bankaccess.js";
import { readDecisions } from "./services/fundingstore.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { insertTestBooking } from "./testing/bookings.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
const BALANCE = 10000;

let wallet: number;
let giro: number;

let refs = 0;
const tx = (bookingDate: string, amount: number, name: string, over: Record<string, unknown> = {}) => ({
    bookingDate, valueDate: bookingDate, amount, currency: "EUR", status: "booked", counterpartyName: name, ultimateParty: "", counterpartyIban: null, counterpartyBic: null,
    remittance: "", endToEndId: null, mandateId: null, creditorId: null, bookingText: amount < 0 ? "Zahlung" : "Erstattung", bankReference: `R${++refs}`, isReturn: false, returnReason: "", ...over,
});
const fetched = (accountId: number, txs: ReturnType<typeof tx>[], booked = BALANCE) =>
    applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), { externalId: String(accountId), booked, currency: "EUR", date: "2026-11-30", pending: null, available: null, creditLine: null }, null, { byReference: true });

function bankAccount(name: string): number {
    const conn = Number(createConnection(db(), { blz: "37050299", fintsUrl: "https://bank.example/", bankName: "Testbank" }, null).id);
    return Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, ?, 'giro', ?, 'wallet', 'blue', 0, ?)").run(conn, name, name, NOW).lastInsertRowid);
}

const all = async (q = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
const txOf = async (id: number) => (await all()).find((x) => x.id === id)!;
/** The booking of the bank with this counterparty; the payment where there is a refund as well. */
const idOf = async (name: string, accountId = wallet) =>
    (await all()).filter((x) => x.counterpartyName === name && x.accountId === accountId && x.source === "bank").sort((a, b) => a.amount - b.amount)[0]!.id;
const accountOf = async (id: number) => (await api<Account[]>("GET", "/api/accounts")).body.find((a) => a.id === id)!;
/** The settlements and credits of the matcher in the wallet. */
const entries = async () => (await all()).filter((x) => x.accountId === wallet && x.funding?.role === "entry");
const setSource = (id: number, source: string) => api("POST", `/api/transactions/${id}/funding/source`, { source });

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    wallet = bankAccount("Wallet");
    giro = bankAccount("Giro");
    // A rejected payment and its refund give the wallet a decision of the matcher: it works there
    fetched(wallet, [
        tx("2026-11-02", -5000, "Gutscheinladen", { remittance: "Bestellung 1" }),
        tx("2026-11-03", -2750, "Gartenwelt", { declined: "rejected" }),
        tx("2026-11-04", -1800, "Spielwerk"),
        tx("2026-11-06", 900, "Spielwerk", { refund: true }),
        tx("2026-11-08", 2000, "Freund"),
        tx("2026-11-09", -700, "Kiosk", { status: "pending" }),
        tx("2026-11-10", 2750, "Gartenwelt", { refund: true }),
    ]);
    fetched(giro, [tx("2026-11-02", -3000, "Supermarkt")]);
});

afterEach(async () => {
    await t.close();
});

describe("where the origin can be set", () => {
    it("says so at each account: where the matcher decided something or the balance has a gap", async () => {
        expect((await accountOf(wallet)).fundingActive).toBe(true);
        // A current account the bank delivers in full: nothing marked, no gap
        expect((await accountOf(giro)).fundingActive).toBe(false);
        // Switched off, or closed: no more
        db().prepare("INSERT INTO funding_settings (account_id, enabled) VALUES (?, 0)").run(wallet);
        expect((await accountOf(wallet)).fundingActive).toBe(false);
        db().prepare("DELETE FROM funding_settings WHERE account_id = ?").run(wallet);
        db().prepare("UPDATE accounts SET closed_on = '2026-11-30' WHERE id = ?").run(wallet);
        expect((await accountOf(wallet)).fundingActive).toBe(false);
    });

    it("refuses what has no origin of its own", async () => {
        const status = async (id: number) => {
            const r = await setSource(id, "external");
            return [r.status, (r.body as { error?: string }).error];
        };
        expect(await status(await idOf("Freund"))).toEqual([400, "not_payment"]);
        expect(await status(await idOf("Kiosk"))).toEqual([400, "pending"]);
        expect(await status(await idOf("Supermarkt", giro))).toEqual([400, "inactive"]);
        // Linked by hand to another booking: the link says where the money went
        const a = await idOf("Gutscheinladen");
        const other = insertTestBooking(db(), { account_id: wallet, booking_date: "2026-11-02", amount: 5000, counterparty_name: "Gegenstück", first_seen_at: NOW, source: "manual" });
        expect((await api("POST", `/api/transactions/${a}/counter/link`, { transactionId: other })).status).toBe(200);
        expect(await status(a)).toEqual([400, "has_counter"]);
        expect((await setSource(9999, "external")).status).toBe(404);
    });
});

describe("Andere Quelle", () => {
    it("settles the payment in the same account, without a category, and keeps the bank's balance", async () => {
        const payment = await idOf("Gutscheinladen");
        const shopping = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.effectiveFlow !== "none" && c.parentId !== null)!.id;
        await api("PUT", "/api/transactions/category", { ids: [payment], categoryId: shopping });
        const before = (await accountOf(wallet)).balance;
        const history = () => ["2026-11-01", "2026-11-02", "2026-11-30"].map((d) => balanceAt(db(), wallet, d));
        const was = history();
        expect((await setSource(payment, "external")).status).toBe(200);
        const [entry] = (await entries()).filter((e) => e.counter?.transactionId === payment);
        expect(entry).toMatchObject({
            bookingDate: "2026-11-02",
            amount: 5000,
            counterpartyName: "Gutscheinladen",
            bookingText: "Ausgleich",
            categoryId: null,
            counter: { transactionId: payment, made: "self", origin: "matcher" },
        });
        // The payment stays an expense with its own category, and says where the money came from
        expect(await txOf(payment)).toMatchObject({ categoryId: shopping, funding: { role: "payment", source: "external", madeBy: "user" } });
        expect((await accountOf(wallet)).balance).toBe(before);
        // Before the day 50 € lower: the money was never in the account
        expect(history()).toEqual([was[0]! - 5000, was[1], was[2]]);
    });

    it("settles each refund of the payment as well", async () => {
        const payment = await idOf("Spielwerk");
        const refund = (await all()).find((x) => x.counterpartyName === "Spielwerk" && x.amount === 900)!.id;
        // Without evidence the refund stays on its own (the payment is booked, not rejected)
        await api("POST", `/api/transactions/${refund}/funding/refund`, { paymentId: payment });
        expect((await setSource(payment, "external")).status).toBe(200);
        expect((await entries()).filter((e) => [payment, refund].includes(e.counter!.transactionId)).map((e) => e.amount).sort((a, b) => a - b)).toEqual([-900, 1800]);
    });

    it("is taken back by another origin; the settlement goes", async () => {
        const payment = await idOf("Gutscheinladen");
        await setSource(payment, "external");
        expect((await setSource(payment, "balance")).status).toBe(200);
        expect((await entries()).filter((e) => e.counter?.transactionId === payment)).toEqual([]);
        expect((await txOf(payment)).funding).toMatchObject({ source: "balance", madeBy: "user" });
    });

    it("never counts in figures, also with a category that counts", async () => {
        const stats = async () => {
            const q = "scope=all&from=2026-11-01&to=2026-11-30";
            const cash = (await api<{ income: number; expenses: number }>("GET", `/api/stats/cashflow?${q}`)).body;
            const sums = (await api<{ sums: { categoryId: number | null; amount: number }[] }>("GET", `/api/stats/categories?${q}`)).body.sums;
            return { income: cash.income, expenses: cash.expenses, none: sums.find((s) => s.categoryId === null)?.amount ?? 0 };
        };
        const was = await stats();
        const payment = await idOf("Gutscheinladen");
        await setSource(payment, "external");
        expect(await stats()).toEqual(was);
        const [entry] = (await entries()).filter((e) => e.counter?.transactionId === payment);
        const counting = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.effectiveFlow !== "none" && c.parentId !== null)!.id;
        await api("PUT", "/api/transactions/category", { ids: [entry!.id], categoryId: counting });
        expect((await stats()).income).toBe(was.income);
        expect((await all()).some((x) => x.id === entry!.id)).toBe(true);
    });
});

describe("a selection", () => {
    it("sets the origin of each payment, names those it skips, and logs once", async () => {
        const [a, b, c, d, e] = [await idOf("Gutscheinladen"), await idOf("Spielwerk"), await idOf("Freund"), await idOf("Kiosk"), await idOf("Supermarkt", giro)];
        const r = await api<FundingSourcesResponse>("POST", "/api/funding/source", { ids: [a, b, c, d, e, 9999, a], source: "external" });
        expect(r.status).toBe(200);
        expect(r.body).toEqual({
            set: 2,
            skipped: [
                { id: c, reason: "not_payment" },
                { id: d, reason: "pending" },
                { id: e, reason: "inactive" },
                { id: 9999, reason: "not_found" },
            ],
        });
        const decided = readDecisions(db(), "d.account_id = ? AND d.state = 'active' AND d.made_by = 'user'", wallet);
        expect(decided.map((x) => [x.paymentId, x.source]).sort()).toEqual([
            [a, "external"],
            [b, "external"],
        ].sort());
        expect((await entries()).map((x) => x.counter!.transactionId)).toEqual(expect.arrayContaining([a, b]));
        const actions = (db().prepare("SELECT action, details FROM activity_log WHERE action LIKE 'funding_%'").all() as { action: string; details: string }[]);
        expect(actions).toEqual([{ action: "funding_sources", details: "2 Zahlungen" }]);
        expect((await api("POST", "/api/funding/source", { ids: [a], source: "nowhere" })).status).toBe(400);
    });

    it("logs nothing and sends no change where nothing was set", async () => {
        const r = await api<FundingSourcesResponse>("POST", "/api/funding/source", { ids: [await idOf("Freund")], source: "external" });
        expect(r.body.set).toBe(0);
        expect(db().prepare("SELECT COUNT(*) AS n FROM activity_log WHERE action = 'funding_sources'").get()).toEqual({ n: 0 });
    });
});

describe("the details", () => {
    it("show a settlement of the matcher as settled in the balance on both sides", async () => {
        const payment = await idOf("Gutscheinladen");
        await setSource(payment, "external");
        const found = (await all("ist:ausgeglichen")).map((x: Transaction) => x.id);
        const [entry] = (await entries()).filter((e) => e.counter?.transactionId === payment);
        expect(found).toEqual(expect.arrayContaining([payment, entry!.id]));
    });
});
