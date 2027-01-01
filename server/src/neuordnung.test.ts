// Comparison data for the reordering of the database: an
// instance with invented data that holds every case the steps touch, and the answers of the routes
// that show them. Each step must give exactly these answers; where a step changes one on purpose, it
// updates __snapshots__/neuordnung.json and says why in its commit.
//
// The instance is built through services and routes only, never through SQL on the tables, so it
// stays the same while the tables change. Time stands still at NOW. Names, IBANs and amounts are
// invented; the IBANs carry the check digits 00 and are no real accounts.

import { randomBytes } from "node:crypto";
import { ConnectorAccount, ConnectorTransaction, madeInMbm, type CategoryList, type FundingModelView, type ImportRecord, type Rule, type Transaction, type TransactionList } from "@mbm/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createOfflineAccount } from "./services/accounts.js";
import { createConnection, createPsd2Connection, setConsent, setLogin, setPsd2Login, takeOverAccount } from "./services/bankaccess.js";
import { applyFetch } from "./services/fetchimport.js";
import { setFundingSource } from "./services/funding.js";
import { linkCounter } from "./services/counters.js";
import { assignCategory, createManual, deleteTransaction, reconcile, setCountingValues, setTransactionEdit } from "./services/transactions.js";
import { countedRules } from "./testing/rules.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

const NOW = new Date("2026-11-20T11:00:00Z");
const USER = 1;

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
const db = () => t.vault.database;
const ids: Record<string, number> = {};

const capabilities = (over: Record<string, boolean> = {}) => ({
    balance: true,
    transactions: true,
    cardTransactions: false,
    transfer: false,
    instantTransfer: false,
    standingOrders: false,
    scheduledTransfers: false,
    ...over,
});
const account = (externalId: string, name: string, kind: string, over: Record<string, unknown> = {}) =>
    ConnectorAccount.parse({ accountNumber: externalId, iban: null, externalId, name, owner: "Erika Muster", currency: "EUR", kind, capabilities: capabilities(), ...over });

const booking = (bookingDate: string, amount: number, counterpartyName: string, over: Record<string, unknown> = {}) => ({
    bookingDate,
    valueDate: bookingDate,
    amount,
    currency: "EUR",
    status: "booked",
    counterpartyName,
    ultimateParty: "",
    counterpartyIban: null,
    counterpartyBic: null,
    remittance: "",
    endToEndId: null,
    mandateId: null,
    creditorId: null,
    bookingText: amount < 0 ? "Lastschrift" : "Gutschrift",
    bankReference: null,
    isReturn: false,
    returnReason: "",
    ...over,
});
const balance = (externalId: string, booked: number, date: string) => ({ externalId, booked, currency: "EUR", date, pending: null, available: null, creditLine: null });
const fetch = (accountId: number, txs: ReturnType<typeof booking>[], booked: number, date: string, byReference = false) =>
    applyFetch(db(), accountId, ConnectorTransaction.array().parse(txs), balance("x", booked, date), USER, { byReference });

const items = async (query = "") => (await api<TransactionList>("GET", `/api/transactions?scope=all&range=all${query}`)).body.items;
const find = async (accountId: number, name: string, amount: number, query = ""): Promise<Transaction> => {
    const hit = (await items(query)).find((x) => x.accountId === accountId && x.counterpartyName === name && x.amount === amount);
    if (!hit) throw new Error(`no booking ${name} ${amount}`);
    return hit;
};

// ---------- The instance ----------

