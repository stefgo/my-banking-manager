// The rule action "Mit Gegenbuchung verknüpfen": the rule's search finds the other side, a fetch
// links what nothing competes with, a rule run offers it for stored bookings.

import { ConnectorTransaction, type Rule, type RulePreview, type RuleTestResult, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SYSTEM } from "./services/access.js";
import { readBookings } from "./services/bookingview.js";
import { applyFetch } from "./services/fetchimport.js";
import { queryTargets } from "./services/querytarget.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const GIRO = "DE02370502990001234567";
const SAVINGS = "DE89370400440532013000";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let visa: number;

const db = () => t.vault.database;
const IDENT = { giro: "1000000001", visa: "1000000002" };
const account = (name: string, iban: string | null, ident: string) =>
    Number(db().prepare("INSERT INTO accounts (ident, kind, name, icon, color, opening_balance, created_at, iban) VALUES (?, 'giro', ?, 'landmark', 'blue', 0, '2026-01-01T00:00:00Z', ?)").run(ident, name, iban).lastInsertRowid);
const bank = (over: Record<string, unknown>) => ({
    valueDate: over.bookingDate, currency: "EUR", status: "booked", counterpartyName: "X", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const fetched = (accountId: number, txs: Record<string, unknown>[]) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), null, null);
/** The settlement of the card on the giro account and its credit on the card account. */
const settle = (over: Record<string, unknown> = {}) => bank({ bookingDate: "2026-11-10", amount: -81240, counterpartyName: "Kartenbank", remittance: "VISA ABRECHNUNG 11/2026", ...over });
const credit = (over: Record<string, unknown> = {}) => bank({ bookingDate: "2026-11-12", amount: 81240, counterpartyName: "Ausgleich", remittance: "Zahlung erhalten", ...over });
const all = async (q = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items.sort((a, b) => a.id - b.id);
const on = async (accountId: number) => (await all()).filter((x) => x.accountId === accountId);
const pairs = async () => (await all()).filter((x) => x.counter !== null && x.id < x.counter.transactionId).map((x) => [x.id, x.counter!.transactionId]);
const addRule = async (body: object) => {
    const r = await api<Rule>("POST", "/api/rules", body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
};
const card = { name: "Kartenabrechnung", query: 'zweck:"visa abrechnung"', link: { query: `betrag:gegen konto:${IDENT.visa} abstand:3` } };
const preview = async (ruleId?: number) => (await api<RulePreview>("GET", `/api/rules/preview?mode=empty${ruleId ? `&ruleId=${ruleId}` : ""}`)).body;
const apply = (plan: RulePreview, deviations: object[] = [], ruleId?: number) => api<{ changed: number }>("POST", "/api/rules/apply", { mode: "empty", planHash: plan.planHash, deviations, ruleId });

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    giro = account("Giro", GIRO, IDENT.giro);
    visa = account("Visa", null, IDENT.visa);
});

afterEach(async () => {
    await t.close();
});

describe("the action", () => {
    it("is stored with the rule and may be its only action", async () => {
        const rule = await addRule(card);
        expect(rule).toMatchObject({ link: { query: `betrag:gegen konto:${IDENT.visa} abstand:3` }, categoryId: null, edits: [] });
        expect((await api<Rule>("PATCH", `/api/rules/${rule.id}`, { name: "Karte" })).body).toMatchObject({ name: "Karte", link: { query: `betrag:gegen konto:${IDENT.visa} abstand:3` } });
        // Without the link nothing is left to do
        expect((await api("PATCH", `/api/rules/${rule.id}`, { extracts: [], edits: [], link: null })).status).toBe(400);
        const cat = (await api<{ id: number }>("POST", "/api/categories", { name: "Karte", parentId: null, icon: "coffee", color: "blue" })).body.id;
        expect((await api<Rule>("PATCH", `/api/rules/${rule.id}`, { categoryId: cat, extracts: [], edits: [], link: null })).body).toMatchObject({ link: null, categoryId: cat });
    });

    it("refuses a search that does not read and a value no extract gives", async () => {
        for (const query of ["", "abstand:-3", "betrag:gegen {haendler}", "zweck:{h:titel}", "kategorie:x", "datum:-30t", "betrag:{h}"]) {
            expect((await api("POST", "/api/rules", { ...card, link: { query } })).status, query).toBe(400);
        }
        const extract = [{ id: "s", input: { field: "remittance" }, type: "pattern", pattern: "ABRECHNUNG {monat}" }];
        await addRule({ ...card, extracts: extract, link: { query: "betrag:gegen zweck:{monat} {gegenseite}" } });
    });
});

