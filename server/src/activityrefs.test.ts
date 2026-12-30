// The records an entry of the activity log names, with each changed field before and after, and how
// long the log keeps its entries.

import type { Account, ActivityEntry, ActivityRef, RulePreview, Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const PASSWORD = "sehr-geheimes-passwort";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let cash: Account;

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t, "Anna", PASSWORD));
    cash = (await api<Account>("POST", "/api/accounts", { name: "Bargeld" })).body;
});

afterEach(async () => {
    await t.close();
});

const log = async (query = "") => (await api<ActivityEntry[]>("GET", `/api/activity${query}`)).body;
/** The newest entry with this action. */
const entry = async (action: string) => (await log()).find((e) => e.action === action)!;
const book = async (amount = -1250, account = cash.id) =>
    (await api<Transaction>("POST", `/api/accounts/${account}/transactions`, { bookingDate: "2026-10-02", amount, counterpartyName: "Bäckerei", remittance: "Brot", status: "booked" })).body;
const category = async (name: string) => (await api<{ id: number }>("POST", "/api/categories", { name, parentId: null, icon: "coffee", color: "orange" })).body.id;
const changesOf = (r: ActivityRef) => Object.fromEntries(r.changes.map((c) => [c.field, [c.before, c.after]]));

describe("records of an entry", () => {
    it("names a new booking with all its values and a change with the field before and after", async () => {
        const tx = await book();
        const created = await entry("transaction_created");
        expect(created.refCount).toBe(1);
        expect(created.refs[0]).toMatchObject({ kind: "transaction", id: tx.id, accountId: cash.id, state: "live", snapshot: { account: { ident: cash.ident, name: "Bargeld" }, bookingDate: "2026-10-02", amount: -1250, counterparty: "Bäckerei" } });
        expect(changesOf(created.refs[0]!)).toMatchObject({ amount: [null, -1250], bookingDate: [null, "2026-10-02"], counterparty: [null, "Bäckerei"], remittance: [null, "Brot"], status: [null, "booked"] });

        await api("PATCH", `/api/transactions/${tx.id}`, { amount: -1500, remittance: "Brötchen" });
        const changed = await entry("transaction_changed");
        expect(changed.refs[0]!.snapshot.amount).toBe(-1500);
        expect(changed.refs[0]!.changes).toEqual([
            { field: "amount", before: -1250, after: -1500 },
            { field: "remittance", before: "Brot", after: "Brötchen" },
        ]);
    });

    it("keeps the texts of the user's own and the category with their names", async () => {
        const tx = await book();
        await api("PUT", `/api/transactions/${tx.id}/edits/counterparty`, { value: "Bäckerei Müller" });
        expect((await entry("transaction_text_set")).refs[0]!.changes).toEqual([{ field: "counterpartyEdit", before: null, after: "Bäckerei Müller" }]);
        await api("PUT", `/api/transactions/${tx.id}/edits/counterparty`, { value: null });
        expect((await entry("transaction_text_cleared")).refs[0]!.changes).toEqual([{ field: "counterpartyEdit", before: "Bäckerei Müller", after: false }]);

        const food = await category("Essen");
        await api("PUT", "/api/transactions/category", { ids: [tx.id], categoryId: food });
        expect((await entry("category_assigned")).refs[0]!.changes).toEqual([{ field: "category", before: null, after: "Essen" }]);
        // The name at the time stays when the category is renamed
        await api("PATCH", `/api/categories/${food}`, { name: "Lebensmittel" });
        expect((await entry("category_assigned")).refs[0]!.changes[0]!.after).toBe("Essen");
    });

    it("names only the bookings a collective step changed, the first one always", async () => {
        const food = await category("Essen");
        const [a, b, c] = [await book(-100), await book(-200), await book(-300)];
        await api("PUT", "/api/transactions/category", { ids: [b.id], categoryId: food });
        await api("PUT", "/api/transactions/category", { ids: [a.id, b.id, c.id], categoryId: food });
        const e = await entry("category_assigned");
        expect(e.refs.map((r) => r.id)).toEqual([a.id, c.id]);
    });

    it("names the counter booking made along, and the counter booking that follows a change", async () => {
        const giro = (await api<Account>("POST", "/api/accounts", { name: "Giro" })).body;
        const tx = await book(-5000, giro.id);
        const counter = (await api<Transaction>("POST", `/api/transactions/${tx.id}/counter`, { accountId: cash.id })).body;
        const made = await entry("counter_booking");
        expect(made.refs.map((r) => r.id)).toEqual([counter.id, tx.id]);
        expect(changesOf(made.refs[0]!)).toMatchObject({ amount: [null, 5000], counter: [null, { ident: giro.ident, name: "Giro" }] });
        expect(made.refs[1]!.changes).toEqual([{ field: "counter", before: null, after: { ident: cash.ident, name: "Bargeld" } }]);

        await api("PATCH", `/api/transactions/${tx.id}`, { amount: -6000 });
        const changed = await entry("transaction_changed");
        expect(changed.refs.map((r) => [r.id, changesOf(r).amount])).toEqual([
            [tx.id, [-5000, -6000]],
            [counter.id, [5000, 6000]],
        ]);
    });

    it("keeps a booking deleted for good readable, without a link", async () => {
        const tx = await book();
        await api("DELETE", `/api/transactions/${tx.id}`);
        const deleted = await entry("transaction_deleted");
        expect(deleted.refs[0]).toMatchObject({ id: tx.id, accountId: null, state: "gone", snapshot: { amount: -1250, counterparty: "Bäckerei" }, changes: [{ field: "purged", before: false, after: true }] });
        // Its earlier entries say so too
        expect((await entry("transaction_created")).refs[0]!.state).toBe("gone");
    });

    it("lists the entries of one booking, and all records of an entry", async () => {
        const [a, b] = [await book(-100), await book(-200)];
        await api("PATCH", `/api/transactions/${a.id}`, { amount: -150 });
        const ofA = await log(`?kind=transaction&ref=${a.id}`);
        expect(ofA.map((e) => e.action)).toEqual(["transaction_changed", "transaction_created"]);
        expect(ofA.every((e) => e.refs[0]!.id === a.id)).toBe(true);
        expect((await log(`?kind=transaction&ref=${b.id}`)).map((e) => e.action)).toEqual(["transaction_created"]);
        expect((await api("GET", `/api/activity?kind=transaction`)).status).toBe(400);

        const food = await category("Essen");
        const many = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => book(-n)));
        await api("PUT", "/api/transactions/category", { ids: many.map((x) => x.id), categoryId: food });
        const e = await entry("category_assigned");
        expect({ count: e.refCount, inline: e.refs.length }).toEqual({ count: 6, inline: 5 });
        const all = (await api<ActivityRef[]>("GET", `/api/activity/${e.id}/refs`)).body;
        expect(all.map((r) => r.id)).toEqual(many.map((x) => x.id));
    });

    it("names each booking a rule run changed", async () => {
        const food = await category("Essen");
        const [a, b] = [await book(-100), await book(-200)];
        await api("PATCH", `/api/transactions/${b.id}`, { remittance: "Kaffee" });
        await api("POST", "/api/rules", { name: "Brot", query: "zweck:brot", categoryId: food });
        const plan = (await api<RulePreview>("GET", "/api/rules/preview?mode=empty")).body;
        // Bookings by hand are offered, not chosen
        const deviations = plan.items.map((i) => ({ key: i.key, field: "category", selected: true }));
        expect((await api("POST", "/api/rules/apply", { mode: "empty", planHash: plan.planHash, deviations })).status).toBe(200);
        const e = await entry("rules_applied");
        expect(e.refs.map((r) => [r.id, r.changes])).toEqual([[a.id, [{ field: "category", before: null, after: "Essen" }]]]);
    });

    it("links an import", async () => {
        const giro = (await api<Account>("POST", "/api/accounts", { name: "Giro" })).body;
        const res = await api<{ importId: number }>("POST", `/api/accounts/${giro.id}/import`, { fileName: "okt.csv", content: "Datum;Betrag;Name\n02.10.2026;-12,50;Bäckerei\n" });
        expect(res.status).toBe(200);
        const e = await entry("import");
        expect(e.refs).toEqual([{ kind: "import", id: res.body.importId, accountId: giro.id, state: "live", snapshot: { name: "okt.csv", account: { ident: giro.ident, name: "Giro" } }, changes: [] }]);
    });
});

