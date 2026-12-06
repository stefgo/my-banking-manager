// "Zahlung suchen" at the rule action "Gegenbuchung anlegen" (plans/herkunft-schritt-4b-5-6.md, B):
// the counter booking of a debit is given the payment it paid where the search finds exactly one; it
// then stands on the payment's day. The link goes with the payment, a new amount or the user, and the
// matcher takes such a payment as paid by the debit.

import { ConnectorTransaction, type FundingOverview, type Rule, type RulePreview, type RuleTestResult, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const NOW = "2026-01-01T00:00:00Z";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let wallet: number;

const db = () => t.vault.database;
let banks = 0;
const bankAccount = (name: string, accepts: boolean) => {
    const conn = Number(
        db()
            .prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES ('Bank', 'fints', 'Bank', ?, 'https://fints.example/', 'landmark', 'blue', ?, '', '')")
            .run(String(12030000 + banks++), NOW).lastInsertRowid,
    );
    return Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at, accepts_counters) VALUES (?, ?, 'giro', ?, 'landmark', 'blue', 0, ?, ?)")
            .run(conn, name, name, NOW, accepts ? 1 : 0).lastInsertRowid,
    );
};
const bank = (over: Record<string, unknown>) => ({
    valueDate: over.bookingDate, currency: "EUR", status: "booked", counterpartyName: "X", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const balance = (booked: number) => ({ externalId: "x", booked, currency: "EUR", date: "2026-11-20", pending: null, available: null, creditLine: null });
const fetched = (accountId: number, txs: Record<string, unknown>[], booked = 0) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), balance(booked), null, { byReference: true });
/** The debit at the bank: "Ihr Einkauf bei …" names the shop. */
const debit = (day: string, amount: number, shop: string, ref: string) => bank({ bookingDate: day, amount, counterpartyName: "Wallet Europe", remittance: `${ref}/WL . ${shop}, Ihr Einkauf bei ${shop}`, bankReference: ref });
/** The payment in the wallet. */
const payment = (day: string, amount: number, shop: string, ref: string, over: Record<string, unknown> = {}) => bank({ bookingDate: day, amount, counterpartyName: shop, bookingText: "Zahlung", bankReference: ref, ...over });

const SEARCH = "konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1";
const rule = (matchQuery: string | null = SEARCH) => ({
    name: "Wallet-Lastschriften",
    query: "gegenseite:wallet",
    accountIds: [giro],
    extracts: [{ id: "a", input: { field: "remittance" }, type: "pattern", pattern: "Ihr Einkauf bei {haendler:wort}" }],
    create: { accountId: wallet, matchQuery },
});
const addRule = async (body: object = rule()) => {
    const r = await api<Rule>("POST", "/api/rules", body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
};
const all = async (q = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
const counterIn = async () => (await all()).find((x) => x.accountId === wallet && x.source === "manual")!;
const byName = async (name: string, accountId = wallet) => (await all()).filter((x) => x.accountId === accountId && x.counterpartyName === name);

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    giro = bankAccount("Giro", false);
    wallet = bankAccount("Wallet", true);
});

afterEach(async () => {
    await t.close();
});

describe("a fetch gives the counter booking its payment", () => {
    it("moves it to the day of the only payment the search finds, and both show it", async () => {
        const stored = await addRule();
        expect(stored.create).toEqual({ accountId: wallet, matchQuery: SEARCH });
        fetched(wallet, [payment("2026-11-06", -2500, "Spielwerk", "P1"), payment("2026-11-07", -2500, "Gartenhof", "P2")]);
        fetched(giro, [debit("2026-11-10", -2500, "Spielwerk", "D1")]);
        const counter = await counterIn();
        const [paid] = await byName("Spielwerk");
        expect(counter).toMatchObject({ amount: 2500, bookingDate: "2026-11-06", valueDate: "2026-11-10", paidTxId: paid!.id, paidBy: null });
        expect(paid).toMatchObject({ paidBy: counter.id, paidTxId: null });
        expect((await all("ist:bezahlt")).map((x) => x.id).sort()).toEqual([paid!.id, counter.id].sort());
    });

    it("catches up when the payment comes after the debit", async () => {
        await addRule();
        fetched(giro, [debit("2026-11-10", -2500, "Spielwerk", "D1")]);
        expect(await counterIn()).toMatchObject({ bookingDate: "2026-11-10", paidTxId: null });
        fetched(wallet, [payment("2026-11-08", -2500, "Spielwerk", "P1")]);
        expect(await counterIn()).toMatchObject({ bookingDate: "2026-11-08", paidTxId: (await byName("Spielwerk"))[0]!.id });
    });

    it("gives none where two payments fit, the shop is missing or the amount differs", async () => {
        await addRule();
        fetched(wallet, [payment("2026-11-06", -2500, "Spielwerk", "P1"), payment("2026-11-08", -2500, "Spielwerk", "P2"), payment("2026-11-08", -1999, "Gartenhof", "P3")]);
        fetched(giro, [debit("2026-11-10", -2500, "Spielwerk", "D1"), debit("2026-11-11", -2000, "Gartenhof", "D2"), bank({ bookingDate: "2026-11-12", amount: -700, counterpartyName: "Wallet Europe", remittance: "ohne Händler", bankReference: "D3" })]);
        const counters = (await all()).filter((x) => x.accountId === wallet && x.source === "manual");
        expect(counters).toHaveLength(3);
        expect(counters.every((c) => c.paidTxId === null && c.bookingDate >= "2026-11-10")).toBe(true);
    });

    it("gives a credit's counter booking no money coming in", async () => {
        await addRule();
        fetched(wallet, [payment("2026-11-06", 2500, "Spielwerk", "E1", { bookingText: "Erstattung" })]);
        fetched(giro, [debit("2026-11-10", 2500, "Spielwerk", "C1")]);
        expect(await counterIn()).toMatchObject({ amount: -2500, paidTxId: null, bookingDate: "2026-11-10" });
    });

    it("leaves a counter booking alone whose rule has no search", async () => {
        await addRule(rule(null));
        fetched(wallet, [payment("2026-11-06", -2500, "Spielwerk", "P1")]);
        fetched(giro, [debit("2026-11-10", -2500, "Spielwerk", "D1")]);
        expect(await counterIn()).toMatchObject({ paidTxId: null, bookingDate: "2026-11-10" });
    });
});