describe("at the fetch", () => {
    it.each(["giro first", "card first"])("links the settlement with its credit, %s", async (order) => {
        const rule = await addRule(card);
        if (order === "giro first") fetched(giro, [settle()]);
        fetched(visa, [credit()]);
        if (order !== "giro first") fetched(giro, [settle()]);
        const [a] = await on(giro);
        const [b] = await on(visa);
        expect(a).toMatchObject({ counter: { transactionId: b!.id, accountId: visa, made: null, origin: "rule", rule: { id: rule.id, name: "Kartenabrechnung" } }, categoryId: null, unread: true });
        expect(b).toMatchObject({ counter: { transactionId: a!.id, rule: { id: rule.id } } });
        expect(await all("ist:autoverknüpft")).toHaveLength(2);
        expect(await all("regel=Kartenabrechnung")).toHaveLength(2);
        expect(await all("regel:umbuchung")).toHaveLength(0);
        // Who does not see the names of the rules finds nothing by them
        const booking = { accountId: giro, bookingDate: "2026-11-10", amount: 1, counterpartyName: "", ultimateParty: "", counterpartyIban: null, remittance: "", bookingText: "", counter: readBookings(db(), { where: "t.id = ?" }, a!.id)[0]!.counter };
        expect(queryTargets(db(), SYSTEM)(booking).counterRule).toBe("kartenabrechnung");
        expect(queryTargets(db(), { ...SYSTEM, all: false })(booking).counterRule).toBe("");
    });

    it("links within one account, by a value the rule extracted", async () => {
        await addRule({
            name: "Erstattung",
            query: "zweck:erstattung",
            extracts: [{ id: "s", input: { field: "remittance" }, type: "pattern", pattern: "Erstattung {haendler}//" }],
            link: { query: "betrag:gegen konto:gleich zweck:{haendler} abstand>=-60 abstand<=0" },
        });
        fetched(giro, [
            bank({ bookingDate: "2026-10-01", amount: -2500, remittance: "Kartenzahlung REWE MARKT//Berlin" }),
            bank({ bookingDate: "2026-10-02", amount: -2500, remittance: "Kartenzahlung EDEKA//Berlin" }),
            bank({ bookingDate: "2026-10-20", amount: 2500, remittance: "Erstattung REWE MARKT//Berlin" }),
        ]);
        const [rewe, , refund] = await on(giro);
        expect(await pairs()).toEqual([[rewe!.id, refund!.id]]);
        expect(refund).toMatchObject({ counter: { accountId: giro } });
    });

    it("leaves out the rule when the value it extracts is missing, so the next one wins", async () => {
        const other = (await api<{ id: number }>("POST", "/api/categories", { name: "Erstattungen", parentId: null, icon: "coffee", color: "blue" })).body.id;
        await addRule({ query: "zweck:erstattung", extracts: [{ id: "s", input: { field: "remittance" }, type: "pattern", pattern: "Erstattung {haendler}//" }], link: { query: "betrag:gegen zweck:{haendler}" } });
        await addRule({ query: "zweck:erstattung", categoryId: other });
        fetched(giro, [bank({ bookingDate: "2026-10-01", amount: -2500, remittance: "Kartenzahlung REWE" }), bank({ bookingDate: "2026-10-20", amount: 2500, remittance: "Erstattung ohne Händler" })]);
        expect(await pairs()).toEqual([]);
        expect((await on(giro))[1]).toMatchObject({ categoryId: other });
    });

    it("links nothing where the search finds two, or two bookings find the same", async () => {
        await addRule(card);
        fetched(visa, [credit(), credit({ bookingDate: "2026-11-11" })]);
        fetched(giro, [settle()]);
        expect(await pairs()).toEqual([]);

        await t.close();
        t = await createTestApp();
        ({ api } = await setUpSignedIn(t));
        giro = account("Giro", GIRO, IDENT.giro);
        visa = account("Visa", null, IDENT.visa);
        await addRule(card);
        fetched(giro, [settle(), settle({ bookingDate: "2026-11-11", remittance: "VISA ABRECHNUNG Nachtrag" })]);
        fetched(visa, [credit()]);
        expect(await pairs()).toEqual([]);
    });

    it("takes the opposite amount only, also when the search leaves it open, and counts by the bank's day", async () => {
        await addRule({ ...card, link: { query: `konto:${IDENT.visa} abstand:3` } });
        fetched(giro, [settle()]);
        // Moved by hand: the bank's day still counts
        const [a] = await on(giro);
        await api("PATCH", `/api/transactions/${a!.id}`, { bookingDate: "2026-12-30" });
        fetched(visa, [credit({ amount: 81239 }), credit({ bookingDate: "2026-11-13", amount: 81240 })]);
        expect(await pairs()).toHaveLength(1);
        expect((await on(visa)).find((x) => x.counter !== null)).toMatchObject({ amount: 81240 });
    });

    it("lets a rule further up win, the supplied ones first", async () => {
        const other = (await api<{ id: number }>("POST", "/api/categories", { name: "Karte", parentId: null, icon: "coffee", color: "blue" })).body.id;
        const upper = await addRule({ query: "zweck:visa", categoryId: other });
        await addRule(card);
        fetched(giro, [settle()]);
        fetched(visa, [credit()]);
        expect(await pairs()).toEqual([]);
        await api("DELETE", `/api/rules/${upper.id}`);

        const savings = account("Tagesgeld", SAVINGS, "1000000003");
        await addRule({ query: "gegenseite:tagesgeld", link: { query: "betrag:gegen" } });
        fetched(giro, [bank({ bookingDate: "2026-11-20", amount: -1000, counterpartyName: "Tagesgeld", counterpartyIban: SAVINGS })]);
        fetched(savings, [bank({ bookingDate: "2026-11-20", amount: 1000, counterpartyName: "Giro" })]);
        const moved = (await on(savings))[0]!;
        expect(moved).toMatchObject({ counter: { origin: "rule", rule: { name: "Umbuchung mit IBAN" } } });
    });

    it("keeps a pair when its rule goes, and links no pair again that was taken apart", async () => {
        const rule = await addRule(card);
        fetched(giro, [settle()]);
        fetched(visa, [credit()]);
        const [a] = await on(giro);
        await api("DELETE", `/api/rules/${rule.id}`);
        expect((await on(giro))[0]).toMatchObject({ counter: { transactionId: expect.any(Number), origin: "rule", rule: null } });
        await addRule(card);
        await api("DELETE", `/api/transactions/${a!.id}/counter?mode=keep`);
        fetched(giro, [settle()]);
        fetched(visa, [credit()]);
        expect(await pairs()).toEqual([]);
        expect((await on(giro))[0]).toMatchObject({ counter: null });
    });
});

