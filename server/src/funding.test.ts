// The matcher for the origin of payments in the server: a fetch runs it,
// it keeps its decisions and books what follows; corrections of the user stay and are not undone.
// On a FinTS account here: the matcher knows no bank (G1).

import { ConnectorTransaction, type FundingModelView, type FundingOverview, type FundingSettingsData, type FundingSummary, type Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { fundingExamples, retryFunding, runAccountFunding, setFundingRefund, setFundingRepayment, setFundingSource } from "./services/funding.js";
import { fundingModel, resetFundingLearning } from "./services/fundingview.js";
import { createConnection } from "./services/bankaccess.js";
import { entryOf, readDecisions, setDecisionState, setEntry, writeCase, type FundingDecision } from "./services/fundingstore.js";
import { outdatedFunding } from "./testing/fundingCheck.js";
import { confirmCode, createTestApp, setUpSignedIn, signInCreatedUser, type TestApp } from "./testing/testApp.js";
import { setBankBalance } from "./testing/accounts.js";
import { counterOf } from "./services/linkstore.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
let annaSecret: string;
const NOW = "2026-11-01T00:00:00Z";
const db = () => t.vault.database;
let account: number;
const BALANCE = 10000;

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
    bookingText: amount < 0 ? "Zahlung" : "Erstattung",
    bankReference: null,
    isReturn: false,
    returnReason: "",
    ...over,
});
const repayment = (bookingDate: string, amount: number, ref: string) => tx(bookingDate, amount, "PayPal", { transfer: "repayment", bookingText: "Rückzahlung", bankReference: ref });
const balance = (booked = BALANCE) => ({ externalId: "G", booked, currency: "EUR", date: "2026-11-01", pending: null, available: null, creditLine: null });
const fetched = (txs: ReturnType<typeof tx>[], booked = BALANCE) => applyFetch(db(), account, ConnectorTransaction.array().parse(txs), balance(booked), null, { byReference: true });

interface Entry {
    id: number;
    forId: number;
    amount: number;
    text: string;
    decision: number | null;
}
/** MBM's own bookings in the account: settlements and credits. */
const entries = () =>
    db().prepare(`SELECT t.id, ${counterOf("t")} AS forId, t.amount, t.booking_text AS text, ${entryOf("t")} AS decision FROM transactions_full t WHERE t.account_id = ? AND t.source NOT IN ('bank', 'import') ORDER BY t.id`).all(account) as Entry[];
const bankId = (name: string, amount: number) => (db().prepare("SELECT id FROM transactions_full WHERE account_id = ? AND source = 'bank' AND counterparty_name = ? AND amount = ?").get(account, name, amount) as { id: number }).id;
/** The decisions of the account, under short names. */
const decisions = () =>
    readDecisions(db(), "d.account_id = ?", account).map((d) => ({
        id: d.id,
        payment: d.paymentId,
        refunds: d.refundIds,
        repayment: d.repaymentId,
        source: d.source,
        state: d.state,
        by: d.madeBy,
        open: d.open,
        prior: d.priorOnly,
        stale: d.stale,
        rejections: d.rejections,
    }));
const SOURCE = { part: "source", transactionId: null } as const;
const active = () => decisions().filter((d) => d.state === "active");
/** The account's balance as MBM shows it, without the bank's pending bookings: the bank's booked balance. */
const balanceByMbm = () =>
    (
        db()
            .prepare(
                `SELECT b.balance - (SELECT COALESCE(SUM(amount), 0) FROM transactions_full WHERE account_id = b.account_id AND deleted_at IS NULL AND source = 'bank' AND status = 'pending') AS b
                 FROM account_balances b WHERE b.account_id = ?`,
            )
            .get(account) as { b: number }
    ).b;
const run = () => runAccountFunding(db(), account, "2026-12-06");

beforeEach(async () => {
    t = await createTestApp();
    ({ api, secret: annaSecret } = await setUpSignedIn(t));
    const conn = Number(
        createConnection(db(), { blz: "37050299", fintsUrl: "https://bank.example/", bankName: "Testbank" }, null).id,
    );
    account = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'G', 'giro', 'PayPal', 'wallet', 'blue', 0, ?)").run(conn, NOW).lastInsertRowid);
});

afterEach(async () => {
    await t.close();
});

