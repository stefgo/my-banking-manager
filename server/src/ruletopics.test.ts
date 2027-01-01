// Topics of rules: all of them run in their order, their rules come together at the fetch, in a
// run and in the sample of the rule form.

import { ConnectorTransaction, type Rule, type RulePath, type RulePreview, type RuleTestResult, type RuleTopic, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { countedRules } from "./testing/rules.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let cash: number;
let food: number;
let trips: number;
let general: number;
let supplied: number;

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
/** The user's own rules. */
const rules = async () => (await countedRules(api)).filter((r) => r.supplied === null);
const preview = async (query = "") => (await api<RulePreview>("GET", `/api/rules/preview?${query}`)).body;
const apply = (plan: RulePreview, scope: object = {}, mode = "empty") => api<{ changed: number }>("POST", "/api/rules/apply", { mode, planHash: plan.planHash, deviations: [], ...scope });
const strip = (text: string) => ({ op: "remove", field: "remittance", text });

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    [giro, cash] = [account("Giro"), account("Bargeld")];
    const category = async (name: string) => (await api<{ id: number }>("POST", "/api/categories", { name, parentId: null, icon: "coffee", color: "orange" })).body.id;
    [food, trips] = [await category("Essen gehen"), await category("Ausflug")];
    [supplied, general] = (await topics()).map((x) => x.id) as [number, number];
});
afterEach(async () => {
    await t.close();
});

