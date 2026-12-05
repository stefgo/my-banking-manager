// Settling a booking with an unknown one (plans/paypal-baustein5.md): a general building block, for
// every account with a bank balance.

import { ConnectorTransaction, type Account, type CategoryList, type SettleManyResponse, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { balanceAt } from "./services/accounts.js";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;

let wallet: number;
let giro: number;
let cash: number;
let neutral: number;
let shopping: number;

const bank = (over: Record<string, unknown>) => ({
    valueDate: over.bookingDate, currency: "EUR", status: "booked", counterpartyName: "X", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const balance = (booked: number) => ({ externalId: "x", booked, currency: "EUR", date: null, pending: null, available: null, creditLine: null });
const fetched = (accountId: number, txs: Record<string, unknown>[], booked: number) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), balance(booked), null);

function bankAccount(name: string): number {
    const conn = Number(
        db()
            .prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (?, 'enablebanking', 'Bank', '', '', 'landmark', 'blue', ?, ?, 'DE')")
            .run(name, NOW, name).lastInsertRowid,
    );
    return Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, ?, 'giro', ?, 'wallet', 'blue', 0, ?)").run(conn, name, name, NOW).lastInsertRowid);
}

const all = async (q = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
const tx = async (id: number) => (await all()).find((x) => x.id === id)!;
const account = async (id: number) => (await api<Account[]>("GET", "/api/accounts")).body.find((a) => a.id === id)!;
const idOf = async (name: string) => (await all()).find((x) => x.counterpartyName === name)!.id;
const settle = (id: number, categoryId: number | null = neutral) => api<Transaction>("POST", `/api/transactions/${id}/settle`, { categoryId });

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    wallet = bankAccount("Wallet");
    giro = bankAccount("Giro");
    cash = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", openingBalance: 10000 })).body.id;
    fetched(
        wallet,
        [
            bank({ bookingDate: "2026-11-02", amount: -5000, counterpartyName: "Shop A", remittance: "Bestellung 1" }),
            bank({ bookingDate: "2026-11-05", amount: -2000, counterpartyName: "Shop B", remittance: "" }),
            bank({ bookingDate: "2026-11-08", amount: 1500, counterpartyName: "Shop C", remittance: "Erstattung" }),
            bank({ bookingDate: "2026-11-09", amount: -700, counterpartyName: "Shop D", status: "pending" }),
        ],
        -3000,
    );
    const cats = (await api<CategoryList>("GET", "/api/categories")).body.items;
    neutral = cats.find((c) => c.excludedFromStats)!.id;
    shopping = cats.find((c) => !c.excludedFromStats && c.parentId !== null)!.id;
});

afterEach(async () => {
    await t.close();
});

