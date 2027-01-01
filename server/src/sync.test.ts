import { ConnectorTransaction, type CategoryList } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countedRules } from "./testing/rules.js";
import { confirmCode, createTestApp, lockAndUnlock, setUpSignedIn, type TestApp } from "./testing/testApp.js";
import { systemClock } from "./clock.js";
import { startFakeConnector, type FakeConnector } from "./testing/fakeConnector.js";
import { applyFetch } from "./services/fetchimport.js";
import { fetchFrom, SyncManager } from "./services/sync.js";
import { insertTestBooking } from "./testing/bookings.js";
import { insertCounterLink } from "./services/linkstore.js";

let t: TestApp;
let fc: FakeConnector;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let secret: string;

const caps = { balance: true, transactions: true, cardTransactions: false, transfer: true, instantTransfer: false, standingOrders: false, scheduledTransfers: false };
const acc = (externalId: string, kind: string, name: string, iban: string | null) => ({ accountNumber: kind === "credit_card" ? externalId : externalId.slice(-7), subAccount: "", iban, bic: null, externalId, name, owner: "Anna", currency: "EUR", kind, capabilities: kind === "credit_card" ? { ...caps, transactions: false, cardTransactions: true } : caps });
const GIRO = acc("DE02370502990001234567", "giro", "Girokonto", "DE02370502990001234567");
const SAVINGS = acc("DE02370502990009876543", "savings", "Tagesgeld", "DE02370502990009876543");
const CARD = acc("4111000000001234", "credit_card", "Visa", null);
const NEW = acc("DE02370502990005555555", "giro", "Zweitkonto", "DE02370502990005555555");
const challenge = (decoupled: boolean) => ({ decoupled, text: decoupled ? "In der App freigeben." : "TAN eingeben.", medium: "", validUntil: "", methodName: "pushTAN" });

const tx = (over: Record<string, unknown>) => ({
    bookingDate: "2026-11-10", valueDate: "2026-11-10", amount: -1000, currency: "EUR", status: "booked", counterpartyName: "", counterpartyIban: null, counterpartyBic: null,
    remittance: "", endToEndId: null, mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
});

let accountsAtBank = [GIRO, SAVINGS, CARD, NEW];
let giroTxs: unknown[] = [];

beforeEach(async () => {
    fc = await startFakeConnector();
    t = await createTestApp({ connectors: { fints: { socket: fc.socket } }, bankPollMs: 20 });
    ({ api, secret } = await setUpSignedIn(t));
    accountsAtBank = [GIRO, SAVINGS, CARD, NEW];
    giroTxs = [
        tx({ amount: 250000, counterpartyName: "Muster GmbH", remittance: "Gehalt" }),
        tx({ amount: -8900, counterpartyName: "Stadtwerke", remittance: "Abschlag", bookingDate: "2026-11-11" }),
        tx({ amount: -50000, counterpartyName: "Anna", counterpartyIban: SAVINGS.iban, remittance: "Sparen", bookingDate: "2026-11-12" }),
        tx({ amount: -990, counterpartyName: "Kiosk", status: "pending", bookingDate: "2026-11-15", valueDate: null }),
    ];
    fc.on("checkBank", () => ({ bankName: "Sparkasse", bpdVersion: 1, pinTan: true, jobs: [] }));
    fc.on("tanMethods", () => ({ status: "done", data: { methods: [{ id: "923", name: "pushTAN", decoupled: true, needsMedium: false }] }, state: "S0" }));
    fc.on("accounts", () => ({ status: "done", data: { accounts: accountsAtBank }, state: "S1" }));
    fc.on("balances", (b: { accounts: { iban: string }[] }) => ({
        status: "done",
        data: { balances: b.accounts.map((a) => ({ externalId: a.iban, booked: a.iban === GIRO.iban ? 191100 : 50000, currency: "EUR", date: "2026-11-15", pending: null, available: null, creditLine: null })) },
        state: "S2",
    }));
    fc.on("transactions", (b: { account: { iban: string } }) => ({
        status: "done",
        data: { transactions: b.account.iban === GIRO.iban ? giroTxs : [tx({ amount: 50000, counterpartyName: "Anna", counterpartyIban: GIRO.iban, remittance: "Sparen", bookingDate: "2026-11-12" })] },
        state: "S3",
    }));
    fc.on("cardTransactions", () => ({ status: "done", data: { transactions: [tx({ amount: -4500, counterpartyName: "Buchhandlung" })], balance: { externalId: CARD.externalId, booked: -4500, currency: "EUR", date: "2026-11-15", pending: null, available: null, creditLine: null } }, state: "S4" }));
});

afterEach(async () => {
    await t.close();
    await fc.close();
});

async function setUpAccess(savePin = true): Promise<{ id: number; ids: Record<string, number> }> {
    const { body: conn } = await api<{ id: number }>("POST", "/api/bank-connections", { blz: "37050299", fintsUrl: "https://bank.example.invalid/fints" });
    await api("PUT", `/api/bank-connections/${conn.id}/login`, { loginName: "anna1234567", pin: "1234", savePin });
    await api("PUT", `/api/bank-connections/${conn.id}/login/tan-method`, { tanMethod: "923" });
    await api("POST", `/api/bank-connections/${conn.id}/login/accounts`, savePin ? undefined : { pin: "1234" });
    const { body } = await api<{ created: number[] }>("POST", `/api/bank-connections/${conn.id}/accounts`, { accounts: [GIRO, SAVINGS, CARD].map((a) => ({ externalId: a.externalId })) });
    const [giro, savings, card] = body.created as [number, number, number];
    return { id: conn.id, ids: { giro, savings, card } };
}

type Run = { id: string; status: string; error: string | null; newTransactions: number; newAccounts: string[]; missingAccounts: number[]; challenge: { decoupled: boolean } | null };