describe("topics", () => {
    it("starts with the supplied one and the general one, and keeps at least one", async () => {
        expect(await topics()).toEqual([
            { id: supplied, name: "Umbuchungen", mode: "all", active: true, position: 0 },
            { id: general, name: "Allgemein", mode: "first", active: true, position: 1 },
        ]);
        expect((await api("DELETE", `/api/rule-topics/${supplied}?moveTo=${general}`)).status).toBe(200);
        expect((await api("DELETE", `/api/rule-topics/${general}`)).status).toBe(400);
    });

    it("adds, renames, switches and orders them; names are unique whatever their case", async () => {
        const texts = await topic("Texte", "all");
        expect((await api("POST", "/api/rule-topics", { name: " TEXTE " })).status).toBe(400);
        expect((await api("POST", "/api/rule-topics", { name: " " })).status).toBe(400);
        expect((await api("PATCH", `/api/rule-topics/${texts}`, { name: "allgemein" })).status).toBe(400);
        expect((await api("PATCH", `/api/rule-topics/${texts}`, { name: "texte", active: false })).body).toMatchObject({ name: "texte", mode: "all", active: false });
        expect((await api("PUT", "/api/rule-topics/order", { ids: [texts] })).status).toBe(400);
        expect((await api("PUT", "/api/rule-topics/order", { ids: [texts, general, supplied] })).status).toBe(200);
        expect((await topics()).map((x) => x.id)).toEqual([texts, general, supplied]);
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
        const moves = await topic("Bewegungen", "all");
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

describe("the way of a booking through the rules", () => {
    const path = async (id: number) => (await api<RulePath>("GET", `/api/transactions/${id}/rule-path`)).body;
    /** Rule, state and who decided before, per counter step. */
    const states = (p: RulePath) => p.steps.filter((s) => s.counter).map((s) => [s.ruleId, s.counter!.state, s.counter!.takenBy]);
    const partner = { amount: 5000, counterpartyName: "Eingang", remittance: "Umbuchung" };
    const link = (days: number) => ({ query: "gegenseite:rewe", link: { query: `konto:anders abstand:${days}` } });
    /** Stored without a rule acting, so the way shows what they would do. */
    const stored = async (work: () => void) => {
        db().prepare("UPDATE rules SET active = 0").run();
        work();
        db().prepare("UPDATE rules SET active = 1").run();
        return all();
    };
    // The supplied rules hit nearly every booking; here only the user's own count
    beforeEach(() => void db().prepare("UPDATE rule_topics SET active = 0 WHERE id = ?").run(supplied));

    it("names topic and rule, what each gives and which one was first", async () => {
        const texts = await topic("Texte", "all");
        const first = await rule(general, { query: "gegenseite:rewe", categoryId: food });
        const late = await rule(general, { query: "zweck:einkauf", categoryId: trips });
        const text = await rule(texts, { query: "zweck:einkauf", categoryId: trips, edits: [strip("VISA Debit ")] });
        await rule(texts, { query: "zweck:anderes", categoryId: trips });
        fetched(giro, bank());
        const none = { counterparty: null, remittance: null, counter: null, skippedBy: null, category: null };
        expect(await path((await all())[0]!.id)).toEqual({
            steps: [
                { ...none, topicId: general, ruleId: first.id, category: { id: food, takenBy: null } },
                { ...none, topicId: general, ruleId: late.id, skippedBy: 0 },
                { ...none, topicId: texts, ruleId: text.id, category: { id: trips, takenBy: 0 }, remittance: "Einkauf" },
            ],
            foundBy: null,
        });
        expect((await api("GET", "/api/transactions/999/rule-path")).status).toBe(404);
    });

    it("follows the counter booking from rule to rule, from both sides", async () => {
        const visa = account("Visa");
        const moves = await topic("Bewegungen", "all");
        const [near, far] = [await rule(moves, link(1)), await rule(moves, link(5))];
        const make = await rule(moves, { query: "gegenseite:rewe", create: { accountId: cash } });
        const [credit, debit] = await stored(() => {
            fetched(visa, bank({ ...partner, bookingDate: "2026-10-27" }));
            fetched(giro, bank());
        });
        const way = await path(debit!.id);
        expect(states(way)).toEqual([[near.id, "nothing", null], [far.id, "linked", null], [make.id, "taken", 1]]);
        expect(way.steps[1]!.counter!.other!.transactionId).toBe(credit!.id);
        expect(await path(credit!.id)).toMatchObject({ steps: [], foundBy: { ruleId: far.id, other: { transactionId: debit!.id } } });
    });

    it("tells where a search leaves the choice to the user and where a counter booking is made", async () => {
        const visa = account("Visa");
        const moves = await topic("Bewegungen", "all");
        const search = await rule(moves, link(1));
        const make = await rule(moves, { query: "gegenseite:rewe", create: { accountId: cash } });
        const list = await stored(() => {
            fetched(visa, bank(partner), bank({ ...partner, bookingDate: "2026-10-31" }));
            fetched(giro, bank(), bank({ amount: -700 }));
        });
        const at = (amount: number) => list.find((x) => x.amount === amount)!.id;
        expect(states(await path(at(-5000)))).toEqual([[search.id, "open", null], [make.id, "taken", 0]]);
        expect(states(await path(at(-700)))).toEqual([[search.id, "nothing", null], [make.id, "made", null]]);
        // Once linked by a run, every step finds the counter booking there
        await apply(await preview());
        expect(states(await path(at(-700)))).toEqual([[search.id, "has_counter", null], [make.id, "stands", null]]);
        const made = (await all()).find((x) => x.accountId === cash)!;
        expect((await path(made.id)).foundBy).toMatchObject({ ruleId: make.id, other: { transactionId: at(-700) } });
        expect((await rules()).map((r) => r.given)).toEqual([{ categories: 0, linked: 0, created: 0 }, { categories: 0, linked: 0, created: 1 }]);
    });

    it("counts the categories a rule gave", async () => {
        await rule(general, { query: "gegenseite:rewe", categoryId: food });
        fetched(giro, bank(), bank({ bookingDate: "2026-10-29" }));
        expect((await rules())[0]!.given).toEqual({ categories: 2, linked: 0, created: 0 });
    });

    it("puts a draft in its place, also where it is new, off or replaces a stored rule", async () => {
        const cat = await rule(general, { query: "gegenseite:rewe", categoryId: food });
        fetched(giro, bank());
        const test = async (body: object) => (await api<RuleTestResult>("POST", "/api/rules/test", { query: "zweck:einkauf", ...body })).body.samples[0]!.path;
        expect((await test({ categoryId: trips }))!.steps.map((s) => [s.ruleId, s.skippedBy])).toEqual([[cat.id, null], [null, 0]]);
        const empty = await topic("Leer", "all");
        expect((await test({ topicId: empty, categoryId: trips }))!.steps.map((s) => [s.topicId, s.ruleId, s.category?.takenBy])).toEqual([[general, cat.id, null], [empty, null, 0]]);
        await api("PATCH", `/api/rule-topics/${general}`, { active: false });
        expect((await test({ ruleId: cat.id, categoryId: trips }))!.steps.map((s) => [s.ruleId, s.category?.id])).toEqual([[cat.id, trips]]);
        // Without an action it gives nothing yet
        expect(await test({})).toBeNull();
    });

    it("decides the same as a fetch", async () => {
        const visa = account("Visa");
        await rule(general, link(3));
        const list = await stored(() => {
            fetched(visa, bank(partner), bank({ amount: 900, counterpartyName: "Eingang" }), bank({ amount: 900, counterpartyName: "Eingang", bookingDate: "2026-10-29" }));
            fetched(giro, bank(), bank({ amount: -900 }));
        });
        const plan = await preview();
        const planned = plan.items.map((i) => [i.transactionId, i.changes.find((c) => c.field === "counter")?.kind === "fill" ? "linked" : "open"]).sort();
        const said = [];
        for (const x of list) for (const [, state] of states(await path(x.id))) said.push([x.id, state]);
        expect(said.sort()).toEqual(planned);
        expect(said.map(([, state]) => state).sort()).toEqual(["linked", "open"]);
    });
});

describe("the supplied rules", () => {
    const list = async () => (await api<Rule[]>("GET", "/api/rules")).body;
    const restore = async () => (await api<{ restored: number }>("POST", "/api/rules/restore")).body.restored;
    const keys = async () => (await list()).map((r) => [r.topicId, r.supplied]);
    const supplies = ["transfer-reference", "transfer-iban"];

    it("come back when deleted, in their order, and only those", async () => {
        const [reference, iban] = await list();
        await api("PATCH", `/api/rules/${iban!.id}`, { name: "Meine" });
        expect(await restore()).toBe(0);
        await api("DELETE", `/api/rules/${reference!.id}`);
        expect(await restore()).toBe(1);
        expect((await list()).map((r) => [r.supplied, r.name])).toEqual([[supplies[0], "Umbuchung mit gleicher Referenz"], [supplies[1], "Meine"]]);
        await api("DELETE", `/api/rules/${iban!.id}`);
        expect(await restore()).toBe(1);
        expect(await keys()).toEqual(supplies.map((k) => [supplied, k]));
    });

    it("get a topic of their own again above all others where none is left that runs them all", async () => {
        for (const r of await list()) await api("DELETE", `/api/rules/${r.id}`);
        await api("DELETE", `/api/rule-topics/${supplied}`);
        await rule(general, { query: "gegenseite:rewe", categoryId: food });
        expect(await restore()).toBe(2);
        const [top] = await topics();
        expect(top).toMatchObject({ name: "Umbuchungen", mode: "all", position: 0 });
        expect(await keys()).toEqual([...supplies.map((k) => [top!.id, k]), [general, null]]);
    });

    it("leave a rule without a topic to the first topic where one rule acts", async () => {
        const r = (await api<Rule>("POST", "/api/rules", { query: "x", categoryId: food })).body;
        expect(r).toMatchObject({ topicId: general, supplied: null });
    });

    it("go before a counter booking a rule further down makes, from either side", async () => {
        const IBAN = "DE89370400440532013000";
        const savings = account("Tagesgeld");
        db().prepare("UPDATE accounts SET iban = ? WHERE id = ?").run(IBAN, savings);
        await rule(general, { query: "zweck:umbuchung", create: { accountId: cash } });
        const debit = (day: string) => bank({ bookingDate: day, counterpartyIban: IBAN, remittance: "Umbuchung" });
        const credit = (day: string) => bank({ bookingDate: day, amount: 5000, remittance: "Umbuchung" });
        // Stored before the rules can act: the credit is what "Gegenbuchung anlegen" would take first
        db().prepare("UPDATE rules SET active = 0").run();
        fetched(giro, debit("2026-10-30"));
        db().prepare("UPDATE rules SET active = 1").run();
        fetched(savings, credit("2026-10-31"));
        const [a, b] = await all();
        expect(a).toMatchObject({ counter: { transactionId: b!.id, made: null, rule: { name: "Umbuchung mit IBAN" } } });
        // Without another side the rule further down makes it
        fetched(giro, debit("2026-10-30"), bank({ bookingDate: "2026-06-01", counterpartyIban: IBAN, remittance: "Umbuchung" }));
        expect((await all()).filter((x) => x.accountId === cash)).toHaveLength(1);
    });

    it("link the nearest day only where the rule says so", async () => {
        const visa = account("Visa");
        const other = { amount: 5000, counterpartyName: "Eingang" };
        const body = { query: "gegenseite:rewe", link: { query: "konto:anders abstand:5" } };
        const r = await rule(general, body);
        expect(r.link).toEqual({ query: body.link.query, several: "none" });
        fetched(visa, bank({ ...other, bookingDate: "2026-10-28" }), bank({ ...other, bookingDate: "2026-10-31" }));
        fetched(giro, bank());
        expect((await all()).every((x) => x.counter === null)).toBe(true);
        const near = { ...body.link, several: "nearest" };
        const sample = (await api<RuleTestResult>("POST", "/api/rules/test", { ...body, link: near, ruleId: r.id })).body.samples[0]!;
        expect(sample.counter).toMatchObject({ matches: 2, other: { bookingDate: "2026-10-31" } });
        await api("PATCH", `/api/rules/${r.id}`, { extracts: [], edits: [], link: near });
        const plan = await preview(`ruleId=${r.id}`);
        expect(plan.items.map((i) => [i.changes[0]!.kind, i.counter?.matches])).toEqual([["fill", 2]]);
        await apply(plan, { ruleId: r.id });
        expect((await all()).filter((x) => x.counter !== null).map((x) => x.bookingDate).sort()).toEqual(["2026-10-30", "2026-10-31"]);
    });
});
