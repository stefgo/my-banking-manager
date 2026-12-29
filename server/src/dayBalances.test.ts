// The balance at the end of each day, with and without pending bookings (GET /api/stats/series).

import { addDaysIso, ConnectorTransaction, todayIso } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPsd2Connection } from "./services/bankaccess.js";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

type Point = { date: string; balance: number; booked: number };

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const today = todayIso();
const day = (back: number) => addDaysIso(today, -back);

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
});
afterEach(() => t.close());

const series = async (id: number): Promise<Point[]> => (await api<{ points: Point[] }>("GET", `/api/stats/series?scope=account:${id}&from=${day(4)}&to=${today}`)).body.points;
const both = (points: Point[]) => points.map((p) => [p.balance, p.booked]);

const tx = (n: number, bookingDate: string, amount: number, status: "booked" | "pending") => ({
    bookingDate, valueDate: bookingDate, amount, currency: "EUR", status, counterpartyName: `T${n}`, counterpartyIban: "", counterpartyBic: "",
    endToEndId: "", mandateId: "", creditorId: "", remittance: `R${n}`, bookingText: "", bankReference: `ref${n}`,
});

/** A bank account with a booked balance of 930.00: two bookings yesterday, one four days ago, 300.00 pending yesterday. */
function bankAccount(): number {
    const db = t.vault.database;
    const conn = Number(createPsd2Connection(db, { aspsp: "Testbank", country: "DE" }).id);
    const id = Number(
        db.prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'x', 'giro', 'Giro', 'wallet', 'blue', 0, '2026-11-01T00:00:00Z')").run(conn).lastInsertRowid,
    );
    const txs = ConnectorTransaction.array().parse([tx(1, day(4), -1000, "booked"), tx(2, day(1), -5000, "booked"), tx(3, day(1), -2000, "booked"), tx(4, day(1), -30000, "pending")]);
    applyFetch(db, id, txs, { externalId: "x", booked: 93000, currency: "EUR", date: day(1), pending: null, available: null, creditLine: null }, null);
    return id;
}

describe("booked balance of an account", () => {
    const accountOf = async (id: number) => (await api<{ id: number; balance: number; bookedBalance: number }[]>("GET", "/api/accounts")).body.find((a) => a.id === id)!;

    it("is the balance of the bank, also next to a pending booking by hand, which the balance never held", async () => {
        const id = bankAccount();
        expect(await accountOf(id)).toMatchObject({ balance: 63000, bookedBalance: 93000 });
        await api("POST", `/api/accounts/${id}/transactions`, { bookingDate: day(1), amount: -700, counterpartyName: "C", status: "pending" });
        expect(await accountOf(id)).toMatchObject({ balance: 63000, bookedBalance: 93000, pendingSum: -30700 });
        expect((await series(id)).at(-1)).toEqual({ date: today, balance: 63000, booked: 93000 });
    });

    it("leaves out the pending bookings of an offline account", async () => {
        const id = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", openingBalance: 10000 })).body.id;
        await api("POST", `/api/accounts/${id}/transactions`, { bookingDate: day(1), amount: -500, counterpartyName: "B", status: "pending" });
        expect(await accountOf(id)).toMatchObject({ balance: 9500, bookedBalance: 10000 });
    });
});

describe("balance of each day", () => {
    it("leaves pending bookings of the bank out of the booked balance", async () => {
        expect(both(await series(bankAccount()))).toEqual([
            [100000, 100000],
            [100000, 100000],
            [100000, 100000],
            [63000, 93000],
            [63000, 93000],
        ]);
    });

    it("does the same for an offline account", async () => {
        const id = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", openingBalance: 10000 })).body.id;
        await api("POST", `/api/accounts/${id}/transactions`, { bookingDate: day(2), amount: -2500, counterpartyName: "A" });
        await api("POST", `/api/accounts/${id}/transactions`, { bookingDate: day(1), amount: -500, counterpartyName: "B", status: "pending" });
        expect(both(await series(id))).toEqual([
            [10000, 10000],
            [10000, 10000],
            [7500, 7500],
            [7000, 7500],
            [7000, 7500],
        ]);
    });

    it("lets a closed account leave with both balances", async () => {
        const closed = bankAccount();
        const open = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", openingBalance: 100 })).body.id;
        t.vault.database.prepare("UPDATE accounts SET closed_on = ? WHERE id = ?").run(today, closed);
        const points = (await api<{ points: Point[] }>("GET", `/api/stats/series?scope=account:${closed},account:${open}&from=${day(4)}&to=${today}`)).body.points;
        expect(both(points)).toEqual([
            [100100, 100100],
            [100100, 100100],
            [100100, 100100],
            [63100, 93100],
            [100, 100],
        ]);
    });
});
