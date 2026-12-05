// E9 (plans/paypal-e9.md): the connector's hint at a rejected payment a credit may give back. Kept
// and shown, nothing set. On a FinTS account here: the hint knows no bank (G1).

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
    bookingText: "Erstattung",
    bankReference: null,
    isReturn: false,
    returnReason: "",
    ...over,
});
const fetched = (txs: ReturnType<typeof tx>[]) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), null, null);
const list = async (q = "") => (await api<{ items: Transaction[] }>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
const HINT = { date: "2026-10-24", status: "rejected" } as const;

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

describe("hint at a rejected payment", () => {
    it("keeps the hint, the bank's text and no category; the list shows it", async () => {
        fetched([tx("2026-10-28", 1650, "Buchladen Seitenwind", { voided: HINT }), tx("2026-10-29", 900, "Laden")]);
        const items = await list();
        const hinted = items.find((i) => i.counterpartyName === "Buchladen Seitenwind")!;
        expect(hinted).toMatchObject({ voided: HINT, bookingText: "Erstattung", categoryId: null, counterTransactionId: null });
        expect(items.find((i) => i.counterpartyName === "Laden")!.voided).toBeNull();
        expect((await list("ist:abgelehnt")).map((i) => i.counterpartyName)).toEqual(["Buchladen Seitenwind"]);
    });

    it("reaches a stored booking at a later fetch, and stays when a fetch no longer sees the payment", async () => {
        fetched([tx("2026-10-28", 1650, "Buchladen Seitenwind")]);
        expect((await list())[0]!.voided).toBeNull();
        fetched([tx("2026-10-28", 1650, "Buchladen Seitenwind", { voided: HINT })]);
        expect((await list())[0]!.voided).toEqual(HINT);
        fetched([tx("2026-10-28", 1650, "Buchladen Seitenwind")]);
        const items = await list();
        expect(items).toHaveLength(1);
        expect(items[0]!.voided).toEqual(HINT);
    });

    it("shows a hint without day and status as unknown, and ignores what is no hint", async () => {
        fetched([tx("2026-10-28", 1650, "A"), tx("2026-10-29", 700, "B"), tx("2026-10-30", 300, "C")]);
        const set = db().prepare("UPDATE transactions SET raw = json_set(raw, '$.voided', json(?)) WHERE counterparty_name = ?");
        set.run('{"date":null,"status":null}', "A");
        set.run('{"date":"gestern","status":"weg"}', "B");
        const byName = new Map((await list()).map((i) => [i.counterpartyName, i.voided]));
        expect(byName.get("A")).toEqual({ date: null, status: null });
        expect(byName.get("B")).toEqual({ date: null, status: null });
        expect(byName.get("C")).toBeNull();
    });
});
