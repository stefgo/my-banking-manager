import { insertTestBooking } from "./testing/bookings.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDaysIso, type ForecastResponse } from "@mbm/shared";
import { createConnection } from "./services/bankaccess.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { makeBankAccount, setBankBalance } from "./testing/accounts.js";
import { insertCounterLink, insertReturnLink } from "./services/linkstore.js";
import { runAccountFunding } from "./services/funding.js";

const TODAY = "2026-11-17";
let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];

beforeEach(async () => {
    // Only the clock is faked: "today" is Tuesday, 17 November 2026
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 17, 12));
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
});

afterEach(async () => {
    await t.close();
    vi.useRealTimers();
});

const db = () => t.vault.database;
const forecast = async (scope = "all") => (await api<ForecastResponse>("GET", `/api/stats/forecast?scope=${scope}`)).body;
const brief = (f: ForecastResponse) => f.items.map((i) => `${i.date} ${i.amount} ${i.name} ${i.source}`);
const account = async (name: string, openingBalance = 100000): Promise<number> => (await api<{ id: number }>("POST", "/api/accounts", { name, openingBalance })).body.id;
const setIban = (id: number, iban: string) => db().prepare("UPDATE accounts SET iban = ? WHERE id = ?").run(iban, id);

/** Columns not given take what a fetched booking without details has. */
function book(accountId: number, date: string, amount: number, name: string, over: Record<string, string | number | null> = {}): number {
    const row: Record<string, string | number | null> = { account_id: accountId, booking_date: date, amount, counterparty_name: name, status: "booked", first_seen_at: `${date}T10:00:00.000Z`, source: "import", ...over };
    return insertTestBooking(db(), row);
}
const monthly = (accountId: number, day: string, amount: number, name: string, over: Record<string, string | number | null> = {}, months = ["2026-08", "2026-09", "2026-10", "2026-11"]) =>
    months.map((m) => book(accountId, `${m}-${day}`, amount, name, over));

