// Topics of rules: all of them run in their order, their rules come together at the fetch, in a
// run and in the sample of the rule form.

import { ConnectorTransaction, type Rule, type RulePreview, type RuleTestResult, type RuleTopic, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let cash: number;
let food: number;
let trips: number;
let general: number;

const db = () => t.vault.database;
const account = (name: string) =>
    Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, opening_balance, created_at) VALUES ('giro', ?, 'landmark', 'blue', 0, '2026-01-01T00:00:00Z')").run(name).lastInsertRowid);
const bank = (over: Record<string, unknown> = {}) => ({
    bookingDate: "2026-10-30", valueDate: "2026-10-30", amount: -5000, currency: "EUR", status: "booked", counterpartyName: "REWE", ultimateParty: "", counterpartyIban: null, counterpartyBic: null,
    remittance: "VISA Debit Einkauf", endToEndId: null, mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const fetched = (accountId: number, ...txs: Record<string, unknown>[]) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), null, null);
const all = async () => (await api<TransactionList>("GET", "/api/transactions?scope=all&range=all")).body.items.sort((a, b) => a.id - b.id);
const topic = async (name: string, mode: "first" | "all" = "first") => (await api<RuleTopic>("POST", "/api/rule-topics", { name, mode })).body.id;
const topics = async () => (await api<RuleTopic[]>("GET", "/api/rule-topics")).body;
const rule = async (topicId: number, body: object) => {
    const r = await api<Rule>("POST", "/api/rules", { topicId, ...body });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
};
const rules = async () => (await api<Rule[]>("GET", "/api/rules")).body;
const preview = async (query = "") => (await api<RulePreview>("GET", `/api/rules/preview?${query}`)).body;
const apply = (plan: RulePreview, scope: object = {}, mode = "empty") => api<{ changed: number }>("POST", "/api/rules/apply", { mode, planHash: plan.planHash, deviations: [], ...scope });
const strip = (text: string) => ({ op: "remove", field: "remittance", text });

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    [giro, cash] = [account("Giro"), account("Bargeld")];
    const category = async (name: string) => (await api<{ id: number }>("POST", "/api/categories", { name, parentId: null, icon: "coffee", color: "orange" })).body.id;
    [food, trips] = [await category("Essen gehen"), await category("Ausflug")];
    general = (await topics())[0]!.id;
});
afterEach(async () => {
    await t.close();
});

describe("topics", () => {
    it("starts with one and keeps at least one", async () => {
        expect(await topics()).toEqual([{ id: general, name: "Allgemein", mode: "first", active: true, position: 0 }]);
        expect((await api("DELETE", `/api/rule-topics/${general}`)).status).toBe(400);
    });

    it("adds, renames, switches and orders them; names are unique whatever their case", async () => {
        const texts = await topic("Texte", "all");
        expect((await api("POST", "/api/rule-topics", { name: " TEXTE " })).status).toBe(400);
        expect((await api("POST", "/api/rule-topics", { name: " " })).status).toBe(400);
        expect((await api("PATCH", `/api/rule-topics/${texts}`, { name: "allgemein" })).status).toBe(400);
        expect((await api("PATCH", `/api/rule-topics/${texts}`, { name: "texte", active: false })).body).toMatchObject({ name: "texte", mode: "all", active: false });
        expect((await api("PUT", "/api/rule-topics/order", { ids: [texts] })).status).toBe(400);
        expect((await api("PUT", "/api/rule-topics/order", { ids: [texts, general] })).status).toBe(200);
        expect((await topics()).map((x) => x.id)).toEqual([texts, general]);
        expect((await api("PATCH", "/api/rule-topics/999", { name: "x" })).status).toBe(404);
    });

    it("moves the rules of a deleted topic behind those of another", async () => {
        const texts = await topic("Texte");
        const a = await rule(general, { query: "rewe", categoryId: food });
        const b = await rule(texts, { query: "rewe", edits: [strip("VISA Debit ")] });
        expect((await api("DELETE", `/api/rule-topics/${texts}`)).status).toBe(400);
        expect((await api("DELETE", `/api/rule-topics/${texts}?moveTo=${texts}`)).status).toBe(400);
        expect((await api("DELETE", `/api/rule-topics/${texts}?moveTo=${general}`)).status).toBe(200);
        expect((await rules()).map((r) => [r.id, r.topicId])).toEqual([[a.id, general], [b.id, general]]);
    });

    it("orders the rules of a topic and moves one between topics", async () => {
        const texts = await topic("Texte");
        const [a, b, c] = [await rule(general, { query: "a", categoryId: food }), await rule(general, { query: "b", categoryId: food }), await rule(texts, { query: "c", categoryId: food })];
        const order = async () => (await rules()).map((r) => [r.topicId, r.id]);
        expect((await api("PUT", "/api/rules/order", { topicId: general, ids: [b.id] })).status).toBe(400);
        expect((await api("PUT", "/api/rules/order", { topicId: general, ids: [b.id, c.id, a.id] })).status).toBe(200);
        expect(await order()).toEqual([[general, b.id], [general, c.id], [general, a.id]]);
        await api("PATCH", `/api/rules/${b.id}`, { topicId: texts });
        expect(await order()).toEqual([[general, c.id], [general, a.id], [texts, b.id]]);
        // In front of a rule means in its topic
        const d = (await api<Rule>("POST", "/api/rules", { query: "d", categoryId: food, before: b.id })).body;
        expect(await order()).toEqual([[general, c.id], [general, a.id], [texts, d.id], [texts, b.id]]);
        expect((await api("POST", "/api/rules", { query: "e", categoryId: food, topicId: general, before: b.id })).status).toBe(400);
        expect((await api("POST", "/api/rules", { query: "e", categoryId: food, topicId: 999 })).status).toBe(400);
    });
});

