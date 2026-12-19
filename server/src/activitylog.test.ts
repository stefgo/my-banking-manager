// What goes into the activity log (plans/vertikale-analyse.md, V5): every deletion, and bookings the
// user enters or changes by hand. Target and details hold names and days; what changed, with the
// texts and values, is in the records of an entry (activityrefs.test.ts).

import { ACTIVITY_LABELS, BUILTIN_IMPORT_FORMATS, formatIsoDay, formatSignedCents, type Account, type ImportFormat, type Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { upsertPayee } from "./services/payees.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
});

afterEach(async () => {
    await t.close();
});

/** The entries of the log since `after`, oldest first. */
const logSince = (after: number) =>
    t.vault.database.prepare("SELECT action, target, details FROM activity_log WHERE id > ? ORDER BY id").all(after) as { action: string; target: string | null; details: string | null }[];
const lastId = () => (t.vault.database.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM activity_log").get() as { id: number }).id;

/** Day and amount as the log names a booking. */
const day = (amount: number) => `${formatIsoDay("2026-10-02")}, ${formatSignedCents(amount)}`;

/** Runs `step` and returns what it logged. */
async function logged(step: () => Promise<{ status: number }>) {
    const before = lastId();
    const res = await step();
    expect(res.status).toBe(200);
    return logSince(before);
}

describe("the activity log", () => {
    it("names each deletion", async () => {
        const group = (await api<{ id: number }>("POST", "/api/account-groups", { name: "Verträge" })).body;
        expect(await logged(() => api("DELETE", `/api/account-groups/${group.id}`))).toEqual([{ action: "group_deleted", target: "Verträge", details: null }]);

        const energy = (await api<{ id: number }>("POST", "/api/categories", { name: "Energie", parentId: null, icon: "zap", color: "amber" })).body.id;
        const rule = (await api<{ id: number }>("POST", "/api/rules", { name: "Strom", query: "Stadtwerke", categoryId: energy })).body;
        expect(await logged(() => api("DELETE", `/api/rules/${rule.id}`))).toEqual([{ action: "rule_deleted", target: "Strom", details: null }]);

        const format = (await api<ImportFormat>("POST", "/api/import-formats", { name: "Mein Format", definition: BUILTIN_IMPORT_FORMATS[0]!.definition })).body;
        expect(await logged(() => api("DELETE", `/api/import-formats/${format.id}`))).toEqual([{ action: "import_format_deleted", target: "Mein Format", details: null }]);

        upsertPayee(t.vault.database, "Hausverwaltung", "DE02120300000000202051", null);
        const payee = (await api<{ payees: { id: number }[] }>("GET", "/api/transfers/payees")).body.payees[0]!;
        expect(await logged(() => api("DELETE", `/api/transfers/payees/${payee.id}`))).toEqual([{ action: "payee_deleted", target: "Hausverwaltung", details: null }]);
    });

    it("names a booking entered or changed by hand, a text of the user's own and a category given by hand", async () => {
        const cash = (await api<Account>("POST", "/api/accounts", { name: "Bargeld" })).body;
        const food = (await api<{ id: number }>("POST", "/api/categories", { name: "Essen", parentId: null, icon: "coffee", color: "orange" })).body.id;
        let id = 0;
        expect(
            await logged(async () => {
                const r = await api<Transaction>("POST", `/api/accounts/${cash.id}/transactions`, { bookingDate: "2026-10-02", amount: -1250, counterpartyName: "Bäckerei", remittance: "Brot", status: "booked" });
                id = r.body.id;
                return r;
            }),
        ).toEqual([{ action: "transaction_created", target: "Bargeld", details: day(-1250) }]);
        expect(await logged(() => api("PATCH", `/api/transactions/${id}`, { amount: -1500 }))).toEqual([{ action: "transaction_changed", target: "Bargeld", details: day(-1500) }]);
        expect(await logged(() => api("PUT", `/api/transactions/${id}/edits/remittance`, { value: "Brötchen" }))).toEqual([
            { action: "transaction_text_set", target: "Bargeld", details: `${day(-1500)}, Verwendungszweck` },
        ]);
        expect(await logged(() => api("DELETE", `/api/transactions/${id}/edits/remittance`))).toEqual([
            { action: "transaction_text_cleared", target: "Bargeld", details: `${day(-1500)}, Verwendungszweck` },
        ]);
        expect(await logged(() => api("PUT", "/api/transactions/category", { ids: [id], categoryId: food }))).toEqual([{ action: "category_assigned", target: "Essen", details: "1 Umsatz" }]);
        expect(await logged(() => api("PUT", "/api/transactions/category", { ids: [id], categoryId: null }))).toEqual([{ action: "category_assigned", target: "Ohne Kategorie", details: "1 Umsatz" }]);
    });

    it("has a name for every action it holds", async () => {
        await api("POST", "/api/accounts", { name: "Bargeld" });
        const actions = (t.vault.database.prepare("SELECT DISTINCT action FROM activity_log").all() as { action: string }[]).map((r) => r.action);
        expect(actions.filter((a) => !(a in ACTIVITY_LABELS))).toEqual([]);
    });
});