async function waitFor(pred: (runs: Run[]) => boolean): Promise<Run[]> {
    for (let i = 0; i < 200; i++) {
        const { body } = await api<Run[]>("GET", "/api/sync");
        if (pred(body)) return body;
        await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("timeout waiting for sync");
}

const txsOf = (accountId: number) =>
    t.vault.database
        .prepare("SELECT t.amount, t.status, t.counterparty_name AS name, c.name AS category FROM transactions_full t LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id LEFT JOIN categories c ON c.id = tc.category_id WHERE t.account_id = ? ORDER BY t.booking_date, t.id")
        .all(accountId) as { amount: number; status: string; name: string; category: string | null }[];

/** Puts an account in a group of the signed-in user. */
const place = async (id: number, parentId: number) => expect((await api("POST", "/api/account-tree/move", { kind: "account", id, parentId, index: 0 })).status).toBe(200);

describe("taking over accounts", () => {
    it("keeps the card number of a credit card", async () => {
        const { ids } = await setUpAccess();
        const { body } = await api<{ id: number; iban: string | null; cardNumber: string | null }[]>("GET", "/api/accounts");
        expect(body.find((a) => a.id === ids.card)).toMatchObject({ iban: null, cardNumber: "4111000000001234" });
        expect(body.find((a) => a.id === ids.giro)).toMatchObject({ cardNumber: null });
    });

    it("keeps the holder the bank reports, refreshes it at each fetch and keeps it when the bank reports none", async () => {
        const { ids } = await setUpAccess();
        const owners = async () => Object.fromEntries((await api<{ id: number; owner: string | null }[]>("GET", "/api/accounts")).body.map((a) => [a.id, a.owner]));
        expect((await owners())[ids.giro!]).toBe("Anna");
        accountsAtBank = [{ ...GIRO, owner: "  Anna   Muster " }, { ...SAVINGS, owner: "" }, CARD, NEW];
        await api("POST", "/api/sync", {});
        await waitFor((r) => r[0]?.status === "done");
        expect(await owners()).toMatchObject({ [ids.giro!]: "Anna Muster", [ids.savings!]: "Anna" });
    });

    it("keeps kind and card number of a credit card detached from its access", async () => {
        const { ids } = await setUpAccess();
        expect((await api("POST", `/api/accounts/${ids.card}/detach`, { mode: "keep" })).status).toBe(200);
        const { body } = await api<{ id: number; kind: string; connectionId: number | null; cardNumber: string | null }[]>("GET", "/api/accounts");
        expect(body.find((a) => a.id === ids.card)).toMatchObject({ kind: "credit_card", connectionId: null, cardNumber: "4111000000001234" });
        // As an offline account it takes counter bookings and can be deleted
        expect((await api("DELETE", `/api/accounts/${ids.card}`, { password: "sehr-geheimes-passwort" })).status).toBe(200);
    });
});

describe("CSV import into a bank account", () => {
    const HEAD = "Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck;Kategorie;Status";
    const OLD = [HEAD, "01.10.2026;-50,00;Hausverwaltung;Miete;;", "02.10.2026;10,00;Erstattung;Rückzahlung;;"].join("\n");
    const bank = (booked: number) => ({ externalId: GIRO.externalId!, booked, currency: "EUR", date: "2026-11-20", pending: null, available: null, creditLine: null });
    const fetched = (txs: unknown[], booked: number | null) => applyFetch(t.vault.database, accountId, ConnectorTransaction.array().parse(txs), booked === null ? null : bank(booked), null);
    const account = async () => (await api<{ id: number; balance: number; transactionCount: number }[]>("GET", "/api/accounts")).body.find((a) => a.id === accountId)!;
    const importCsv = async (content: string) => (await api<{ importId: number; imported: number; invalid: number }>("POST", `/api/accounts/${accountId}/import`, { fileName: "alt.csv", content })).body;
    const rowsOf = (amount: number) => t.vault.database.prepare("SELECT id, source, import_id FROM transactions_full WHERE account_id = ? AND amount = ?").all(accountId, amount) as { id: number; source: string; import_id: number | null }[];
    const salary = tx({ amount: 20000, counterpartyName: "Muster GmbH", remittance: "Gehalt", ultimateParty: "" });
    const shop = tx({ bookingDate: "2026-11-12", valueDate: "2026-11-12", amount: -700, counterpartyName: "Laden", remittance: "Einkauf von der Bank", ultimateParty: "", endToEndId: "E2E-1" });
    let accountId: number;

    beforeEach(async () => {
        accountId = (await setUpAccess()).ids.giro!;
        fetched([salary], 100000);
    });

    it("keeps today's balance and shows the history right away", async () => {
        await importCsv(OLD);
        expect(await account()).toMatchObject({ balance: 100000, transactionCount: 3 });
        const series = (await api<{ points: { date: string; balance: number }[] }>("GET", `/api/stats/series?scope=account:${accountId}&from=2026-09-30&to=2026-10-05`)).body.points;
        expect(series.find((p) => p.date === "2026-09-30")?.balance).toBe(84000);
        expect(series.find((p) => p.date === "2026-10-05")?.balance).toBe(80000);
        fetched([salary], 100000);
        expect(await account()).toMatchObject({ balance: 100000, transactionCount: 3 });
    });

    it("keeps today's balance when an import is undone", async () => {
        const { importId } = await importCsv(OLD);
        await api("DELETE", `/api/imports/${importId}`);
        expect(await account()).toMatchObject({ balance: 100000, transactionCount: 1 });
    });

    it("keeps the bank's balance after a fetch without one: what it brought in moves the history before", async () => {
        fetched([salary, shop], null);
        expect((await account()).balance).toBe(100000);
        const series = async (day: string) => (await api<{ points: { date: string; balance: number }[] }>("GET", `/api/stats/series?scope=account:${accountId}&from=${day}&to=${day}`)).body.points[0]?.balance;
        expect(await series("2026-11-11")).toBe(100700);
        await importCsv(OLD);
        expect((await account()).balance).toBe(100000);
        // The next balance of the bank holds the booking
        fetched([salary, shop], 99300);
        expect((await account()).balance).toBe(99300);
    });

    it("takes over an imported booking when the bank delivers it", async () => {
        const food = (await api<{ id: number }>("POST", "/api/categories", { name: "Einkauf", parentId: null, icon: "coffee", color: "orange" })).body.id;
        const { importId } = await importCsv([HEAD, "12.11.2026;-7,00;LADEN;Einkauf;Einkauf;"].join("\n"));
        const [before] = rowsOf(-700);
        const result = fetched([salary, shop], 99300);
        expect(result.newTransactions).toBe(0);
        expect(rowsOf(-700)).toEqual([{ id: before!.id, source: "bank", import_id: null }]);
        const stored = t.vault.database.prepare("SELECT t.remittance, t.end_to_end_id AS e2e, tc.category_id AS category FROM transactions_full t JOIN transaction_categories tc ON tc.transaction_id = t.id WHERE t.id = ?").get(before!.id);
        expect(stored).toEqual({ remittance: "Einkauf von der Bank", e2e: "E2E-1", category: food });
        expect((await account()).balance).toBe(99300);
        // The booking belongs to the bank now, so undoing the import leaves it
        await api("DELETE", `/api/imports/${importId}`);
        expect(rowsOf(-700)).toHaveLength(1);
        expect((await account()).balance).toBe(99300);
    });

    it("takes over an imported booking that names a batch by its first item", async () => {
        await importCsv([HEAD, "01.10.2026;-30,00;;Rechnung 1;;"].join("\n"));
        fetched([tx({ bookingDate: "2026-10-01", valueDate: "2026-10-01", amount: -3000, remittance: "Sammelbuchung mit 2 Posten", replaces: { counterpartyIban: null, remittance: "Rechnung 1", endToEndId: null } })], null);
        const rows = t.vault.database.prepare("SELECT remittance, source FROM transactions_full WHERE account_id = ? AND amount = -3000").all(accountId);
        expect(rows).toEqual([{ remittance: "Sammelbuchung mit 2 Posten", source: "bank" }]);
    });

    it("takes over one imported booking per booking of the bank", async () => {
        await importCsv([HEAD, "12.11.2026;-7,00;Laden;Einkauf;;"].join("\n"));
        fetched([salary, shop, { ...shop, endToEndId: "E2E-2" }], 98600);
        expect(rowsOf(-700).map((r) => r.source)).toEqual(["bank", "bank"]);
        expect((await account()).balance).toBe(98600);
    });

    it("leaves pending rows of a file to the bank", async () => {
        const csv = [HEAD, "15.11.2026;-9,90;Kiosk;Snack;;vorgemerkt"].join("\n");
        const preview = (await api<{ counts: { new: number; invalid: number }; rows: { error: string | null }[] }>("POST", `/api/accounts/${accountId}/import/preview`, { fileName: "v.csv", content: csv })).body;
        expect(preview.counts).toMatchObject({ new: 0, invalid: 1 });
        expect(preview.rows[0]?.error).toBe("Vorgemerkte Umsätze kommen bei Bankkonten vom Abruf.");
        expect(await importCsv(csv)).toMatchObject({ imported: 0, invalid: 1 });
        expect(await account()).toMatchObject({ balance: 100000, transactionCount: 1 });
    });

    it("does not let a pending row imported earlier move the balance", async () => {
        insertTestBooking(t.vault.database, { account_id: accountId, booking_date: "2026-11-15", amount: -990, status: "pending", first_seen_at: "2026-11-16T00:00:00.000Z", source: "import" });
        fetched([salary], 100000);
        expect((await account()).balance).toBe(100000);
    });

    it("adds an import to an account the bank gives no balance for", async () => {
        t.vault.database.prepare("DELETE FROM balance_points WHERE account_id = ?").run(accountId);
        const before = (await account()).balance;
        await importCsv(OLD);
        expect((await account()).balance).toBe(before - 4000);
    });

    it("still takes pending rows into an offline account and counts every booking", async () => {
        const cash = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", icon: "banknote", color: "green", groupId: null, openingBalance: 10000 })).body.id;
        const csv = [HEAD, "01.10.2026;-50,00;Laden;Einkauf;;", "02.10.2026;-5,00;Kiosk;Snack;;vorgemerkt"].join("\n");
        const result = (await api<{ imported: number }>("POST", `/api/accounts/${cash}/import`, { fileName: "bar.csv", content: csv })).body;
        expect(result.imported).toBe(2);
        const accounts = (await api<{ id: number; balance: number }[]>("GET", "/api/accounts")).body;
        expect(accounts.find((a) => a.id === cash)?.balance).toBe(4500);
    });
});

describe("a booking of the bank and its record", () => {
    const db = () => t.vault.database;
    const fetched = (txs: unknown[]) => applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), null, null);
    const kiosk = (over: Record<string, unknown> = {}) => tx({ amount: -990, counterpartyName: "Kiosk", remittance: "Zeitung", status: "pending", bookingDate: "2026-11-15", valueDate: null, ...over });
    const rowsOf = (name: string) =>
        db().prepare("SELECT id, record_id, status, booking_date, amount, deleted_at IS NOT NULL AS deleted FROM transactions_full WHERE account_id = ? AND counterparty_name = ? ORDER BY id").all(accountId, name) as {
            id: number;
            record_id: number;
            status: string;
            booking_date: string;
            amount: number;
            deleted: number;
        }[];
    const records = () => (db().prepare("SELECT count(*) AS n FROM transaction_records WHERE account_id = ?").get(accountId) as { n: number }).n;
    let accountId: number;
    let cash: number;

    beforeEach(async () => {
        accountId = (await setUpAccess()).ids.giro!;
        cash = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", icon: "banknote", color: "green", groupId: null, openingBalance: 0 })).body.id;
    });

    it("keeps a pending booking that is booked now, with what hangs on it, and only the bank's new record", async () => {
        fetched([kiosk()]);
        const [pending] = rowsOf("Kiosk");
        const other = (await api<{ id: number }>("POST", `/api/accounts/${cash}/transactions`, { bookingDate: "2026-11-15", amount: 990, counterpartyName: "Giro" })).body.id;
        // The API links no pending booking; one linked while booked earlier is pending again after a refetch
        insertCounterLink(db(), { fromId: other, toId: pending!.id, created: false, origin: "user", ruleId: null });
        const decision = Number(
            db()
                .prepare("INSERT INTO funding_decisions (account_id, source, made_by, confidence, model_version, user_id, created_at, changed_at) VALUES (?, 'balance', 'user', 1000, 1, 1, ?, ?)")
                .run(accountId, "2026-11-15T00:00:00Z", "2026-11-15T00:00:00Z").lastInsertRowid,
        );
        db().prepare("INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (?, ?, 'payment', 1)").run(decision, pending!.id);

        // Pending again, then booked a day later
        fetched([kiosk()]);
        expect(rowsOf("Kiosk")).toEqual([expect.objectContaining({ id: pending!.id, status: "pending" })]);
        fetched([kiosk({ status: "booked", bookingDate: "2026-11-16", valueDate: "2026-11-16" })]);
        const [booked] = rowsOf("Kiosk");
        expect(booked).toMatchObject({ id: pending!.id, status: "booked", booking_date: "2026-11-16", amount: -990, deleted: 0 });
        expect(booked!.record_id).not.toBe(pending!.record_id);
        expect(records()).toBe(1);
        expect(db().prepare("SELECT from_id AS f, to_id AS t FROM transaction_links WHERE kind = 'counter'").all()).toEqual([{ f: other, t: pending!.id }]);
        expect(db().prepare("SELECT transaction_id AS id, active FROM funding_decision_members WHERE decision_id = ?").all(decision)).toEqual([{ id: pending!.id, active: 1 }]);
    });

    it("puts a pending booking on its value date and a booked one on its booking day, as the same booking", () => {
        const pending = kiosk({ bookingDate: "2026-11-15", valueDate: "2026-11-30" });
        fetched([pending]);
        const [first] = rowsOf("Kiosk");
        expect(first).toMatchObject({ status: "pending", booking_date: "2026-11-30" });
        fetched([pending]);
        expect(rowsOf("Kiosk")).toEqual([expect.objectContaining({ id: first!.id, booking_date: "2026-11-30" })]);
        // Booked more than 10 days before the value date: the value dates still match
        fetched([kiosk({ status: "booked", bookingDate: "2026-11-16", valueDate: "2026-11-30" })]);
        expect(rowsOf("Kiosk")).toEqual([expect.objectContaining({ id: first!.id, status: "booked", booking_date: "2026-11-16" })]);
    });

    it("moves a pending booking stored under its booking day to its value date, keeping its id", () => {
        const pending = kiosk({ bookingDate: "2026-11-15", valueDate: "2026-11-30" });
        fetched([pending]);
        const [first] = rowsOf("Kiosk");
        // As stored before
        db().prepare("UPDATE transaction_records SET booking_date = '2026-11-15' WHERE id = ?").run(first!.record_id);
        db().prepare("UPDATE transactions SET booking_date = '2026-11-15' WHERE id = ?").run(first!.id);
        fetched([pending]);
        expect(rowsOf("Kiosk")).toEqual([expect.objectContaining({ id: first!.id, booking_date: "2026-11-30" })]);
    });

    it("lets a pending booking the bank no longer sends go with its record and its links; one MBM made of it stays as by hand", async () => {
        fetched([kiosk(), kiosk({ amount: -500, counterpartyName: "Bäcker" })]);
        const [gone] = rowsOf("Kiosk");
        // Made before MBM refused counter bookings of pending ones: booked for that moment
        const status = (value: string) => db().prepare("UPDATE transaction_records SET status = ? WHERE id = ?").run(value, gone!.record_id);
        status("booked");
        const made = (await api<{ id: number }>("POST", `/api/transactions/${gone!.id}/counter`, { accountId: cash })).body.id;
        status("pending");
        fetched([kiosk({ amount: -500, counterpartyName: "Bäcker" })]);
        expect(rowsOf("Kiosk")).toEqual([]);
        expect(rowsOf("Bäcker")).toHaveLength(1);
        expect(records()).toBe(1);
        expect(db().prepare("SELECT count(*) AS n FROM transaction_links").get()).toEqual({ n: 0 });
        expect(db().prepare("SELECT source, deleted_at FROM transactions_full WHERE id = ?").get(made)).toEqual({ source: "manual", deleted_at: null });
    });

    it("keeps a deleted pending booking deleted when it is booked, and does not count it as new", async () => {
        fetched([kiosk()]);
        const [pending] = rowsOf("Kiosk");
        expect((await api("DELETE", `/api/transactions/${pending!.id}`)).status).toBe(200);
        const result = fetched([kiosk({ status: "booked", bookingDate: "2026-11-16" })]);
        expect(result.newTransactions).toBe(0);
        expect(rowsOf("Kiosk")).toEqual([expect.objectContaining({ id: pending!.id, status: "booked", deleted: 1 })]);
    });

    it("takes over a booking by hand or from a file, keeping what the bank does not send and the day and amount given", async () => {
        const byHand = (await api<{ id: number }>("POST", `/api/accounts/${accountId}/transactions`, { bookingDate: "2026-11-10", amount: -350, counterpartyName: "Bäcker", remittance: "Brötchen" })).body.id;
        await api("POST", `/api/accounts/${accountId}/import`, { fileName: "a.csv", content: "Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck\n11.11.2026;-12,00;Buchladen;Roman\n" });
        const [fromFile] = rowsOf("Buchladen");
        fetched([
            tx({ amount: -350, counterpartyName: "Bäcker", remittance: "", bookingText: "KARTENZAHLUNG" }),
            tx({ amount: -1200, counterpartyName: "Buchladen", remittance: "", bookingDate: "2026-11-11", valueDate: "2026-11-12", endToEndId: "E2E-9" }),
        ]);
        const record = (id: number) =>
            db().prepare("SELECT source, status, remittance, booking_text, value_date, end_to_end_id AS e2e, import_id, record_amount, record_date FROM transactions_full WHERE id = ?").get(id);
        expect(record(byHand)).toEqual({ source: "bank", status: "booked", remittance: "Brötchen", booking_text: "KARTENZAHLUNG", value_date: "2026-11-10", e2e: null, import_id: null, record_amount: -350, record_date: "2026-11-10" });
        expect(record(fromFile!.id)).toEqual({ source: "bank", status: "booked", remittance: "Roman", booking_text: "", value_date: "2026-11-12", e2e: "E2E-9", import_id: null, record_amount: -1200, record_date: "2026-11-11" });
        expect(records()).toBe(2);
    });
});

