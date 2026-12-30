// The ident of an account: ten random digits nobody changes. The activity log finds accounts by it, so
// a name, however it came about, opens no records of an account the user does not see.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Account, ActivityEntry, ActivityRef, Transaction, User } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiFor, confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";

const PASSWORD = "sehr-geheimes-passwort";

type Api = ReturnType<typeof apiFor>;

let t: TestApp;
let anna: Api;
let ben: Api;
let benId = 0;
let secret: string;
let giro: Account;
let cash: Account;

const add = async (api: Api, name: string) => (await api<Account>("POST", "/api/accounts", { name })).body;
/** Until v0.15.0 an account could get a new name for all; the log keeps the old ones. */
const rename = (a: Account, name: string) => t.vault.database.prepare("UPDATE accounts SET name = ? WHERE id = ?").run(name, a.id);
const log = async (api: Api, query = "") => (await api<ActivityEntry[]>("GET", `/api/activity${query}`)).body;
const book = async (api: Api, accountId: number) =>
    (await api<Transaction>("POST", `/api/accounts/${accountId}/transactions`, { bookingDate: "2026-10-02", amount: -1250, counterpartyName: "Beispiel GmbH", remittance: "", status: "booked" })).body;
const access = (accounts: { accountId: number; level: string }[]) => anna("PUT", `/api/users/${benId}/access`, { role: "member", accounts, code: confirmCode(t, secret) });

beforeEach(async () => {
    t = await createTestApp();
    ({ api: anna, secret } = await setUpSignedIn(t, "Anna", PASSWORD));
    giro = await add(anna, "Girokonto");
    cash = await add(anna, "Bargeld");
    const created = await anna<User>("POST", "/api/users", { name: "Ben", password: "bens-langes-passwort", accounts: [{ accountId: cash.id, level: "edit" }], code: confirmCode(t, secret) });
    benId = created.body.id;
    ben = (await signInCreatedUser(t, "Ben", "bens-langes-passwort")).api;
});

afterEach(async () => {
    await t.close();
});

describe("the ident of an account", () => {
    it("is ten digits, its own for each account, the same for every user and stays", async () => {
        for (const a of [giro, cash]) expect(a.ident).toMatch(/^[1-9]\d{9}$/);
        expect(giro.ident).not.toBe(cash.ident);
        await anna("PATCH", `/api/accounts/${cash.id}`, { ident: "1234567890" });
        expect((await ben<Account[]>("GET", "/api/accounts")).body.map((a) => a.ident)).toEqual([cash.ident]);
    });

    it("is written by no code: the database gives it", () => {
        const dir = import.meta.dirname;
        const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.includes("migrations"));
        const writes = files.filter((f) => /UPDATE accounts SET[^"`]*\bident\b|INSERT INTO accounts \([^)]*\bident\b/.test(readFileSync(path.join(dir, f), "utf8")));
        expect(writes).toEqual([]);
    });
});

describe("accounts in the activity log", () => {
    it("open no records to somebody whose account has the name of another", async () => {
        const food = (await anna<{ id: number }>("POST", "/api/categories", { name: "Essen" })).body.id;
        // One entry of Ben's names bookings in both accounts; then Ben loses one and its booking goes for good
        await access([{ accountId: cash.id, level: "edit" }, { accountId: giro.id, level: "edit" }]);
        const [hidden, own] = [await book(anna, giro.id), await book(anna, cash.id)];
        await ben("PUT", "/api/transactions/category", { ids: [hidden.id, own.id], categoryId: food });
        const entry = (await log(ben)).find((e) => e.action === "category_assigned")!;
        expect(entry.refs.map((r) => r.id)).toEqual([hidden.id, own.id]);
        await access([{ accountId: cash.id, level: "edit" }]);
        expect((await anna("DELETE", `/api/transactions/${hidden.id}`)).status).toBe(200);
        rename(giro, "Familie");
        // Ben takes the name it had
        expect((await add(ben, "Girokonto")).accountName).toBe("Girokonto");
        const after = (await log(ben)).find((e) => e.id === entry.id)!;
        expect({ count: after.refCount, ids: after.refs.map((r) => r.id) }).toEqual({ count: 1, ids: [own.id] });
        expect((await ben<ActivityRef[]>("GET", `/api/activity/${entry.id}/refs`)).body.map((r) => r.id)).toEqual([own.id]);
        expect((await log(anna)).find((e) => e.id === entry.id)!.refs.map((r) => r.snapshot.account)).toEqual([{ ident: giro.ident, name: "Familie" }, { ident: cash.ident, name: "Bargeld" }]);
    });

    it("keep a record that is gone for whoever sees its account, also after a new name", async () => {
        const tx = await book(ben, cash.id);
        await ben("DELETE", `/api/transactions/${tx.id}`);
        rename(cash, "Kasse");
        await ben("PATCH", `/api/accounts/${cash.id}/view`, { name: "Portemonnaie" });
        const deleted = (await log(ben)).find((e) => e.action === "transaction_deleted")!;
        expect(deleted).toMatchObject({ target: "Portemonnaie", targetIdent: cash.ident });
        expect(deleted.refs).toMatchObject([{ id: tx.id, state: "gone", snapshot: { account: { ident: cash.ident, name: "Portemonnaie" } } }]);
        expect((await log(anna)).find((e) => e.id === deleted.id)).toMatchObject({ target: "Kasse", targetIdent: cash.ident });
    });

    it("hide the account of a counter booking, with its ident", async () => {
        const tx = await book(anna, cash.id);
        await anna("POST", `/api/transactions/${tx.id}/counter`, { accountId: giro.id });
        const seen = await log(ben, `?kind=transaction&ref=${tx.id}`);
        expect(seen[0]!.refs[0]!.changes).toEqual([{ field: "counter", before: null, after: { ident: null, name: "Konto ohne Zugriff" } }]);
        expect(JSON.stringify([seen, await log(ben)])).not.toContain(giro.ident);
    });

    it("keep the name of a deleted account for administrators; of its own entries a member keeps the text", async () => {
        await book(ben, cash.id);
        expect((await anna("DELETE", `/api/accounts/${cash.id}`, { password: PASSWORD })).status).toBe(200);
        const own = (await log(ben)).find((e) => e.action === "transaction_created")!;
        expect(own).toMatchObject({ target: "Bargeld", targetIdent: null, refCount: 0, refs: [] });
        const all = await log(anna);
        expect(all.find((e) => e.action === "account_deleted")).toMatchObject({ target: "Bargeld", targetIdent: cash.ident });
        expect(all.find((e) => e.id === own.id)!.refs[0]).toMatchObject({ state: "gone", snapshot: { account: { ident: cash.ident, name: "Bargeld" } } });
    });

    it("show no ident of an account the member lost", async () => {
        await book(ben, cash.id);
        await access([]);
        expect(JSON.stringify(await log(ben))).not.toContain(cash.ident);
    });
});
