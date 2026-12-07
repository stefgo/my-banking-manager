// Payments reported as rejected or cancelled and refunds are settled in the balance
// (plans/paypal-ausgleich-abgelehnt-erstattung.md). PayPal reports a payment as booked first and as
// rejected once it is refunded, with the same reference: on such an account (byReference) a booking
// is known by its reference (Nachtrag 1). On a FinTS account here: the marks know no bank (G1).

import { ConnectorTransaction, isAutoSettled, settlementOf, type CategoryList, type Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createConnection } from "./services/bankaccess.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { counterOf } from "./services/linkstore.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;
const BALANCE = 10000;

const tx = (bookingDate: string, amount: number, name: string, over: Record<string, unknown> = {}) => ({
    bookingDate,
    valueDate: bookingDate,
    amount,
    currency: "EUR",
    status: "booked",
    counterpartyName: name,
    ultimateParty: "",
    counterpartyIban: null,
    counterpartyBic: null,
    remittance: "shop@example.org",
    endToEndId: null,
    mandateId: null,
    creditorId: null,
    bookingText: amount < 0 ? "Zahlung" : "Erstattung",
    bankReference: null,
    isReturn: false,
    returnReason: "",
    ...over,
});
const balance = (booked = BALANCE) => ({ externalId: "G", booked, currency: "EUR", date: "2026-11-01", pending: null, available: null, creditLine: null });
const fetched = (txs: ReturnType<typeof tx>[], booked = BALANCE) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), balance(booked), null);
/** A fetch for an account whose bank changes bookings later and keeps their reference. */
const byRef = (txs: ReturnType<typeof tx>[], booked = BALANCE) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), balance(booked), null, { byReference: true });
const bankRows = () =>
    db().prepare("SELECT id, booking_date AS day, amount, declined, refund, fingerprint AS fp, deleted_at IS NOT NULL AS gone FROM transactions_full WHERE account_id = ? AND source = 'bank' ORDER BY id").all(account) as {
        id: number;
        day: string;
        amount: number;
        declined: string;
        refund: number;
        fp: string;
        gone: number;
    }[];
const list = async (q = "") => (await api<{ items: Transaction[] }>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
const live = () =>
    db().prepare(`SELECT t.id, t.amount, t.source, t.declined, t.refund, t.booking_text AS text, ${counterOf("t")} AS counter FROM transactions_full t WHERE t.account_id = ? AND t.deleted_at IS NULL ORDER BY t.id`).all(account) as {
        id: number;
        amount: number;
        source: string;
        declined: string;
        refund: number;
        text: string;
        counter: number | null;
    }[];
const settling = () => live().filter((r) => r.source === "manual");
/** The account's balance as MBM shows it, without the bank's pending bookings: the bank's booked balance. */
const balanceByMbm = () =>
    (
        db()
            .prepare(
                `SELECT b.balance - (SELECT COALESCE(SUM(amount), 0) FROM transactions_full WHERE account_id = b.account_id AND deleted_at IS NULL AND record_source = 'bank' AND status = 'pending') AS b
                 FROM account_balances b WHERE b.account_id = ?`,
            )
            .get(account) as { b: number }
    ).b;

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    const conn = Number(
        createConnection(db(), { blz: "37050299", fintsUrl: "https://bank.example/", bankName: "Testbank" }, null).id,
    );
    account = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'G', 'giro', 'PayPal', 'wallet', 'blue', 0, ?)").run(conn, NOW).lastInsertRowid);
});

afterEach(async () => {
    await t.close();
});

describe("settling rejected payments and refunds", () => {
    it("settles a rejected payment and its refund with their counterparty and a category left out of figures", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" }), tx("2026-10-21", -900, "Laden")]);
        const items = await list();
        const neutral = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.excludedFromStats)!;
        const entries = items.filter((i) => settlementOf(i) === "entry");
        expect(entries.map((e) => [e.amount, e.bookingDate, e.counterpartyName, e.bookingText, e.categoryId, isAutoSettled(e), e.source]).sort()).toEqual([
            [-2750, "2026-10-20", "Gartenwelt", "Ausgleich", neutral.id, true, "matcher"],
            [2750, "2026-10-12", "Gartenwelt", "Ausgleich", neutral.id, true, "matcher"],
        ]);
        // The bookings themselves keep what they had, and only they are settled
        const settled = items.filter((i) => settlementOf(i) === "settled");
        expect(settled.map((s) => [s.amount, s.marks.declined, s.marks.refund, isAutoSettled(s), s.categoryId]).sort()).toEqual([
            [-2750, "rejected", false, true, null],
            [2750, null, true, true, null],
        ]);
        expect(items.find((i) => i.counterpartyName === "Laden")).toMatchObject({ counter: null, marks: { refund: false } });
        expect((await list("ist:ausgeglichen")).length).toBe(4);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("settles a cancelled payment, never a pending booking", async () => {
        fetched([tx("2026-10-12", -900, "Laden", { declined: "cancelled" }), tx("2026-10-13", 500, "Shop", { refund: true, status: "pending" })]);
        expect(settling().map((r) => r.amount)).toEqual([900]);
    });

    it("deletes the settling booking along with the payment", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected" })]);
        const paid = (await list()).find((i) => settlementOf(i) === "settled")!;
        await api("DELETE", `/api/transactions/${paid.id}`);
        expect(live()).toHaveLength(0);
    });

    it("settles nothing on an account without a bank balance", async () => {
        applyFetch(db(), account, ConnectorTransaction.array().parse([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true })]), null, null);
        expect(settling()).toHaveLength(0);
    });
});