describe("settling one booking", () => {
    it("books the opposite amount as Unbekannt in the same account and links both", async () => {
        const payment = await idOf("Shop A");
        await api("PUT", "/api/transactions/category", { ids: [payment], categoryId: shopping });
        const r = await settle(payment);
        expect(r.status).toBe(200);
        const entry = r.body;
        expect(entry).toMatchObject({
            accountId: wallet,
            bookingDate: "2026-11-02",
            amount: 5000,
            counterpartyName: "Unbekannt",
            bookingText: "Ausgleich",
            remittance: "Bestellung 1",
            source: "manual",
            counterTransactionId: payment,
            counterRole: "created",
            settlement: "entry",
            categoryId: neutral,
        });
        // The payment stays an expense with its own category
        expect(await tx(payment)).toMatchObject({ counterTransactionId: entry.id, counterRole: "origin", settlement: "settled", categoryId: shopping });
        // Without a purpose the counterparty stands in for it
        const b = (await settle(await idOf("Shop B"))).body;
        expect(b.remittance).toBe("Shop B");
        // A credit gets a settling booking that takes the money out again
        expect((await settle(await idOf("Shop C"))).body.amount).toBe(-1500);
    });

    it("keeps the bank's balance and moves the amount out of the opening balance", async () => {
        const before = await account(wallet);
        const history = () => ["2026-11-01", "2026-11-02", "2026-11-30"].map((d) => balanceAt(db(), wallet, d));
        const was = history();
        expect(before.balance).toBe(-3700);
        await settle(await idOf("Shop A"));
        const after = await account(wallet);
        expect(after.balance).toBe(-3700);
        expect(after.openingBalance).toBe(before.openingBalance! - 5000);
        // Before the day 50 € lower (the money was never there), from the day on as before
        expect(history()).toEqual([was[0]! - 5000, was[1], was[2]]);
    });

    it("takes no category when none is given", async () => {
        const entry = (await settle(await idOf("Shop A"), null)).body;
        expect(entry.categoryId).toBeNull();
        expect((await settle(await idOf("Shop B"), 9999)).status).toBe(400);
    });

    it("refuses what cannot be settled", async () => {
        const status = async (id: number) => {
            const r = await settle(id);
            return [r.status, (r.body as unknown as { error: string }).error];
        };
        expect(await status(await idOf("Shop D"))).toEqual([409, "pending"]);
        const a = await idOf("Shop A");
        await settle(a);
        expect(await status(a)).toEqual([409, "has_counter"]);
        // Offline account: its balance is the user's, "Saldo abgleichen" is the way there
        const own = Number(
            db().prepare("INSERT INTO transactions (account_id, booking_date, amount, counterparty_name, status, first_seen_at, source) VALUES (?, '2026-11-03', -1000, 'Kiosk', 'booked', ?, 'manual')").run(cash, NOW).lastInsertRowid,
        );
        expect(await status(own)).toEqual([400, "no_bank_balance"]);
        // Deleted
        const b = await idOf("Shop B");
        await api("DELETE", `/api/transactions/${b}`);
        expect(await status(b)).toEqual([409, "deleted"]);
        // Zero
        fetched(giro, [bank({ bookingDate: "2026-11-04", amount: 0, counterpartyName: "Null" })], 0);
        expect(await status(await idOf("Null"))).toEqual([400, "zero"]);
        // Closed account
        const c = await idOf("Shop C");
        db().prepare("UPDATE accounts SET closed_on = '2026-11-30' WHERE id = ?").run(wallet);
        expect((await settle(c)).status).toBe(422);
        expect((await settle(9999)).status).toBe(404);
    });

    it("refuses both halves of a return", async () => {
        fetched(
            giro,
            [
                bank({ bookingDate: "2026-11-03", amount: -2500, counterpartyName: "Verein", mandateId: "M1", creditorId: "DE1", bookingText: "Lastschrift", endToEndId: "E1" }),
                bank({ bookingDate: "2026-11-06", amount: 2500, counterpartyName: "Verein", mandateId: "M1", creditorId: "DE1", bookingText: "Rücklastschrift", endToEndId: "E1", isReturn: true }),
            ],
            0,
        );
        const pair = (await all()).filter((x) => x.counterpartyName === "Verein");
        expect(pair.some((x) => x.returnOfId !== null)).toBe(true);
        for (const x of pair) expect((await settle(x.id)).status).toBe(409);
    });
});