describe("retention of the log", () => {
    const age = (months: number) => {
        const d = new Date();
        d.setUTCMonth(d.getUTCMonth() - months);
        return d.toISOString();
    };
    const count = () => (t.vault.database.prepare("SELECT count(*) AS n FROM activity_log").get() as { n: number }).n;

    it("keeps everything until set, asks for the password and removes older entries with their records", async () => {
        const tx = await book();
        const db = t.vault.database;
        const old = (db.prepare("SELECT id FROM activity_log WHERE action = 'transaction_created'").get() as { id: number }).id;
        db.prepare("UPDATE activity_log SET created_at = ? WHERE id = ?").run(age(14), old);
        db.prepare("INSERT INTO activity_log (created_at, action) VALUES (?, 'lock')").run(age(4));
        expect((await api("GET", "/api/activity/settings")).body).toEqual({ retention: null });
        expect((await api("GET", "/api/activity/retention-preview?months=12")).body).toEqual({ removed: 1 });
        expect((await api("GET", "/api/activity/retention-preview?months=3")).body).toEqual({ removed: 2 });
        expect((await api("GET", "/api/activity/retention-preview")).body).toEqual({ removed: 0 });

        const before = count();
        const wrong = await api("PUT", "/api/activity/settings", { retention: 12, password: "falsch" });
        expect(wrong.status).toBe(401);
        expect((await api("GET", "/api/activity/settings")).body).toEqual({ retention: null });
        expect(count()).toBe(before + 1); // the failed attempt

        expect((await api("PUT", "/api/activity/settings", { retention: 12, password: PASSWORD })).body).toEqual({ retention: 12 });
        expect(db.prepare("SELECT count(*) AS n FROM activity_log WHERE id = ?").get(old)).toEqual({ n: 0 });
        expect(db.prepare("SELECT count(*) AS n FROM activity_refs WHERE activity_id = ?").get(old)).toEqual({ n: 0 });
        expect((await entry("activity_retention")).details).toBe("unbegrenzt → 1 Jahr, 1 Eintrag entfernt");
        // The booking stays, its later entries too
        expect((await log(`?kind=transaction&ref=${tx.id}`)).length).toBe(0);
        expect((await api("GET", `/api/transactions/${tx.id}`)).status).toBe(200);
    });

    it("refuses a retention it does not offer", async () => {
        expect((await api("PUT", "/api/activity/settings", { retention: 7, password: PASSWORD })).status).toBe(400);
    });
});
