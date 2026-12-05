// What the bank or the file sent for a booking, kept in raw as it came (plans/rohdaten-umsaetze.md).

import { ConnectorTransaction, type TxTechnical } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { csvRaw, RAW_LIMIT, rawText, transferMark } from "./services/rawdata.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;

const tx = (over: Record<string, unknown> = {}) => ({
    bookingDate: "2026-02-01",
    valueDate: "2026-02-01",
    amount: -500,
    currency: "EUR",
    status: "booked",
    counterpartyName: "Kiosk",
    counterpartyIban: null,
    counterpartyBic: null,
    remittance: "",
    endToEndId: null,
    mandateId: null,
    creditorId: null,
    bookingText: "Kartenzahlung",
    bankReference: null,
    ...over,
});
const fetched = (txs: ReturnType<typeof tx>[]) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), null, null);
const raws = () => (db().prepare("SELECT raw FROM transactions WHERE account_id = ? ORDER BY id").all(account) as { raw: string | null }[]).map((r) => (r.raw === null ? null : JSON.parse(r.raw)));
const importCsv = async (content: string) => (await api<{ imported: number; skipped: number }>("POST", `/api/accounts/${account}/import`, { fileName: "a.csv", content })).body;
const CSV = "Datum;Betrag;Name;Notiz\n01.02.2026;-5,00;Kiosk;Zeitung\n";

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

describe("raw data of a fetched booking", () => {
    it("keeps what the connector sent as it came; an older connector leaves raw empty", () => {
        fetched([tx({ raw: { format: "mt940", data: ":61:2602010201D5,00NMSCNONREF\n:86:005?00Kartenzahlung" } }), tx({ amount: -700 })]);
        expect(raws()).toEqual([{ format: "mt940", data: ":61:2602010201D5,00NMSCNONREF\n:86:005?00Kartenzahlung" }, null]);
    });

    it("fills raw of a stored booking that has none and keeps what raw holds", () => {
        fetched([tx(), tx({ amount: -700, raw: { format: "camt", data: { Amt: "7.00" } } })]);
        fetched([tx({ raw: { format: "camt", data: { Amt: "5.00" } } }), tx({ amount: -700, raw: { format: "camt", data: { Amt: "anders" } } })]);
        expect(raws()).toEqual([
            { format: "camt", data: { Amt: "5.00" } },
            { format: "camt", data: { Amt: "7.00" } },
        ]);
    });

    it("keeps only the format of data that is too large", () => {
        fetched([tx({ raw: { format: "enablebanking", data: { note: "x".repeat(RAW_LIMIT) } } })]);
        expect(raws()).toEqual([{ format: "enablebanking", omitted: "too_large" }]);
    });

    it("shows raw in the booking details as it is stored", async () => {
        fetched([tx({ raw: { format: "kku", data: ["4111", "2026-02-01"] } })]);
        const id = (db().prepare("SELECT id FROM transactions").get() as { id: number }).id;
        const details = await api<TxTechnical>("GET", `/api/transactions/${id}/technical`);
        expect(details.body.raw).toEqual({ format: "kku", data: ["4111", "2026-02-01"] });
        expect(details.body.columns).toMatchObject({ declined: "", transfer: "" });
    });
});

describe("raw data of an imported booking", () => {
    it("keeps the row of the file: its number and the cells under their header", async () => {
        expect(await importCsv(CSV)).toMatchObject({ imported: 1 });
        expect(raws()).toEqual([
            {
                format: "csv",
                data: {
                    line: 1,
                    cells: [
                        ["Datum", "01.02.2026"],
                        ["Betrag", "-5,00"],
                        ["Name", "Kiosk"],
                        ["Notiz", "Zeitung"],
                    ],
                },
            },
        ]);
    });

    it("leaves raw of a stored booking alone when the file holds it again", async () => {
        fetched([tx()]);
        expect(await importCsv(CSV)).toMatchObject({ imported: 0, skipped: 1 });
        expect(raws()).toEqual([null]);
    });

    it("gives way to the bank's data when the bank delivers the booking, keeps the row without it", async () => {
        await importCsv(`${CSV}02.02.2026;-7,00;Bäcker;Brötchen\n`);
        fetched([tx({ raw: { format: "mt940", data: ":61:…" } }), tx({ bookingDate: "2026-02-02", valueDate: "2026-02-02", amount: -700, counterpartyName: "Bäcker" })]);
        const [first, second] = raws();
        expect(first).toEqual({ format: "mt940", data: ":61:…" });
        expect(second).toMatchObject({ format: "csv", data: { line: 2 } });
        expect(db().prepare("SELECT source FROM transactions ORDER BY id").all()).toEqual([{ source: "bank" }, { source: "bank" }]);
    });
});

describe("helpers", () => {
    it("names cells beyond the header and keeps headers that repeat", () => {
        expect(csvRaw(3, ["Text", "Text"], ["a", "b", "c"])).toEqual({
            format: "csv",
            data: {
                line: 3,
                cells: [
                    ["Text", "a"],
                    ["Text", "b"],
                    ["Spalte 3", "c"],
                ],
            },
        });
        expect(rawText(null)).toBeNull();
    });

    it("takes no mark of older connectors as a move between own pockets", () => {
        expect(transferMark({ transfer: "refund" })).toBe("");
        expect(transferMark({ transfer: "payout" })).toBe("payout");
        expect(transferMark({ transfer: null })).toBe("");
    });
});
