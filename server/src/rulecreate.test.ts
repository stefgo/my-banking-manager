// The rule action "Gegenbuchung anlegen": a fetch books the counter booking in the rule's account
// before anything links, a rule run offers it for stored bookings, the sample shows why not. A
// return takes away a counter booking MBM made, unless the user changed it.

import { ConnectorTransaction, type Account, type Rule, type RulePreview, type RuleTestResult, type Transaction, type TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createConnection } from "./services/bankaccess.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const NOW = "2026-01-01T00:00:00Z";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let cash: number;

const db = () => t.vault.database;
const offline = (name: string) =>
    Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, opening_balance, created_at) VALUES ('giro', ?, 'landmark', 'blue', 0, ?)").run(name, NOW).lastInsertRowid);
/** A bank account of its own access; `accepts`: MBM may book counter bookings there. */
let banks = 0;
const bankAccount = (name: string, accepts: boolean) => {
    const conn = Number(
        createConnection(db(), { blz: "37050299", fintsUrl: `https://fints${banks++}.example/`, bankName: "Bank" }, null).id,
    );
    return Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, created_at, accepts_counters) VALUES (?, ?, 'giro', ?, 'landmark', 'blue', ?, ?)")
            .run(conn, name, name, NOW, accepts ? 1 : 0).lastInsertRowid,
    );
};
const bank = (over: Record<string, unknown>) => ({
    valueDate: over.bookingDate, currency: "EUR", status: "booked", counterpartyName: "X", ultimateParty: "", counterpartyIban: null, counterpartyBic: null, remittance: "", endToEndId: null,
    mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});
const balance = (booked: number) => ({ externalId: "x", booked, currency: "EUR", date: null, pending: null, available: null, creditLine: null });
const fetched = (accountId: number, txs: Record<string, unknown>[], booked: number | null = null) =>
    applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), booked === null ? null : balance(booked), null);
const withdrawal = (over: Record<string, unknown> = {}) => bank({ bookingDate: "2026-11-10", amount: -20000, counterpartyName: "Geldautomat", remittance: "GA 1234 Bargeld", bookingText: "Auszahlung", ...over });
const debit = (over: Record<string, unknown> = {}) => bank({ bookingDate: "2026-11-10", amount: -2500, counterpartyName: "Händler", remittance: "Kauf 4711", mandateId: "M-1", creditorId: "DE98ZZZ09999999999", ...over });
const all = async (q = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items.sort((a, b) => a.id - b.id);
const on = async (accountId: number) => (await all()).filter((x) => x.accountId === accountId);
const accountOf = async (id: number) => (await api<Account[]>("GET", "/api/accounts")).body.find((a) => a.id === id)!;
const addCategory = async (name: string) => (await api<{ id: number }>("POST", "/api/categories", { name, parentId: null, icon: "coffee", color: "blue" })).body.id;
const addRule = async (body: object) => {
    const r = await api<Rule>("POST", "/api/rules", body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
};
const cashRule = (over: object = {}) => ({ name: "Bargeld", query: "umsatzart:auszahlung", create: { accountId: cash }, ...over });
const preview = async (ruleId?: number) => (await api<RulePreview>("GET", `/api/rules/preview?mode=empty${ruleId ? `&ruleId=${ruleId}` : ""}`)).body;
const apply = (plan: RulePreview, deviations: object[] = [], ruleId?: number) => api<{ changed: number }>("POST", "/api/rules/apply", { mode: "empty", planHash: plan.planHash, deviations, ruleId });

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    giro = offline("Giro");
    cash = offline("Bargeld");
});

afterEach(async () => {
    await t.close();
});

