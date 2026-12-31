// Linking at the fetch: a booking that comes as booked finds its other side on another own account.

import { ConnectorTransaction, isAutoLinked, type CategoryList, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const GIRO = "DE02370502990001234567";
const SAVINGS = "DE89370400440532013000";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let savings: number;

const db = () => t.vault.database;
const account = (name: string, iban: string | null) =>
    Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, opening_balance, created_at, iban) VALUES ('giro', ?, 'landmark', 'blue', 0, '2026-01-01T00:00:00Z', ?)").run(name, iban).lastInsertRowid);
const bank = (over: Record<string, unknown>) => ({
    valueDate: over.bookingDate, currency: "EUR", status: "booked", counterpartyName: "X", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const fetched = (accountId: number, txs: Record<string, unknown>[], options = {}) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), null, null, options);
const out = (over: Record<string, unknown> = {}) => bank({ bookingDate: "2026-11-10", amount: -5000, counterpartyName: "Tagesgeld", counterpartyIban: SAVINGS, ...over });
const into = (over: Record<string, unknown> = {}) => bank({ bookingDate: "2026-11-11", amount: 5000, counterpartyName: "Giro", ...over });
const all = async (q = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items.sort((a, b) => a.id - b.id);
const pairs = async () => (await all()).filter((x) => x.counter !== null && x.amount < 0).map((x) => [x.id, x.counter!.transactionId, isAutoLinked(x.counter)]);
const only = async (accountId: number) => (await all()).filter((x) => x.accountId === accountId);

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    giro = account("Giro", GIRO);
    savings = account("Tagesgeld", SAVINGS);
});

afterEach(async () => {
    await t.close();
});

