// The members of a decision of the matcher and its state (migration 0040): only fundingstore.ts
// writes them, and `active` of the members follows the state, so a booking that leaves a decision
// can join a new one (plans/datenbank-neuordnung.md, E4).

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";
import { readDecisions, setDecisionState, writeCase } from "./fundingstore.js";
import { insertTestBooking } from "../testing/bookings.js";

const NOW = "2026-11-01T00:00:00Z";
let t: TestApp;
const db = () => t.vault.database;
let account: number;

const booking = (amount: number) =>
    insertTestBooking(db(), { account_id: account, booking_date: "2026-10-01", amount, first_seen_at: NOW, source: "bank" });
const decision = () =>
    Number(db().prepare("INSERT INTO funding_decisions (account_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES (?, 'credit', 'auto', 900, 1, ?, ?)").run(account, NOW, NOW).lastInsertRowid);
const read = (id: number) => {
    const d = readDecisions(db(), "d.id = ?", id)[0]!;
    return { state: d.state, payment: d.paymentId, refunds: d.refundIds, repayment: d.repaymentId, rejections: d.rejections };
};

beforeEach(async () => {
    t = await createTestApp();
    await setUpSignedIn(t);
    account = Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, opening_balance, created_at) VALUES ('other', 'Konto', 'wallet', 'teal', 0, 0, ?)").run(NOW).lastInsertRowid);
});
afterEach(() => t.close());

describe("decisions of the matcher", () => {
    it("reads a decision with its bookings and what was thrown out, in their order", () => {
        const [pay, r1, r2, rep] = [booking(-5000), booking(2000), booking(1000), booking(5000)];
        const d = decision();
        writeCase(db(), d, { paymentId: pay, refundIds: [r2, r1], repaymentId: rep });
        expect(read(d)).toEqual({ state: "active", payment: pay, refunds: [r2, r1], repayment: rep, rejections: [] });
        const source = { part: "source", transactionId: null } as const;
        const thrown = [source, { part: "repayment", transactionId: rep }, { part: "refund", transactionId: r1 }, { part: "entry", transactionId: pay }] as const;
        // A booking that is gone is left out
        setDecisionState(db(), d, "rejected", [...thrown, { part: "refund", transactionId: 999999 }]);
        expect(read(d)).toEqual({ state: "rejected", payment: pay, refunds: [r2, r1], repayment: rep, rejections: thrown });
        expect(() => setDecisionState(db(), d, "rejected", [{ part: "refund", transactionId: null }])).toThrow(/needs a booking/);
        expect(() => setDecisionState(db(), d, "rejected", [{ part: "source", transactionId: pay }])).toThrow(/names a booking/);
    });

    it("reads several decisions at once, each with its own", () => {
        const [p1, p2, r] = [booking(-5000), booking(-3000), booking(1000)];
        const [d1, d2] = [decision(), decision()];
        writeCase(db(), d1, { paymentId: p1, refundIds: [], repaymentId: null });
        writeCase(db(), d2, { paymentId: p2, refundIds: [r], repaymentId: null });
        setDecisionState(db(), d1, "rejected", [{ part: "source", transactionId: null }]);
        expect(readDecisions(db(), "d.account_id = ?", account).map((d) => [d.id, d.paymentId, d.refundIds, d.rejections.length])).toEqual([
            [d1, p1, [], 1],
            [d2, p2, [r], 0],
        ]);
        expect(readDecisions(db(), "d.id = ?", 999999)).toEqual([]);
    });

    it("frees the bookings of a decision that is thrown out or replaced for a new one", () => {
        const [pay, refund] = [booking(-5000), booking(2000)];
        let current = decision();
        writeCase(db(), current, { paymentId: pay, refundIds: [refund], repaymentId: null });
        // While it is active, no other decision gets its bookings
        const other = decision();
        expect(() => writeCase(db(), other, { paymentId: null, refundIds: [refund], repaymentId: null })).toThrow(/UNIQUE/);
        for (const state of ["replaced", "rejected"] as const) {
            setDecisionState(db(), current, state);
            current = decision();
            writeCase(db(), current, { paymentId: pay, refundIds: [refund], repaymentId: null });
        }
        expect(db().prepare("SELECT decision_id AS d FROM funding_decision_members WHERE active = 1").all()).toEqual([{ d: current }, { d: current }]);
    });

    it("is the only code that writes members, rejections or the state of a decision", () => {
        const root = path.resolve(import.meta.dirname, "..");
        const files = (dir: string): string[] =>
            readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "migrations" ? [] : files(path.join(dir, e.name))) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));
        const writes = /(INSERT INTO|UPDATE|DELETE FROM) funding_(decision_members|rejections)\b|UPDATE funding_decisions SET [^"`]*\bstate\b/;
        const offenders = files(root).filter((f) => !f.endsWith("fundingstore.ts") && writes.test(readFileSync(f, "utf8")));
        expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
    });
});