describe("the action", () => {
    it("is stored with the rule and may be its only action", async () => {
        const rule = await addRule(cashRule());
        expect(rule).toMatchObject({ create: { accountId: cash }, link: null, categoryId: null, edits: [] });
        expect((await api<Rule>("PATCH", `/api/rules/${rule.id}`, { name: "Bar" })).body).toMatchObject({ name: "Bar", create: { accountId: cash } });
        expect((await api("PATCH", `/api/rules/${rule.id}`, { extracts: [], edits: [], create: null })).status).toBe(400);
    });

    it("never goes together with a link", async () => {
        const r = await api<{ message: string }>("POST", "/api/rules", cashRule({ link: { query: "betrag:gegen" } }));
        expect(r.status).toBe(400);
        expect(JSON.stringify(r.body)).toContain("entweder an oder verknüpft");
    });

    it("needs an open account that accepts counter bookings", async () => {
        const plain = bankAccount("Bank", false);
        const allowed = bankAccount("Wallet", true);
        expect((await accountOf(plain)).acceptsCounters).toBe(false);
        expect((await accountOf(allowed)).acceptsCounters).toBe(true);
        expect((await accountOf(cash)).acceptsCounters).toBe(true);
        expect((await api("POST", "/api/rules", cashRule({ create: { accountId: plain } }))).status).toBe(400);
        expect((await api("POST", "/api/rules", cashRule({ create: { accountId: 9999 } }))).status).toBe(404);
        await addRule(cashRule({ create: { accountId: allowed } }));
        db().prepare("UPDATE accounts SET closed_on = '2026-06-01' WHERE id = ?").run(cash);
        expect((await api("POST", "/api/rules", cashRule())).status).toBe(400);
    });

    it("goes when its account goes; a rule left without an action is switched off", async () => {
        const cat = await addCategory("Bargeld");
        const only = await addRule(cashRule());
        const more = await addRule(cashRule({ name: "Mit Kategorie", categoryId: cat }));
        expect((await api("DELETE", `/api/accounts/${cash}`, { password: "sehr-geheimes-passwort" })).status).toBe(200);
        const rules = (await api<Rule[]>("GET", "/api/rules")).body;
        expect(rules.find((r) => r.id === only.id)).toMatchObject({ create: null, active: false });
        expect(rules.find((r) => r.id === more.id)).toMatchObject({ create: null, active: true, categoryId: cat });
    });

    it("keeps a rule that only makes counter bookings when a category goes", async () => {
        const cat = await addCategory("Weg");
        const rule = await addRule(cashRule());
        const kat = await addRule({ name: "Kat", query: "x", categoryId: cat });
        expect((await api("DELETE", `/api/categories/${cat}`)).status).toBe(200);
        // The rule left without an action is switched off, not deleted
        expect((await api<Rule[]>("GET", "/api/rules")).body.filter((r) => r.supplied === null).map((r) => [r.id, r.active])).toEqual([
            [rule.id, true],
            [kat.id, false],
        ]);
    });
});