describe("what they do together", () => {
    it("gives a new booking the text of one topic and the category of another", async () => {
        const texts = await topic("Texte", "all");
        await rule(general, { query: "gegenseite:rewe", categoryId: food });
        await rule(texts, { query: 'zweck:"visa debit"', edits: [strip("VISA Debit ")] });
        await rule(texts, { query: "zweck:einkauf", categoryId: trips, edits: [{ op: "replace", field: "remittance", text: "Einkauf", with: "Markt" }] });
        fetched(giro, bank());
        expect((await all())[0]).toMatchObject({ categoryId: food, edits: { remittance: { value: "Markt", source: "rule" } } });
        // The last one still changed the text, so it counts as acting
        expect((await rules()).map((r) => [r.hits, r.wins])).toEqual([[1, 1], [1, 1], [1, 1]]);
    });

    it("does nothing with a topic that is off", async () => {
        await rule(general, { query: "gegenseite:rewe", categoryId: food });
        await api("PATCH", `/api/rule-topics/${general}`, { active: false });
        fetched(giro, bank());
        expect((await all())[0]).toMatchObject({ categoryId: null });
        const [r] = await rules();
        expect(r).toMatchObject({ active: true, hits: 1, wins: 0 });
        expect((await api("GET", `/api/rules/preview?ruleId=${r!.id}`)).status).toBe(400);
        expect((await api("GET", `/api/rules/preview?topicId=${general}`)).status).toBe(400);
        expect((await preview()).items).toEqual([]);
    });

    it("runs one topic: only its fields, with the final value of all topics", async () => {
        fetched(giro, bank(), bank({ bookingDate: "2026-10-29", remittance: "Bäcker" }));
        const texts = await topic("Texte", "all");
        const cat = await rule(general, { query: "gegenseite:rewe", categoryId: food });
        await rule(texts, { query: 'zweck:"visa debit"', edits: [strip("VISA Debit ")] });
        const last = await topic("Danach");
        const swap = await rule(last, { query: "zweck:einkauf", edits: [{ op: "replace", field: "remittance", text: "Einkauf", with: "Markt" }] });
        const plan = await preview(`topicId=${texts}`);
        expect(plan.items.map((i) => i.changes)).toEqual([[expect.objectContaining({ field: "remittance", after: "Markt", ruleId: swap.id })]]);
        expect((await apply(plan)).status).toBe(409);
        expect((await apply(plan, { topicId: texts })).body.changed).toBe(1);
        expect((await all()).map((x) => [x.categoryId, x.edits.remittance?.value ?? null])).toEqual([[null, "Markt"], [null, null]]);
        const rest = await preview();
        expect(rest.items.flatMap((i) => i.changes.map((c) => [c.field, c.ruleId]))).toEqual([["category", cat.id], ["category", cat.id]]);
    });

    it("tells in the sample what rules further up leave to a draft", async () => {
        fetched(giro, bank());
        const texts = await topic("Texte", "all");
        const cat = await rule(general, { query: "gegenseite:rewe", categoryId: food });
        await rule(texts, { query: 'zweck:"visa debit"', edits: [strip("VISA Debit ")] });
        const test = async (body: object) => (await api<RuleTestResult>("POST", "/api/rules/test", { query: "zweck:einkauf", ...body })).body;
        // Another category: decided in the topic above
        expect(await test({ topicId: texts, categoryId: trips })).toMatchObject({ hits: 1, wins: 0, takenBy: [{ ruleId: cat.id, count: 1 }] });
        // Without an action there is nothing to decide yet
        expect(await test({ topicId: texts })).toMatchObject({ hits: 1, wins: 1, takenBy: [] });
        // A text: built on the change before it
        const swap = { edits: [{ op: "replace", field: "remittance", text: "Einkauf", with: "Markt" }] };
        expect(await test({ topicId: texts, ...swap })).toMatchObject({ wins: 1, samples: [{ newRemittance: "Markt", takenBy: null }] });
        // In the first topic the rule there ends it
        expect(await test(swap)).toMatchObject({ wins: 0, takenBy: [{ ruleId: cat.id, count: 1 }] });
    });
});

