// Payments the bank reported as rejected or cancelled (plans/paypal-abgelehnte-zahlungen.md): kept
// as booked with the mark, nothing set. On a FinTS account here: the mark knows no bank (G1).

import { ConnectorTransaction, type Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;

const tx = (bookingDate: string, amount: number, name: string, over: Record<string, unknown> = {}) => ({
    bookingDate,
    valueDate: bookingDate,
    amount,
    currency: "EUR",
    status: "booked",
    counterpartyName: name,
    ultimateParty: "",
    counterpartyIban: null,
    counterpartyBic: null,
    remittance: "",
    endToEndId: null,
    mandateId: null,
    creditorId: null,
    bookingText: "Zahlung",
    bankReference: null,
    isReturn: false,
    returnReason: "",
    ...over,
});
const fetched = (txs: ReturnType<typeof tx>[]) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), null, null);
const list = async (q = "") => (await api<{ items: Transaction[] }>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
const rows = () => db().prepare("SELECT counterparty_name AS name, status, deleted_at FROM transactions WHERE account_id = ? ORDER BY id").all(account) as { name: string; status: string; deleted_at: string | null }[];

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    const conn = Number(
        db().prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at) VALUES ('Testbank', 'fints', 'Testbank', '12030000', 'https://bank.example/', 'landmark', 'blue', ?)").run(NOW).lastInsertRowid,
    );
    account = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'G', 'giro', 'Girokonto', 'wallet', 'blue', 0, ?)").run(conn, NOW).lastInsertRowid);
});

afterEach(async () => {
    await t.close();
});

describe("payment reported as rejected", () => {
    it("keeps it as booked with the mark, no category and no link, next to its refund; ist:abgelehnt finds it", async () => {
        fetched([tx("2026-10-28", -1650, "Buchladen", { declined: "rejected" }), tx("2026-10-28", 1650, "Buchladen", { bookingText: "Erstattung" }), tx("2026-10-29", -900, "Laden", { declined: "cancelled" })]);
        const items = await list();
        expect(items).toHaveLength(3);
        const byText = (name: string, amount: number) => items.find((i) => i.counterpartyName === name && i.amount === amount)!;
        expect(byText("Buchladen", -1650)).toMatchObject({ declined: "rejected", status: "booked", categoryId: null, counterTransactionId: null });
        expect(byText("Buchladen", 1650).declined).toBeNull();
        expect(byText("Laden", -900).declined).toBe("cancelled");
        expect((await list("ist:abgelehnt")).map((i) => i.amount).sort()).toEqual([-1650, -900]);
    });

    it("leaves the fingerprint of a stored booking alone, also beside a rejected one with the same values", async () => {
        fetched([tx("2026-10-28", -1650, "Buchladen")]);
        fetched([tx("2026-10-28", -1650, "Buchladen", { declined: "rejected" }), tx("2026-10-28", -1650, "Buchladen")]);
        fetched([tx("2026-10-28", -1650, "Buchladen"), tx("2026-10-28", -1650, "Buchladen", { declined: "rejected" })]);
        const items = await list();
        expect(items.map((i) => i.declined).sort()).toEqual([null, "rejected"]);
    });

    it("follows a pending payment that the bank rejects later", async () => {
        fetched([tx("2026-10-28", -1650, "Buchladen", { status: "pending" })]);
        const [pending] = await list();
        expect(pending).toMatchObject({ status: "pending", declined: null });
        await api("DELETE", `/api/transactions/${pending!.id}`);
        fetched([tx("2026-10-28", -1650, "Buchladen", { declined: "rejected" })]);
        expect(rows()).toEqual([{ name: "Buchladen", status: "booked", deleted_at: expect.any(String) }]);
    });

    it("never brings back a rejected payment the user deleted", async () => {
        fetched([tx("2026-10-28", -1650, "Buchladen", { declined: "rejected" })]);
        const [paid] = await list();
        expect((await api("DELETE", `/api/transactions/${paid!.id}`)).status).toBe(200);
        fetched([tx("2026-10-28", -1650, "Buchladen", { declined: "rejected" })]);
        expect(rows()).toEqual([{ name: "Buchladen", status: "booked", deleted_at: expect.any(String) }]);
        expect(await list()).toHaveLength(0);
    });

    it("ignores the hint voided of older connectors and keeps nothing else as a mark", async () => {
        fetched([tx("2026-10-28", 1650, "A", { voided: { date: "2026-10-24", status: "rejected" } }), tx("2026-10-29", -700, "B")]);
        expect(() => db().prepare("UPDATE transactions SET declined = 'weg' WHERE counterparty_name = 'B'").run()).toThrow(/CHECK/);
        const items = await list();
        expect(items.map((i) => i.declined)).toEqual([null, null]);
        expect(db().prepare("SELECT declined FROM transactions ORDER BY id").all()).toEqual([{ declined: "" }, { declined: "" }]);
    });
});