describe("at the fetch", () => {
    it("books the counter booking with the rule's category on both sides", async () => {
        const cat = await addCategory("Umbuchung");
        const rule = await addRule(cashRule({ categoryId: cat }));
        fetched(giro, [withdrawal(), bank({ bookingDate: "2026-11-11", amount: -500, counterpartyName: "Bäcker" })]);
        const [w, other] = await on(giro);
        const [c] = await on(cash);
        expect(w).toMatchObject({ counter: { transactionId: c!.id, made: "other", origin: "rule", accountId: cash, rule: { id: rule.id, name: "Bargeld" } }, categoryId: cat, unread: true });
        expect(c).toMatchObject({
            amount: 20000,
            bookingDate: "2026-11-10",
            counterpartyName: "Giro",
            remittance: "GA 1234 Bargeld",
            source: "counter",
            categoryId: cat,
            categorySource: "rule",
            counter: { transactionId: w!.id, made: "self", rule: { id: rule.id }, edited: false },
            unread: false,
        });
        expect(other!.counter).toBeNull();
        expect((await accountOf(cash)).balance).toBe(20000);
    });

    it("leaves the category of both sides empty without one, and the first rule wins", async () => {
        const cat = await addCategory("Bar");
        await addRule({ name: "Erst", query: "umsatzart:auszahlung", categoryId: cat });
        await addRule(cashRule());
        fetched(giro, [withdrawal()]);
        expect(await on(cash)).toEqual([]);
        expect((await on(giro))[0]!.categoryId).toBe(cat);

        db().prepare("DELETE FROM rules").run();
        await addRule(cashRule());
        fetched(giro, [withdrawal({ bookingDate: "2026-11-12" })]);
        const [c] = await on(cash);
        expect(c).toMatchObject({ categoryId: null, amount: 20000 });
    });

    it("goes before the links: neither a fixed feature nor a rule links the booking then", async () => {
        await addRule(cashRule());
        await addRule({ name: "Link", query: "betrag:200", link: { query: "betrag:gegen" } });
        // An open credit of the same amount on another account the fixed features or the link rule could take
        fetched(cash, [bank({ bookingDate: "2026-11-10", amount: 20000, counterpartyName: "Giro", remittance: "GA 1234 Bargeld" })]);
        fetched(giro, [withdrawal()]);
        const [w] = await on(giro);
        const created = (await on(cash)).find((x) => x.counter?.made === "self");
        expect(w!.counter?.transactionId).toBe(created!.id);
        expect((await on(cash)).find((x) => x.source === "bank")!.counter).toBeNull();
    });

    it("makes nothing for pending bookings and for a booking given back in the same fetch", async () => {
        await addRule({ name: "Lastschrift", query: "gegenseite:händler", create: { accountId: cash } });
        fetched(giro, [debit({ status: "pending" })]);
        expect(await on(cash)).toEqual([]);
        fetched(giro, [debit(), debit({ bookingDate: "2026-11-14", amount: 2500, isReturn: true, returnReason: "MD06" })]);
        expect(await on(cash)).toEqual([]);
    });

    it("books in a bank account that accepts counter bookings, whose balance stays the bank's", async () => {
        const wallet = bankAccount("Wallet", true);
        fetched(wallet, [bank({ bookingDate: "2026-11-01", amount: -1000, counterpartyName: "Shop" })], 5000);
        expect((await accountOf(wallet)).balance).toBe(5000);
        await addRule(cashRule({ create: { accountId: wallet } }));
        fetched(giro, [withdrawal()]);
        expect((await on(wallet)).map((x) => x.amount).sort()).toEqual([-1000, 20000]);
        expect((await accountOf(wallet)).balance).toBe(5000);
        // The bank brings a booking of the same amount and day: it is new, the counter booking stays
        fetched(wallet, [bank({ bookingDate: "2026-11-01", amount: -1000, counterpartyName: "Shop" }), bank({ bookingDate: "2026-11-10", amount: 20000, counterpartyName: "Giro", remittance: "GA 1234 Bargeld" })], 25000);
        const rows = await on(wallet);
        expect(rows).toHaveLength(3);
        expect(rows.filter((x) => x.counter?.made === "self")).toHaveLength(1);
        expect((await accountOf(wallet)).balance).toBe(25000);
    });

    it("makes nothing where the account no longer accepts counter bookings or was closed", async () => {
        const wallet = bankAccount("Wallet", true);
        await addRule(cashRule({ create: { accountId: wallet } }));
        db().prepare("UPDATE accounts SET accepts_counters = 0 WHERE id = ?").run(wallet);
        fetched(giro, [withdrawal()]);
        expect(await on(wallet)).toEqual([]);

        db().prepare("DELETE FROM rules").run();
        await addRule(cashRule());
        db().prepare("UPDATE accounts SET closed_on = '2026-11-01' WHERE id = ?").run(cash);
        fetched(giro, [withdrawal({ bookingDate: "2026-11-12" })]);
        expect(await on(cash)).toEqual([]);
    });

    it("moves the counter booking with its booking and takes it along when the booking goes", async () => {
        await addRule(cashRule());
        fetched(giro, [withdrawal()]);
        const [w] = await on(giro);
        await api("PATCH", `/api/transactions/${w!.id}`, { amount: -25000, bookingDate: "2026-11-11" });
        expect(await on(cash)).toMatchObject([{ amount: 25000, bookingDate: "2026-11-11", counter: { edited: false } }]);
        await api("DELETE", `/api/transactions/${w!.id}`);
        expect(await on(cash)).toEqual([]);
    });
});

