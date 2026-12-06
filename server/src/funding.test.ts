// The matcher for the origin of payments in the server (plans/herkunft-zuordner.md): a fetch runs it,
// it keeps its decisions and books what follows; corrections of the user stay and are not undone.
// On a FinTS account here: the matcher knows no bank (G1).

import { ConnectorTransaction, type Transaction } from "@mbm/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFetch } from "./services/fetchimport.js";
import { fundingExamples, fundingModel, resetFundingLearning, retryFunding, runAccountFunding, setFundingRefund, setFundingRepayment, setFundingSource, type FundingDecisionRow } from "./services/funding.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;
let api: Awaited<ReturnType<typeof setUpSignedIn>>["api"];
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
    db().prepare("SELECT id, counter_transaction_id AS forId, amount, booking_text AS text, counter_match_id AS decision FROM transactions WHERE account_id = ? AND source = 'manual' ORDER BY id").all(account) as Entry[];
const bankId = (name: string, amount: number) => (db().prepare("SELECT id FROM transactions WHERE account_id = ? AND source = 'bank' AND counterparty_name = ? AND amount = ?").get(account, name, amount) as { id: number }).id;
const decisions = () =>
    db().prepare("SELECT id, payment_id AS payment, refund_ids AS refunds, repayment_id AS repayment, source, state, made_by AS by, open, prior_only AS prior, stale, rejects FROM funding_decisions WHERE account_id = ? ORDER BY id").all(account) as {
        id: number;
        payment: number | null;
        refunds: string;
        repayment: number | null;
        source: string | null;
        state: string;
        by: string;
        open: number;
        prior: number;
        stale: number;
        rejects: string;
    }[];
const active = () => decisions().filter((d) => d.state === "active");
/** The account's balance by MBM: opening balance plus its bookings. */
const balanceByMbm = () =>
    (
        db()
            .prepare("SELECT a.opening_balance + (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE account_id = a.id AND deleted_at IS NULL AND NOT (source = 'bank' AND status = 'pending')) AS b FROM accounts a WHERE a.id = ?")
            .get(account) as { b: number }
    ).b;
const run = () => runAccountFunding(db(), account, "2026-12-06");

beforeEach(async () => {
    t = await createTestApp();
    ({ api } = await setUpSignedIn(t));
    const conn = Number(
        db().prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at) VALUES ('Testbank', 'fints', 'Testbank', '12030000', 'https://bank.example/', 'landmark', 'blue', ?)").run(NOW).lastInsertRowid,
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
        expect(active()).toEqual([expect.objectContaining({ payment: k, repayment: bankId("PayPal", -8000), source: "credit", by: "auto", open: 0, prior: 0 })]);
        expect(balanceByMbm()).toBe(BALANCE);
        const items = (await api<{ items: Transaction[] }>("GET", "/api/transactions?scope=all&range=all")).body.items;
        expect(items.find((i) => i.id === k)).toMatchObject({ settlement: "settled", autoSettled: true });
        expect(items.find((i) => i.bookingText === "Kredit")).toMatchObject({ settlement: "entry", autoSettled: true, amount: 8000 });
    });

    it("settles a rejected payment and its refund in one case, as 0033 did, and changes nothing on the next run", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        const before = entries();
        expect(before.map((e) => [e.amount, e.text])).toEqual([
            [2750, "Ausgleich"],
            [-2750, "Ausgleich"],
        ]);
        expect(active()).toEqual([expect.objectContaining({ payment: bankId("Gartenwelt", -2750), refunds: `[${bankId("Gartenwelt", 2750)}]`, source: "settled" })]);
        expect(run()).toMatchObject({ decided: 0, replaced: 0, booked: 0, removed: 0 });
        expect(entries()).toEqual(before);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("takes over the decisions of migration 0034 without booking anew", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" }), tx("2026-10-20", 2750, "Gartenwelt", { refund: true, bankReference: "A2" })]);
        // As the migration leaves it: one decision per settled booking, on the start knowledge
        const [pay, ref] = [bankId("Gartenwelt", -2750), bankId("Gartenwelt", 2750)];
        db().prepare("UPDATE transactions SET counter_match_id = NULL").run();
        db().prepare("DELETE FROM funding_decisions").run();
        const add = db().prepare("INSERT INTO funding_decisions (account_id, payment_id, refund_ids, source, made_by, confidence, prior_only, model_version, created_at, changed_at) VALUES (?, ?, ?, 'settled', 'auto', 1000, 1, 1, ?, ?)");
        const d1 = add.run(account, pay, "[]", NOW, NOW).lastInsertRowid;
        const d2 = add.run(account, null, `[${ref}]`, NOW, NOW).lastInsertRowid;
        db().prepare("UPDATE transactions SET counter_match_id = ? WHERE counter_transaction_id = ? AND source = 'manual'").run(d1, pay);
        db().prepare("UPDATE transactions SET counter_match_id = ? WHERE counter_transaction_id = ? AND source = 'manual'").run(d2, ref);
        const ids = entries().map((e) => e.id);
        expect(run()).toMatchObject({ booked: 0, removed: 0, replaced: 2 });
        expect(entries().map((e) => e.id)).toEqual(ids);
        expect(active()).toEqual([expect.objectContaining({ payment: pay, refunds: `[${ref}]`, source: "settled" })]);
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
        expect(decisions()[0]).toMatchObject({ state: "rejected", rejects: `["entry:${bankId("Gartenwelt", -8000)}"]` });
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
    });

    it("lets the settlement go with the payment the user deletes and assesses the case again, without learning", async () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const k = bankId("Gartenwelt", -2750);
        await api("DELETE", `/api/transactions/${k}`);
        expect(entries()).toEqual([]);
        expect(decisions()[0]).toMatchObject({ state: "replaced", rejects: "[]" });
        expect(active()).toEqual([]);
        // Restored, it gets its settlement back
        await api("POST", `/api/transactions/${k}/restore`);
        expect(entries()).toEqual([expect.objectContaining({ forId: k, amount: 2750 })]);
        expect(balanceByMbm()).toBe(BALANCE);
    });

    it("books nothing for a payment the user settled by hand", async () => {
        applyFetch(db(), account, ConnectorTransaction.array().parse([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]), null, null);
        db().prepare("INSERT INTO balances (account_id, amount, currency, fetched_at) VALUES (?, ?, 'EUR', ?)").run(account, BALANCE, NOW);
        const pay = bankId("Gartenwelt", -2750);
        expect((await api("POST", `/api/transactions/${pay}/settle`, {})).status).toBe(200);
        run();
        expect(entries()).toEqual([expect.objectContaining({ forId: pay, decision: null, text: "Ausgleich" })]);
    });

    it("never changes what the user decided: a payment from the balance gets no settlement", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const pay = bankId("Gartenwelt", -2750);
        db().prepare("UPDATE funding_decisions SET state = 'rejected', rejects = '[\"source\"]'").run();
        db().prepare("INSERT INTO funding_decisions (account_id, payment_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES (?, ?, 'balance', 'user', 1000, 1, ?, ?)").run(account, pay, NOW, NOW);
        run();
        expect(entries()).toEqual([]);
        expect(active()).toEqual([expect.objectContaining({ payment: pay, source: "balance", by: "user" })]);
        expect(balanceByMbm()).toBe(BALANCE);
    });
});

