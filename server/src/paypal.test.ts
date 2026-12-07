// The PayPal module (services/paypal.ts): it touches PayPal accounts only and offers rule drafts.

import type { CategoryList, PaypalTemplates, Rule } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acceptCountersIfPaypal, isPaypalAccount, requirePaypalAccount } from "./services/paypal.js";
import { createConnection, createPsd2Connection } from "./services/bankaccess.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-01-01T00:00:00Z";
const db = () => t.vault.database;

function connection(connector: "fints" | "enablebanking", aspsp = ""): number {
    const fints = connector === "fints";
    return fints ? createConnection(db(), { blz: "37050299", fintsUrl: "https://bank.example/", bankName: "B", name: "B" }, null).id : createPsd2Connection(db(), { aspsp, country: "DE", name: "B" }).id;
}
const account = (conn: number | null, name: string): number =>
    Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, opening_balance, created_at) VALUES (?, ?, 'giro', ?, 'wallet', 'blue', 0, ?, ?)")
            .run(conn, conn === null ? null : name, name, conn === null ? 0 : null, NOW).lastInsertRowid,
    );
const counters = (id: number) => (db().prepare("SELECT accepts_counters AS c FROM accounts WHERE id = ?").get(id) as { c: number }).c;
const SEARCH = "konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1";
const templates = (id: number) => api<PaypalTemplates>("GET", `/api/accounts/${id}/paypal-templates`);

let paypal: number;
let n26: number;
let giro: number;
let cash: number;

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    paypal = account(connection("enablebanking", "PayPal"), "PayPal");
    n26 = account(connection("enablebanking", "N26"), "N26");
    giro = account(connection("fints"), "Giro");
    cash = account(null, "Bargeld");
});

afterEach(async () => {
    await t.close();
});

describe("the accounts it touches", () => {
    it("knows PayPal accounts and refuses all others", () => {
        expect([paypal, n26, giro, cash].map((id) => isPaypalAccount(db(), id))).toEqual([true, false, false, false]);
        expect(() => requirePaypalAccount(db(), paypal)).not.toThrow();
        for (const id of [n26, giro, cash]) expect(() => requirePaypalAccount(db(), id)).toThrow("Kein PayPal-Konto");
    });

    it("lets PayPal accounts take counter bookings, no others", () => {
        for (const id of [paypal, n26, giro, cash]) acceptCountersIfPaypal(db(), id);
        expect([paypal, n26, giro, cash].map(counters)).toEqual([1, 0, 0, 0]);
    });
});

describe("the rule drafts", () => {
    it("are only there for a PayPal account", async () => {
        for (const id of [n26, giro, cash]) {
            const r = await templates(id);
            expect(r.status).toBe(404);
            expect((r.body as unknown as { error: string }).error).toBe("not_paypal");
        }
        expect((await templates(9999)).status).toBe(404);
    });

    it("book in the PayPal account, with the gaps the user fills in", async () => {
        const umbuchung = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.name === "Umbuchung")!.id;
        const { templates: list, rules } = (await templates(paypal)).body;
        expect(list).toEqual([
            {
                key: "debits",
                name: "PayPal: Lastschriften",
                query: "gegenseite:paypal <-0 mandat:",
                categoryId: umbuchung,
                accountIds: null,
                extracts: [{ id: "a", input: { field: "remittance" }, type: "pattern", pattern: "Ihr Einkauf bei {haendler:wort}" }],
                link: null,
                create: { accountId: paypal, matchQuery: SEARCH },
                gap: "mandate",
            },
            {
                key: "card",
                name: "PayPal: Kreditkarte",
                query: "paypal",
                categoryId: umbuchung,
                accountIds: [],
                extracts: [{ id: "a", input: { field: "party" }, type: "pattern", pattern: "PAYPAL \\*{haendler:wort}" }],
                link: null,
                create: { accountId: paypal, matchQuery: SEARCH },
                gap: "accounts",
            },
            {
                key: "payouts",
                name: "PayPal: Auszahlungen",
                query: 'umsatzart:"Auszahlung auf Bankkonto"',
                categoryId: umbuchung,
                accountIds: [paypal],
                extracts: [],
                link: { query: "konto:anders gegenseite:paypal abstand>=0 abstand<=8" },
                create: null,
                gap: null,
            },
        ]);
        expect(rules).toEqual([]);
    });

    it("cannot be saved before the gaps are filled", async () => {
        db().prepare("UPDATE accounts SET accepts_counters = 1 WHERE id = ?").run(paypal);
        const [debits, card] = (await templates(paypal)).body.templates;
        expect((await api("POST", "/api/rules", { query: debits!.query, extracts: debits!.extracts, create: debits!.create })).status).toBe(400);
        expect((await api("POST", "/api/rules", { query: card!.query, accountIds: card!.accountIds, extracts: card!.extracts, create: card!.create })).status).toBe(400);
        const saved = await api<Rule>("POST", "/api/rules", { query: `${debits!.query}M1`, extracts: debits!.extracts, create: debits!.create });
        expect(saved.status).toBe(200);
        expect((await templates(paypal)).body.rules).toEqual([saved.body.id]);
    });

    it("preselect the first category left out of figures, depth first, or none", async () => {
        const cats = (await api<CategoryList>("GET", "/api/categories")).body.items;
        db().prepare("UPDATE categories SET excluded_from_stats = 0").run();
        expect((await templates(paypal)).body.templates.map((d) => d.categoryId)).toEqual([null, null, null]);
        // A subcategory of the first top-level category comes before a later top-level one
        const top = cats.filter((c) => c.parentId === null).sort((a, b) => a.position - b.position);
        const child = cats.find((c) => c.parentId === top[0]!.id)!;
        db().prepare("UPDATE categories SET excluded_from_stats = 1 WHERE id IN (?, ?)").run(child.id, top[1]!.id);
        expect((await templates(paypal)).body.templates[0]!.categoryId).toBe(child.id);
    });

    it("carry the account's name", async () => {
        db().prepare("UPDATE accounts SET name = 'PayPal 2' WHERE id = ?").run(paypal);
        expect((await templates(paypal)).body.templates.map((d) => d.name)).toEqual(["PayPal 2: Lastschriften", "PayPal 2: Kreditkarte", "PayPal 2: Auszahlungen"]);
    });
});

describe("a new rule in front of others", () => {
    const order = async () => (await api<Rule[]>("GET", "/api/rules")).body.map((r) => r.name);

    it("goes where it is told, or last", async () => {
        const cat = (await api<CategoryList>("GET", "/api/categories")).body.items[0]!.id;
        const ids: number[] = [];
        for (const name of ["a", "b", "c"]) ids.push((await api<Rule>("POST", "/api/rules", { name, query: name, categoryId: cat })).body.id);
        await api("POST", "/api/rules", { name: "vor b", query: "x", categoryId: cat, before: ids[1] });
        await api("POST", "/api/rules", { name: "zuerst", query: "y", categoryId: cat, before: ids[0] });
        await api("POST", "/api/rules", { name: "zuletzt", query: "z", categoryId: cat, before: null });
        expect(await order()).toEqual(["zuerst", "a", "vor b", "b", "c", "zuletzt"]);
        expect((await api("POST", "/api/rules", { name: "?", query: "q", categoryId: cat, before: 9999 })).status).toBe(400);
        expect(await order()).toHaveLength(6);
    });
});