describe("a rule run and the sample", () => {
    it("offers the counter booking for stored bookings and books what is chosen", async () => {
        const cat = await addCategory("Bar");
        fetched(giro, [withdrawal(), withdrawal({ bookingDate: "2026-11-12" })]);
        const rule = await addRule(cashRule({ categoryId: cat }));
        const plan = await preview(rule.id);
        expect(plan.items).toHaveLength(2);
        for (const item of plan.items) expect(item.changes).toContainEqual({ field: "counter", kind: "create", before: null, after: String(cash), selected: true, ruleId: expect.any(Number) });
        const [first, second] = plan.items;
        const applied = await apply(plan, [{ key: second!.key, field: "counter", selected: false }], rule.id);
        expect(applied.status, JSON.stringify(applied.body)).toBe(200);
        expect(applied.body.changed).toBe(2);
        const made = await on(cash);
        expect(made).toMatchObject([{ counter: { transactionId: first!.transactionId, rule: { id: rule.id } }, categoryId: cat }]);
        // The second keeps its category and is offered again
        expect((await preview(rule.id)).items.map((i) => i.changes.map((c) => c.kind))).toEqual([["create"]]);
    });

    it("leaves out bookings that will get a counter booking from the links of the run", async () => {
        fetched(giro, [withdrawal()]);
        fetched(cash, [bank({ bookingDate: "2026-11-10", amount: 20000, counterpartyName: "Ausgleich" })]);
        await addRule(cashRule());
        await addRule({ name: "Link", query: "gegenseite:ausgleich", link: { query: "betrag:gegen" } });
        const plan = await preview();
        expect(plan.items.flatMap((i) => i.changes.map((c) => c.kind))).toEqual(["create"]);
    });

    it("shows in the sample where the counter booking goes or why not", async () => {
        fetched(giro, [withdrawal(), withdrawal({ bookingDate: "2026-11-12", status: "pending" })]);
        const [booked] = await on(giro);
        const test = async (body: object) => (await api<RuleTestResult>("POST", "/api/rules/test", { ...cashRule(), ...body })).body;
        const samples = (await test({})).samples;
        expect(samples.find((s) => s.transactionId === booked!.id)!.create).toEqual({ accountId: cash, skip: null, paid: null });
        expect(samples.find((s) => s.transactionId !== booked!.id)!.create).toEqual({ accountId: cash, skip: "pending", paid: null });
        expect((await test({ create: { accountId: giro } })).samples.find((s) => s.transactionId === booked!.id)!.create).toEqual({ accountId: giro, skip: "same_account", paid: null });
        const plain = bankAccount("Bank", false);
        expect((await test({ create: { accountId: plain } })).samples[0]!.create!.skip).toBe("not_allowed");
        await addRule(cashRule());
        expect((await preview()).items).toHaveLength(1);
        await apply(await preview());
        expect((await test({})).samples.find((s) => s.transactionId === booked!.id)!.create!.skip).toBe("has_counter");
    });
});

describe("by hand", () => {
    it("books in a bank account that accepts counter bookings, not in one that does not", async () => {
        const wallet = bankAccount("Wallet", true);
        const plain = bankAccount("Bank", false);
        fetched(giro, [withdrawal()]);
        const [w] = await on(giro);
        expect((await api("POST", `/api/transactions/${w!.id}/counter`, { accountId: plain })).status).toBe(400);
        const r = await api<Transaction>("POST", `/api/transactions/${w!.id}/counter`, { accountId: wallet });
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({ accountId: wallet, amount: 20000, counter: { made: "self", origin: "user", rule: null } });
    });
});