describe("bookings known by their bank reference", () => {
    it("turns a payment stored by its content into the rejected one, with its ID, category and read state", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" })]);
        const [paid] = await list();
        const cat = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => !c.excludedFromStats && c.parentId !== null)!;
        expect((await api("PUT", "/api/transactions/category", { ids: [paid!.id], categoryId: cat.id })).status).toBe(200);
        expect((await api("POST", "/api/transactions/read", { ids: [paid!.id] })).status).toBe(200);

        const answer = [tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })];
        byRef(answer);
        expect(bankRows().map((r) => [r.id === paid!.id, r.amount, r.declined, r.refund, r.fp.startsWith("r:")])).toEqual([
            [true, -2750, "rejected", 0, true],
            [false, 2750, "", 1, true],
        ]);
        expect((await list()).find((i) => i.id === paid!.id)).toMatchObject({ categoryId: cat.id, counter: { made: "other" }, unread: false });
        expect(settling()).toHaveLength(2);

        // The same answer again changes nothing
        byRef(answer);
        expect(live()).toHaveLength(4);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("keeps two equal payments of a day apart when one of them turns rejected", async () => {
        const pay = (ref: string, over: Record<string, unknown> = {}) => tx("2026-10-12", -1000, "Kiosk", { bankReference: ref, ...over });
        fetched([pay("K1"), pay("K2")]);
        const before = bankRows().map((r) => r.id);
        byRef([pay("K1"), pay("K2", { declined: "rejected" }), tx("2026-10-14", 1000, "Kiosk", { refund: true, bankReference: "K3" })]);
        byRef([pay("K1"), pay("K2", { declined: "rejected" }), tx("2026-10-14", 1000, "Kiosk", { refund: true, bankReference: "K3" })]);
        const rows = bankRows();
        expect(rows.filter((r) => r.amount === -1000).map((r) => [r.id, r.declined])).toEqual([
            [before[0], ""],
            [before[1], "rejected"],
        ]);
        expect(rows).toHaveLength(3);
        expect(settling().map((r) => r.amount).sort()).toEqual([-1000, 1000]);
    });

    it("keeps day and amount of a booking the bank sends changed", async () => {
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" })]);
        byRef([tx("2026-10-13", -2700, "Gartenwelt", { declined: "rejected", bankReference: "A1", raw: { format: "enablebanking", data: { status: "RJCT" } } })]);
        const rows = bankRows();
        expect(rows.map((r) => [r.day, r.amount, r.declined])).toEqual([["2026-10-12", -2750, "rejected"]]);
        expect((db().prepare("SELECT raw FROM transactions_full WHERE id = ?").get(rows[0]!.id) as { raw: string }).raw).toContain("RJCT");
    });

    it("keeps a deleted payment deleted when it turns rejected, without settling it", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" })]);
        const [paid] = await list();
        await api("DELETE", `/api/transactions/${paid!.id}`);
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        expect(bankRows().map((r) => [r.id, r.declined, r.gone])).toEqual([[paid!.id, "rejected", 1]]);
        expect(settling()).toHaveLength(0);
    });

    it("keeps a mark and its settling booking when the bank no longer sends it", async () => {
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { bankReference: "A2" })]);
        expect(bankRows().map((r) => [r.declined, r.refund])).toEqual([
            ["rejected", 0],
            ["", 1],
        ]);
        expect(settling()).toHaveLength(2);
    });

    it("marks a refund stored before and settles it once; a settling booking the user deleted stays away", async () => {
        byRef([tx("2026-10-20", 2750, "Gartenwelt", { bankReference: "A2" })]);
        expect(settling()).toHaveLength(0);
        byRef([tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        const [entry] = settling();
        expect(entry).toMatchObject({ amount: -2750, text: "Ausgleich" });
        expect(live().find((r) => r.source === "bank")).toMatchObject({ refund: 1 });

        expect((await api("DELETE", `/api/transactions/${entry!.id}`)).status).toBe(200);
        byRef([tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        expect(settling()).toHaveLength(0);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("knows a booking without a reference by its content", async () => {
        byRef([tx("2026-10-12", -900, "Laden"), tx("2026-10-12", -900, "Laden")]);
        byRef([tx("2026-10-12", -900, "Laden"), tx("2026-10-12", -900, "Laden")]);
        expect(bankRows().map((r) => r.fp.startsWith("r:"))).toEqual([false, false]);
    });

    it("leaves an account whose bank does not change bookings as before", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" })]);
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        expect(bankRows().map((r) => [r.declined, r.fp.startsWith("r:")])).toEqual([
            ["", false],
            ["rejected", false],
        ]);
    });

    it("carries a pending booking over to the booked one by its reference", async () => {
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1", status: "pending" })]);
        const [pending] = await list();
        const cat = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => !c.excludedFromStats && c.parentId !== null)!;
        await api("PUT", "/api/transactions/category", { ids: [pending!.id], categoryId: cat.id });
        // Another name and a day later: found by the reference alone
        byRef([tx("2026-10-25", -2750, "GARTENWELT GMBH", { bankReference: "A1" })]);
        const [booked] = await list();
        expect(booked).toMatchObject({ status: "booked", categoryId: cat.id });
        expect(bankRows()).toHaveLength(1);
    });

    it("stores no pending booking whose reference is booked already", async () => {
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" })]);
        byRef([tx("2026-10-12", -2750, "Gartenwelt", { bankReference: "A1" }), tx("2026-10-13", -2750, "Gartenwelt", { bankReference: "A1", status: "pending" })]);
        expect(bankRows()).toHaveLength(1);
    });
});