describe("the life of a settling booking", () => {
    it("goes with the booking it settles, and the opening balance comes back", async () => {
        const payment = await idOf("Shop A");
        const opening = (await account(wallet)).openingBalance!;
        const entry = (await settle(payment)).body;
        await api("DELETE", `/api/transactions/${payment}`);
        expect((await all()).find((x) => x.id === entry.id)).toBeUndefined();
        // Deleting a booking of the bank keeps the bank's balance, as without settling
        expect(await account(wallet)).toMatchObject({ balance: -3700, openingBalance: opening - 5000 });
    });

    it("can be taken away, or kept as an ordinary booking by hand", async () => {
        const a = await idOf("Shop A");
        const opening = (await account(wallet)).openingBalance!;
        await settle(a);
        expect((await api("DELETE", `/api/transactions/${a}/counter?mode=delete`)).status).toBe(200);
        expect((await all()).filter((x) => x.counterpartyName === "Unbekannt")).toEqual([]);
        expect(await account(wallet)).toMatchObject({ balance: -3700, openingBalance: opening });
        expect((await tx(a)).settlement).toBeNull();

        const entry = (await settle(a)).body;
        await api("DELETE", `/api/transactions/${a}/counter?mode=keep`);
        expect(await tx(entry.id)).toMatchObject({ counterTransactionId: null, settlement: null, counterpartyName: "Unbekannt" });
        expect((await tx(a)).settlement).toBeNull();
    });

    it("follows amount and day of the booking it settles; the balance stays the bank's", async () => {
        const a = await idOf("Shop A");
        const entry = (await settle(a)).body;
        expect((await api("PATCH", `/api/transactions/${a}`, { amount: -4000, bookingDate: "2026-11-03" })).status).toBe(200);
        expect(await tx(entry.id)).toMatchObject({ amount: 4000, bookingDate: "2026-11-03" });
        expect((await account(wallet)).balance).toBe(-3700);
    });

    it("a counter booking in another account with a bank balance follows without moving its balance", async () => {
        // As with the counter bookings of PayPal: made in an account with a bank balance
        fetched(giro, [], 10000);
        db().prepare("UPDATE accounts SET accepts_counters = 1 WHERE id = ?").run(giro);
        const a = await idOf("Shop A");
        const counter = (await api<Transaction>("POST", `/api/transactions/${a}/counter`, { accountId: giro, categoryId: neutral })).body;
        expect((await account(giro)).balance).toBe(10000);
        await api("PATCH", `/api/transactions/${a}`, { amount: -6000 });
        expect((await tx(counter.id)).amount).toBe(6000);
        expect((await account(giro)).balance).toBe(10000);
        expect((await account(wallet)).balance).toBe(-3700);
    });

    it("is found by ist:ausgeglichen on both sides, and in English", async () => {
        const a = await idOf("Shop A");
        const entry = (await settle(a)).body;
        // A pair linked by hand in the same account is not settled
        fetched(giro, [bank({ bookingDate: "2026-11-04", amount: -900, counterpartyName: "Hin" }), bank({ bookingDate: "2026-11-05", amount: 900, counterpartyName: "Zurück" })], 0);
        await api("POST", `/api/transactions/${await idOf("Hin")}/counter/link`, { transactionId: await idOf("Zurück") });
        expect((await all("ist:ausgeglichen")).map((x) => x.id).sort()).toEqual([a, entry.id].sort());
        expect((await all("is:settled")).length).toBe(2);
        expect((await all("ist:verknüpft")).length).toBe(4);
    });

    it("leaves a settled booking to no rule", async () => {
        const a = await idOf("Shop A");
        await settle(a);
        db().prepare("UPDATE accounts SET accepts_counters = 1 WHERE id = ?").run(giro);
        const rule = (await api<{ id: number }>("POST", "/api/rules", { query: "gegenseite:shop <-0", create: { accountId: giro } })).body.id;
        const run = (await api<{ items: { transactionId: number; changes: { field: string }[] }[] }>("GET", `/api/rules/preview?ruleId=${rule}`)).body;
        const counters = run.items.filter((i) => i.changes.some((c) => c.field === "counter")).map((i) => i.transactionId);
        // Shop B can still get one, Shop A has its settling booking
        expect(counters).toContain(await idOf("Shop B"));
        expect(counters).not.toContain(a);
    });
});

describe("settling several bookings", () => {
    it("settles each on its own and names those it skips", async () => {
        const [a, b, c, d] = [await idOf("Shop A"), await idOf("Shop B"), await idOf("Shop C"), await idOf("Shop D")];
        await settle(a);
        const r = await api<SettleManyResponse>("POST", "/api/transactions/settle", { ids: [a, b, c, d, 9999, b], categoryId: neutral });
        expect(r.status).toBe(200);
        expect(r.body).toEqual({
            settled: 2,
            skipped: [
                { id: a, reason: "has_counter" },
                { id: d, reason: "pending" },
                { id: 9999, reason: "not_found" },
            ],
        });
        expect((await all("ist:ausgeglichen")).length).toBe(6);
        expect((await account(wallet)).balance).toBe(-3700);
        expect((await api("POST", "/api/transactions/settle", { ids: [b], categoryId: 9999 })).status).toBe(400);
    });
});