describe("the link goes", () => {
    beforeEach(async () => {
        await addRule();
        fetched(wallet, [payment("2026-11-06", -2500, "Spielwerk", "P1")]);
        fetched(giro, [debit("2026-11-10", -2500, "Spielwerk", "D1")]);
    });

    it("when the user takes it away, for good", async () => {
        const counter = await counterIn();
        expect((await api("DELETE", `/api/transactions/${counter.paidTxId}/paid`)).status).toBe(200);
        expect(await counterIn()).toMatchObject({ paidTxId: null, bookingDate: "2026-11-10" });
        // Neither a fetch nor a rule run gives it back
        fetched(wallet, [payment("2026-11-06", -2500, "Spielwerk", "P1")]);
        const plan = (await api<RulePreview>("GET", "/api/rules/preview?mode=empty")).body;
        await api("POST", "/api/rules/apply", { mode: "empty", planHash: plan.planHash, deviations: [] });
        expect((await counterIn()).paidTxId).toBeNull();
        expect((await api("DELETE", `/api/transactions/${counter.id}/paid`)).status).toBe(400);
    });

    it("when the payment is deleted", async () => {
        const [paid] = await byName("Spielwerk");
        expect((await api("DELETE", `/api/transactions/${paid!.id}`)).status).toBe(200);
        expect(await counterIn()).toMatchObject({ paidTxId: null, bookingDate: "2026-11-10" });
    });

    it("when the user changes the counter booking or the payment's amount", async () => {
        const counter = await counterIn();
        await api("PATCH", `/api/transactions/${counter.id}`, { bookingDate: "2026-11-07" });
        expect(await counterIn()).toMatchObject({ paidTxId: null, bookingDate: "2026-11-07" });
        const [paid] = await byName("Spielwerk");
        expect(paid!.paidBy).toBeNull();
    });
});

describe("a rule run and the sample", () => {
    it("links counter bookings made before, of any age, and the sample shows what the search finds", async () => {
        fetched(wallet, [payment("2025-03-02", -4200, "Spielwerk", "P1")]);
        const made = await addRule(rule(null));
        fetched(giro, [debit("2025-03-04", -4200, "Spielwerk", "D1")]);
        expect((await counterIn()).paidTxId).toBeNull();
        const test = (await api<RuleTestResult>("POST", "/api/rules/test", { ...rule(), ruleId: made.id })).body;
        const sample = test.samples.find((s) => s.amount === -4200)!;
        expect(sample.create?.paid).toMatchObject({ matches: 1, other: { counterparty: "Spielwerk", bookingDate: "2025-03-02" } });
        await api("PATCH", `/api/rules/${made.id}`, { extracts: rule().extracts, edits: [], create: rule().create });
        const plan = (await api<RulePreview>("GET", "/api/rules/preview?mode=empty")).body;
        await api("POST", "/api/rules/apply", { mode: "empty", planHash: plan.planHash, deviations: [] });
        expect(await counterIn()).toMatchObject({ bookingDate: "2025-03-02" });
    });

    it("refuses a search that does not read", async () => {
        const r = await api("POST", "/api/rules", rule("gegenseite:{unbekannt}"));
        expect(r.status).toBe(400);
    });
});

describe("the matcher", () => {
    it("takes a refunded payment a debit paid as from the debit: no settlement", async () => {
        await addRule();
        fetched(wallet, [payment("2026-11-06", -2500, "Spielwerk", "P1", { declined: "rejected" }), bank({ bookingDate: "2026-11-12", amount: 2500, counterpartyName: "Spielwerk", bookingText: "Erstattung", refund: true, bankReference: "E1" })]);
        // Before the debit: settled as by 0033
        expect((await all()).filter((x: Transaction) => x.accountId === wallet && x.bookingText === "Ausgleich")).toHaveLength(2);
        fetched(giro, [debit("2026-11-09", -2500, "Spielwerk", "D1")]);
        const rows = (await all()).filter((x: Transaction) => x.accountId === wallet);
        expect(rows.filter((x) => x.bookingText === "Ausgleich")).toEqual([]);
        const overview = (await api<FundingOverview>("GET", `/api/accounts/${wallet}/funding`)).body;
        const paid = (await byName("Spielwerk")).find((x) => x.amount < 0);
        expect(overview.cases.find((c) => c.paymentId === paid!.id)).toMatchObject({ source: "debit", paidBy: (await counterIn()).id, level: "sure" });
    });
});
