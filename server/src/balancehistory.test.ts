// The bank's balance per account and day (migration 0044): kept by each
// fetch; the newest fetch is the account's balance.

import { ConnectorTransaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM } from "./services/access.js";
import { createPsd2Connection, detachAccount } from "./services/bankaccess.js";
import { applyFetch } from "./services/fetchimport.js";
import { getAccount, listAccounts } from "./services/accounts.js";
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
    account = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, created_at) VALUES (?, 'x', 'giro', 'PayPal', 'wallet', 'blue', ?)").run(conn, NOW).lastInsertRowid);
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
        // Only the booked balance and its day are kept, not what the bank adds (pending, available, credit line)
        expect(db().prepare("SELECT * FROM balance_points WHERE account_id = ? AND day = '2026-11-16'").get(account)).toEqual({ id: expect.any(Number), account_id: account, day: "2026-11-16", amount: 650, fetched_at: expect.any(String) });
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

describe("the bank's balance at the account", () => {
    const tx = (over: Record<string, unknown>) => ({
        bookingDate: "2026-11-17", valueDate: null, amount: -1200, currency: "EUR", status: "booked", counterpartyName: "Apotheke", counterpartyIban: null, counterpartyBic: null,
        remittance: "Kartenzahlung", endToEndId: null, mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
    });
    const fetchWith = (txs: unknown[], booked: number | null) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), booked === null ? null : balance(booked), null);
    const bank = () => getAccount(db(), SYSTEM, account).bankBalance;
    const pharmacy = tx({ bankReference: "R1" });
    const bakery = tx({ amount: -1500, counterpartyName: "Bäckerei", status: "pending" });

    it("names the day of the newest balance; what came with it is not booked since", () => {
        expect(bank()).toBeNull();
        fetchWith([pharmacy], 1000);
        expect(bank()).toEqual({ day: "2026-11-17", fetchedAt: new Date("2026-11-17T12:00:00").toISOString(), laterCount: 0, laterSum: 0 });
    });

    it("counts what a fetch without a balance booked, a pending booking booked then too, until a balance comes", () => {
        fetchWith([bakery], 1000);
        onDay("2026-11-18");
        fetchWith([tx({ amount: -1500, counterpartyName: "Bäckerei" }), pharmacy], null);
        expect(bank()).toMatchObject({ day: "2026-11-17", laterCount: 2, laterSum: -2700 });
        // The balance left the booked bakery out: it rests on the older balance of the bank
        expect(getAccount(db(), SYSTEM, account).balance).toBe(1000);
        onDay("2026-11-19");
        fetchWith([tx({ amount: -1500, counterpartyName: "Bäckerei" }), pharmacy], -1700);
        expect(bank()).toEqual({ day: "2026-11-19", fetchedAt: new Date("2026-11-19T12:00:00").toISOString(), laterCount: 0, laterSum: 0 });
    });

    it("counts a deleted booking as well: the bank books it all the same", () => {
        fetchWith([], 1000);
        onDay("2026-11-18");
        fetchWith([pharmacy], null);
        db().prepare("UPDATE transactions SET deleted_at = '2026-11-18T12:00:00Z' WHERE account_id = ?").run(account);
        expect(bank()).toMatchObject({ laterCount: 1, laterSum: -1200 });
    });

    it("is not there for a closed account nor for an offline one", () => {
        fetchWith([], 1000);
        onDay("2026-11-18");
        fetchWith([pharmacy], null);
        db().prepare("UPDATE accounts SET closed_on = '2026-11-18' WHERE id = ?").run(account);
        expect(listAccounts(db(), SYSTEM).find((a) => a.id === account)!.bankBalance).toBeNull();
        db().prepare("UPDATE accounts SET closed_on = NULL WHERE id = ?").run(account);
        detachAccount(db(), account, "keep");
        expect(bank()).toBeNull();
    });
});