describe("a return", () => {
    const setUp = async () => {
        await addRule({ name: "Lastschrift", query: "gegenseite:händler", create: { accountId: cash } });
        fetched(giro, [debit()]);
        const [d] = await on(giro);
        const [c] = await on(cash);
        return { d: d!, c: c! };
    };
    const giveBack = () => fetched(giro, [debit(), debit({ bookingDate: "2026-11-14", amount: 2500, isReturn: true, returnReason: "MD06", counterpartyName: "Händler" })]);

    it("takes away the counter booking MBM made and notes it at the booking", async () => {
        const { d } = await setUp();
        giveBack();
        expect(await on(cash)).toEqual([]);
        const after = (await on(giro)).find((x) => x.id === d.id)!;
        expect(after).toMatchObject({ counter: null, returnedById: expect.any(Number), counterDropped: { at: expect.any(String), accountId: cash } });
        expect((await accountOf(cash)).balance).toBe(0);
    });

    it("keeps a counter booking the user changed; the button deletes it", async () => {
        const { d, c } = await setUp();
        await api("PUT", `/api/transactions/${c.id}/edits/remittance`, { value: "Eigener Text" });
        expect((await on(cash))[0]!.counter!.edited).toBe(true);
        giveBack();
        const after = (await on(giro)).find((x) => x.id === d.id)!;
        expect(after).toMatchObject({ counter: { transactionId: c.id, made: "other" }, counterDropped: null, returnedById: expect.any(Number) });
        expect((await api("DELETE", `/api/transactions/${d.id}/counter?mode=delete`)).status).toBe(200);
        expect(await on(cash)).toEqual([]);
    });

    it("counts a category or amount changed by hand as a change, the move with its booking not", async () => {
        const { d, c } = await setUp();
        await api("PATCH", `/api/transactions/${d.id}`, { amount: -2600 });
        expect((await on(cash))[0]!.counter!.edited).toBe(false);
        const cat = await addCategory("Kauf");
        await api("PUT", "/api/transactions/category", { ids: [c.id], categoryId: cat });
        expect((await on(cash))[0]!.counter!.edited).toBe(true);
    });

    it("leaves counter bookings linked by hand alone", async () => {
        fetched(giro, [debit()]);
        fetched(cash, [bank({ bookingDate: "2026-11-10", amount: 2500, counterpartyName: "Ausgleich" })]);
        const [d] = await on(giro);
        const [o] = await on(cash);
        expect((await api("POST", `/api/transactions/${d!.id}/counter/link`, { transactionId: o!.id })).status).toBe(200);
        giveBack();
        expect((await on(cash))[0]!.counter?.transactionId).toBe(d!.id);
    });
});

describe("mandat:", () => {
    it("finds bookings by their mandate and lists the mandates for suggestions", async () => {
        fetched(giro, [debit(), debit({ bookingDate: "2026-11-20", mandateId: "M 2", remittance: "Kauf 4712" }), debit({ bookingDate: "2026-12-01", amount: -100, remittance: "Kauf 4713" })]);
        expect((await all("mandat:m-1")).map((x) => x.remittance)).toEqual(["Kauf 4711", "Kauf 4713"]);
        expect((await all("mandate:m2")).map((x) => x.remittance)).toEqual(["Kauf 4712"]);
        expect(await all("m-1")).toEqual([]);
        const mandates = (await api<object[]>("GET", "/api/mandates")).body;
        expect(mandates).toEqual([
            { mandateId: "M-1", creditorId: "DE98ZZZ09999999999", counterparty: "Händler", accountId: giro, count: 2, first: "2026-11-10", last: "2026-12-01" },
            { mandateId: "M 2", creditorId: "DE98ZZZ09999999999", counterparty: "Händler", accountId: giro, count: 1, first: "2026-11-20", last: "2026-11-20" },
        ]);
    });
});
