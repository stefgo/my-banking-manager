// The bank's balance per account and day (plans/salden-historie.md): kept by each fetch, nothing shown.

import { ConnectorTransaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detachAccount } from "./services/bankaccess.js";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;

const balance = (booked: number, date: string | null = null) => ({ externalId: "x", booked, currency: "EUR", date, pending: null, available: null, creditLine: null });
const fetched = (booked: number | null, date: string | null = null) => applyFetch(db(), account, ConnectorTransaction.array().parse([]), booked === null ? null : balance(booked, date), null);
const history = () => db().prepare("SELECT day, amount FROM balance_history WHERE account_id = ? ORDER BY day").all(account);
/** The clock on a given local day. */
const onDay = (day: string, hour = 12) => vi.setSystemTime(new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`));

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onDay("2026-11-17");
    t = await createTestApp();
    await setUpSignedIn(t);
    const conn = Number(
        db()
            .prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES ('PayPal', 'enablebanking', 'PayPal', '', '', 'wallet', 'blue', ?, 'PayPal', 'DE')")
            .run(NOW).lastInsertRowid,
    );
    account = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'x', 'giro', 'PayPal', 'wallet', 'blue', 0, ?)").run(conn, NOW).lastInsertRowid);
});

afterEach(async () => {
    await t.close();
    vi.useRealTimers();
});

describe("the balance of each day", () => {
    it("keeps one entry per day, the last fetch of the day wins", () => {
        fetched(1000);
        onDay("2026-11-17", 18);
        fetched(1200);
        expect(history()).toEqual([{ day: "2026-11-17", amount: 1200 }]);
        onDay("2026-11-18");
        fetched(900);
        expect(history()).toEqual([
            { day: "2026-11-17", amount: 1200 },
            { day: "2026-11-18", amount: 900 },
        ]);
    });

    it("takes the bank's date of the balance before the day of the fetch", () => {
        fetched(500, "2026-11-15");
        fetched(700);
        expect(history()).toEqual([
            { day: "2026-11-15", amount: 500 },
            { day: "2026-11-17", amount: 700 },
        ]);
    });

    it("keeps nothing for a fetch without a balance", () => {
        fetched(null);
        expect(history()).toEqual([]);
    });

    it("stays when the account becomes an offline account, and goes with the account", () => {
        fetched(1000);
        detachAccount(db(), account, "keep");
        expect(history()).toEqual([{ day: "2026-11-17", amount: 1000 }]);
        db().prepare("DELETE FROM accounts WHERE id = ?").run(account);
        expect(history()).toEqual([]);
    });
});