describe("GET /api/stats/forecast", () => {
    it("starts where the balance series ends", async () => {
        const giro = await account("Giro");
        book(giro, "2026-11-16", -1000, "Markt", { status: "pending" });
        const f = await forecast();
        const { points } = (await api<{ points: { date: string; booked: number }[] }>("GET", "/api/stats/series?days=30")).body;
        expect(points.at(-1)).toMatchObject({ date: f.start.date, booked: f.start.balance });
        // The balance of today is the booked one; what is pending since yesterday comes on the next day
        expect(f.start).toEqual({ date: TODAY, balance: 100000 });
        expect(brief(f)).toEqual(["2026-11-18 -1000 Markt pending"]);
        expect(f.points[0]).toEqual({ date: "2026-11-18", balance: 99000 });
        expect(f.points.map((p) => p.date)).toEqual(Array.from({ length: 30 }, (_, i) => addDaysIso(TODAY, i + 1)));
        expect(f).toMatchObject({ asOf: null, rest: { perDay: 0, total: 0, missing: [giro] } });
    });

    it("counts a pending booking on its later day and starts today all the same", async () => {
        const giro = await account("Giro");
        book(giro, "2026-11-20", -2500, "Miete", { status: "pending" });
        const f = await forecast();
        const { points } = (await api<{ points: { date: string; booked: number }[] }>("GET", "/api/stats/series?days=30")).body;
        expect(points.at(-1)).toMatchObject({ date: TODAY, booked: 100000 });
        expect(f.start).toEqual({ date: TODAY, balance: 100000 });
        expect(brief(f)).toEqual(["2026-11-20 -2500 Miete pending"]);
        expect(f.points.slice(0, 3).map((p) => p.balance)).toEqual([100000, 100000, 97500]);
        expect(f.points.at(-1)!.balance).toBe(97500);
    });

    it("counts pending bookings of the bank only, beside a balance of the bank", async () => {
        const giro = await account("Giro");
        makeBankAccount(db(), giro);
        setBankBalance(db(), giro, 100000, TODAY);
        book(giro, "2026-11-16", -1000, "Bank", { status: "pending", source: "bank" });
        book(giro, "2026-11-16", -700, "Datei", { status: "pending" });
        const f = await forecast();
        expect(f.start.balance).toBe(100000);
        expect(brief(f)).toEqual(["2026-11-18 -1000 Bank pending"]);
    });

    it("counts the pending side of a transfer whose other side is booked", async () => {
        const giro = await account("Giro");
        const cash = await account("Bargeld");
        const from = book(giro, "2026-11-16", -20000, "Automat", { status: "pending" });
        const to = book(cash, "2026-11-16", 20000, "Giro", { source: "manual" });
        insertCounterLink(db(), { fromId: from, toId: to, created: false, origin: "user", ruleId: null });
        const f = await forecast();
        expect(f.start.balance).toBe(220000);
        expect(f.points.at(-1)!.balance).toBe(200000);
    });

    it("starts after a booking dated later, with it in the balance, as the series does", async () => {
        const giro = await account("Giro");
        // A transfer of today the bank books tomorrow
        book(giro, "2026-11-18", -2500, "Miete");
        const f = await forecast();
        const { points } = (await api<{ points: { date: string; balance: number }[] }>("GET", "/api/stats/series?days=30")).body;
        expect(points.at(-2)).toEqual({ date: TODAY, balance: 100000, booked: 100000 });
        expect(points.at(-1)).toMatchObject(f.start);
        expect(f.start).toEqual({ date: "2026-11-18", balance: 97500 });
        expect(brief(f)).toEqual([]);
        // The forecast still ends 30 days after today
        expect(f.points.map((p) => p.date)).toEqual(Array.from({ length: 29 }, (_, i) => addDaysIso(TODAY, i + 2)));
        expect(f.lowest).toEqual(f.start);
    });

    it("leaves out settled bookings and their settling bookings", async () => {
        const wallet = await account("Wallet");
        // A bank account with a balance of the bank, where the matcher works: a rejected payment gives it a decision
        makeBankAccount(db(), wallet);
        setBankBalance(db(), wallet, 100000, TODAY);
        book(wallet, "2026-11-02", -1500, "Abgelehnt", { declined: "rejected" });
        runAccountFunding(db(), wallet);
        const ids = monthly(wallet, "10", -4990, "STADTWERKE 4711", { creditor_id: "DE98ZZZ1", mandate_id: "M-1" });
        expect((await api<{ set: number }>("POST", "/api/funding/source", { ids, source: "external" })).body.set).toBe(ids.length);
        expect(brief(await forecast())).toEqual([]);
    });

    it("expects what comes every month, named as shown", async () => {
        const giro = await account("Giro");
        const ids = monthly(giro, "10", -4990, "STADTWERKE 4711", { creditor_id: "DE98ZZZ1", mandate_id: "M-1" });
        db().prepare("INSERT INTO transaction_edits (transaction_id, field, value, source) VALUES (?, 'counterparty', 'Strom', 'rule')").run(ids.at(-1)!);
        expect(brief(await forecast())).toEqual(["2026-12-10 -4990 Strom series"]);
    });

    it("takes the final merchant rather than the payment service", async () => {
        const giro = await account("Giro");
        monthly(giro, "10", -999, "PayPal", { ultimate_party: "Musikdienst" });
        monthly(giro, "10", -1999, "PayPal", { ultimate_party: "Filmdienst" });
        expect(brief(await forecast())).toEqual(["2026-12-10 -1999 Filmdienst series", "2026-12-10 -999 Musikdienst series"]);
    });

    it("leaves out deleted bookings, returns with what they gave back and balance adjustments", async () => {
        const giro = await account("Giro");
        const deleted = monthly(giro, "10", -4990, "Gelöscht");
        db().prepare("UPDATE transactions SET deleted_at = '2026-11-17T10:00:00Z' WHERE id = ?").run(deleted[1]!);
        for (const id of monthly(giro, "11", -3000, "Zurück")) insertReturnLink(db(), book(giro, "2026-11-12", 3000, "Zurück", { is_return: 1 }), id);
        monthly(giro, "12", -100, "Saldo-Abgleich", { source: "adjustment" });
        expect((await forecast()).items).toEqual([]);
    });

    it("counts a transfer between accounts only for one of them", async () => {
        const giro = await account("Giro");
        const savings = await account("Sparen");
        setIban(giro, "DE02370502990001234567");
        setIban(savings, "DE02370502990009876543");
        monthly(giro, "10", -20000, "Anna", { counterparty_iban: "DE02 3705 0299 0009 8765 43" });
        monthly(savings, "10", 20000, "Anna", { counterparty_iban: "DE02370502990001234567" });
        expect((await forecast()).items).toEqual([]);
        expect(brief(await forecast(`account:${giro}`))).toEqual(["2026-12-10 -20000 Anna series"]);
        expect(brief(await forecast(`account:${savings}`))).toEqual(["2026-12-10 20000 Anna series"]);
    });

    it("counts a linked counter booking as a transfer", async () => {
        const giro = await account("Giro");
        const cash = await account("Bargeld");
        for (const id of monthly(giro, "10", -20000, "Automat")) {
            const date = (db().prepare("SELECT booking_date AS d FROM transactions_full WHERE id = ?").get(id) as { d: string }).d;
            const other = book(cash, date, 20000, "Giro", { source: "manual" });
            insertCounterLink(db(), { fromId: id, toId: other, created: false, origin: "user", ruleId: null });
        }
        expect((await forecast()).items).toEqual([]);
        expect(brief(await forecast(`account:${giro}`))).toEqual(["2026-12-10 -20000 Automat series"]);
    });

    it("leaves closed accounts out; without an open one there is no forecast", async () => {
        const giro = await account("Giro");
        const old = await account("Alt", 5000);
        expect((await api("POST", `/api/accounts/${old}/close`, { date: TODAY })).status).toBe(200);
        expect((await forecast()).start.balance).toBe(100000);
        expect(await forecast(`account:${old}`)).toMatchObject({ points: [], items: [], asOf: null });
        expect((await forecast(`account:${giro}`)).points).toHaveLength(30);
    });

    it("expects a sent transfer until it is booked", async () => {
        const giro = await account("Giro");
        const other = await account("Sparen");
        setIban(giro, "DE02370502990001234567");
        setIban(other, "DE02370502990009876543");
        const send = (n: number, iban: string, over: Record<string, string | number | null> = {}) => {
            const row: Record<string, string | number | null> = { request_id: `r${n}`, account_id: giro, created_by_name: "Anna", payee_name: `P${n}`, payee_iban: iban, amount: 1000 * n, remittance: "", end_to_end_id: `e${n}`, status: "executed", created_at: "2026-11-16T09:00:00.000Z", updated_at: "2026-11-16T09:00:00.000Z", finished_at: "2026-11-16T09:00:00.000Z", ...over };
            const keys = Object.keys(row);
            db().prepare(`INSERT INTO transfers (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...Object.values(row));
        };
        send(1, "DE89370400440532013000");
        send(2, "DE89370400440532013000", { status: "failed" });
        send(3, "DE89370400440532013000", { transaction_id: book(giro, "2026-11-16", -3000, "P3") });
        send(4, "DE89370400440532013000", { finished_at: "2026-11-10T09:00:00.000Z" });
        send(5, "DE89370400440532013000", { execution: "standing", first_date: "2026-12-01", unit: "month", every: 1, execution_day: 1 });
        send(6, "DE02370502990009876543");
        // Booked, though the bank did not return the reference
        send(7, "DE89370400440532013000");
        book(giro, "2026-11-17", -7000, "P7", { counterparty_iban: "DE89370400440532013000" });
        expect(brief(await forecast(`account:${giro}`))).toEqual(["2026-11-18 -6000 P6 transfer", "2026-11-18 -1000 P1 transfer"]);
        expect(brief(await forecast(`account:${other}`))).toEqual(["2026-11-18 6000 P6 transfer"]);
        expect(brief(await forecast())).toEqual(["2026-11-18 -1000 P1 transfer"]);
    });

    it("works out the rest and how old the fetch is", async () => {
        const giro = await account("Giro");
        for (let i = 0; i < 400; i += 2) book(giro, addDaysIso(TODAY, -i), i % 14 < 8 ? -3000 : -1000, `Markt ${i}`, { counterparty_name: "Markt" });
        const f = await forecast();
        expect(f.items).toEqual([]);
        expect(f.rest.perDay).toBeLessThan(-900);
        expect(f.rest.pastYear).not.toBeNull();
        expect(f.points.at(-1)!.balance).toBeCloseTo(f.start.balance + f.rest.total, -1);

        // As a bank account, fetched four days ago: these days are made up for
        const conn = createConnection(db(), { blz: "37050299", fintsUrl: "https://bank.example.invalid/fints", bankName: "B", color: "violet" }, null).id;
        db().prepare("UPDATE accounts SET external_id = 'X1', connection_id = ?, opening_balance = NULL WHERE id = ?").run(conn, giro);
        db().prepare("INSERT INTO account_sync_state (account_id, transactions_fetched_at) VALUES (?, ?)").run(giro, new Date(2026, 10, 13, 8).toISOString());
        const stale = await forecast();
        expect(stale.asOf).toBe("2026-11-13");
        expect(stale.rest.total / stale.rest.perDay).toBeCloseTo(34, 0);
    });

    it("leaves payments and the money that paid for them to cancel out", async () => {
        const paypal = await account("PayPal", 0);
        for (let i = 0; i < 200; i += 5) {
            book(paypal, addDaysIso(TODAY, -i), -1500 - i, "Händler");
            book(paypal, addDaysIso(TODAY, -i), 1500 + i, "Girokonto");
        }
        const f = await forecast();
        expect(f.start.balance).toBe(0);
        expect(Math.abs(f.rest.perDay)).toBeLessThanOrEqual(1);
    });

    it("needs a session and knows its scope", async () => {
        expect((await t.app.inject({ method: "GET", url: "/api/stats/forecast" })).statusCode).toBe(401);
        expect((await api("GET", "/api/stats/forecast?scope=foo")).status).toBe(400);
    });
});
