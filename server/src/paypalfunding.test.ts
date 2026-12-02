// Where the money of PayPal payments came from: the real Enable Banking connector embedded in the
// server, against the simulated Enable Banking with made-up bookings in the form PayPal sends.

import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEmbeddedConnector } from "@mbm/connector-enablebanking/embedded";
import { fakeEnableBanking, PAYPAL, paypalAccount, type FakeAccount, type FakeEnableBanking } from "@mbm/connector-enablebanking/testing";
import { ConnectorTransaction, type BankConnection, type CategoryList, type OfferedAccount, type Rule, type SyncRun } from "@mbm/shared";
import { applyFetch } from "./services/fetchimport.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

type Api = Awaited<ReturnType<typeof setUpSignedIn>>["api"];

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const APP_ID = randomUUID();
const credentials = { applicationId: APP_ID, privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const CALLBACK = "http://localhost/bank-callback";

/** The date `n` days before today. */
const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

type Party = { name?: string | null; contact_details?: { email_address?: string | null } | null } | null;
const booking = (ref: string, days: number, amount: string, dir: "DBIT" | "CRDT", sub: string, party: Party, status = "BOOK") => ({
    entry_reference: ref,
    transaction_amount: { currency: "EUR", amount },
    credit_debit_indicator: dir,
    status,
    transaction_date: ago(days),
    [dir === "DBIT" ? "creditor" : "debtor"]: party,
    bank_transaction_code: { code: "PAYMENT", sub_code: sub },
    remittance_information: [],
});
const PP = { name: "PayPal (Europe) S.a r.l. et Cie, S.C.A." };

let t: TestApp;
let eb: FakeEnableBanking;
let api: Api;
let account: FakeAccount;

beforeEach(async () => {
    account = { ...paypalAccount(), transactions: [], balances: [{ balance_amount: { currency: "EUR", amount: "0.00" }, balance_type: "XPCD", reference_date: null }] };
    eb = fakeEnableBanking({ applicationId: APP_ID, publicKey, aspsps: [PAYPAL], accounts: [account], redirectUrls: [CALLBACK] });
    t = await createTestApp({ connectors: { enablebanking: { embedded: true } } }, { loadEmbeddedConnectors: { enablebanking: () => createEmbeddedConnector({}, { client: { fetch: eb.fetch } }) } });
    ({ api } = await setUpSignedIn(t));
});
afterEach(() => t.close());

async function paypal(): Promise<number> {
    const conn = await api<BankConnection>("POST", "/api/psd2/connections", { aspsp: "PayPal", country: "DE" });
    const id = conn.body.id;
    await api("PUT", `/api/bank-connections/${id}/psd2-login`, { credentials });
    await api("POST", `/api/bank-connections/${id}/consent`, { redirectUrl: CALLBACK });
    expect((await api("POST", "/api/psd2/consent", eb.approve())).status).toBe(200);
    const offered = await api<{ data: { accounts: OfferedAccount[] } }>("POST", `/api/bank-connections/${id}/login/accounts`);
    const taken = await api<{ created: number[] }>("POST", `/api/bank-connections/${id}/accounts`, { accounts: [{ externalId: offered.body.data.accounts[0]!.externalId }] });
    return taken.body.created[0]!;
}

async function sync(): Promise<SyncRun> {
    const started = await api<SyncRun[]>("POST", "/api/sync", {});
    for (let i = 0; i < 200; i++) {
        const run = (await api<SyncRun[]>("GET", "/api/sync")).body.find((r) => r.id === started.body[0]!.id);
        if (run && run.status !== "running") {
            expect(run.status, JSON.stringify(run)).toBe("done");
            return run;
        }
        await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("run did not finish");
}

interface Row {
    id: number;
    d: string;
    amount: number;
    party: string;
    text: string;
    of: number | null;
    cat: string | null;
    src: string | null;
}
const rows = (accountId: number): Row[] =>
    t.vault.database
        .prepare(
            `SELECT t.id, t.booking_date AS d, t.amount, t.counterparty_name AS party, t.booking_text AS text, t.funding_of_id AS of, c.name AS cat, tc.source AS src
             FROM transactions t LEFT JOIN transaction_categories tc ON tc.transaction_id = t.id LEFT JOIN categories c ON c.id = tc.category_id
             WHERE t.account_id = ? ORDER BY t.booking_date, t.id`,
        )
        .all(accountId) as Row[];
const added = (accountId: number) => rows(accountId).filter((r) => r.of !== null);
const byText = (accountId: number, text: string) => rows(accountId).find((r) => r.text === text)!;

describe("where the money of PayPal payments came from", () => {
    it("adds debits and credits from the balance; rules give them and PayPal's own moves their category, which then count nowhere", async () => {
        const transfer = (await api<CategoryList>("GET", "/api/categories")).body.items.find((c) => c.name === "Umbuchung")!;
        for (const query of ['gegenseite:"Bankkonto oder Karte" ODER umsatzart:"später bezahlen"', 'umsatzart:auszahlung ODER umsatzart:"erstattung zu abgelehnter"'])
            expect((await api<Rule>("POST", "/api/rules", { query, categoryId: transfer.id })).status).toBe(200);
        account.transactions = [
            booking("R10", 20, "50.00", "DBIT", "LOAN", PP), // repayment of B
            booking("R9", 29, "12.00", "DBIT", "MONEY_TRANSFER", {}), // payout to the bank account
            booking("R8", 30, "12.00", "CRDT", "PAYMENT", { name: "Freundin Fiktiv" }),
            booking("R7", 39, "3.00", "DBIT", "PAYMENT", { name: "Bäckerei Probe" }),
            booking("R6", 40, "5.00", "CRDT", "REFUND", { name: "Shop A" }),
            booking("R5", 44, "15.00", "CRDT", "REFUND", { name: "Shop C" }), // gives back the rejected R4
            booking("R4", 45, "15.00", "DBIT", "PAYMENT", { name: "Shop C" }, "RJCT"),
            booking("R3", 50, "50.00", "DBIT", "PAYMENT", { name: "Möbel Muster" }), // B, with Pay in 30 days
            booking("R1", 60, "19.99", "DBIT", "PAYMENT", { name: "Shop A" }), // A, from outside
        ];
        const accountId = await paypal();
        await sync();

        const purchaseA = rows(accountId).find((r) => r.amount === -1999)!;
        const purchaseB = rows(accountId).find((r) => r.amount === -5000 && r.text === "Zahlung")!;
        const repayment = byText(accountId, "Rückzahlung Später bezahlen");
        expect(added(accountId).map(({ d, amount, party, text, of, cat, src }) => ({ d, amount, party, text, of, cat, src }))).toEqual([
            { d: ago(60), amount: 1999, party: "Bankkonto oder Karte", text: "Abbuchung", of: purchaseA.id, cat: "Umbuchung", src: "rule" },
            { d: ago(50), amount: 5000, party: "PayPal Später bezahlen", text: "Später bezahlen", of: purchaseB.id, cat: "Umbuchung", src: "rule" },
            // 15 + 5 − 3 + 12 − 12 = 17 in the balance, the rest of the repayment from outside
            { d: ago(20), amount: 3300, party: "Bankkonto oder Karte", text: "Abbuchung", of: repayment.id, cat: "Umbuchung", src: "rule" },
        ]);
        expect(repayment).toMatchObject({ cat: "Umbuchung", src: "rule", party: PP.name });
        expect(byText(accountId, "Auszahlung auf Bankkonto")).toMatchObject({ party: "Bankkonto", cat: "Umbuchung" });
        expect(byText(accountId, "Erstattung zu abgelehnter Zahlung")).toMatchObject({ amount: 1500, cat: "Umbuchung" });
        // The balance of 0 needs no opening balance any more
        expect(t.vault.database.prepare("SELECT opening_balance AS o FROM accounts WHERE id = ?").get(accountId)).toEqual({ o: 0 });

        // Counted: the purchases, the refund of A and the money received; nothing of the rest
        const cash = await api<{ income: number; expenses: number }>("GET", `/api/stats/cashflow?scope=all&from=${ago(70)}&to=${ago(0)}`);
        expect(cash.body).toMatchObject({ income: 1200 + 500, expenses: -(1999 + 5000 + 300) });

        // Added bookings are read; the payment shows its added booking and the other way round
        const list = await api<{ items: { id: number; fundingOfId: number | null; fundedById: number | null; unread: boolean }[] }>("GET", `/api/transactions?scope=account:${accountId}&range=all&limit=50`);
        const debitA = list.body.items.find((x) => x.fundingOfId === purchaseA.id)!;
        expect(debitA.unread).toBe(false);
        expect(list.body.items.find((x) => x.id === purchaseA.id)!.fundedById).toBe(debitA.id);

    });

    it("leaves added bookings and PayPal's own moves without a category until a rule run gives them one; one by hand stays", async () => {
        account.transactions = [
            booking("L", 10, "40.00", "DBIT", "LOAN", PP),
            booking("M", 12, "5.00", "DBIT", "MONEY_TRANSFER", {}),
            booking("P", 40, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" }),
            booking("Q", 45, "7.00", "DBIT", "PAYMENT", { name: "Shop A" }),
        ];
        const accountId = await paypal();
        await sync();
        expect(rows(accountId).every((r) => r.cat === null)).toBe(true);

        const cats = (await api<CategoryList>("GET", "/api/categories")).body.items;
        const [transfer, shopping] = ["Umbuchung", "Supermarkt"].map((n) => cats.find((c) => c.name === n)!);
        const forQ = added(accountId)[0]!;
        await api("PUT", "/api/transactions/category", { ids: [forQ.id], categoryId: shopping!.id });
        await api<Rule>("POST", "/api/rules", { query: 'gegenseite:Bankkonto ODER umsatzart:"später bezahlen"', categoryId: transfer!.id });
        const preview = (await api<{ planHash: string; items: { transactionId: number }[] }>("GET", "/api/rules/preview?mode=empty")).body;
        const loan = byText(accountId, "Rückzahlung Später bezahlen");
        for (const r of [...added(accountId).filter((x) => x.id !== forQ.id), loan, byText(accountId, "Auszahlung auf Bankkonto")])
            expect(preview.items.some((i) => i.transactionId === r.id), r.text).toBe(true);
        await api("POST", "/api/rules/apply", { mode: "empty", planHash: preview.planHash, deviations: [] });
        const [first, ...others] = added(accountId);
        expect(first).toMatchObject({ id: forQ.id, cat: "Supermarkt", src: "manual" });
        expect(others.length).toBeGreaterThan(0);
        for (const r of [...others, byText(accountId, "Rückzahlung Später bezahlen")]) expect(r, r.text).toMatchObject({ cat: "Umbuchung", src: "rule" });
    });

    it("takes the rule anew when a debit turns into Pay in 30 days, keeping a category by hand", async () => {
        const cats = (await api<CategoryList>("GET", "/api/categories")).body.items;
        const [transfer, shopping, fuel] = ["Umbuchung", "Supermarkt", "Tanken"].map((n) => cats.find((c) => c.name === n)!);
        await api<Rule>("POST", "/api/rules", { query: "umsatzart:abbuchung", categoryId: transfer!.id });
        await api<Rule>("POST", "/api/rules", { query: 'umsatzart:"später bezahlen"', categoryId: shopping!.id });
        account.transactions = [booking("P", 30, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" }), booking("O", 31, "60.00", "DBIT", "PAYMENT", { name: "Sofa Muster" })];
        const accountId = await paypal();
        await sync();
        expect(added(accountId).map((r) => [r.amount, r.cat, r.src])).toEqual([
            [6000, "Umbuchung", "rule"],
            [4000, "Umbuchung", "rule"],
        ]);
        await api("PUT", "/api/transactions/category", { ids: [added(accountId)[0]!.id], categoryId: fuel!.id });
        account.transactions.unshift(booking("L", 0, "40.00", "DBIT", "LOAN", PP), booking("K", 1, "60.00", "DBIT", "LOAN", PP));
        await sync();
        expect(added(accountId).slice(0, 2).map((r) => [r.amount, r.text, r.cat, r.src])).toEqual([
            [6000, "Später bezahlen", "Tanken", "manual"],
            [4000, "Später bezahlen", "Supermarkt", "rule"],
        ]);
    });

    it("turns the debit of a purchase into Pay in 30 days once its repayment comes, keeping the others", async () => {
        account.transactions = [booking("Q", 28, "10.00", "DBIT", "PAYMENT", { name: "Abo Dienst" }), booking("P", 30, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" })];
        const accountId = await paypal();
        await sync();
        const first = added(accountId);
        expect(first.map((r) => [r.amount, r.text])).toEqual([
            [4000, "Abbuchung"],
            [1000, "Abbuchung"],
        ]);

        account.transactions.unshift(booking("L", 0, "40.00", "DBIT", "LOAN", PP));
        await sync();
        const second = added(accountId);
        expect(second.map((r) => [r.d, r.amount, r.text])).toEqual([
            [ago(30), 4000, "Später bezahlen"],
            [ago(28), 1000, "Abbuchung"],
            [ago(0), 4000, "Abbuchung"],
        ]);
        // The debit for Q stays the same booking; the one for P turns into the credit in place
        expect(second[1]!.id).toBe(first[1]!.id);
        expect(second[0]!.id).toBe(first[0]!.id);
        expect(second[0]!.party).toBe("PayPal Später bezahlen");
    });

    it("leaves a purchase its debit where two of the same amount fit the repayment (a subscription)", async () => {
        account.transactions = [
            booking("L", 0, "9.99", "DBIT", "LOAN", PP),
            booking("S2", 27, "9.99", "DBIT", "PAYMENT", { name: "Abo" }),
            booking("S1", 31, "9.99", "DBIT", "PAYMENT", { name: "Abo" }),
        ];
        const accountId = await paypal();
        await sync();
        expect(added(accountId).map((r) => r.text)).toEqual(["Abbuchung", "Abbuchung", "Abbuchung"]);
    });

    it("gives bookings stored before the marks existed their marks with one fetch from the start", async () => {
        account.transactions = [booking("L", 10, "40.00", "DBIT", "LOAN", PP), booking("M", 12, "5.00", "DBIT", "MONEY_TRANSFER", {}), booking("P", 40, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" })];
        const accountId = await paypal();
        await sync();
        const db = t.vault.database;
        const cats = (await api<CategoryList>("GET", "/api/categories")).body.items;
        const shopping = cats.find((c) => c.name === "Supermarkt")!;
        // As an earlier version stored them: no marks, the old texts, a rule's or the user's category, nothing added
        db.exec(`UPDATE transactions SET raw = json_remove(raw, '$.transfer'), booking_text = 'Kredit' WHERE booking_text LIKE 'Rückzahlung%'`);
        db.exec(`UPDATE transactions SET raw = json_remove(raw, '$.transfer'), booking_text = 'Geldtransfer', counterparty_name = '' WHERE booking_text LIKE 'Auszahlung%'`);
        db.exec(`DELETE FROM transactions WHERE funding_of_id IS NOT NULL`);
        db.exec(`DELETE FROM transaction_categories`);
        const loanId = (db.prepare("SELECT id FROM transactions WHERE booking_text = 'Kredit'").get() as { id: number }).id;
        const payoutId = (db.prepare("SELECT id FROM transactions WHERE booking_text = 'Geldtransfer'").get() as { id: number }).id;
        db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, -4000, 'rule')").run(loanId, shopping.id);
        db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (?, ?, -500, 'manual')").run(payoutId, shopping.id);
        db.prepare("UPDATE accounts SET refetch_all = 1 WHERE id = ?").run(accountId);
        const before = db.prepare("SELECT count(*) AS n FROM transactions WHERE account_id = ?").get(accountId);

        await sync();
        expect(eb.calls.filter((c) => c.path.endsWith("/transactions")).at(-1)!.query).toEqual({ strategy: "longest" });
        expect(db.prepare("SELECT refetch_all AS r FROM accounts WHERE id = ?").get(accountId)).toEqual({ r: 0 });
        const loan = rows(accountId).find((r) => r.id === loanId)!;
        const payout = rows(accountId).find((r) => r.id === payoutId)!;
        // Categories stay, the rule's and the user's
        expect(loan).toMatchObject({ text: "Rückzahlung Später bezahlen", cat: "Supermarkt", src: "rule" });
        expect(payout).toMatchObject({ text: "Auszahlung auf Bankkonto", party: "Bankkonto", cat: "Supermarkt", src: "manual" });
        // Nothing came twice; the purchase got its credit, the repayment its debit
        expect(added(accountId).map((r) => r.text)).toEqual(["Später bezahlen", "Abbuchung"]);
        expect(db.prepare("SELECT count(*) AS n FROM transactions WHERE account_id = ? AND funding_of_id IS NULL").get(accountId)).toEqual(before);

        // The next fetch goes on from the newest booking again
        await sync();
        expect(eb.calls.filter((c) => c.path.endsWith("/transactions")).at(-1)!.query.date_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("keeps what the user changed or deleted of added bookings when they are worked out again", async () => {
        account.transactions = [booking("Q", 10, "10.00", "DBIT", "PAYMENT", { name: "Abo Dienst" }), booking("P", 30, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" })];
        const accountId = await paypal();
        await sync();
        const [forP, forQ] = added(accountId);
        expect([forP!.amount, forQ!.amount]).toEqual([4000, 1000]);
        expect((await api("PATCH", `/api/transactions/${forP!.id}`, { amount: 4500 })).status).toBe(200);
        expect((await api("DELETE", `/api/transactions/${forQ!.id}`)).status).toBe(200);

        // A new payment brings both into the window again
        account.transactions.unshift(booking("N", 0, "3.00", "DBIT", "PAYMENT", { name: "Kiosk" }));
        await sync();
        const db = t.vault.database;
        const state = db.prepare("SELECT id, amount, original_amount AS orig, deleted_at IS NOT NULL AS gone FROM transactions WHERE funding_of_id IS NOT NULL ORDER BY booking_date").all();
        expect(state).toEqual([
            { id: forP!.id, amount: 4500, orig: 4000, gone: 0 },
            { id: forQ!.id, amount: 1000, orig: null, gone: 1 },
            { id: expect.any(Number), amount: 300, orig: null, gone: 0 },
        ]);
        // The balance stays PayPal's
        expect((await api<{ id: number; balance: number }[]>("GET", "/api/accounts")).body.find((a) => a.id === accountId)!.balance).toBe(0);
    });

    it("works added bookings out from PayPal's values, not from changed or deleted payments", async () => {
        account.transactions = [booking("Q", 10, "10.00", "DBIT", "PAYMENT", { name: "Abo Dienst" }), booking("P", 30, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" })];
        const accountId = await paypal();
        await sync();
        const payments = rows(accountId).filter((r) => r.of === null);
        const [p, q] = payments;
        const [forP, forQ] = added(accountId);
        // P costs more and moves; what MBM added for it moves along. Q goes, with what MBM added for it.
        expect((await api("PATCH", `/api/transactions/${p!.id}`, { amount: -6000, bookingDate: ago(25) })).status).toBe(200);
        expect(rows(accountId).find((r) => r.id === forP!.id)!.d).toBe(ago(25));
        expect((await api("DELETE", `/api/transactions/${q!.id}`)).status).toBe(200);
        const db = t.vault.database;
        const deleted = () => (db.prepare("SELECT id FROM transactions WHERE deleted_at IS NOT NULL ORDER BY id").all() as { id: number }[]).map((r) => r.id);
        expect(deleted()).toEqual([q!.id, forQ!.id].sort((a, b) => a - b));

        account.transactions.unshift(booking("N", 0, "3.00", "DBIT", "PAYMENT", { name: "Kiosk" }));
        await sync();
        // From PayPal's values: 40 and 10 still came from outside, and so do the 3 of the new payment
        expect(added(accountId).map((r) => [r.d, r.amount])).toEqual([
            [ago(25), 4000],
            [ago(10), 1000],
            [ago(0), 300],
        ]);
        expect(deleted()).toEqual([q!.id, forQ!.id].sort((a, b) => a - b));
        expect((await api<{ id: number; balance: number }[]>("GET", "/api/accounts")).body.find((a) => a.id === accountId)!.balance).toBe(0);

        // Restoring Q brings back what MBM added for it
        expect((await api("POST", `/api/transactions/${q!.id}/restore`)).status).toBe(200);
        expect(deleted()).toEqual([]);
    });

    it("adds nothing to other accounts and nothing without a balance", async () => {
        account.transactions = [booking("A", 5, "19.99", "DBIT", "PAYMENT", { name: "Shop" })];
        account.balances = [];
        const accountId = await paypal();
        await sync();
        expect(added(accountId)).toEqual([]);
    });
});

describe("linking with the bank account", () => {
    const giro = () =>
        Number(
            t.vault.database.prepare("INSERT INTO accounts (kind, name, icon, color, position, created_at, iban) VALUES ('giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z', 'DE02370502990001234567')").run().lastInsertRowid,
        );
    const atBank = (days: number, amount: number, over: Record<string, unknown> = {}) => ({
        bookingDate: ago(days), valueDate: ago(days), amount, currency: "EUR", status: "booked", counterpartyName: "PayPal Europe S.a.r.l. et Cie S.C.A", ultimateParty: "", counterpartyIban: "LU89751000135104200E",
        counterpartyBic: null, remittance: "", endToEndId: null, mandateId: null, creditorId: null, bookingText: "", bankReference: null, isReturn: false, returnReason: "", ...over,
    });
    const fetched = (id: number, ...txs: unknown[]) => applyFetch(t.vault.database, id, ConnectorTransaction.array().parse(txs), null, null);
    /** The pairs, as the amount on the bank account and the kind of booking at PayPal. */
    const pairs = (bankAccount: number) =>
        t.vault.database
            .prepare(
                `SELECT g.amount, p.booking_text AS kind, p.amount AS back, g.counter_auto AS auto FROM transactions g JOIN transactions p ON p.id = g.counter_transaction_id
                 WHERE g.account_id = ? AND p.counter_transaction_id = g.id ORDER BY g.booking_date, g.id`,
            )
            .all(bankAccount) as { amount: number; kind: string; back: number; auto: number }[];
    const PAYMENT = () => booking("A", 10, "19.99", "DBIT", "PAYMENT", { name: "Spotify AB" });

    it.each(["PayPal first", "bank first"])("links an added debit with the bank's debit, %s", async (order) => {
        account.transactions = [PAYMENT()];
        const id = await paypal();
        const bank = giro();
        if (order === "PayPal first") await sync();
        fetched(bank, atBank(8, -1999));
        if (order !== "PayPal first") await sync();
        expect(pairs(bank)).toEqual([{ amount: -1999, kind: "Abbuchung", back: 1999, auto: 1 }]);
        // The payment itself stays what it is
        expect(t.vault.database.prepare("SELECT counter_transaction_id AS c FROM transactions WHERE account_id = ? AND amount = -1999").get(id)).toEqual({ c: null });
    });

    it("waits for the debit of PayPal: another booking of the same amount does not count", async () => {
        account.transactions = [PAYMENT()];
        await paypal();
        await sync();
        const bank = giro();
        fetched(bank, atBank(9, -1999, { counterpartyName: "Supermarkt", counterpartyIban: null }));
        expect(pairs(bank)).toEqual([]);
        fetched(bank, atBank(9, -1999, { counterpartyName: "Supermarkt", counterpartyIban: null }), atBank(8, -1999));
        expect(pairs(bank)).toHaveLength(1);
    });

    it("links a payout and the debit of a repayment, but no credit of Pay in 30 days", async () => {
        account.transactions = [
            booking("L", 5, "40.00", "DBIT", "LOAN", PP),
            booking("M", 7, "12.00", "DBIT", "MONEY_TRANSFER", {}),
            booking("N", 8, "12.00", "CRDT", "PAYMENT", { name: "Freundin Fiktiv" }),
            booking("P", 35, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" }),
        ];
        await paypal();
        await sync();
        const bank = giro();
        fetched(bank, atBank(33, -4000), atBank(6, 1200), atBank(3, -4000, { remittance: "Rückzahlung" }));
        expect(pairs(bank)).toEqual([
            { amount: 1200, kind: "Auszahlung auf Bankkonto", back: -1200, auto: 1 },
            { amount: -4000, kind: "Abbuchung", back: 4000, auto: 1 },
        ]);
    });

    it("lets the shop decide between two payments of one amount", async () => {
        account.transactions = [booking("B", 9, "9.99", "DBIT", "PAYMENT", { name: "Netflix B.V." }), booking("A", 10, "9.99", "DBIT", "PAYMENT", { name: "Spotify AB" })];
        await paypal();
        await sync();
        const bank = giro();
        fetched(bank, atBank(7, -999, { remittance: "Ihr Einkauf bei NETFLIX" }));
        const partner = t.vault.database
            .prepare("SELECT pay.counterparty_name AS shop FROM transactions g JOIN transactions p ON p.id = g.counter_transaction_id JOIN transactions pay ON pay.id = p.funding_of_id WHERE g.account_id = ?")
            .all(bank);
        expect(partner).toEqual([{ shop: "Netflix B.V." }]);
        // Without a shop the two stay open
        fetched(bank, atBank(7, -999, { remittance: "Ihr Einkauf bei NETFLIX" }), atBank(6, -999));
        expect(pairs(bank)).toHaveLength(2);
    });

    it("takes a pair apart when the debit turns into Pay in 30 days, and links the debit of the repayment", async () => {
        account.transactions = [booking("P", 33, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" })];
        await paypal();
        await sync();
        const bank = giro();
        // MBM could not know better yet: PayPal's debit of the same amount from another purchase
        fetched(bank, atBank(31, -4000));
        expect(pairs(bank)).toHaveLength(1);
        account.transactions.unshift(booking("L", 3, "40.00", "DBIT", "LOAN", PP));
        await sync();
        expect(pairs(bank)).toEqual([]);
        fetched(bank, atBank(31, -4000), atBank(1, -4000, { remittance: "Rückzahlung" }));
        expect(pairs(bank).map((p) => [p.amount, p.kind])).toEqual([[-4000, "Abbuchung"]]);
    });

    it("keeps a pair linked by hand when PayPal is worked out anew, and loses one whose debit goes", async () => {
        account.transactions = [booking("P", 33, "40.00", "DBIT", "PAYMENT", { name: "Möbel Muster" })];
        const id = await paypal();
        await sync();
        const bank = giro();
        fetched(bank, atBank(20, -4000)); // too late for MBM
        expect(pairs(bank)).toEqual([]);
        const debit = added(id)[0]!;
        const own = (t.vault.database.prepare("SELECT id FROM transactions WHERE account_id = ?").get(bank) as { id: number }).id;
        expect((await api("POST", `/api/transactions/${own}/counter/link`, { transactionId: debit.id })).status).toBe(200);
        account.transactions.unshift(booking("L", 3, "40.00", "DBIT", "LOAN", PP));
        await sync();
        expect(pairs(bank)).toEqual([{ amount: -4000, kind: "Später bezahlen", back: 4000, auto: 0 }]);
        t.vault.database.prepare("DELETE FROM transactions WHERE id = ?").run(debit.id);
        const list = (await api<{ items: { counterTransactionId: number | null; counterRole: string | null }[] }>("GET", `/api/transactions?scope=account:${bank}&range=all`)).body.items;
        expect(list).toMatchObject([{ counterTransactionId: null, counterRole: null }]);
    });

    it("looks for a new other side when the amount of a debit changes", async () => {
        // 5.00 are in the balance once the refund is known: the debit shrinks from 19.99 to 14.99
        account.transactions = [PAYMENT()];
        const id = await paypal();
        await sync();
        const bank = giro();
        fetched(bank, atBank(8, -1999));
        expect(pairs(bank)).toHaveLength(1);
        account.transactions.push(booking("R", 12, "5.00", "CRDT", "REFUND", { name: "Shop A" }));
        await sync();
        expect(added(id).map((r) => r.amount)).toEqual([1499]);
        expect(pairs(bank)).toEqual([]);
        fetched(bank, atBank(8, -1999), atBank(7, -1499));
        expect(pairs(bank).map((p) => [p.amount, p.back, p.auto])).toEqual([[-1499, 1499, 1]]);
    });
});