async function build(): Promise<void> {
    const categories = (await api<CategoryList>("GET", "/api/categories")).body.items;
    const category = (name: string): number => {
        const hit = categories.find((c) => c.name === name);
        if (!hit) throw new Error(`no category ${name}`);
        return hit.id;
    };

    // A FinTS bank with a current account and a credit card
    const fints = createConnection(db(), { blz: "12030000", fintsUrl: "https://fints.example/", bankName: "Beispielbank" }, null).id;
    const fintsLogin = setLogin(db(), fints, USER, randomBytes(32), { loginName: "erika1234", pin: "0000" }, true).id;
    ids.giro = takeOverAccount(db(), fints, fintsLogin, account("DE00120300000000000001", "Girokonto", "giro", { iban: "DE00120300000000000001" }), {}).accountId;
    ids.card = takeOverAccount(db(), fints, fintsLogin, account("4111000000000001", "Kreditkarte", "credit_card"), {}).accountId;

    // PayPal over PSD2: one consent per account
    const psd2 = createPsd2Connection(db(), { aspsp: "PayPal", country: "DE" }).id;
    const psd2Key = randomBytes(32);
    const psd2Login = setPsd2Login(db(), psd2, USER, psd2Key, { applicationId: "app-00000001", privateKey: "key" }).id;
    const paypalAccount = account("PP-1", "PayPal", "giro", { capabilities: capabilities({ restatesBookings: true }), consentUntil: "2027-02-15T00:00:00.000Z" });
    ids.paypal = takeOverAccount(db(), psd2, psd2Login, paypalAccount, {}).accountId;
    setConsent(db(), psd2Login, psd2Key, { state: "state", validUntil: "2027-02-20T00:00:00.000Z", accounts: [paypalAccount] });

    // An offline account with an opening balance
    ids.cash = createOfflineAccount(db(), { name: "Bargeld", icon: "wallet", color: "teal", openingBalance: 15000 });

    // Rules: a category, and counter bookings in PayPal for its debits that find the payment
    const rule = async (body: object) => {
        const r = await api<Rule>("POST", "/api/rules", body);
        if (r.status !== 200) throw new Error(JSON.stringify(r.body));
        return r.body.id;
    };
    ids.ruleCategory = await rule({ name: "Lebensmittel", query: "gegenseite:supermarkt", categoryId: category("Supermarkt") });
    ids.ruleCreate = await rule({
        name: "PayPal-Lastschriften",
        query: "gegenseite:paypal",
        accountIds: [ids.giro],
        extracts: [{ id: "a", input: { field: "remittance" }, type: "pattern", pattern: "Ihr Einkauf bei {haendler:wort}" }],
        create: { accountId: ids.paypal, matchQuery: "konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1" },
    });
    ids.ruleScoped = await rule({ name: "Bargeld", query: "betrag:<0", accountIds: [ids.cash], categoryId: category("Bargeld") });

    // PayPal first, so the debits in the current account find their payments
    fetch(
        ids.paypal,
        [
            booking("2026-11-02", -1999, "Spielwerk", { bookingText: "Zahlung", bankReference: "P1" }),
            booking("2026-09-01", -8000, "Gartenwelt", { bookingText: "Zahlung", bankReference: "K1" }),
            booking("2026-10-01", -8000, "PayPal", { bookingText: "Rückzahlung", transfer: "repayment", bankReference: "R1" }),
            booking("2026-10-12", -2750, "Buchladen", { bookingText: "Zahlung", declined: "rejected", bankReference: "A1" }),
            booking("2026-10-20", 2750, "Buchladen", { bookingText: "Erstattung", refund: true, bankReference: "A2" }),
            booking("2026-10-25", -4200, "Modehaus", { bookingText: "Zahlung", bankReference: "M1" }),
        ],
        6000,
        "2026-11-15",
        true,
    );

    // The current account: salary, groceries, PayPal debits (one paid a payment, one comes back with
    // the second fetch), a card settlement, a debit and its return, a pending booking
    fetch(
        ids.giro,
        [
            booking("2026-10-01", 250000, "Arbeitgeber GmbH", { remittance: "Gehalt Oktober", counterpartyIban: "DE00500000000000000002" }),
            booking("2026-10-02", -5000, "Supermarkt Nord", { bookingText: "Kartenzahlung" }),
            booking("2026-11-03", -1999, "PayPal Europe", { remittance: "1040000000001 PP.1234.PP . Spielwerk, Ihr Einkauf bei Spielwerk", mandateId: "PPM-1", creditorId: "LU00ZZZ0000000000000000001" }),
            booking("2026-11-05", -1500, "PayPal Europe", { remittance: "1040000000002 PP.1234.PP . Teeladen, Ihr Einkauf bei Teeladen", mandateId: "PPM-1", creditorId: "LU00ZZZ0000000000000000001" }),
            booking("2026-10-10", -12000, "Kartenabrechnung", { remittance: "Kreditkarte Oktober" }),
            booking("2026-10-12", -3000, "Stadtwerke", { mandateId: "SW-77", creditorId: "DE00ZZZ00000000001", remittance: "Abschlag Strom" }),
            booking("2026-10-15", 3000, "Stadtwerke", { mandateId: "SW-77", creditorId: "DE00ZZZ00000000001", isReturn: true, returnReason: "MD06", bookingText: "Rücklastschrift" }),
            booking("2026-10-18", -2500, "Supermarkt Süd", { bookingText: "Kartenzahlung" }),
            booking("2026-10-20", -899, "Streamingdienst", { mandateId: "ST-1", creditorId: "DE00ZZZ00000000002" }),
            booking("2026-11-14", -4500, "Tankstelle", { status: "pending", bookingText: "Kartenzahlung" }),
        ],
        225000,
        "2026-11-15",
    );

    // The credit card and its settlement in the current account, linked by hand
    fetch(
        ids.card,
        [
            booking("2026-10-03", -12000, "Elektromarkt", { bookingText: "Kartenumsatz" }),
            booking("2026-10-10", 12000, "Ausgleich Kartenkonto", { bookingText: "Gutschrift" }),
        ],
        0,
        "2026-11-15",
    );
    linkCounter(db(), (await find(ids.giro, "Kartenabrechnung", -12000)).id, (await find(ids.card, "Ausgleich Kartenkonto", 12000)).id);

    // What users change: a name, a category, an amount and a day, a deleted booking, a booking by hand
    const groceries = await find(ids.giro, "Supermarkt Süd", -2500);
    setTransactionEdit(db(), groceries.id, "counterparty", "Supermarkt");
    const streaming = await find(ids.giro, "Streamingdienst", -899);
    assignCategory(db(), [streaming.id], category("Streaming & Musik"));
    setCountingValues(db(), streaming.id, -999, "2026-10-21");
    const pending = await find(ids.giro, "Tankstelle", -4500);
    assignCategory(db(), [pending.id], category("Tanken"));
    deleteTransaction(db(), (await find(ids.giro, "Supermarkt Nord", -5000)).id);
    createManual(db(), ids.giro, { bookingDate: "2026-11-16", amount: -2000, counterpartyName: "Bäckerei", remittance: "bar bezahlt", status: "booked", categoryId: null }, USER);

    // The offline account: bookings by hand, a booking to the current account, a balance check
    createManual(db(), ids.cash, { bookingDate: "2026-10-03", amount: -1250, counterpartyName: "Wochenmarkt", remittance: "", status: "booked", categoryId: null }, USER);
    createManual(db(), ids.cash, { bookingDate: "2026-10-09", amount: -800, counterpartyName: "Kiosk", remittance: "", status: "booked", categoryId: null }, USER);
    reconcile(db(), ids.cash, "2026-10-31", 12000, USER);

    // The matcher: the user sets another origin than the matcher chose, which throws its decision out
    const fashion = await find(ids.paypal, "Modehaus", -4200);
    setFundingSource(db(), fashion.id, "debit", USER);

    // CSV files: one for the offline account, one with a booking the next fetch of the bank brings
    const csv = (rows: string[]) => ["Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck", ...rows].join("\n");
    const imported = async (accountId: number, fileName: string, content: string) => {
        const r = await api("POST", `/api/accounts/${accountId}/import`, { fileName, content });
        if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    };
    await imported(ids.cash, "bargeld.csv", csv(["12.10.2026;-15,00;Flohmarkt;Lampe", "14.10.2026;-4,20;Eisdiele;"]));
    await imported(ids.giro, "giro.csv", csv(["18.11.2026;-60,00;Supermarkt Nord;Einkauf"]));

    // A second fetch of the current account: the pending booking comes booked, the imported booking is
    // taken over, the second PayPal debit comes back (its counter booking goes), the balance moves
    fetch(
        ids.giro,
        [
            booking("2026-10-01", 250000, "Arbeitgeber GmbH", { remittance: "Gehalt Oktober", counterpartyIban: "DE00500000000000000002" }),
            booking("2026-11-15", -4500, "Tankstelle", { bookingText: "Kartenzahlung" }),
            booking("2026-11-08", 1500, "PayPal Europe", { mandateId: "PPM-1", creditorId: "LU00ZZZ0000000000000000001", isReturn: true, returnReason: "MD06", bookingText: "Rücklastschrift" }),
            booking("2026-11-18", -6000, "Supermarkt Nord", { bookingText: "Kartenzahlung", remittance: "Einkauf" }),
        ],
        214500,
        "2026-11-19",
    );
}