describe("a fetch runs the matcher", () => {
    it("books the credit of a purchase its repayment pays, named Kredit, and keeps the bank's balance", async () => {
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const k = bankId("Gartenwelt", -8000);
        expect(entries()).toEqual([{ id: expect.any(Number), forId: k, amount: 8000, text: "Kredit", decision: active()[0]!.id }]);
        expect(active()).toEqual([expect.objectContaining({ payment: k, repayment: bankId("PayPal", -8000), source: "credit", by: "auto", open: false, prior: false })]);
        expect(balanceByMbm()).toBe(BALANCE);
        const items = (await api<{ items: Transaction[] }>("GET", "/api/transactions?scope=all&range=all")).body.items;
        expect(items.find((i) => i.id === k)).toMatchObject({ counter: { made: "other", origin: "matcher" } });
        expect(items.find((i) => i.bookingText === "Kredit")).toMatchObject({ counter: { made: "self", origin: "matcher" }, source: "matcher", amount: 8000 });
        // The matcher made it: the API calls it a booking by hand, its record says who
        expect(db().prepare("SELECT source FROM transactions_full WHERE id = ?").get(entries()[0]!.id)).toEqual({ source: "matcher" });
    });

    it("settles a rejected payment and its refund in one case, as 0033 did, and changes nothing on the next run", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        const before = entries();
        expect(before.map((e) => [e.amount, e.text])).toEqual([
            [2750, "Ausgleich"],
            [-2750, "Ausgleich"],
        ]);
        expect(active()).toEqual([expect.objectContaining({ payment: bankId("Gartenwelt", -2750), refunds: [bankId("Gartenwelt", 2750)], source: "settled" })]);
        expect(run()).toMatchObject({ decided: 0, replaced: 0, booked: 0, removed: 0 });
        expect(entries()).toEqual(before);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("takes over the decisions of migration 0034 without booking anew", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        // As the migration leaves it: one decision per settled booking, on the start knowledge
        const [pay, ref] = [bankId("Gartenwelt", -2750), bankId("Gartenwelt", 2750)];
        db().prepare("DELETE FROM funding_decisions").run();
        const add = db().prepare("INSERT INTO funding_decisions (account_id, source, made_by, confidence, prior_only, model_version, created_at, changed_at) VALUES (?, 'settled', 'auto', 1000, 1, 1, ?, ?)");
        const d1 = Number(add.run(account, NOW, NOW).lastInsertRowid);
        const d2 = Number(add.run(account, NOW, NOW).lastInsertRowid);
        writeCase(db(), d1, { paymentId: pay, refundIds: [], repaymentId: null });
        writeCase(db(), d2, { paymentId: null, refundIds: [ref], repaymentId: null });
        const entryFor = (forId: number) => (db().prepare(`SELECT t.id FROM transactions_full t WHERE ${counterOf("t")} = ? AND t.source NOT IN ('bank', 'import')`).get(forId) as { id: number }).id;
        setEntry(db(), entryFor(pay), d1);
        setEntry(db(), entryFor(ref), d2);
        const ids = entries().map((e) => e.id);
        expect(run()).toMatchObject({ booked: 0, removed: 0, replaced: 2 });
        expect(entries().map((e) => e.id)).toEqual(ids);
        expect(active()).toEqual([expect.objectContaining({ payment: pay, refunds: [ref], source: "settled" })]);
        expect(new Set(entries().map((e) => e.decision))).toEqual(new Set([active()[0]!.id]));
    });

    it("renames a settled purchase to a credit once its repayment comes, with the same bookings", () => {
        fetched([tx("2026-09-01", -50000, "Big Shop", { declined: "rejected", bankReference: "K1" }), tx("2026-09-11", 40000, "Big Shop", { refund: true, bankReference: "E1" })]);
        const ids = entries().map((e) => e.id);
        fetched([tx("2026-09-01", -50000, "Big Shop", { declined: "rejected", bankReference: "K1" }), tx("2026-09-11", 40000, "Big Shop", { refund: true, bankReference: "E1" }), repayment("2026-10-01", -10000, "R1")]);
        expect(entries().map((e) => [e.id, e.text])).toEqual([
            [ids[0], "Kredit"],
            [ids[1], "Ausgleich"],
        ]);
        expect(active()).toEqual([expect.objectContaining({ source: "credit", repayment: bankId("PayPal", -10000) })]);
    });

    it("leaves accounts without a bank balance alone", () => {
        applyFetch(db(), account, ConnectorTransaction.array().parse([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected" })]), null, null);
        expect(entries()).toEqual([]);
        expect(run()).toBeNull();
    });
});

describe("corrections of the user", () => {
    it("keeps a credit the user deleted away, and counts its decision as thrown out", async () => {
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const [credit] = entries();
        expect((await api("DELETE", `/api/transactions/${credit!.id}`)).status).toBe(200);
        expect(decisions()[0]).toMatchObject({ state: "rejected", rejections: [{ part: "entry", transactionId: bankId("Gartenwelt", -8000) }] });
        run();
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        expect(entries()).toEqual([]);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("keeps a settlement the user separated as theirs, and books no other", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const pay = bankId("Gartenwelt", -2750);
        expect((await api("DELETE", `/api/transactions/${pay}/counter?mode=keep`)).status).toBe(200);
        run();
        expect(entries()).toEqual([expect.objectContaining({ forId: null, decision: null, amount: 2750 })]);
        expect(db().prepare("SELECT source FROM transactions_full WHERE id = ?").get(entries()[0]!.id)).toEqual({ source: "manual" });
    });

    it("lets the settlement go with the payment the user deletes and assesses the case again, without learning", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const k = bankId("Gartenwelt", -2750);
        await api("DELETE", `/api/transactions/${k}`);
        expect(entries()).toEqual([]);
        expect(decisions()[0]).toMatchObject({ state: "replaced", rejections: [] });
        expect(active()).toEqual([]);
        // Restored, it gets its settlement back
        await api("POST", `/api/transactions/${k}/restore`);
        expect(entries()).toEqual([expect.objectContaining({ forId: k, amount: 2750 })]);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("books nothing for a payment the user linked by hand", async () => {
        applyFetch(db(), account, ConnectorTransaction.array().parse([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-13", 2750, "Zurück", { bookingText: "Gutschrift", bankReference: "A2" })]), null, null);
        setBankBalance(db(), account, BALANCE, NOW.slice(0, 10), NOW);
        const pay = bankId("Gartenwelt", -2750);
        expect((await api("POST", `/api/transactions/${pay}/counter/link`, { transactionId: bankId("Zurück", 2750) })).status).toBe(200);
        expect(entries()).toEqual([]);
        // The link ran the matcher itself: nothing left for another run
        expect(outdatedFunding(db())).toEqual([]);
    });

    it("never changes what the user decided: a payment from the balance gets no settlement", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const pay = bankId("Gartenwelt", -2750);
        for (const d of active()) setDecisionState(db(), d.id, "rejected", [SOURCE]);
        const mine = Number(
            db().prepare("INSERT INTO funding_decisions (account_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES (?, 'balance', 'user', 1000, 1, ?, ?)").run(account, NOW, NOW).lastInsertRowid,
        );
        writeCase(db(), mine, { paymentId: pay, refundIds: [], repaymentId: null });
        run();
        expect(entries()).toEqual([]);
        expect(active()).toEqual([expect.objectContaining({ payment: pay, source: "balance", by: "user" })]);
        expect(balanceByMbm()).toBe(BALANCE);
    });
});

// Changing an amount or a link changes the matcher's result (see the tests of corrections and
// rulepaid.test.ts); a booking by hand or an import changes what it reads (the gap in the balance)
describe("each change of bookings brings the matcher up to date", () => {
    /** One more run of the matcher would change nothing. */
    const upToDate = () => expect(outdatedFunding(db())).toEqual([]);
    // The balance is 100 € on 1 October and on 1 November; the payment of 30 € between came from elsewhere
    beforeEach(() => {
        applyFetch(db(), account, [], { ...balance(), date: "2026-10-01" }, null, { byReference: true });
        fetched([tx("2026-10-15", -3000, "Gartenwelt", { bankReference: "G1" }), tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        upToDate();
    });

    it("after a booking by hand, a change, and a text of its own", async () => {
        // A deposit by hand closes the gap
        const made = await api<Transaction>("POST", `/api/accounts/${account}/transactions`, { bookingDate: "2026-10-14", amount: 3000, counterpartyName: "Einzahlung", remittance: "", status: "booked" });
        expect(made.status).toBe(200);
        upToDate();
        expect((await api("PATCH", `/api/transactions/${made.body.id}`, { amount: 1000 })).status).toBe(200);
        upToDate();
        const k = bankId("Gartenwelt", -3000);
        expect((await api("PATCH", `/api/transactions/${k}`, { bookingDate: "2026-09-03" })).status).toBe(200);
        upToDate();
        expect((await api("PUT", `/api/transactions/${k}/edits/counterparty`, { value: "Gartencenter" })).status).toBe(200);
        upToDate();
        expect((await api("DELETE", `/api/transactions/${k}/edits/counterparty`)).status).toBe(200);
        upToDate();
    });

    it("after a CSV import and taking it back", async () => {
        const csv = "Buchungstag;Betrag;Beguenstigter/Zahlungspflichtiger;Verwendungszweck\n14.10.2026;30,00;Einzahlung;";
        const r = await api<{ importId: number; imported: number }>("POST", `/api/accounts/${account}/import`, { fileName: "x.csv", content: csv });
        expect(r.body).toMatchObject({ imported: 1 });
        upToDate();
        expect((await api("DELETE", `/api/imports/${r.body.importId}`)).status).toBe(200);
        upToDate();
    });
});

describe("corrections by the matcher's service", () => {
    const pay = (day: string, amount: number, name: string, ref: string) => tx(day, amount, name, { bankReference: ref });

    it("changes the origin: a rejected payment from the balance loses its settlement, for good", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const k = bankId("Gartenwelt", -2750);
        setFundingSource(db(), k, "balance", null);
        expect(entries()).toEqual([]);
        expect(decisions().map((d) => [d.state, d.by, d.source, d.rejections])).toEqual([
            ["rejected", "auto", "settled", [SOURCE]],
            ["active", "user", "balance", []],
        ]);
        expect(run()).toMatchObject({ booked: 0, removed: 0, decided: 0 });
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("moves a repayment to another purchase, and the matcher does not pair it back", () => {
        fetched([pay("2026-09-01", -8000, "Alpha", "K1"), pay("2026-09-11", -8000, "Bravo", "K2"), repayment("2026-10-01", -8000, "R1")]);
        const [k1, k2, r] = [bankId("Alpha", -8000), bankId("Bravo", -8000), bankId("PayPal", -8000)];
        expect(entries().map((e) => e.forId)).toEqual([k1]);
        setFundingRepayment(db(), r, k2, null);
        expect(entries().map((e) => [e.forId, e.text])).toEqual([[k2, "Kredit"]]);
        expect(decisions().find((d) => d.payment === k1)).toMatchObject({ state: "rejected", rejections: [{ part: "repayment", transactionId: r }] });
        expect(active()).toEqual([expect.objectContaining({ payment: k2, repayment: r, source: "credit", by: "user" })]);
        run();
        expect(entries().map((e) => e.forId)).toEqual([k2]);
    });

    it("says a repayment has no purchase, and from the purchase that it was not paid later", () => {
        fetched([pay("2026-09-01", -8000, "Alpha", "K1"), repayment("2026-10-01", -8000, "R1")]);
        const [k, r] = [bankId("Alpha", -8000), bankId("PayPal", -8000)];
        setFundingRepayment(db(), k, null, null);
        expect(entries()).toEqual([]);
        expect(active()).toEqual([]);
        setFundingRepayment(db(), r, null, null);
        expect(active()).toEqual([expect.objectContaining({ payment: null, repayment: r, source: null, by: "user" })]);
        expect(entries()).toEqual([]);
    });

    it("moves a refund away from a payment: both stay settled, each on its own", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        const [k, e] = [bankId("Gartenwelt", -2750), bankId("Gartenwelt", 2750)];
        const ids = entries().map((x) => x.id);
        setFundingRefund(db(), e, null, null);
        expect(entries().map((x) => x.id)).toEqual(ids);
        expect(active().map((d) => [d.payment, d.refunds, d.by])).toEqual(
            expect.arrayContaining([
                [k, [], "auto"],
                [null, [e], "user"],
            ]),
        );
        setFundingRefund(db(), e, k, null);
        expect(active()).toEqual([expect.objectContaining({ payment: k, refunds: [e], source: "settled", by: "user" })]);
        expect(entries().map((x) => x.id)).toEqual(ids);
    });

    it("looks again without what was wrong", () => {
        fetched([pay("2026-09-01", -8000, "Alpha", "K1"), repayment("2026-10-01", -8000, "R1")]);
        retryFunding(db(), active()[0]!.id);
        expect(entries()).toEqual([]);
        expect(decisions()[0]).toMatchObject({ state: "rejected", rejections: [SOURCE, { part: "repayment", transactionId: bankId("PayPal", -8000) }] });
    });

    it("leaves the case open once every origin was thrown out", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const seen: (string | null)[] = [];
        for (let i = 0; i < 5; i++) {
            seen.push(active()[0]!.source);
            retryFunding(db(), active()[0]!.id);
        }
        expect(seen).toEqual(["settled", "balance", "debit", "external", "external"]);
        expect(active()).toEqual([expect.objectContaining({ payment: bankId("Gartenwelt", -2750), source: "external", by: "auto" })]);
    });

    it("shows what it learnt and forgets it on reset", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        setFundingSource(db(), bankId("Gartenwelt", -2750), "balance", null);
        expect(fundingModel(db(), account)).toMatchObject({ corrections: 2, examples: 1 });
        resetFundingLearning(db(), account);
        expect(fundingModel(db(), account)).toMatchObject({ examples: 0 });
    });
});

describe("switched off", () => {
    it("settles each marked booking as 0033 did and books no credit, keeping what the user decided", () => {
        db().prepare("INSERT INTO funding_settings (account_id, enabled) VALUES (?, 0)").run(account);
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1"), tx("2026-10-12", -2750, "Laden", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Laden", { refund: true, bankReference: "A2" })]);
        expect(entries().map((e) => [e.forId, e.amount, e.text])).toEqual([
            [bankId("Laden", -2750), 2750, "Ausgleich"],
            [bankId("Laden", 2750), -2750, "Ausgleich"],
        ]);
        expect(active().map((d) => [d.payment, d.refunds, d.prior])).toEqual([
            [bankId("Laden", -2750), [], true],
            [null, [bankId("Laden", 2750)], true],
        ]);
    });
});

describe("learning", () => {
    const row = (over: Partial<FundingDecision>): FundingDecision => ({
        id: 1,
        accountId: 1,
        paymentId: 1,
        refundIds: [],
        repaymentId: 2,
        source: "credit",
        state: "active",
        madeBy: "auto",
        open: false,
        rejections: [],
        features: JSON.stringify({ source: { R: "yes" }, repayment: { M1: "0", M2: "30" } }),
        priorOnly: false,
        stale: false,
        confidence: 1000,
        userId: null,
        confirmedBy: null,
        confirmedAt: null,
        createdAt: "2026-10-01T00:00:00Z",
        changedAt: "2026-10-01T00:00:00Z",
        learn: true,
        ...over,
    });

    it("counts a correction fully and a decision left alone a quarter, once the quiet days are over", () => {
        expect(fundingExamples([row({ madeBy: "user" })], "2026-10-02", 30).map((e) => [e.task, e.label, e.weight])).toEqual([
            ["source", "credit", 1],
            ["repaymentPair", "yes", 1],
        ]);
        expect(fundingExamples([row({})], "2026-10-20", 30)).toEqual([]);
        expect(fundingExamples([row({})], "2026-11-02", 30).map((e) => e.weight)).toEqual([0.25, 0.25]);
    });

    it("counts a confirmed decision of the matcher fully at once", () => {
        const confirmed = { confirmedBy: 1, confirmedAt: "2026-10-01T12:00:00Z" };
        expect(fundingExamples([row(confirmed)], "2026-10-02", 30).map((e) => e.weight)).toEqual([1, 1]);
        expect(fundingExamples([row({ ...confirmed, confirmedBy: null })], "2026-10-02", 30).map((e) => e.weight)).toEqual([1, 1]);
        expect(fundingExamples([row({ ...confirmed, state: "replaced" })], "2026-10-02", 30)).toEqual([]);
    });

    it("learns nothing from the start knowledge, from open or stale decisions, or after a reset", () => {
        const late = "2027-01-01";
        expect(fundingExamples([row({ priorOnly: true }), row({ open: true }), row({ stale: true }), row({ learn: false, madeBy: "user" }), row({ state: "replaced" })], late, 30)).toEqual([]);
    });

    it("turns a pairing the user threw out into a counterexample", () => {
        expect(fundingExamples([row({ state: "rejected", rejections: [{ part: "repayment", transactionId: 2 }, SOURCE] })], "2026-10-02", 30)).toEqual([{ task: "repaymentPair", label: "no", values: { M1: "0", M2: "30" }, weight: 1 }]);
    });
});

describe("the API", () => {
    const get = async <T>(path: string) => (await api<T>("GET", path)).body;
    const tx1 = async (id: number) => (await get<{ items: Transaction[] }>("/api/transactions?scope=all&range=all")).items.find((i) => i.id === id)!;

    it("tells each booking what the matcher decided about it", async () => {
        fetched([tx("2026-09-01", -50000, "Big Shop", { declined: "rejected", bankReference: "K1" }), tx("2026-09-11", 40000, "Big Shop", { refund: true, bankReference: "E1" }), repayment("2026-10-01", -10000, "R1")]);
        const [k, e, r] = [bankId("Big Shop", -50000), bankId("Big Shop", 40000), bankId("PayPal", -10000)];
        const d = active()[0]!.id;
        const common = { decisionId: d, source: "credit", madeBy: "auto", level: "sure", open: false, stale: false, paymentId: k, repaymentId: r, refundIds: [e], overdueDays: null };
        expect((await tx1(k)).funding).toEqual({ ...common, role: "payment" });
        expect((await tx1(e)).funding).toEqual({ ...common, role: "refund" });
        expect((await tx1(r)).funding).toEqual({ ...common, role: "repayment" });
        expect((await tx1(entries()[0]!.id)).funding).toEqual({ ...common, role: "entry" });
        const search = async (q: string) => (await get<{ items: Transaction[] }>(`/api/transactions?scope=all&range=all&q=${encodeURIComponent(q)}`)).items.map((i) => i.id).sort();
        expect(await search("herkunft:kredit")).toEqual([k, e, r, entries()[0]!.id, entries()[1]!.id].sort());
        expect(await search("herkunft:guthaben")).toEqual([]);
        expect(await search("ist:herkunft-offen")).toEqual([]);
    });

    it("shows the cases with why, the hint until someone confirmed, and the repayments without a purchase", async () => {
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1"), repayment("2026-10-02", -777, "R2")]);
        const k = bankId("Gartenwelt", -8000);
        const view = await get<FundingOverview>(`/api/accounts/${account}/funding`);
        expect(view.enabled).toBe(true);
        expect(view.cases).toEqual([expect.objectContaining({ paymentId: k, source: "credit", level: "sure", fresh: "new", madeBy: "auto", madeByName: null, confirmation: null })]);
        expect(view.cases[0]!.points.map((p) => p.key)).toEqual(expect.arrayContaining(["R", "M3", "M4", "M7"]));
        expect(view.cases[0]!.repaymentPoints.map((p) => p.key)).toEqual(["M1", "M2", "M3"]);
        expect(view.unpaired).toEqual([{ repaymentId: bankId("PayPal", -777), best: null }]);
        expect(view.bookings.map((b) => b.id).sort()).toEqual([k, bankId("PayPal", -8000), bankId("PayPal", -777)].sort());
        expect(await get<FundingSummary>("/api/funding")).toEqual([{ accountId: account, fresh: 1, changed: 0, open: 0, stale: 0, overdue: 0 }]);
        // Looking alone confirms nothing
        expect((await get<FundingSummary>("/api/funding"))[0]!.fresh).toBe(1);
    });

    it("keeps a decision new until any user confirms it, with who and when, for everyone", async () => {
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const anna = api;
        const created = await anna<{ id: number }>("POST", "/api/users", { role: "admin", name: "Ben", password: "bens-langes-passwort", code: confirmCode(t, annaSecret) });
        expect(created.status).toBe(200);
        const ben = (await signInCreatedUser(t, "Ben", "bens-langes-passwort")).api;
        const d = active()[0]!.id;
        expect((await ben<FundingSummary>("GET", "/api/funding")).body[0]!.fresh).toBe(1);
        const res = await ben<{ confirmed: number }>("POST", "/api/funding/confirm", { ids: [d] });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ confirmed: 1 });
        expect(await get<FundingSummary>("/api/funding")).toEqual([{ accountId: account, fresh: 0, changed: 0, open: 0, stale: 0, overdue: 0 }]);
        const c = (await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases[0]!;
        expect(c.fresh).toBeNull();
        expect(c.confirmation).toEqual({ by: "Ben", at: expect.any(String) });
        // Once more changes nothing; the first confirmation stays
        expect((await anna<{ confirmed: number }>("POST", "/api/funding/confirm", { ids: [d] })).body).toEqual({ confirmed: 0 });
        expect((await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases[0]!.confirmation?.by).toBe("Ben");
        const actions = (db().prepare("SELECT action, user_name AS user FROM activity_log WHERE action = 'funding_confirmed'").all() as { action: string; user: string }[]);
        expect(actions).toEqual([{ action: "funding_confirmed", user: "Ben" }]);
    });

    it("confirms only active decisions of the matcher that are not open, and names who decided", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-09-01", -8000, "Baumarkt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const k = bankId("Gartenwelt", -2750);
        expect((await api("POST", `/api/transactions/${k}/funding/source`, { source: "debit" })).status).toBe(200);
        const own = active().find((x) => x.payment === k)!.id;
        const auto = active().find((x) => x.payment === bankId("Baumarkt", -8000))!.id;
        const refused = await api<{ error: string }>("POST", "/api/funding/confirm", { ids: [auto, own] });
        expect(refused.status).toBe(400);
        expect(refused.body.error).toBe("not_confirmable");
        expect(db().prepare("SELECT COUNT(*) AS n FROM funding_decisions WHERE confirmed_at IS NOT NULL").get()).toEqual({ n: 0 });
        expect((await api("POST", "/api/funding/confirm", { ids: [999999] })).status).toBe(400);
        const cases = (await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases;
        expect(cases.find((x) => x.decisionId === own)).toMatchObject({ madeBy: "user", madeByName: "Anna", confirmation: null, fresh: null });
    });

    it("asks again when the matcher replaces a confirmed decision", async () => {
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const d = active()[0]!.id;
        expect((await api("POST", "/api/funding/confirm", { ids: [d] })).status).toBe(200);
        expect((await api("POST", `/api/funding/${d}/retry`)).status).toBe(200);
        const now = (await get<FundingOverview>(`/api/accounts/${account}/funding`)).cases;
        expect(now.some((x) => x.decisionId === d)).toBe(false);
        expect(now.filter((x) => x.madeBy === "auto" && !x.open && !x.priorOnly).every((x) => x.confirmation === null && x.fresh !== null)).toBe(true);
    });

    it("takes the corrections and logs them", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        const [k, e] = [bankId("Gartenwelt", -2750), bankId("Gartenwelt", 2750)];
        expect((await api("POST", `/api/transactions/${k}/funding/source`, { source: "debit" })).status).toBe(200);
        expect((await tx1(k)).funding).toMatchObject({ source: "debit", madeBy: "user", level: "sure" });
        expect(entries()).toEqual([]);
        expect((await api("POST", `/api/transactions/${e}/funding/refund`, { paymentId: null })).status).toBe(200);
        expect(entries().map((x) => x.forId)).toEqual([e]);
        expect((await api("POST", `/api/transactions/${e}/funding/source`, { source: "credit" })).status).toBe(400);
        expect((await api("POST", `/api/transactions/${k}/funding/refund`, { paymentId: null })).status).toBe(400);
        const actions = (db().prepare("SELECT action FROM activity_log ORDER BY id").all() as { action: string }[]).map((a) => a.action);
        expect(actions.filter((a) => a.startsWith("funding_"))).toEqual(["funding_source", "funding_refund"]);
    });

    it("looks again on retry and pairs a repayment from either side", async () => {
        fetched([tx("2026-09-01", -8000, "Alpha", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const [k, r] = [bankId("Alpha", -8000), bankId("PayPal", -8000)];
        expect((await api("POST", `/api/funding/${active()[0]!.id}/retry`)).status).toBe(200);
        expect(entries()).toEqual([]);
        expect((await api("POST", `/api/transactions/${k}/funding/repayment`, { otherId: r })).status).toBe(200);
        expect((await tx1(k)).funding).toMatchObject({ source: "credit", madeBy: "user", repaymentId: r });
        expect((await api("POST", `/api/funding/999999/retry`)).status).toBe(404);
    });

    it("offers the bookings to pick from in a correction", async () => {
        fetched([
            tx("2026-09-01", -8000, "Alpha", { bankReference: "K1" }),
            tx("2026-09-05", -3000, "Beta", { bankReference: "K2" }),
            tx("2026-09-10", 2000, "Beta", { refund: true, bankReference: "E1" }),
            repayment("2026-10-01", -8000, "R1"),
        ]);
        const [k1, k2, e, r] = [bankId("Alpha", -8000), bankId("Beta", -3000), bankId("Beta", 2000), bankId("PayPal", -8000)];
        const ids = async (id: number) => (await get<Transaction[]>(`/api/transactions/${id}/funding/candidates`)).map((t) => t.id);
        // A refund: payments over at least its amount, before it
        expect(await ids(e)).toEqual([k2, k1]);
        // A repayment: purchases before it, the nearest amount first
        expect(await ids(r)).toEqual([k1, k2]);
        // A purchase: repayments after it
        expect(await ids(k1)).toEqual([r]);
        expect((await api("GET", `/api/transactions/${entries()[0]?.id ?? 999999}/funding/candidates`)).status).toBeGreaterThanOrEqual(400);
    });

    it("keeps the settings and runs again: switched off, no credit", async () => {
        fetched([tx("2026-09-01", -8000, "Gartenwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        const settings = await get<FundingSettingsData>(`/api/accounts/${account}/funding-settings`);
        expect(settings).toEqual({ enabled: true, repaymentDays: 60, refundDays: 365, toleranceCents: 0, waitDays: 10, quietDays: 30, assignLevel: "likely", levels: { sure: 0.95, likely: 0.7, possible: 0.3 }, neverCreditQuery: null, creditFromGap: false });
        const off = (await api<FundingSettingsData>("PUT", `/api/accounts/${account}/funding-settings`, { ...settings, enabled: false })).body;
        expect(off.enabled).toBe(false);
        expect(entries()).toEqual([]);
        expect((await api("PUT", `/api/accounts/${account}/funding-settings`, { ...settings, levels: { sure: 0.5, likely: 0.7, possible: 0.3 } })).status).toBe(400);
        await api("PUT", `/api/accounts/${account}/funding-settings`, settings);
        expect(entries().map((e) => e.text)).toEqual(["Kredit"]);
    });

    it("books no credit for a payment the search 'never on credit' finds, and refuses a broken or circular one", async () => {
        fetched([tx("2026-09-01", -8000, "Spielwelt", { bankReference: "K1" }), repayment("2026-10-01", -8000, "R1")]);
        expect(entries().map((e) => e.text)).toEqual(["Kredit"]);
        const settings = await get<FundingSettingsData>(`/api/accounts/${account}/funding-settings`);
        const saved = (await api<FundingSettingsData>("PUT", `/api/accounts/${account}/funding-settings`, { ...settings, neverCreditQuery: "  gegenseite:spielwelt " })).body;
        expect(saved.neverCreditQuery).toBe("gegenseite:spielwelt");
        expect(entries()).toEqual([]);
        // The matcher's own decision is replaced, not held as stale, and nothing is learnt from it
        expect(active().filter((d) => d.source === "credit")).toEqual([]);
        expect((await get<FundingModelView>(`/api/accounts/${account}/funding-model`)).corrections).toBe(0);
        for (const q of ["gegenseite:(", "herkunft:kredit", "ist:herkunft-offen spielwelt"]) expect((await api("PUT", `/api/accounts/${account}/funding-settings`, { ...settings, neverCreditQuery: q })).status).toBe(400);
        await api("PUT", `/api/accounts/${account}/funding-settings`, { ...settings, neverCreditQuery: "" });
        expect((await get<FundingSettingsData>(`/api/accounts/${account}/funding-settings`)).neverCreditQuery).toBeNull();
        expect(entries().map((e) => e.text)).toEqual(["Kredit"]);
    });

    it("shows what it learnt and resets it", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        await api("POST", `/api/transactions/${bankId("Gartenwelt", -2750)}/funding/source`, { source: "balance" });
        const model = await get<FundingModelView>(`/api/accounts/${account}/funding-model`);
        expect(model).toMatchObject({ corrections: 2, examples: 1 });
        expect(model.corrected[0]).toMatchObject({ madeBy: "user", source: "balance", state: "active" });
        const m7 = model.features.find((f) => f.key === "M7" && f.label === "balance")!;
        expect(m7.values.find((v) => v.value === "declined")!.now).toBeGreaterThan(m7.values.find((v) => v.value === "declined")!.start);
        expect((await api("POST", `/api/accounts/${account}/funding-model/reset`)).status).toBe(200);
        expect((await get<FundingModelView>(`/api/accounts/${account}/funding-model`)).examples).toBe(0);
    });
});