describe("trying and running a rule", () => {
    it("shows what the link finds in the samples", async () => {
        fetched(giro, [settle(), settle({ bookingDate: "2026-10-10", amount: -5000, remittance: "VISA ABRECHNUNG 10/2026" })]);
        fetched(visa, [credit(), credit({ bookingDate: "2026-10-11", amount: 5000 }), credit({ bookingDate: "2026-10-12", amount: 5000 })]);
        const result = (await api<RuleTestResult>("POST", "/api/rules/test", card)).body;
        const [settlement] = await on(giro);
        const [first] = await on(visa);
        expect(result.samples.find((s) => s.transactionId === settlement!.id)!.counter).toEqual({
            matches: 1,
            other: { transactionId: first!.id, accountId: visa, bookingDate: "2026-11-12", amount: 81240, counterparty: "Ausgleich", remittance: "Zahlung erhalten" },
        });
        expect(result.samples.find((s) => s.amount === -5000)!.counter).toEqual({ matches: 2, other: null });
    });

    it("offers sure pairs chosen, ambiguous ones without a choice, and links the chosen", async () => {
        fetched(giro, [settle(), settle({ bookingDate: "2026-10-10", amount: -5000, remittance: "VISA ABRECHNUNG 10/2026" })]);
        fetched(visa, [credit(), credit({ bookingDate: "2026-10-11", amount: 5000 }), credit({ bookingDate: "2026-10-12", amount: 5000 })]);
        const rule = await addRule(card);
        const plan = await preview(rule.id);
        const [settlement, october] = await on(giro);
        const [first] = await on(visa);
        expect(plan.items.map((i) => [i.transactionId, i.changes.map((c) => [c.field, c.kind, c.after, c.selected]), i.counter?.matches])).toEqual([
            [settlement!.id, [["counter", "fill", String(first!.id), true]], 1],
            [october!.id, [["counter", "ambiguous", null, false]], 2],
        ]);
        expect((await apply(plan, [{ key: plan.items[1]!.key, field: "counter", selected: true }], rule.id)).status).toBe(400);
        expect((await apply(plan, [], rule.id)).body).toEqual({ changed: 1 });
        expect((await all()).find((x) => x.id === settlement!.id)).toMatchObject({ counter: { transactionId: first!.id, origin: "rule", rule: { id: rule.id } } });
        // Linked bookings are left alone afterwards
        expect((await preview(rule.id)).items.map((i) => i.transactionId)).toEqual([october!.id]);
    });

    it("shows a pair once when both rules find it", async () => {
        await addRule(card);
        await addRule({ query: `konto:${IDENT.visa} zweck:zahlung`, link: { query: `betrag:gegen konto:${IDENT.giro}` } });
        fetched(giro, [settle()]);
        // Before any rule could link at the fetch
        db().prepare("UPDATE rules SET active = 0").run();
        fetched(visa, [credit()]);
        db().prepare("UPDATE rules SET active = 1").run();
        const plan = await preview();
        expect(plan.items.flatMap((i) => i.changes.filter((c) => c.field === "counter"))).toHaveLength(1);
        await apply(plan);
        expect(await pairs()).toHaveLength(1);
    });
});

describe("by hand", () => {
    it("offers bookings of the same account", async () => {
        fetched(giro, [bank({ bookingDate: "2026-10-01", amount: -2500 }), bank({ bookingDate: "2026-10-05", amount: 2500 })]);
        const [purchase, refund] = await on(giro);
        expect((await api<Transaction[]>("GET", `/api/transactions/${refund!.id}/counter/candidates`)).body.map((x) => x.id)).toEqual([purchase!.id]);
    });
});
