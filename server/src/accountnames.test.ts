import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseTxQuery, type Account, type Rule, type TransactionList, type User } from "@mbm/shared";
import { matchingIds } from "./services/transactions.js";
import { insertTestBooking } from "./testing/bookings.js";
import { countedRules } from "./testing/rules.js";
import { apiFor, confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

// The two names of an account: the one it started with, which nobody changes, and the one each user
// gives it for themselves.

type Api = ReturnType<typeof apiFor>;

let t: TestApp;
let anna: Api;
let ben: Api;
let giro = 0;
let cash = 0;

const db = () => t.vault.database;
const add = async (api: Api, name: string) => (await api<Account>("POST", "/api/accounts", { name })).body;
const seen = async (api: Api, id: number) => (await api<Account[]>("GET", "/api/accounts")).body.find((a) => a.id === id)!;
const view = (api: Api, id: number, body: object) => api<Account>("PATCH", `/api/accounts/${id}/view`, body);
const found = async (api: Api, q: string) => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all&q=${encodeURIComponent(q)}`)).body.items.map((x) => x.accountId);
const rows = () => db().prepare("SELECT user_id, account_id, name, icon, color FROM account_views ORDER BY user_id, account_id").all();

beforeEach(async () => {
    t = await createTestApp();
    let secret: string;
    ({ api: anna, secret } = await setUpSignedIn(t));
    giro = (await add(anna, "Girokonto")).id;
    cash = (await add(anna, "Bargeld")).id;
    for (const id of [giro, cash]) insertTestBooking(db(), { account_id: id, booking_date: "2026-11-02", amount: -1000, counterparty_name: "Beispiel GmbH", source: "bank" });
    const accounts = [{ accountId: giro, level: "read" }, { accountId: cash, level: "manage" }];
    expect((await anna<User>("POST", "/api/users", { name: "Ben", password: "bens-langes-passwort", accounts, code: confirmCode(t, secret) })).status).toBe(200);
    ben = (await signInCreatedUser(t, "Ben", "bens-langes-passwort")).api;
});

afterEach(async () => {
    await t.close();
});

describe("the own view of an account", () => {
    it("needs only the level read and is seen by nobody else", async () => {
        const before = await seen(anna, giro);
        const answer = await view(ben, giro, { name: "Haushalt", icon: "house", color: "red" });
        expect(answer).toMatchObject({ status: 200, body: { name: "Haushalt", accountName: "Girokonto", icon: "house", color: "red" } });
        expect(await seen(ben, giro)).toMatchObject({ name: "Haushalt", accountName: "Girokonto", icon: "house", color: "red" });
        expect(await seen(anna, giro)).toEqual(before);
        await view(anna, giro, { name: "Gemeinsam" });
        expect((await seen(ben, giro)).name).toBe("Haushalt");
    });

    it("stores only what differs from the account", async () => {
        const { icon } = await seen(ben, giro);
        await view(ben, giro, { name: "Girokonto", icon });
        expect(rows()).toEqual([]);
        await view(ben, giro, { name: "Haushalt", color: "red" });
        await view(ben, giro, { color: null });
        expect(rows()).toMatchObject([{ account_id: giro, name: "Haushalt", icon: null, color: null }]);
        await view(ben, giro, { name: null });
        expect(rows()).toEqual([]);
        expect((await view(ben, giro, { name: " " })).status).toBe(400);
    });

    it("finds an account in the list by both names, each user by their own only", async () => {
        await view(ben, giro, { name: "Haushalt" });
        expect(await found(ben, "konto:haushalt")).toEqual([giro]);
        expect(await found(ben, "konto:girokonto")).toEqual([giro]);
        expect(await found(anna, "konto:haushalt")).toEqual([]);
    });

    it("plays no part in rules, nor does the name it started with: they find an account by its ident", async () => {
        await view(anna, giro, { name: "Haushalt" });
        const { ident } = await seen(anna, giro);
        const category = (await anna<{ id: number }>("POST", "/api/categories", { name: "Test" })).body.id;
        const rule = async (query: string) => (await anna<Rule>("POST", "/api/rules", { name: query, query, categoryId: category })).body.id;
        const ids = [await rule("konto:haushalt"), await rule("konto:girokonto"), await rule(`konto:${ident.slice(0, 9)}`), await rule(`konto:${ident}`)];
        const hits = async () => {
            const byId = new Map((await countedRules(anna)).map((r) => [r.id, r.hits]));
            return ids.map((id) => byId.get(id));
        };
        expect(await hits()).toEqual([0, 0, 0, 1]);
        // The list knows the names and the ident, the ident too only as a whole
        for (const q of ["konto:haushalt", "konto:girokonto", `konto:${ident}`]) expect(await found(anna, q), q).toEqual([giro]);
        expect(await found(anna, `konto:${ident.slice(1)}`)).toEqual([]);
    });

    it("goes with the user and with the account", async () => {
        await view(ben, giro, { name: "Haushalt" });
        await view(anna, cash, { name: "Kasse" });
        db().prepare("DELETE FROM users WHERE name = 'Ben'").run();
        expect(rows()).toMatchObject([{ account_id: cash }]);
        db().prepare("DELETE FROM accounts WHERE id = ?").run(cash);
        expect(rows()).toEqual([]);
    });
});

describe("the name an account started with", () => {
    it("is changed by nobody", async () => {
        expect((await anna("PUT", `/api/accounts/${cash}/name`, { name: "Kasse" })).status).toBe(404);
        // The route of the other values takes no name
        for (const api of [anna, ben]) await api("PATCH", `/api/accounts/${cash}`, { name: "Kasse" });
        expect((await seen(anna, cash)).accountName).toBe("Bargeld");
    });

    it("may be that of another account: nothing tells a user of one they do not see", async () => {
        const hidden = await add(anna, "Gehaltskonto");
        const second = await add(ben, "Gehaltskonto");
        expect(second).toMatchObject({ name: "Gehaltskonto", accountName: "Gehaltskonto" });
        expect(second.ident).not.toBe(hidden.ident);
        expect((await seen(anna, second.id)).name).toBe("Gehaltskonto");
        expect(await seen(ben, hidden.id)).toBeUndefined();
        expect(rows()).toEqual([]);
    });

    it("stands beside the bank's number in konto:, also without an IBAN, in rules and in the list", async () => {
        const connection = Number(db().prepare("INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES ('Bank', 'psd2', 'Bank', 'landmark', 'blue', '2026-11-01')").run().lastInsertRowid);
        db().prepare("UPDATE accounts SET connection_id = ?, external_id = 'QX7R 2M4K', bank_number = 'QX7R 2M4K', opening_balance = NULL WHERE id = ?").run(connection, giro);
        expect(await seen(ben, giro)).toMatchObject({ iban: null, bankId: "QX7R 2M4K" });
        expect((await seen(ben, cash)).bankId).toBeNull();
        expect(await found(ben, "konto:qx7r2m4k")).toEqual([giro]);
        const category = (await anna<{ id: number }>("POST", "/api/categories", { name: "Test" })).body.id;
        const { id } = (await anna<Rule>("POST", "/api/rules", { query: "konto:QX7R2M4K", categoryId: category })).body;
        expect((await countedRules(anna)).find((r) => r.id === id)!.hits).toBe(1);
    });

    it("is not what a stored search finds an account by, and the preview of one says so", async () => {
        await view(anna, giro, { name: "Haushalt" });
        const count = async (q: string, stored: boolean) =>
            (await anna<TransactionList>("GET", `/api/transactions?scope=account:${giro}&range=all&dir=out&limit=1${stored ? "&stored=true" : ""}&q=${encodeURIComponent(q)}`)).body.count;
        const { ident } = await seen(anna, giro);
        for (const [q, listed, stored] of [["konto:haushalt gegenseite:beispiel", 1, 0], ["-konto:girokonto", 0, 1], [`konto:${ident}`, 1, 1]] as const) {
            expect([await count(q, false), await count(q, true)], q).toEqual([listed, stored]);
            const parsed = parseTxQuery(q);
            expect(parsed.ok && matchingIds(db(), giro, parsed.query!).size, q).toBe(stored);
        }
        // Whoever may not see the account sees nothing of it that way either
        const hidden = (await add(anna, "Depot")).id;
        insertTestBooking(db(), { account_id: hidden, booking_date: "2026-11-02", amount: -1000, source: "bank" });
        expect((await ben<TransactionList>("GET", "/api/transactions?scope=all&range=all&stored=true&q=-konto:x")).body.items.map((x) => x.accountId).sort()).toEqual([giro, cash]);
    });
});

it("only accountviews.ts touches the views and trees, and nothing renames an account", () => {
    const root = import.meta.dirname;
    const files = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (["migrations", "testing"].includes(e.name) ? [] : files(path.join(dir, e.name))) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));
    const touches = /\b(FROM|JOIN|INTO|UPDATE) account_(views|groups)\b|UPDATE accounts SET [^"`]*\bname = /;
    expect(files(root).filter((f) => !["accountviews.ts", "seed.ts", "dbCompare.ts"].includes(path.basename(f)) && touches.test(readFileSync(f, "utf8"))).map((f) => path.relative(root, f))).toEqual([]);
});