describe("fetching", () => {
    it("fetches balances and bookings and applies rules; only they set a category, also for own accounts", async () => {
        const { ids } = await setUpAccess();
        const db = t.vault.database;
        const energy = (await api<{ id: number }>("POST", "/api/categories", { name: "Energie", parentId: null, icon: "zap", color: "amber" })).body.id;
        await api("POST", "/api/rules", { query: "Stadtwerke", categoryId: energy });

        const changed = vi.spyOn(t.ctx.events, "changed");
        const started = await api<Run[]>("POST", "/api/sync", {});
        expect(started.status).toBe(200);
        expect(started.body).toHaveLength(1);
        const [run] = await waitFor((r) => r[0]?.status === "done");
        expect(run).toMatchObject({ newTransactions: 5, newAccounts: ["Zweitkonto"], missingAccounts: [], error: null });
        // The rules gave categories: their counts change
        expect(changed.mock.calls.flat()).toContain("categories");
        expect((await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.id === energy)?.count).toBe(1);

        expect(txsOf(ids.giro!)).toEqual([
            { amount: 250000, status: "booked", name: "Muster GmbH", category: null },
            { amount: -8900, status: "booked", name: "Stadtwerke", category: "Energie" },
            { amount: -50000, status: "booked", name: "Anna", category: null },
            { amount: -990, status: "pending", name: "Kiosk", category: null },
        ]);
        expect(txsOf(ids.savings!)[0]).toMatchObject({ amount: 50000, category: null });
        expect(txsOf(ids.card!)).toEqual([{ amount: -4500, status: "booked", name: "Buchhandlung", category: null }]);

        const accounts = (await api<{ id: number; balance: number; pendingSum: number }[]>("GET", "/api/accounts")).body;
        // Booked balance of the bank plus the pending booking
        expect(accounts.find((a) => a.id === ids.giro)).toMatchObject({ balance: 191100 - 990, pendingSum: -990 });
        expect(accounts.find((a) => a.id === ids.card)).toMatchObject({ balance: -4500 });
        const login = db.prepare("SELECT status, last_sync_at FROM bank_logins").get() as { status: string; last_sync_at: string | null };
        expect(login.status).toBe("ready");
        expect(login.last_sync_at).not.toBeNull();
        // The fetch is in the activity log, with what it brought
        expect(db.prepare("SELECT action, details FROM activity_log WHERE action LIKE 'sync%'").all()).toEqual([{ action: "sync", details: "5 neue Umsätze" }]);
    });

    it("keeps bookings once and a pending booking that is booked now, with its id and category", async () => {
        const { ids } = await setUpAccess();
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        const food = (await api<{ id: number }>("POST", "/api/categories", { name: "Snacks", parentId: null, icon: "coffee", color: "orange" })).body.id;
        const pendingId = (t.vault.database.prepare("SELECT id FROM transactions_full WHERE status = 'pending'").get() as { id: number }).id;
        await api("PUT", "/api/transactions/category", { ids: [pendingId], categoryId: food });

        // The pending booking is booked now, a day later
        giroTxs = [...giroTxs.slice(0, 3), tx({ amount: -990, counterpartyName: "Kiosk", bookingDate: "2026-11-16" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        const runs = await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        expect(runs.map((r) => r.newTransactions).sort()).toEqual([1, 3]);
        const giro = txsOf(ids.giro!);
        expect(giro).toHaveLength(4);
        expect(giro.at(-1)).toEqual({ amount: -990, status: "booked", name: "Kiosk", category: "Snacks" });
        // The same booking, with the bank's booked record in place of the pending one
        const booked = t.vault.database.prepare("SELECT id, record_id, booking_date FROM transactions_full WHERE account_id = ? AND counterparty_name = 'Kiosk'").get(ids.giro) as { id: number; record_id: number; booking_date: string };
        expect(booked).toMatchObject({ id: pendingId, booking_date: "2026-11-16" });
        expect(booked.record_id).not.toBe(pendingId);
        expect(t.vault.database.prepare("SELECT count(*) AS n FROM transaction_records WHERE account_id = ?").get(ids.giro)).toEqual({ n: 4 });
    });

    it("carries every share of a split pending booking over to the booked one", async () => {
        const { ids } = await setUpAccess();
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        const db = t.vault.database;
        const a = (await api<{ id: number }>("POST", "/api/categories", { name: "Snacks", parentId: null, icon: "coffee", color: "orange" })).body.id;
        const b = (await api<{ id: number }>("POST", "/api/categories", { name: "Zeitung", parentId: null, icon: "coffee", color: "blue" })).body.id;
        const pendingId = (db.prepare("SELECT id FROM transactions_full WHERE status = 'pending'").get() as { id: number }).id;
        db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, -400, 'manual'), (?, ?, -590, 'manual')").run(pendingId, a, pendingId, b);

        giroTxs = [...giroTxs.slice(0, 3), tx({ amount: -990, counterpartyName: "Kiosk", bookingDate: "2026-11-16" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        const booked = db.prepare("SELECT id FROM transactions_full WHERE account_id = ? AND counterparty_name = 'Kiosk'").get(ids.giro) as { id: number };
        expect(db.prepare("SELECT category_id AS category, amount, source FROM transaction_categories WHERE transaction_id = ? ORDER BY category_id").all(booked.id)).toEqual([
            { category: a, amount: -400, source: "manual" },
            { category: b, amount: -590, source: "manual" },
        ]);
    });

    it("adds an account number to a stored booking at the next fetch, without doubling it", async () => {
        const { ids } = await setUpAccess();
        giroTxs = [tx({ amount: -700, remittance: "Barzahlung" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        giroTxs = [tx({ amount: -700, remittance: "Barzahlung", counterpartyAccount: "1234567", counterpartyBankCode: "12030000" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        expect(t.vault.database.prepare("SELECT counterparty_account AS a, counterparty_bank_code AS b FROM transactions_full WHERE account_id = ?").all(ids.giro)).toEqual([{ a: "1234567", b: "12030000" }]);
    });

    it("keeps the customer and the bank reference, and adds them to a stored booking at the next fetch", async () => {
        const { ids } = await setUpAccess();
        giroTxs = [
            tx({ amount: -700, remittance: "Miete", endToEndId: "E-1", customerReference: "K-1", bankReference: "B-1" }),
            tx({ amount: -800, remittance: "Strom", bookingDate: "2026-11-11" }),
        ];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        type Listed = { remittance: string; reference: string; customerReference: string; bankReference: string };
        const list = async () => (await api<{ items: Listed[] }>("GET", "/api/transactions?scope=all&range=all")).body.items;
        expect((await list()).find((x) => x.remittance === "Miete")).toMatchObject({ reference: "E-1", customerReference: "K-1", bankReference: "B-1" });
        expect((await list()).find((x) => x.remittance === "Strom")).toMatchObject({ reference: "", customerReference: "", bankReference: "" });

        // A bank that sends them later, or a connector that did not read them before
        giroTxs = [giroTxs[0], tx({ amount: -800, remittance: "Strom", bookingDate: "2026-11-11", customerReference: "K-2", bankReference: "B-2" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        const after = await list();
        expect(after).toHaveLength(2);
        expect(after.find((x) => x.remittance === "Strom")).toMatchObject({ customerReference: "K-2", bankReference: "B-2" });
    });

    it("starts a fetch two weeks before the account's last fetch, not before a booking months back", async () => {
        const { ids } = await setUpAccess();
        const db = t.vault.database;
        const fetchedAt = (id: number) => (db.prepare("SELECT transactions_fetched_at AS f FROM account_sync_state WHERE account_id = ?").get(id) as { f: string | null } | undefined)?.f ?? null;
        const setFetchedAt = (id: number, at: string) => db.prepare("UPDATE account_sync_state SET transactions_fetched_at = ? WHERE account_id = ?").run(at, id);
        const fromOf = () => fc.received.filter((r) => r.route === "transactions").at(-1)?.body.from as string | undefined;
        const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

        // The first time as far as the bank goes; afterwards the start of that run counts
        giroTxs = [tx({ amount: -700, remittance: "Zinsen", bookingDate: "2026-05-04" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        const [first] = await waitFor((r) => r[0]?.status === "done");
        expect(fromOf()).toBeUndefined();
        expect(fetchedAt(ids.giro!)).toBe((first as unknown as { startedAt: string }).startedAt);
        // Only the fetched account has a time, the other no row
        expect(fetchedAt(ids.savings!)).toBeNull();
        expect(db.prepare("SELECT count(*) AS n FROM account_sync_state WHERE account_id = ?").get(ids.savings)).toEqual({ n: 0 });
        // The account shows it as its last fetch
        const shown = (await api<{ id: number; fetchedAt: string | null }[]>("GET", "/api/accounts")).body;
        expect(shown.find((a) => a.id === ids.giro)!.fetchedAt).toBe(fetchedAt(ids.giro!));
        expect(shown.find((a) => a.id === ids.savings)!.fetchedAt).toBeNull();

        // A fetch three days ago: two weeks before it, not two weeks before May
        setFetchedAt(ids.giro!, daysAgo(3));
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        expect(fromOf()).toBe(daysAgo(17).slice(0, 10));
        expect(t.vault.database.prepare("SELECT count(*) AS n FROM transactions_full WHERE account_id = ?").get(ids.giro)).toEqual({ n: 1 });

        // A run that fails keeps the time, so the next one leaves no gap
        const before = daysAgo(40);
        setFetchedAt(ids.giro!, before);
        fc.on("transactions", () => ({ status: 422, json: { error: "bank_error", message: "Abruf nicht möglich" } }));
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.some((x) => x.status === "error"));
        expect(fetchedAt(ids.giro!)).toBe(before);
        expect(fromOf()).toBe(daysAgo(54).slice(0, 10));
    });

    it("reaches back once to the day an account is to be fetched from again, or as far as the bank allows, then as usual", async () => {
        const { ids } = await setUpAccess();
        const db = t.vault.database;
        const fromOf = () => fc.received.filter((r) => r.route === "transactions").at(-1)?.body.from as string | undefined;
        const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
        giroTxs = [tx({ amount: -700, remittance: "Zinsen", bookingDate: daysAgo(5).slice(0, 10) })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");

        // A day later than the usual start does not shorten it
        const setState = db.prepare("UPDATE account_sync_state SET transactions_fetched_at = ?, refetch = ? WHERE account_id = ?");
        setState.run(daysAgo(3), daysAgo(10).slice(0, 10), ids.giro);
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        expect(fromOf()).toBe(daysAgo(17).slice(0, 10));

        setState.run(daysAgo(3), "2026-01-15", ids.giro);
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 3);
        expect(fromOf()).toBe("2026-01-15");
        expect(db.prepare("SELECT refetch FROM account_sync_state WHERE account_id = ?").get(ids.giro)).toEqual({ refetch: null });

        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 4);
        expect(fromOf()).not.toBe("2026-01-15");

        // "all": once as far back as the bank allows
        setState.run(daysAgo(3), "all", ids.giro);
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 5);
        expect(fromOf()).toBeUndefined();
        expect(db.prepare("SELECT refetch FROM account_sync_state WHERE account_id = ?").get(ids.giro)).toEqual({ refetch: null });
    });

    it("fetches an account whose bank changes bookings later from its oldest fetched booking, every time", async () => {
        accountsAtBank = [{ ...GIRO, capabilities: { ...caps, restatesBookings: true } } as typeof GIRO, SAVINGS, CARD, NEW];
        giroTxs = [...giroTxs.slice(0, 3), tx({ amount: -1500, counterpartyName: "Shop", bankReference: "R-1", bookingDate: "2026-11-13" })];
        const { ids } = await setUpAccess();
        const db = t.vault.database;
        const fromOf = () => fc.received.filter((r) => r.route === "transactions").at(-1)?.body.from as string | undefined;
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        expect(fromOf()).toBeUndefined();
        // Bookings from an import before it do not move the start
        insertTestBooking(db, { account_id: ids.giro, booking_date: "2025-01-01", amount: -100, first_seen_at: "2026-01-01", source: "import" });
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        expect(fromOf()).toBe("2026-11-10");
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 3);
        expect(fromOf()).toBe("2026-11-10");
        // Bookings with a bank reference are known by it
        const fps = db.prepare("SELECT bank_reference AS ref, fingerprint AS fp FROM transactions_full WHERE account_id = ? AND source = 'bank'").all(ids.giro) as { ref: string; fp: string }[];
        expect(fps.filter((r) => r.fp.startsWith("r:")).map((r) => r.ref)).toEqual(["R-1"]);
        expect(fps).toHaveLength(4);
    });

    it("corrects a batch stored under its first item, once and with its category", async () => {
        const { ids } = await setUpAccess();
        const first = { counterpartyIban: "DE89370400440532013000", remittance: "Rechnung 1", endToEndId: "E-1" };
        giroTxs = [tx({ amount: -3000, counterpartyName: "Anna", mandateId: "M-1", ...first })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        const db = t.vault.database;
        const stored = (db.prepare("SELECT id FROM transactions_full WHERE account_id = ?").get(ids.giro) as { id: number }).id;
        const category = (await api<{ id: number }>("POST", "/api/categories", { name: "Rechnungen", parentId: null, icon: "tag", color: "blue" })).body.id;
        await api("PUT", "/api/transactions/category", { ids: [stored], categoryId: category });

        giroTxs = [tx({ amount: -3000, remittance: "Sammelbuchung mit 2 Posten", bookingText: "SAMMLER", replaces: first })];
        for (const runs of [2, 3]) {
            await api("POST", "/api/sync", { accountId: ids.giro });
            await waitFor((r) => r.filter((x) => x.status === "done").length === runs);
        }
        const rows = db
            .prepare("SELECT t.id, t.counterparty_name AS name, t.counterparty_iban AS iban, t.remittance, t.mandate_id AS mandate, tc.category_id AS category FROM transactions_full t LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id WHERE t.account_id = ?")
            .all(ids.giro);
        expect(rows).toEqual([{ id: stored, name: "", iban: null, remittance: "Sammelbuchung mit 2 Posten", mandate: "", category }]);
    });

    it("passes nothing from a pending booking without a name to an unrelated one", async () => {
        const { ids } = await setUpAccess();
        giroTxs = [tx({ amount: -500, status: "pending", remittance: "Automat Hauptstrasse", bookingDate: "2026-11-15", valueDate: null })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        const db = t.vault.database;
        const pendingId = (db.prepare("SELECT id FROM transactions_full WHERE status = 'pending'").get() as { id: number }).id;
        const category = (await api<{ id: number }>("POST", "/api/categories", { name: "Bargeld", parentId: null, icon: "tag", color: "green" })).body.id;
        await api("PUT", "/api/transactions/category", { ids: [pendingId], categoryId: category });

        giroTxs = [tx({ amount: -500, remittance: "Kontoentgelt", bookingDate: "2026-11-16" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        const categoryOf = (remittance: string) => (db.prepare("SELECT tc.category_id AS c FROM transactions_full t LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id WHERE t.account_id = ? AND t.remittance = ?").get(ids.giro, remittance) as { c: number | null }).c;
        expect(categoryOf("Kontoentgelt")).toBeNull();

        // The same payment, with more text once it is booked, does keep its category
        giroTxs = [tx({ amount: -500, status: "pending", remittance: "Automat Hauptstrasse", bookingDate: "2026-11-17", valueDate: null })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 3);
        const next = (db.prepare("SELECT id FROM transactions_full WHERE status = 'pending'").get() as { id: number }).id;
        await api("PUT", "/api/transactions/category", { ids: [next], categoryId: category });
        giroTxs = [tx({ amount: -500, remittance: "Automat Hauptstrasse 12", bookingDate: "2026-11-18" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 4);
        expect(categoryOf("Automat Hauptstrasse 12")).toBe(category);
    });

    it("keeps the ultimate party and the booking text; gegenseite: finds either name, umsatzart: the booking text", async () => {
        const { ids } = await setUpAccess();
        const rule = (await api<{ id: number }>("POST", "/api/categories", { name: "Einkauf", parentId: null, icon: "shopping-cart", color: "blue" })).body.id;
        await api("POST", "/api/rules", { query: "gegenseite:shop", categoryId: rule });
        giroTxs = [...giroTxs, tx({ amount: -2500, counterpartyName: "Landesbank Muster", ultimateParty: "Shop Muster", bookingText: "KARTENZAHLUNG", remittance: "Debitk. 1", bookingDate: "2026-11-13" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        type Listed = { id: number; counterpartyName: string; ultimateParty: string; bookingText: string; categoryId: number | null };
        const list = async (q?: string) => (await api<{ items: Listed[] }>("GET", `/api/transactions?scope=all&range=all${q ? `&q=${encodeURIComponent(q)}` : ""}`)).body.items;
        const card = (await list()).find((x) => x.counterpartyName === "Landesbank Muster");
        expect(card).toMatchObject({ ultimateParty: "Shop Muster", bookingText: "KARTENZAHLUNG", categoryId: rule });
        // Bookings without an ultimate party keep it empty
        expect((await list()).find((x) => x.counterpartyName === "Stadtwerke")).toMatchObject({ ultimateParty: "", bookingText: "" });
        for (const q of ["gegenseite:shop", "gegenseite:landesbank", "umsatzart:kartenzahlung", "art:karten*"]) expect((await list(q)).map((x) => x.id), q).toEqual([card!.id]);
        expect(await list("kartenzahlung")).toEqual([]);
        const { id } = (await api<{ id: number }>("POST", "/api/rules", { query: "umsatzart:kartenzahlung", categoryId: rule })).body;
        expect((await countedRules(api)).find((r) => r.id === id)!.hits).toBe(1);
    });

    it("marks fetched bookings as new for every user; a booked one stays read where its pending one was read", async () => {
        const ben = (await api<{ id: number }>("POST", "/api/users", { role: "admin", name: "Ben", password: "noch-ein-passwort", code: confirmCode(t, secret) })).body.id;
        const { ids } = await setUpAccess();
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        const db = t.vault.database;
        const unreadOf = (user: number) =>
            (db.prepare("SELECT t.counterparty_name AS name, t.status FROM transaction_unread u JOIN transactions_full t ON t.id = u.transaction_id WHERE u.user_id = ? ORDER BY t.id").all(user) as { name: string; status: string }[]).map((r) => `${r.name}:${r.status}`);
        expect(unreadOf(ben)).toEqual(["Muster GmbH:booked", "Stadtwerke:booked", "Anna:booked", "Kiosk:pending"]);
        expect((await api<{ total: number }>("GET", "/api/transactions/unread")).body.total).toBe(4);

        // Anna reads the pending booking; at the next fetch it is booked
        const pendingId = (db.prepare("SELECT id FROM transactions_full WHERE status = 'pending'").get() as { id: number }).id;
        await api("POST", "/api/transactions/read", { ids: [pendingId] });
        giroTxs = [...giroTxs.slice(0, 3), tx({ amount: -990, counterpartyName: "Kiosk", bookingDate: "2026-11-16" }), tx({ amount: -300, counterpartyName: "Bäcker", bookingDate: "2026-11-16" })];
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
        const anna = (await api<{ id: number }>("GET", "/api/auth/me")).body.id;
        expect(unreadOf(anna)).toEqual(["Muster GmbH:booked", "Stadtwerke:booked", "Anna:booked", "Bäcker:booked"]);
        expect(unreadOf(ben)).toEqual(["Muster GmbH:booked", "Stadtwerke:booked", "Anna:booked", "Kiosk:booked", "Bäcker:booked"]);
    });

    it("stops reporting accounts as new once they are ignored or detached", async () => {
        const { id, ids } = await setUpAccess();
        await api("POST", "/api/sync", {});
        expect((await waitFor((r) => r[0]?.status === "done"))[0]?.newAccounts).toEqual(["Zweitkonto"]);

        // Left out when offered again, and the savings account detached but kept
        await api("POST", `/api/bank-connections/${id}/login/accounts`);
        expect((await api("POST", `/api/bank-connections/${id}/accounts`, { accounts: [], ignore: [NEW.externalId] })).status).toBe(200);
        expect((await api("POST", `/api/accounts/${ids.savings}/detach`, { mode: "keep" })).status).toBe(200);
        const savings = (await api<{ id: number; kind: string; connectionId: number | null; balance: number }[]>("GET", "/api/accounts")).body.find((a) => a.id === ids.savings);
        // The last bank balance stays
        expect(savings).toMatchObject({ kind: "savings", connectionId: null, balance: 50000 });

        fc.received.length = 0;
        const [second] = (await api<Run[]>("POST", "/api/sync", {})).body;
        const run = (await waitFor((r) => r.some((x) => x.id === second?.id && x.status === "done"))).find((x) => x.id === second?.id);
        expect(run).toMatchObject({ newAccounts: [], missingAccounts: [] });
        expect(fc.received.filter((r) => r.route === "transactions").map((r) => r.body.account.iban)).toEqual([GIRO.iban]);
    });

    it("reports accounts the bank no longer lists", async () => {
        const { ids } = await setUpAccess();
        accountsAtBank = [GIRO, CARD];
        await api("POST", "/api/sync", {});
        const [run] = await waitFor((r) => r[0]?.status === "done");
        expect(run?.missingAccounts).toEqual([ids.savings]);
        expect(fc.received.filter((r) => r.route === "transactions").map((r) => r.body.account.iban)).toEqual([GIRO.iban]);
    });

    it("waits for a decoupled approval and for a TAN", async () => {
        const { ids } = await setUpAccess();
        const op = "22222222-2222-4222-8222-222222222222";
        let polls = 0;
        fc.on("transactions", () => ({ status: "approval", operationId: op, challenge: challenge(true) }));
        fc.on("operation", () => (++polls < 3 ? { status: "approval", operationId: op, challenge: challenge(true) } : { status: "done", data: { transactions: giroTxs }, state: "S5" }));
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "approval" && r[0].challenge?.decoupled === true);
        expect(t.ctx.sync.active()).toBe(true);
        await waitFor((r) => r[0]?.status === "done");
        expect(polls).toBe(3);
        expect(t.ctx.sync.active()).toBe(false);

        const tanOp = "33333333-3333-4333-8333-333333333333";
        fc.on("transactions", () => ({ status: "approval", operationId: tanOp, challenge: challenge(false) }));
        fc.on("operationTan", (b: { tan: string }, id) => (b.tan === "123456" && id === tanOp ? { status: "done", data: { transactions: [] }, state: "S6" } : { status: 422, json: { error: "bank_error", message: "TAN falsch" } }));
        await api("POST", "/api/sync", { accountId: ids.giro });
        const [waiting] = await waitFor((r) => r.some((x) => x.status === "approval" && x.challenge?.decoupled === false)).then((r) => r.filter((x) => x.status === "approval"));
        const after = await api<Run>("POST", `/api/sync/${waiting!.id}/tan`, { tan: "123456" });
        expect(after.status).toBe(200);
        await waitFor((r) => r.filter((x) => x.status === "done").length === 2);
    });

    it("fetches the bank accounts of an account group with its subgroups", async () => {
        const { ids } = await setUpAccess();
        const group = (await api<{ id: number }>("POST", "/api/account-groups", { name: "Sparen" })).body.id;
        const sub = (await api<{ id: number }>("POST", "/api/account-groups", { name: "Karten", parentId: group })).body.id;
        const empty = (await api<{ id: number }>("POST", "/api/account-groups", { name: "Bar" })).body.id;
        await api("POST", "/api/accounts", { name: "Bargeld", icon: "banknote", color: "green", groupId: empty, openingBalance: 0 });
        await place(ids.savings!, group);
        await place(ids.card!, sub);

        const started = await api<(Run & { accountIds: number[] })[]>("POST", "/api/sync", { groupId: group });
        expect(started.body.map((r) => r.accountIds)).toEqual([[ids.savings, ids.card].sort((a, b) => a! - b!)]);
        await waitFor((r) => r[0]?.status === "done");
        expect(txsOf(ids.giro!)).toEqual([]);
        expect(txsOf(ids.savings!)).toHaveLength(1);

        // Only offline accounts: nothing to fetch; an unknown group is refused
        expect((await api<Run[]>("POST", "/api/sync", { groupId: empty })).body).toEqual([]);
        expect((await api("POST", "/api/sync", { groupId: 9999 })).status).toBe(404);
    });

    it("leaves a login taken out of \"Alle abrufen\" out of a fetch without a target, but not out of a targeted one", async () => {
        const { id, ids } = await setUpAccess();
        const group = (await api<{ id: number }>("POST", "/api/account-groups", { name: "Sparen" })).body.id;
        await place(ids.savings!, group);
        const set = await api<{ inFetchAll: boolean }>("PUT", `/api/bank-connections/${id}/login/fetch-all`, { inFetchAll: false });
        expect(set.status).toBe(200);
        expect(set.body.inFetchAll).toBe(false);
        expect((await api<{ myLogin: { inFetchAll: boolean } }[]>("GET", "/api/bank-connections")).body[0]!.myLogin.inFetchAll).toBe(false);

        // Without a target: nothing, also for the orders alone
        expect((await api<Run[]>("POST", "/api/sync", {})).body).toEqual([]);
        expect((await api<Run[]>("POST", "/api/orders/fetch", {})).body).toEqual([]);
        // The access, a group or an account: fetched as before
        await api("POST", "/api/sync", { groupId: group });
        await waitFor((r) => r.length === 1 && r[0]!.status === "done");
        expect(txsOf(ids.savings!)).toHaveLength(1);
        await api("POST", "/api/sync", { connectionId: id });
        await waitFor((r) => r.length === 2 && r.every((x) => x.status === "done"));
        expect(txsOf(ids.giro!).length).toBeGreaterThan(0);

        await api("PUT", `/api/bank-connections/${id}/login/fetch-all`, { inFetchAll: true });
        expect((await api<Run[]>("POST", "/api/sync", {})).body).toHaveLength(1);
        await waitFor((r) => r.length === 3 && r.every((x) => x.status === "done"));
    });

    it("fetches the bank accounts of a list of accounts", async () => {
        const { ids } = await setUpAccess();
        const cash = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", icon: "banknote", color: "green", groupId: null, openingBalance: 0 })).body.id;
        const started = await api<(Run & { accountIds: number[] })[]>("POST", "/api/sync", { accountIds: [ids.card, ids.savings, cash] });
        expect(started.body.map((r) => r.accountIds)).toEqual([[ids.savings, ids.card].sort((a, b) => a! - b!)]);
        await waitFor((r) => r[0]?.status === "done");
        expect(txsOf(ids.giro!)).toEqual([]);
        // Only offline accounts: nothing to fetch
        expect((await api<Run[]>("POST", "/api/sync", { accountIds: [cash] })).body).toEqual([]);
    });

    it("leaves closed accounts out of every fetch", async () => {
        const { id, ids } = await setUpAccess();
        const group = (await api<{ id: number }>("POST", "/api/account-groups", { name: "Sparen" })).body.id;
        await place(ids.savings!, group);
        await api("POST", `/api/accounts/${ids.savings}/close`, { date: "2026-11-01" });
        // Closed and no longer listed by the bank: not reported as missing
        accountsAtBank = [GIRO, CARD];

        type Started = (Run & { accountIds: number[] })[];
        const rest = [ids.giro, ids.card].sort((a, b) => a! - b!);
        for (const req of [{}, { connectionId: id }]) {
            expect((await api<Started>("POST", "/api/sync", req)).body.map((r) => r.accountIds)).toEqual([rest]);
            const runs = await waitFor((r) => r.every((x) => x.status === "done"));
            expect(runs.map((r) => r.missingAccounts)).toEqual(runs.map(() => []));
        }
        expect(txsOf(ids.savings!)).toEqual([]);
        expect((await api<Started>("POST", "/api/sync", { groupId: group })).body).toEqual([]);
        expect(await api<{ error: string }>("POST", "/api/sync", { accountId: ids.savings })).toMatchObject({ status: 422, body: { error: "account_closed" } });

        // All of them closed: the login is not asked at all
        for (const x of rest) await api("POST", `/api/accounts/${x}/close`, { date: "2026-11-01" });
        const asked = fc.received.length;
        expect((await api<Started>("POST", "/api/sync", {})).body).toEqual([]);
        expect(fc.received.length).toBe(asked);

        // Open again: fetched as before
        accountsAtBank = [GIRO, SAVINGS, CARD];
        await api("POST", `/api/accounts/${ids.savings}/reopen`);
        expect((await api<Started>("POST", "/api/sync", {})).body.map((r) => r.accountIds)).toEqual([[ids.savings]]);
        await waitFor((r) => r.every((x) => x.status === "done"));
        expect(txsOf(ids.savings!)).toHaveLength(1);
    });

    it("skips an account closed while the fetch waits", async () => {
        const { ids } = await setUpAccess();
        fc.on("balances", () => ({ status: "approval", operationId: "00000000-0000-4000-8000-000000000001", challenge: challenge(false) }));
        fc.on("operationTan", () => ({ status: "done", data: { balances: [] }, state: "S2" }));
        await api("POST", "/api/sync", {});
        const [waiting] = await waitFor((r) => r[0]?.status === "approval");
        await api("POST", `/api/accounts/${ids.giro}/close`, { date: "2026-11-01" });
        await api("POST", `/api/sync/${waiting!.id}/tan`, { tan: "123456" });
        await waitFor((r) => r[0]?.status === "done");
        expect(txsOf(ids.giro!)).toEqual([]);
        expect(txsOf(ids.savings!)).toHaveLength(1);
    });

    it("needs the PIN of a login that does not store it, and refuses accounts without own login", async () => {
        const { id, ids } = await setUpAccess(false);
        await api("POST", "/api/sync", { accountId: ids.giro });
        const [failed] = await waitFor((r) => r[0]?.status === "error");
        expect(failed?.error).toBe("pin_required");
        await api("POST", "/api/sync", { accountId: ids.giro, pins: { [String(id)]: "1234" } });
        await waitFor((r) => r.some((x) => x.status === "done"));
        expect(fc.received.filter((r) => r.route === "transactions").at(-1)?.body.login.pin).toBe("1234");

        const offline = (await api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", icon: "banknote", color: "green", groupId: null, openingBalance: 0 })).body.id;
        expect((await api<{ error: string }>("POST", "/api/sync", { accountId: offline })).body.error).toBe("not_bank_account");
        t.vault.database.prepare("DELETE FROM bank_logins").run();
        expect((await api<{ error: string; message: string }>("POST", "/api/sync", { accountId: ids.giro })).body).toMatchObject({ error: "no_own_login", message: "Keine eigene Anmeldung bei Kreissparkasse Köln." });
    });
});

describe("what a fetch leaves out", () => {
    const answer = (extra: object) => fc.on("transactions", (b: { account: { iban: string } }) => ({ status: "done", data: { transactions: b.account.iban === GIRO.iban ? giroTxs : [], ...(b.account.iban === GIRO.iban ? extra : {}) }, state: "S3" }));
    const fetchGiro = async (accountId: number) => {
        const started = await api<Run[]>("POST", "/api/sync", { accountId });
        return (await waitFor((r) => r.some((x) => x.id === started.body[0]!.id && x.status === "done"))).find((x) => x.id === started.body[0]!.id)!;
    };
    const asked = () => (fc.received.filter((c) => c.route === "transactions").at(-1)!.body as { from?: string }).from;
    const detail = () => (t.vault.database.prepare("SELECT details AS detail FROM activity_log WHERE action = 'sync' ORDER BY id DESC LIMIT 1").get() as { detail: string }).detail;

    it("takes the rest over when bookings could not be read, and says how many are missing", async () => {
        const { ids } = await setUpAccess();
        answer({ unreadable: 2 });
        expect(await fetchGiro(ids.giro!)).toMatchObject({ newTransactions: 3, unreadable: 2, incompleteAccounts: [] });
        expect(detail()).toBe("3 neue Umsätze, 2 nicht lesbar");
    });

    it("keeps pending bookings and starts at the same day again after a part of an answer", async () => {
        const { ids } = await setUpAccess();
        await fetchGiro(ids.giro!);
        await fetchGiro(ids.giro!);
        const from = asked();
        expect(from).toBeDefined();
        const pending = () => txsOf(ids.giro!).filter((x) => x.status === "pending").map((x) => x.name);
        const all = giroTxs;
        giroTxs = [tx({ amount: -100, counterpartyName: "Neu", bookingDate: "2099-01-01", valueDate: null })];
        answer({ incomplete: true });
        expect(await fetchGiro(ids.giro!)).toMatchObject({ newTransactions: 1, incompleteAccounts: [ids.giro] });
        expect(pending()).toEqual(["Kiosk"]);
        // Cut off again: still from that day, however new the bookings are
        await fetchGiro(ids.giro!);
        expect(asked()).toBe(from);
        // The whole answer: the pending booking is the same one, and the next fetch starts as usual
        giroTxs = [...all, ...giroTxs];
        answer({});
        expect(await fetchGiro(ids.giro!)).toMatchObject({ newTransactions: 0, incompleteAccounts: [] });
        expect(asked()).toBe(from);
        expect(pending()).toEqual(["Kiosk"]);
        await fetchGiro(ids.giro!);
        expect(asked()! > from!).toBe(true);
    });

    it("keeps the stored orders when the bank sends only a part of the list", async () => {
        const withOrders = { ...GIRO, capabilities: { ...caps, standingOrders: true } };
        accountsAtBank = [withOrders, SAVINGS, CARD];
        const { ids } = await setUpAccess();
        const order = { bankOrderId: "D1", payeeName: "Vermieter", payeeIban: "DE89370400440532013000", payeeBic: null, amount: 85000, currency: "EUR", remittance: "Miete", endToEndId: null, canChange: true, canDelete: true, firstDate: "2026-01-01", unit: "month", every: 1, executionDay: 1, lastDate: null };
        fc.on("standingOrders", () => ({ status: "done", data: { orders: [order] }, state: "S5" }));
        await fetchGiro(ids.giro!);
        const stored = () => (t.vault.database.prepare("SELECT COUNT(*) AS n FROM standing_orders WHERE account_id = ?").get(ids.giro) as { n: number }).n;
        expect(stored()).toBe(1);
        fc.on("standingOrders", () => ({ status: 422, json: { error: "not_supported", message: "Die Bank hat die Liste der Aufträge nicht vollständig geliefert." } }));
        const run = await fetchGiro(ids.giro!) as Run & { ordersMessage: string | null };
        expect(run.ordersMessage).toContain("nicht vollständig");
        expect(stored()).toBe(1);
    });

    it("matches balances by the account they name, whatever their order, and leaves out unknown ones", async () => {
        // Same account number, told apart by the sub-account; neither has an IBAN
        const sub = (subAccount: string) => ({ ...GIRO, iban: null, accountNumber: "7654321", subAccount, externalId: `7654321/${subAccount}`, name: `Konto ${subAccount}` });
        accountsAtBank = [GIRO, SAVINGS, CARD, sub("00"), sub("01")];
        const { id, ids } = await setUpAccess();
        const taken = await api<{ created: number[] }>("POST", `/api/bank-connections/${id}/accounts`, { accounts: [{ externalId: "7654321/00" }, { externalId: "7654321/01" }] });
        const [sub0, sub1] = taken.body.created as [number, number];
        const balance = (externalId: string, booked: number) => ({ externalId, booked, currency: "EUR", date: "2026-11-15", pending: null, available: null, creditLine: null });
        fc.on("balances", () => ({
            status: "done",
            data: { balances: [balance("7654321/01", 101), balance("UNKNOWN", 999), balance(SAVINGS.externalId, 50000), balance("7654321/00", 100)] },
            state: "S2",
        }));
        await api("POST", "/api/sync", {});
        await waitFor((r) => r[0]?.status === "done");
        const stored = t.vault.database.prepare("SELECT account_id AS id, amount FROM balance_points WHERE account_id <> ? ORDER BY account_id").all(ids.card);
        expect(stored).toEqual([{ id: ids.savings, amount: 50000 }, { id: sub0, amount: 100 }, { id: sub1, amount: 101 }]);
    });

    it("leaves out bookings and a balance that are not in euro, and counts the bookings", async () => {
        const { ids } = await setUpAccess();
        await fetchGiro(ids.giro!);
        giroTxs = [...giroTxs, tx({ amount: -7777, currency: "USD", counterpartyName: "Shop", bookingDate: "2026-11-13" })];
        fc.on("balances", () => ({ status: "done", data: { balances: [{ externalId: GIRO.iban, booked: 999, currency: "USD", date: "2026-11-16", pending: null, available: null, creditLine: null }] }, state: "S2" }));
        expect(await fetchGiro(ids.giro!)).toMatchObject({ foreignCurrency: 1, noBalanceAccounts: [ids.giro] });
        expect(txsOf(ids.giro!).some((x) => x.amount === -7777)).toBe(false);
        expect(t.vault.database.prepare("SELECT COUNT(*) AS n FROM balance_points WHERE account_id = ? AND amount = 999").get(ids.giro)).toEqual({ n: 0 });
    });

    it("neither takes over nor reports an account in another currency", async () => {
        const dollar = { ...NEW, name: "Dollarkonto", currency: "USD" };
        accountsAtBank = [GIRO, SAVINGS, CARD, dollar];
        const { id, ids } = await setUpAccess();
        const offered = await api<{ data: { accounts: { externalId: string; supported: boolean }[] } }>("POST", `/api/bank-connections/${id}/login/accounts`);
        expect(offered.body.data.accounts.map((a) => a.supported)).toEqual([true, true, true, false]);
        const refused = await api<{ message: string }>("POST", `/api/bank-connections/${id}/accounts`, { accounts: [{ externalId: dollar.externalId }] });
        expect(refused.status).toBe(422);
        expect(refused.body.message).toContain("nur Konten in Euro");
        expect((await fetchGiro(ids.giro!)).newAccounts).toEqual([]);
    });

    it("no longer fetches an account in another currency an earlier version took over, and names it", async () => {
        const { ids } = await setUpAccess();
        t.vault.database.prepare("UPDATE accounts SET currency = 'USD' WHERE id = ?").run(ids.giro);
        expect(await fetchGiro(ids.giro!)).toMatchObject({ newTransactions: 0, foreignAccounts: [ids.giro] });
        expect(txsOf(ids.giro!)).toEqual([]);
    });
});

describe("fetchFrom", () => {
    it("takes the more recent of last fetch and newest booking, less two weeks", () => {
        expect(fetchFrom(null, null)).toBeUndefined();
        expect(fetchFrom("2026-06-20", null)).toBe("2026-06-06");
        expect(fetchFrom("2026-06-20", "2026-11-21T09:15:00.000Z")).toBe("2026-11-07");
        // A booking after the last fetch (stored before the update, or by an import taken over)
        expect(fetchFrom("2026-11-22", "2026-11-21T09:15:00.000Z")).toBe("2026-11-08");
        expect(fetchFrom(null, "2026-01-10T23:30:00.000Z")).toBe("2025-12-27");
    });
});

describe("waiting for a TAN", () => {
    it("gives up when nobody enters it, ends the operation and holds the server open no longer", async () => {
        const { ids } = await setUpAccess();
        t.ctx.sync = new SyncManager({ vault: t.ctx.vault, notify: t.ctx.events, connectors: t.ctx.connectors, clock: systemClock }, 20, 100);
        const opId = "44444444-4444-4444-8444-444444444444";
        fc.on("accounts", () => ({ status: "approval", operationId: opId, challenge: challenge(false) }));
        fc.on("cancelOperation", () => ({ ok: true }));
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "approval");
        expect(t.ctx.sync.active()).toBe(true);
        const [run] = await waitFor((r) => r[0]?.status === "error");
        expect(run).toMatchObject({ error: "expired", challenge: null });
        expect(t.ctx.sync.active()).toBe(false);
        expect(fc.received.filter((r) => r.route === "cancelOperation").map((r) => r.id)).toEqual([opId]);
        // Too late now: nothing waits for it any more
        expect((await api("POST", `/api/sync/${run!.id}/tan`, { tan: "123456" })).status).toBe(409);
    });
});

describe("when the server locks", () => {
    it("stops a fetch waiting for a TAN and forgets the runs", async () => {
        const { ids } = await setUpAccess();
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r[0]?.status === "done");
        const opId = "33333333-3333-4333-8333-333333333333";
        fc.on("accounts", () => ({ status: "approval", operationId: opId, challenge: challenge(false) }));
        fc.on("cancelOperation", () => ({ ok: true }));
        await api("POST", "/api/sync", { accountId: ids.giro });
        await waitFor((r) => r.some((x) => x.status === "approval"));
        expect(t.ctx.sync.active()).toBe(true);

        const again = await lockAndUnlock(t, secret);
        expect(t.ctx.sync.active()).toBe(false);
        expect((await again<Run[]>("GET", "/api/sync")).body).toEqual([]);
        for (let i = 0; i < 50 && !fc.received.some((r) => r.route === "cancelOperation"); i++) await new Promise((r) => setTimeout(r, 10));
        expect(fc.received.filter((r) => r.route === "cancelOperation").map((r) => r.id)).toEqual([opId]);
    });
});

describe("a stored PIN the bank refused", () => {
    const finished = (runs: Run[]) => runs.length > 0 && runs.every((r) => r.status === "done" || r.status === "error");
    const latest = async (body: object) => {
        const { body: started } = await api<Run[]>("POST", "/api/sync", body);
        const ids = started.map((r) => r.id);
        const runs = await waitFor((all) => finished(all.filter((r) => ids.includes(r.id))));
        return ids.map((id) => runs.find((r) => r.id === id)!);
    };
    const refused = { status: 422, json: { error: "pin_wrong", message: "PIN", bankCodes: [{ code: "9942", text: "PIN ungültig." }] } };

    it("goes to the bank once, not with every fetch, until it is entered anew; other accesses go on", async () => {
        const { id, ids } = await setUpAccess();
        const { body: other } = await api<{ id: number }>("POST", "/api/bank-connections", { blz: "10050000", fintsUrl: "https://other.example.invalid/fints" });
        await api("PUT", `/api/bank-connections/${other.id}/login`, { loginName: "other", pin: "1234", savePin: true });
        await api("PUT", `/api/bank-connections/${other.id}/login/tan-method`, { tanMethod: "923" });
        await api("POST", `/api/bank-connections/${other.id}/login/accounts`);
        await api("POST", `/api/bank-connections/${other.id}/accounts`, { accounts: [{ externalId: NEW.externalId }] });

        fc.on("accounts", (b: { login: { userId: string } }) => (b.login.userId === "other" ? { status: "done", data: { accounts: accountsAtBank }, state: "S1" } : refused));
        expect(await latest({ connectionId: id })).toMatchObject([{ status: "error", error: "pin_wrong" }]);
        const sent = () => fc.received.filter((r) => (r.body as { login?: { userId: string } } | undefined)?.login?.userId === "anna1234567").length;
        const before = sent();

        expect(await latest({ accountId: ids.giro })).toMatchObject([{ status: "error", error: "pin_wrong", message: expect.stringContaining("nicht noch einmal") }]);
        const all = await latest({});
        expect(all.map((r) => r.status).sort()).toEqual(["done", "error"]);
        expect(sent()).toBe(before);

        await api("PATCH", `/api/bank-connections/${id}/login`, { pin: "4567" });
        fc.on("accounts", () => ({ status: "done", data: { accounts: accountsAtBank }, state: "S1" }));
        expect(await latest({ connectionId: id })).toMatchObject([{ status: "done" }]);
    });

    it("that is not stored may be entered again", async () => {
        const { id } = await setUpAccess(false);
        fc.on("accounts", () => refused);
        expect(await latest({ connectionId: id, pins: { [id]: "falsch" } })).toMatchObject([{ status: "error", error: "pin_wrong" }]);
        fc.on("accounts", () => ({ status: "done", data: { accounts: accountsAtBank }, state: "S1" }));
        expect(await latest({ connectionId: id, pins: { [id]: "1234" } })).toMatchObject([{ status: "done" }]);
    });
});