describe("corrections by the matcher's service", () => {
    const pay = (day: string, amount: number, name: string, ref: string) => tx(day, amount, name, { bankReference: ref });

    it("changes the origin: a rejected payment from the balance loses its settlement, for good", () => {
        fetched([tx("2026-10-12", -2750, "Gartenwelt", { declined: "rejected", bankReference: "A1" })]);
        const k = bankId("Gartenwelt", -2750);
        setFundingSource(db(), k, "balance", null);
        expect(entries()).toEqual([]);
        expect(decisions().map((d) => [d.state, d.by, d.source, d.rejects])).toEqual([
            ["rejected", "auto", "settled", '["source"]'],
            ["active", "user", "balance", "[]"],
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
        expect(decisions().find((d) => d.payment === k1)).toMatchObject({ state: "rejected", rejects: '["repayment"]' });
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
                [k, "[]", "auto"],
                [null, `[${e}]`, "user"],
            ]),
        );
        setFundingRefund(db(), e, k, null);
        expect(active()).toEqual([expect.objectContaining({ payment: k, refunds: `[${e}]`, source: "settled", by: "user" })]);
        expect(entries().map((x) => x.id)).toEqual(ids);
    });

    it("looks again without what was wrong", () => {
        fetched([pay("2026-09-01", -8000, "Alpha", "K1"), repayment("2026-10-01", -8000, "R1")]);
        retryFunding(db(), active()[0]!.id);
        expect(entries()).toEqual([]);
        expect(decisions()[0]).toMatchObject({ state: "rejected", rejects: '["source","repayment"]' });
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
            [bankId("Laden", -2750), "[]", 1],
            [null, `[${bankId("Laden", 2750)}]`, 1],
        ]);
    });
});

describe("learning", () => {
    const row = (over: Partial<FundingDecisionRow>): FundingDecisionRow => ({
        id: 1,
        payment_id: 1,
        refund_ids: "[]",
        repayment_id: 2,
        source: "credit",
        state: "active",
        made_by: "auto",
        open: 0,
        rejects: "[]",
        features: JSON.stringify({ source: { R: "yes" }, repayment: { M1: "0", M2: "30" } }),
        prior_only: 0,
        stale: 0,
        created_at: "2026-10-01T00:00:00Z",
        learn: 1,
        ...over,
    });

    it("counts a correction fully and a decision left alone a quarter, once the quiet days are over", () => {
        expect(fundingExamples([row({ made_by: "user" })], "2026-10-02", 30).map((e) => [e.task, e.label, e.weight])).toEqual([
            ["source", "credit", 1],
            ["repaymentPair", "yes", 1],
        ]);
        expect(fundingExamples([row({})], "2026-10-20", 30)).toEqual([]);
        expect(fundingExamples([row({})], "2026-11-02", 30).map((e) => e.weight)).toEqual([0.25, 0.25]);
    });

    it("learns nothing from the start knowledge, from open or stale decisions, or after a reset", () => {
        const late = "2027-01-01";
        expect(fundingExamples([row({ prior_only: 1 }), row({ open: 1 }), row({ stale: 1 }), row({ learn: 0, made_by: "user" }), row({ state: "replaced" })], late, 30)).toEqual([]);
    });

    it("turns a pairing the user threw out into a counterexample", () => {
        expect(fundingExamples([row({ state: "rejected", rejects: '["repayment","source"]' })], "2026-10-02", 30)).toEqual([{ task: "repaymentPair", label: "no", values: { M1: "0", M2: "30" }, weight: 1 }]);
    });
});
