// The bank's balance against the bookings (plans/herkunft-schritt-4b-5-6.md, C): the sections of the
// reconciliation, the hint at the account, and what the matcher makes of a gap over a payment's
// amount: a proposal, or with "Kredit aus dem Saldo schließen" a credit; a credit still without its
// repayment after the window is shown, never taken away. On a FinTS account: nothing knows a bank.

import { ConnectorTransaction, todayIso, type Account, type FundingOverview, type FundingSettingsData, type FundingSummary, type Reconciliation, type Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { setFundingSource } from "./services/funding.js";
import { createConnection } from "./services/bankaccess.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-01-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;

/** The day `n` days before today: the sections end long enough ago, the payments are young enough. */
const ago = (n: number) => new Date(Date.parse(`${todayIso()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
let refs = 0;
const tx = (bookingDate: string, amount: number, name: string) => ({
    bookingDate, valueDate: bookingDate, amount, currency: "EUR", status: "booked", counterpartyName: name, ultimateParty: "", counterpartyIban: null, counterpartyBic: null,
    remittance: "", endToEndId: null, mandateId: null, creditorId: null, bookingText: "Zahlung", bankReference: `R${++refs}`, isReturn: false, returnReason: "",
});
/** A fetch on `day` with the balance of that day. */
const fetchedOn = (day: string, booked: number, txs: ReturnType<typeof tx>[] = []) =>
    applyFetch(db(), account, ConnectorTransaction.array().parse(txs), { externalId: "G", booked, currency: "EUR", date: day, pending: null, available: null, creditLine: null }, null, { byReference: true });
const get = async <T>(path: string) => (await api<T>("GET", path)).body;
const accountOf = async () => (await get<Account[]>("/api/accounts")).find((a) => a.id === account)!;
const items = async () => (await get<{ items: Transaction[] }>("/api/transactions?scope=all&range=all")).items;

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    const conn = Number(
        createConnection(db(), { blz: "37050299", fintsUrl: "https://bank.example/", bankName: "Testbank" }, null).id,
    );
    account = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'G', 'giro', 'Wallet', 'wallet', 'blue', 0, ?)").run(conn, NOW).lastInsertRowid);
});

afterEach(async () => {
    await t.close();
});

describe("the reconciliation", () => {
    it("shows each section, newest first, and the cents not proven in the head of the account", async () => {
        fetchedOn(ago(40), 10000);
        fetchedOn(ago(35), 7500, [tx(ago(37), -2500, "Gartenwelt")]);
        // The balance did not drop by this one: no debit, no credit
        fetchedOn(ago(25), 7500, [tx(ago(30), -1200, "Spielwerk")]);
        // Still pending: a booking the balance does not show yet
        fetchedOn(ago(3), 7500, [tx(ago(5), -900, "Buchladen")]);
        const r = await get<Reconciliation>(`/api/accounts/${account}/reconciliation`);
        expect(r.sections.map((s) => [s.from, s.to, s.count, s.diff, s.rest, s.status])).toEqual([
            [ago(25), ago(3), 1, 900, 900, "pending"],
            [ago(35), ago(25), 1, 1200, 1200, "unproven"],
            [ago(40), ago(35), 1, 0, 0, "proven"],
        ]);
        expect(r).toMatchObject({ unproven: 1200, overproven: 0, pending: 1 });
        expect((await accountOf()).unproven).toBe(1200);
        expect((await api("GET", "/api/accounts/9999/reconciliation")).status).toBe(404);
    });

    it("leaves deleted and pending bookings out and cancels a booking the balance counts later", async () => {
        fetchedOn(ago(40), 10000);
        fetchedOn(ago(38), 10000, [tx(ago(39), -2500, "Gartenwelt"), { ...tx(ago(39), -400, "Vorgemerkt"), status: "pending" }]);
        fetchedOn(ago(36), 7500);
        const r = await get<Reconciliation>(`/api/accounts/${account}/reconciliation`);
        expect(r.sections.map((s) => [s.diff, s.rest, s.status])).toEqual([
            [-2500, 0, "proven"],
            [2500, 0, "proven"],
        ]);
        const id = (await items()).find((i) => i.counterpartyName === "Gartenwelt")!.id;
        expect((await api("DELETE", `/api/transactions/${id}`)).status).toBe(200);
        expect((await get<Reconciliation>(`/api/accounts/${account}/reconciliation`)).sections.map((s) => s.rest)).toEqual([-2500, 0]);
    });
});

describe("a gap over a payment's amount", () => {
    const setUp = () => {
        fetchedOn(ago(25), 10000);
        fetchedOn(ago(22), 10000, [tx(ago(24), -2500, "Gartenwelt"), tx(ago(23), 2500, "Lastschrift")]);
        fetchedOn(ago(15), 10000, [tx(ago(20), -1200, "Spielwerk")]);
    };
    const settings = () => get<FundingSettingsData>(`/api/accounts/${account}/funding-settings`);
    const spielwerk = async () => (await items()).find((i) => i.counterpartyName === "Spielwerk" && i.amount < 0)!;

    it("stays open with the proposal pay later; MBM books nothing, the section links to the matcher", async () => {
        setUp();
        const overview = await get<FundingOverview>(`/api/accounts/${account}/funding`);
        const k = await spielwerk();
        expect(overview.cases).toEqual([expect.objectContaining({ paymentId: k.id, source: "credit", repaymentId: null, open: true, overdue: false })]);
        expect((await items()).filter((i) => i.bookingText === "Kredit")).toEqual([]);
        const r = await get<Reconciliation>(`/api/accounts/${account}/reconciliation`);
        expect(r.sections[0]).toMatchObject({ status: "unproven", rest: 1200, gap: true });
        expect(r.sections[1]).toMatchObject({ status: "proven", gap: false });
        expect((await get<FundingSummary>("/api/funding")).find((s) => s.accountId === account)).toMatchObject({ open: 1, overdue: 0 });
    });

    it("books the credit on the day of the purchase where the balance may close it; then the section is proven", async () => {
        setUp();
        const saved = (await api<FundingSettingsData>("PUT", `/api/accounts/${account}/funding-settings`, { ...(await settings()), creditFromGap: true })).body;
        expect(saved.creditFromGap).toBe(true);
        const k = await spielwerk();
        expect((await items()).filter((i) => i.bookingText === "Kredit")).toEqual([expect.objectContaining({ amount: 1200, bookingDate: k.bookingDate })]);
        expect((await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases).toEqual([expect.objectContaining({ paymentId: k.id, source: "credit", open: false })]);
        expect((await get<Reconciliation>(`/api/accounts/${account}/reconciliation`)).sections[0]).toMatchObject({ status: "proven", rest: 0 });
        expect((await accountOf()).unproven).toBe(0);
    });
});

describe("another source", () => {
    it("is proposed for a gap after the window of the repayment; MBM books nothing until the user takes it", async () => {
        fetchedOn(ago(120), 10000);
        fetchedOn(ago(100), 10000, [tx(ago(110), -3000, "Gutscheinladen")]);
        const k = (await items()).find((i) => i.counterpartyName === "Gutscheinladen")!;
        expect((await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases).toEqual([expect.objectContaining({ paymentId: k.id, source: "external", open: true })]);
        expect((await items()).filter((i) => i.bookingText === "Ausgleich")).toEqual([]);
        expect((await accountOf()).fundingActive).toBe(true);
        expect((await api("POST", `/api/transactions/${k.id}/funding/source`, { source: "external" })).status).toBe(200);
        expect((await items()).filter((i) => i.bookingText === "Ausgleich")).toEqual([expect.objectContaining({ amount: 3000, bookingDate: k.bookingDate, categoryId: null })]);
        expect((await get<Reconciliation>(`/api/accounts/${account}/reconciliation`)).sections[0]).toMatchObject({ status: "proven", rest: 0 });
    });
});

describe("a credit without a repayment", () => {
    it("is shown after the window of the repayment, in the hint, the case and the details, and stays", async () => {
        fetchedOn(ago(120), 10000);
        fetchedOn(ago(100), 10000, [tx(ago(110), -3000, "Möbelhaus")]);
        const k = (await items()).find((i) => i.counterpartyName === "Möbelhaus" && i.amount < 0)!;
        setFundingSource(db(), k.id, "credit", null);
        expect((await get<FundingSummary>("/api/funding")).find((s) => s.accountId === account)).toMatchObject({ overdue: 1 });
        expect((await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases).toEqual([expect.objectContaining({ paymentId: k.id, source: "credit", overdue: true })]);
        expect((await items()).find((i) => i.id === k.id)!.funding).toMatchObject({ source: "credit", overdueDays: 110 });
        // The next fetch leaves it as it is
        fetchedOn(ago(1), 10000);
        expect((await items()).filter((i) => i.bookingText === "Kredit")).toEqual([expect.objectContaining({ amount: 3000 })]);
    });
});