// ---------- The answers ----------

async function answers(): Promise<Record<string, unknown>> {
    const get = async (url: string) => {
        const r = await api("GET", url);
        if (r.status !== 200) throw new Error(`${url}: ${r.status} ${JSON.stringify(r.body)}`);
        return r.body;
    };
    const out: Record<string, unknown> = {
        accounts: await get("/api/accounts"),
        transactions: await get("/api/transactions?scope=all&range=all"),
        deletedTransactions: await get("/api/transactions?scope=all&range=all&deleted=true"),
        unread: await get("/api/transactions/unread"),
        connections: await get("/api/bank-connections"),
        rules: await countedRules(api),
        categories: await get("/api/categories"),
        fundingSummary: await get("/api/funding"),
        counterLinks: await get("/api/counter-links/summary"),
        series: await get("/api/stats/series?scope=all&from=2026-09-01&to=2026-11-20"),
    };
    for (const [name, id] of Object.entries({ giro: ids.giro, card: ids.card, paypal: ids.paypal, cash: ids.cash })) {
        out[`reconciliation.${name}`] = await get(`/api/accounts/${id}/reconciliation`);
        out[`series.${name}`] = await get(`/api/stats/series?scope=account:${id}&from=2026-09-01&to=2026-11-20`);
    }
    out["funding.paypal"] = await get(`/api/accounts/${ids.paypal}/funding`);
    out["fundingSettings.paypal"] = await get(`/api/accounts/${ids.paypal}/funding-settings`);
    out["fundingModel.paypal"] = await get(`/api/accounts/${ids.paypal}/funding-model`);
    out["paypalTemplates.paypal"] = await get(`/api/accounts/${ids.paypal}/paypal-templates`);
    out.imports = await get("/api/imports");
    return out;
}

beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t, "Erika", "sehr-geheimes-passwort", { defaultCategories: true, defaultAccountGroups: false }));
    await build();
});

afterAll(async () => {
    await t.close();
    vi.useRealTimers();
});

describe("comparison data for the reordering of the database", () => {
    it("holds every case the steps touch", async () => {
        const all = await items();
        const has = (pred: (x: Transaction) => boolean) => all.some(pred);
        // Step 4: a pair linked by hand, one made by a rule, a linked return, a counter booking with its payment
        expect(has((x) => x.counter !== null && x.accountId === ids.card)).toBe(true);
        expect(has((x) => x.accountId === ids.paypal && madeInMbm(x.source) && x.counter?.rule != null)).toBe(true);
        expect(has((x) => x.returnOfId !== null)).toBe(true);
        expect(has((x) => x.paidId !== null)).toBe(true);
        expect(has((x) => x.counterDropped !== null)).toBe(true);
        // Step 3: the matcher booked a credit and a settlement, and the user decided once
        expect(has((x) => x.bookingText === "Kredit")).toBe(true);
        expect(has((x) => x.bookingText === "Ausgleich")).toBe(true);
        // Step 5: a changed amount, an edited name, a deleted booking, a booking by hand, a balance check
        expect(has((x) => x.original !== null)).toBe(true);
        expect(has((x) => x.edits.counterparty?.value === "Supermarkt")).toBe(true);
        expect((await items("&deleted=true")).length).toBeGreaterThan(0);
        expect(has((x) => x.counterpartyName === "Saldo-Abgleich")).toBe(true);
        expect(has((x) => x.importId !== null)).toBe(true);
        // ... and a decision the user threw out, which the matcher learns from
        expect((await api<FundingModelView>("GET", `/api/accounts/${ids.paypal}/funding-model`)).body.corrections).toBe(1);
        // ... and the bank took over a booking from a CSV file
        expect((await api<ImportRecord[]>("GET", "/api/imports")).body.find((i) => i.fileName === "giro.csv")).toMatchObject({ imported: 1, remaining: 0 });
    });

    it("gives the same answers as before the reordering", async () => {
        // An ident is random: the same answers with it as a word
        const json = `${JSON.stringify(await answers(), (key, value: unknown) => (key === "ident" ? "zufällig" : value), 2)}\n`;
        await expect(json).toMatchFileSnapshot("./__snapshots__/neuordnung.json");
    });
});
