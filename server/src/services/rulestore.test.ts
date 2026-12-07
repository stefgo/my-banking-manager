// Rules as documents (migration 0042): only rulestore.ts writes rules and rule_refs, and every way
// of deleting a category, account or group lets the rules go first (plans/datenbank-neuordnung.md, E12).

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { RuleDocument } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";
import { createGroup, deleteAccount, deleteGroup } from "./accounts.js";
import { createConnection, deleteConnection } from "./bankaccess.js";
import { createCategory, deleteCategory } from "./categories.js";
import { insertRule, readRules } from "./rulestore.js";

const NOW = "2026-11-01T00:00:00Z";
let t: TestApp;
const db = () => t.vault.database;

const account = (groupId: number | null = null, connectionId: number | null = null) =>
    Number(
        db()
            .prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, opening_balance, created_at, group_id) VALUES (?, ?, 'other', 'Konto', 'wallet', 'teal', 0, ?, ?, ?)")
            .run(connectionId, connectionId === null ? null : "ext", connectionId === null ? 0 : null, NOW, groupId).lastInsertRowid,
    );
const category = (name: string, parentId: number | null = null) => createCategory(db(), { parentId, name }).id;
const group = (name: string, parentId: number | null = null) => createGroup(db(), { parentId, name, icon: "folder", color: "blue" }).id;
const rule = (over: Partial<RuleDocument>) =>
    insertRule(db(), { name: "", query: "x", categoryId: null, accountIds: null, groupIds: [], extracts: [], edits: [], link: null, create: null, ...over }, 0);
const stored = (id: number) => {
    const r = readRules(db()).find((x) => x.id === id)!;
    return { active: r.active, categoryId: r.doc.categoryId, accountIds: r.doc.accountIds, groupIds: r.doc.groupIds, create: r.doc.create };
};
const refs = () => db().prepare("SELECT rule_id AS rule, role, category_id AS c, account_id AS a, group_id AS g FROM rule_refs ORDER BY rule_id, rowid").all();

beforeEach(async () => {
    t = await createTestApp();
    await setUpSignedIn(t);
});
afterEach(() => t.close());

describe("rules as documents", () => {
    it("keeps the references in step with the document and refuses to delete what a rule names behind its back", () => {
        const [cat, a, g] = [category("Essen"), account(), group("Bank")];
        const r = rule({ categoryId: cat, accountIds: [a], groupIds: [g], create: { accountId: a, matchQuery: null } });
        expect(refs()).toEqual([
            { rule: r, role: "category", c: cat, a: null, g: null },
            { rule: r, role: "scope", c: null, a, g: null },
            { rule: r, role: "scope", c: null, a: null, g },
            { rule: r, role: "create", c: null, a, g: null },
        ]);
        for (const sql of ["DELETE FROM categories WHERE id = ?", "DELETE FROM accounts WHERE id = ?", "DELETE FROM account_groups WHERE id = ?"]) {
            expect(() => db().prepare(sql).run(sql.includes("categories") ? cat : sql.includes("accounts") ? a : g)).toThrow(/FOREIGN KEY/);
        }
        db().prepare("DELETE FROM rules WHERE id = ?").run(r);
        expect(refs()).toEqual([]);
    });

    it("sets the target category or none when a category goes, and switches a rule without action off", () => {
        const [parent, target] = [category("Alt"), category("Neu")];
        const child = category("Kind", parent);
        const moves = rule({ categoryId: child });
        const keeps = rule({ categoryId: parent, edits: [{ op: "set", field: "counterparty", value: "X" }] });
        deleteCategory(db(), parent, target);
        expect(stored(moves)).toMatchObject({ active: true, categoryId: target });
        expect(stored(keeps)).toMatchObject({ active: true, categoryId: target });
        const off = rule({ categoryId: target });
        deleteCategory(db(), target);
        expect(stored(off)).toMatchObject({ active: false, categoryId: null });
        expect(stored(keeps)).toMatchObject({ active: true, categoryId: null });
    });

    it("takes an account out of the scope and the action, and switches a rule off that is left without either", () => {
        const [cat, a, b] = [category("Essen"), account(), account()];
        const scoped = rule({ categoryId: cat, accountIds: [a, b] });
        const onlyA = rule({ categoryId: cat, accountIds: [a] });
        const counter = rule({ create: { accountId: a, matchQuery: "betrag:gegen" } });
        const both = rule({ categoryId: cat, create: { accountId: a, matchQuery: null } });
        deleteAccount(db(), a);
        expect(stored(scoped)).toMatchObject({ active: true, accountIds: [b] });
        expect(stored(onlyA)).toMatchObject({ active: false, accountIds: [] });
        expect(stored(counter)).toMatchObject({ active: false, create: null });
        expect(stored(both)).toMatchObject({ active: true, create: null, categoryId: cat });
    });

    it("lets the accounts of a bank access go with it", () => {
        const connection = createConnection(db(), { blz: "37050299", fintsUrl: "https://fints.example/", bankName: "Bank", name: "Bank" }, null).id;
        const [cat, a] = [category("Essen"), account(null, connection)];
        const r = rule({ categoryId: cat, accountIds: [a] });
        deleteConnection(db(), connection, "delete");
        expect(stored(r)).toMatchObject({ active: false, accountIds: [] });
    });

    it("puts what a dissolved group holds in its place", () => {
        const cat = category("Essen");
        const outer = group("Außen");
        const inner = group("Innen", outer);
        const a = account(outer);
        const r = rule({ categoryId: cat, accountIds: [], groupIds: [outer] });
        deleteGroup(db(), outer);
        expect(stored(r)).toMatchObject({ active: true, accountIds: [a], groupIds: [inner] });
        const empty = group("Leer");
        const off = rule({ categoryId: cat, accountIds: [], groupIds: [empty] });
        deleteGroup(db(), empty);
        expect(stored(off)).toMatchObject({ active: false, accountIds: [], groupIds: [] });
    });

    it("is the only code that writes rules and their references", () => {
        const root = path.resolve(import.meta.dirname, "..");
        const files = (dir: string): string[] =>
            readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "migrations" ? [] : files(path.join(dir, e.name))) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));
        const writes = /(INSERT INTO|UPDATE|DELETE FROM) rule(s|_refs)\b/;
        const offenders = files(root).filter((f) => !f.endsWith("rulestore.ts") && writes.test(readFileSync(f, "utf8")));
        expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
    });
});