describe("counter bookings", () => {
    const partner = { amount: 5000, counterpartyName: "Eingang", remittance: "Umbuchung" };
    const steps = async () => {
        const moves = await topic("Umbuchungen", "all");
        const near = await rule(moves, { query: "gegenseite:rewe", link: { query: "konto:anders abstand:1" } });
        const far = await rule(moves, { query: "gegenseite:rewe", link: { query: "konto:anders abstand:5" } });
        const make = await rule(moves, { query: "gegenseite:rewe", categoryId: trips, create: { accountId: cash } });
        return { near, far, make };
    };
    const counters = (list: Transaction[]) => list.map((x) => x.counter && [x.counter.transactionId, x.counter.rule?.id ?? null, x.counter.made]);

    it("lets the next rule search when one finds nothing", async () => {
        const { far } = await steps();
        const visa = account("Visa");
        fetched(visa, bank({ ...partner, bookingDate: "2026-10-27" }));
        fetched(giro, bank());
        const list = await all();
        expect(counters(list)).toEqual([[list[1]!.id, far.id, null], [list[0]!.id, far.id, null]]);
    });

    it("makes the counter booking once no search finds one, with the category of the rules", async () => {
        const { make } = await steps();
        fetched(giro, bank());
        const list = await all();
        expect(counters(list)).toEqual([[list[1]!.id, make.id, "other"], [list[0]!.id, make.id, "self"]]);
        expect(list.map((x) => [x.accountId, x.categoryId])).toEqual([[giro, trips], [cash, trips]]);
    });

    it("leaves a booking open when a search finds several", async () => {
        const visa = account("Visa");
        fetched(visa, bank({ ...partner, bookingDate: "2026-10-30" }), bank({ ...partner, bookingDate: "2026-10-31" }));
        await steps();
        fetched(giro, bank());
        expect(counters(await all())).toEqual([null, null, null]);
    });

    it("offers the same in a run", async () => {
        const visa = account("Visa");
        fetched(visa, bank({ ...partner, bookingDate: "2026-10-27" }));
        fetched(giro, bank(), bank({ bookingDate: "2026-09-01", amount: -700 }));
        const { far, make } = await steps();
        const kinds = (p: RulePreview) => p.items.flatMap((i) => i.changes.filter((c) => c.field === "counter").map((c) => [i.amount, c.kind, c.ruleId]));
        const plan = await preview();
        expect(kinds(plan)).toEqual([[-5000, "fill", far.id], [-700, "create", make.id]]);
        expect(kinds(await preview(`ruleId=${make.id}`))).toEqual([[-700, "create", make.id]]);
        expect(kinds(await preview(`ruleId=${far.id}`))).toEqual([[-5000, "fill", far.id]]);
        expect((await apply(plan)).status).toBe(200);
        expect((await all()).filter((x) => x.counter !== null)).toHaveLength(4);
    });
});
