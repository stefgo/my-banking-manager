// Linking bookings stored before: a preview that writes nothing, then only what was chosen.

import type { CategoryList, CounterLinkPreview, CounterLinkSummary, Transaction, TransactionList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const GIRO = "DE02370502990001234567";
const SAVINGS = "DE89370400440532013000";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let giro: number;
let savings: number;

const db = () => t.vault.database;
const account = (name: string, iban: string | null) =>
    Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, created_at, iban) VALUES ('giro', ?, 'landmark', 'blue', 0, '2026-01-01T00:00:00Z', ?)").run(name, iban).lastInsertRowid);
const book = (accountId: number, date: string, amount: number, over: Record<string, unknown> = {}): number => {
    const row = { account_id: accountId, booking_date: date, amount, counterparty_name: "X", status: "booked", first_seen_at: "2026-11-01T00:00:00Z", source: "bank", ...over };
    const keys = Object.keys(row);
    return Number(db().prepare(`INSERT INTO transactions (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...Object.values(row)).lastInsertRowid);
};
const out = (date: string, amount = -5000) => book(giro, date, amount, { counterparty_iban: SAVINGS, counterparty_name: "Tagesgeld" });
const into = (date: string, amount = 5000) => book(savings, date, amount, { counterparty_name: "Giro" });
const preview = async (query = "") => (await api<CounterLinkPreview>("GET", `/api/counter-links/preview${query}`)).body;
const keys = async (query = "") => (await preview(query)).pairs.map((p) => p.key);
const apply = (body: Record<string, unknown>) => api<{ linked: number; error: string }>("POST", "/api/counter-links/apply", body);
const summary = async () => (await api<CounterLinkSummary>("GET", "/api/counter-links/summary")).body;
const all = async () => (await api<TransactionList>("GET", "/api/transactions?scope=all&range=all")).body.items;

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    giro = account("Giro", GIRO);
    savings = account("Tagesgeld", SAVINGS);
});

afterEach(async () => {
    await t.close();
});

describe("preview", () => {
    it("shows the pairs with what they were recognised by, newest first, and writes nothing", async () => {
        const [a, b] = [out("2026-10-01"), into("2026-10-02")];
        const [c, d] = [out("2026-11-01", -700), into("2026-11-01", 700)];
        db().prepare("INSERT INTO transaction_edits (transaction_id, field, value, source) VALUES (?, 'counterparty', 'Mein Tagesgeld', 'manual')").run(c);
        const before = db().prepare("SELECT * FROM transactions ORDER BY id").all();
        const { pairs } = await preview();
        expect(pairs.map((p) => [p.key, p.feature, p.sure])).toEqual([[`${c}-${d}`, "iban", true], [`${a}-${b}`, "iban", true]]);
        expect(pairs[0]).toMatchObject({
            out: { transactionId: c, accountId: giro, bookingDate: "2026-11-01", amount: -700, counterparty: "Mein Tagesgeld", iban: SAVINGS, bookingText: "", categoryId: null },
            in: { transactionId: d, accountId: savings, amount: 700, counterparty: "Giro", iban: null },
        });
        expect(db().prepare("SELECT * FROM transactions ORDER BY id").all()).toEqual(before);
    });

    it("sends what the search needs: kind of booking and category of each side", async () => {
        const cat = (await api<CategoryList>("GET", "/api/categories")).body.items[0]!.id;
        const a = book(giro, "2026-10-01", -5000, { counterparty_iban: SAVINGS, counterparty_name: "Tagesgeld", booking_text: "Dauerauftrag" });
        db().prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, -5000, 'manual')").run(a, cat);
        into("2026-10-02");
        expect((await preview()).pairs[0]!.out).toMatchObject({ transactionId: a, bookingText: "Dauerauftrag", categoryId: cat });
    });

    it("marks what fits several as not sure", async () => {
        const [a1, a2, b] = [out("2026-10-01"), out("2026-10-03"), into("2026-10-02")];
        expect((await preview()).pairs.map((p) => [p.key, p.sure])).toEqual([[`${a2}-${b}`, false], [`${a1}-${b}`, false]]);
    });

    it("takes a pair with one side in the selection, judged among all bookings", async () => {
        const [a, b] = [out("2026-09-30"), into("2026-10-02")];
        const [c, d] = [out("2026-10-20", -700), into("2026-10-20", 700)];
        expect(await keys(`?scope=account:${giro}`)).toEqual([`${c}-${d}`, `${a}-${b}`]);
        expect(await keys("?from=2026-10-01&to=2026-10-10")).toEqual([`${a}-${b}`]);
        expect(await keys("?to=2026-09-30")).toEqual([`${a}-${b}`]);
        // The side of the chosen account must lie in the days as well
        expect(await keys(`?scope=account:${giro}&from=2026-10-01&to=2026-10-10`)).toEqual([]);
        expect(await keys("?from=2026-12-01")).toEqual([]);
        const other = account("Anderes", null);
        expect(await keys(`?scope=account:${other}`)).toEqual([]);
        // A second partner outside the selection still makes it ambiguous
        out("2026-10-20", -700);
        expect((await preview(`?scope=account:${savings}&from=2026-10-20`)).pairs.map((p) => p.sure)).toEqual([false, false]);
    });

    it("refuses unknown parameters", async () => {
        expect((await api("GET", "/api/counter-links/preview?from=gestern")).status).toBe(400);
        expect((await api("GET", "/api/counter-links/preview?scope=alles")).status).toBe(400);
    });
});

describe("linking", () => {
    it("links the sure pairs by default and changes neither category nor read state", async () => {
        const cat = (await api<CategoryList>("GET", "/api/categories")).body.items[0]!.id;
        const [a, b] = [out("2026-10-01"), into("2026-10-02")];
        out("2026-11-01", -700);
        into("2026-11-01", 700);
        await api("PUT", "/api/transactions/category", { ids: [a], categoryId: cat });
        db().prepare("INSERT INTO transaction_unread (user_id, transaction_id) VALUES (1, ?)").run(b);
        const { planHash } = await preview();
        expect((await apply({ planHash })).body).toEqual({ linked: 2 });
        const items = await all();
        expect(items.every((x) => x.counterAuto && x.counterRole === "linked")).toBe(true);
        expect(items.find((x) => x.id === a)).toMatchObject({ categoryId: cat, categorySource: "manual", unread: false });
        expect(items.find((x) => x.id === b)).toMatchObject({ categoryId: null, unread: true });
        expect(await keys()).toEqual([]);
        const log = (await api<{ action: string; details: string }[]>("GET", "/api/activity")).body;
        expect(log.find((e) => e.action === "counter_links")).toMatchObject({ details: "2 Paare" });
        expect((await apply({ planHash: (await preview()).planHash })).body).toEqual({ linked: 0 });
    });

    it("follows the choice: without a sure pair, with one of several", async () => {
        const [a, b] = [out("2026-11-01", -700), into("2026-11-01", 700)];
        const [c1, c2, d] = [out("2026-10-01"), out("2026-10-03"), into("2026-10-02")];
        const { planHash } = await preview();
        expect((await apply({ planHash, deviations: [{ key: `${a}-${b}`, selected: false }, { key: `${c2}-${d}`, selected: true }] })).body).toEqual({ linked: 1 });
        const items = await all();
        expect(items.filter((x) => x.counterTransactionId !== null).map((x) => x.id).sort()).toEqual([c2, d].sort());
        expect(items.find((x) => x.id === c1)!.counterTransactionId).toBeNull();
    });

    it("refuses a booking in two chosen pairs, an unknown pair and an outdated check, and then saves nothing", async () => {
        const [c1, c2, d] = [out("2026-10-01"), out("2026-10-03"), into("2026-10-02")];
        out("2026-11-01", -700);
        into("2026-11-01", 700);
        const { planHash } = await preview();
        expect((await apply({ planHash, deviations: [{ key: `${c1}-${d}`, selected: true }, { key: `${c2}-${d}`, selected: true }] })).status).toBe(400);
        expect((await apply({ planHash, deviations: [{ key: "1-999", selected: true }] })).status).toBe(400);
        expect((await apply({ planHash, scope: `account:${giro}` })).status).toBe(409);
        await api("DELETE", `/api/transactions/${d}`);
        const stale = await apply({ planHash });
        expect([stale.status, stale.body.error]).toEqual([409, "link_plan_stale"]);
        expect((await all()).every((x) => x.counterTransactionId === null)).toBe(true);
    });

    it("offers a pair that was taken apart again, as any other", async () => {
        const [a, b] = [out("2026-10-01"), into("2026-10-02")];
        await apply({ planHash: (await preview()).planHash });
        await api("DELETE", `/api/transactions/${a}/counter?mode=keep`);
        expect((await preview()).pairs.map((p) => [p.key, p.sure])).toEqual([[`${a}-${b}`, true]]);
    });
});

describe("summary", () => {
    it("counts the pairs of each kind once", async () => {
        expect(await summary()).toEqual({ auto: 0, manual: 0, created: 0 });
        out("2026-10-01");
        into("2026-10-02");
        await apply({ planHash: (await preview()).planHash });
        const [x, y, z] = [book(giro, "2026-01-01", -10), book(savings, "2026-01-01", 10), book(giro, "2026-01-02", -20)];
        await api("POST", `/api/transactions/${x}/counter/link`, { transactionId: y });
        const cash = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld" })).body.id;
        expect((await api<Transaction>("POST", `/api/transactions/${z}/counter`, { accountId: cash })).status).toBe(200);
        expect(await summary()).toEqual({ auto: 1, manual: 1, created: 1 });
    });
});
