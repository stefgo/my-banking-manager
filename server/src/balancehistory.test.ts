// The bank's balance per account and day (plans/salden-historie.md, migration 0044): kept by each
// fetch; the newest fetch is the account's balance.

import { ConnectorTransaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPsd2Connection, detachAccount } from "./services/bankaccess.js";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;

const balance = (booked: number, date: string | null = null) => ({ externalId: "x", booked, currency: "EUR", date, pending: null, available: null, creditLine: null });
const fetched = (booked: number | null, date: string | null = null) => applyFetch(db(), account, ConnectorTransaction.array().parse([]), booked === null ? null : balance(booked, date), null);
const history = () => db().prepare("SELECT day, amount FROM balance_points WHERE account_id = ? ORDER BY day").all(account);
const shown = () => db().prepare("SELECT balance, opening_balance AS opening, has_bank_balance AS bank FROM account_balances WHERE account_id = ?").get(account);
/** The clock on a given local day. */
const onDay = (day: string, hour = 12) => vi.setSystemTime(new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`));

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onDay("2026-11-17");
    t = await createTestApp();
    await setUpSignedIn(t);
    const conn = Number(
        createPsd2Connection(db(), { aspsp: "PayPal", country: "DE" }).id,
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

    it("shows the newest fetch as the balance, also when the bank dates it before an earlier one", () => {
        fetched(700);
        onDay("2026-11-17", 18);
        applyFetch(db(), account, [], { externalId: "x", booked: 650, currency: "EUR", date: "2026-11-16", pending: -20, available: 900, creditLine: 300 }, null);
        expect(shown()).toEqual({ balance: 650, opening: 650, bank: 1 });
        expect(db().prepare("SELECT pending, available, credit_line FROM balance_points WHERE account_id = ? AND day = '2026-11-16'").get(account)).toEqual({ pending: -20, available: 900, credit_line: 300 });
    });

    it("keeps nothing for a fetch without a balance", () => {
        fetched(null);
        expect(history()).toEqual([]);
    });

    it("stays when the account becomes an offline account, and goes with the account", () => {
        fetched(1000);
        detachAccount(db(), account, "keep");
        expect(history()).toEqual([{ day: "2026-11-17", amount: 1000 }]);
        // An offline account now: the last balance of the bank is its balance, as its opening balance
        expect(shown()).toEqual({ balance: 1000, opening: 1000, bank: 0 });
        db().prepare("DELETE FROM accounts WHERE id = ?").run(account);
        expect(history()).toEqual([]);
    });
});