describe("linking at the fetch", () => {
    it.each(["giro first", "savings first"])("links the two sides, %s", async (order) => {
        if (order === "giro first") fetched(giro, [out()]);
        fetched(savings, [into()]);
        if (order !== "giro first") fetched(giro, [out()]);
        const [a] = await only(giro);
        const [b] = await only(savings);
        expect(a).toMatchObject({ counter: { transactionId: b!.id, made: null, origin: "rule", accountId: savings }, categoryId: null, unread: true });
        expect(b).toMatchObject({ counter: { transactionId: a!.id, made: null, origin: "rule" }, categoryId: null, unread: true });
        expect((await all("ist:autoverknüpft")).map((x) => x.id)).toEqual([a!.id, b!.id].sort((x, y) => x - y));
        expect(await all("ist:verknüpft -ist:autoverknüpft")).toEqual([]);
    });

    it("links the whole history at the first fetch of an account", async () => {
        const days = ["2026-08-03", "2026-09-03", "2026-10-03"];
        fetched(giro, days.map((bookingDate) => out({ bookingDate })));
        expect(await pairs()).toEqual([]);
        fetched(savings, days.map((bookingDate) => into({ bookingDate })));
        expect(await pairs()).toHaveLength(3);
    });

    it("links a pending booking once it is booked", async () => {
        fetched(savings, [into()]);
        fetched(giro, [out({ status: "pending" })]);
        expect(await pairs()).toEqual([]);
        fetched(giro, [out()]);
        expect(await pairs()).toHaveLength(1);
    });

    it("links a booking by hand or from a file once the bank delivers it", async () => {
        fetched(savings, [into()]);
        const hand = (await api<Transaction>("POST", `/api/accounts/${giro}/transactions`, { bookingDate: "2026-11-10", amount: -5000, counterpartyName: "Tagesgeld" })).body;
        fetched(giro, [out()]);
        expect((await pairs()).map((p) => p[0])).toEqual([hand.id]);
    });

    it("finds an imported booking", async () => {
        await api("POST", `/api/accounts/${savings}/import`, { fileName: "a.csv", content: "Datum;Betrag;Name\n11.11.2026;50,00;Giro\n" });
        fetched(giro, [out()]);
        expect(await pairs()).toHaveLength(1);
    });

    it("uses the end-to-end reference beyond the days of the IBAN", async () => {
        fetched(giro, [out({ endToEndId: "MBM-1" })]);
        fetched(savings, [into({ bookingDate: "2026-11-19", endToEndId: "MBM-1" })]);
        expect(await pairs()).toHaveLength(1);
    });

    it("links nothing it is not sure of", async () => {
        fetched(giro, [out(), out({ bookingDate: "2026-11-12", remittance: "zwei" })]);
        fetched(savings, [into()]);
        expect(await pairs()).toEqual([]);
    });

    it("does not pass over a stored booking that fits better", async () => {
        fetched(savings, [into()]);
        fetched(giro, [out({ bookingDate: "2026-11-11" })]);
        expect(await pairs()).toHaveLength(1);
        // A second one finds no free partner
        fetched(giro, [out({ bookingDate: "2026-11-11" }), out({ bookingDate: "2026-11-12", remittance: "zwei" })]);
        expect(await pairs()).toHaveLength(1);
    });

    it("leaves out deleted, returned and linked bookings, returns and balance checks", async () => {
        fetched(savings, [into()]);
        const [b] = await only(savings);
        await api("DELETE", `/api/transactions/${b!.id}`);
        fetched(giro, [out()]);
        expect(await pairs()).toEqual([]);
        const [a] = await only(giro);
        const cash = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld" })).body.id;
        await api("POST", `/api/transactions/${a!.id}/counter`, { accountId: cash });
        // Both sides of the created pair, and no pair linked by hand
        expect((await all("ist:gegenbuchung")).map((x) => x.accountId).sort()).toEqual([giro, cash].sort());
        expect(await all("ist:handverknüpft")).toEqual([]);
        expect((await api("GET", "/api/counter-links/summary")).body).toMatchObject({ manual: 0, created: 1 });
        fetched(savings, [into(), into({ remittance: "zwei" })]);
        expect((await all("ist:autoverknüpft"))).toEqual([]);
        fetched(giro, [out(), out({ remittance: "drei", isReturn: true, bookingDate: "2026-11-11" })]);
        expect((await all("ist:autoverknüpft"))).toEqual([]);
    });

    it("links a pair that was taken apart never again, also not at a fetch from the start", async () => {
        fetched(giro, [out()]);
        fetched(savings, [into()]);
        const [a] = await only(giro);
        await api("DELETE", `/api/transactions/${a!.id}/counter?mode=keep`);
        expect((await all()).map((x) => [x.counter?.transactionId ?? null, isAutoLinked(x.counter)])).toEqual([[null, false], [null, false]]);
        fetched(giro, [out()]);
        fetched(savings, [into()], { refetchAll: true });
        expect(await pairs()).toEqual([]);
        // Linked by hand it is no pair of MBM's
        await api("POST", `/api/transactions/${a!.id}/counter/link`, { transactionId: (await only(savings))[0]!.id });
        expect((await pairs()).map((p) => p[2])).toEqual([false]);
        expect(await all("ist:handverknüpft")).toHaveLength(2);
        expect(await all("ist:gegenbuchung")).toEqual([]);
        expect((await api("GET", "/api/counter-links/summary")).body).toMatchObject({ manual: 1, created: 0, auto: 0 });
    });

    it("changes no category: rules alone set them", async () => {
        const cat = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.name === "Umbuchung")!;
        await api("POST", "/api/rules", { query: `iban:${SAVINGS}`, categoryId: cat.id });
        fetched(savings, [into()]);
        fetched(giro, [out()]);
        expect(await pairs()).toHaveLength(1);
        expect((await all()).map((x) => [x.accountId, x.categoryId, x.categorySource])).toEqual([[savings, null, null], [giro, cat.id, "rule"]]);
    });

    it("keeps the read state: what was read while pending stays read", async () => {
        fetched(savings, [into()]);
        fetched(giro, [out({ status: "pending" })]);
        await api("POST", "/api/transactions/read", { scope: "all" });
        fetched(giro, [out()]);
        expect((await all()).map((x) => [x.unread, isAutoLinked(x.counter)])).toEqual([[false, true], [false, true]]);
    });
});
