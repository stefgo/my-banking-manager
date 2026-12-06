// The checks of db-check (plans/datenbank-neuordnung.md, step 0b): they count contradictions in the
// schema of 0037 and never print names, amounts or texts. The database stops at that migration.

import Database from "better-sqlite3-multiple-ciphers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrate, type Db } from "../db/database.js";
import { migrations } from "../db/migrations/index.js";
import { CHECK_SCHEMA, checkDatabase, formatCheck, schemaState, type CheckSection } from "./dbCheck.js";

const NOW = "2026-11-01T00:00:00Z";
const SECRET_NAME = "Geheimname";
const SECRET_AMOUNT = 123456;

let database: Db;
const db = () => database;

const countOf = (sections: CheckSection[], label: string): number => {
    const line = sections.flatMap((s) => s.lines).find((l) => l.label.startsWith(label));
    if (!line) throw new Error(`no line ${label}`);
    return line.count;
};

const insertTx = (accountId: number, over: { amount?: number; source?: string; status?: string; name?: string } = {}): number =>
    Number(
        db()
            .prepare("INSERT INTO transactions (account_id, booking_date, amount, counterparty_name, status, first_seen_at, source) VALUES (?, '2026-10-01', ?, ?, ?, ?, ?)")
            .run(accountId, over.amount ?? -SECRET_AMOUNT, over.name ?? SECRET_NAME, over.status ?? "booked", NOW, over.source ?? "manual").lastInsertRowid,
    );
const point = (from: number, to: number) => db().prepare("UPDATE transactions SET counter_transaction_id = ? WHERE id = ?").run(to, from);

beforeEach(async () => {
    database = new Database(":memory:");
    database.pragma("foreign_keys = ON");
    await migrate(database, migrations.slice(0, migrations.findIndex((m) => m.name === CHECK_SCHEMA) + 1));
});

afterEach(() => {
    database.close();
});

describe("db-check", () => {
    it("finds nothing in a new installation", () => {
        expect(schemaState(db())).toBe("ok");
        const lines = formatCheck(checkDatabase(db()));
        expect(lines.at(-1)).toBe("Keine Auffälligkeiten.");
    });

    it("counts contradictions of every step and prints no names or amounts", () => {
        const conn = Number(
            db().prepare("INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at) VALUES ('Bank', 'fints', 'Bank', '12030000', 'https://bank.example/', 'landmark', 'blue', ?)").run(NOW).lastInsertRowid,
        );
        const giro = Number(db().prepare("INSERT INTO accounts (connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (?, 'G', 'giro', 'Giro', 'landmark', 'blue', 0, ?)").run(conn, NOW).lastInsertRowid);
        const cash = Number(db().prepare("INSERT INTO accounts (kind, name, icon, color, position, opening_balance, created_at) VALUES ('other', 'Bar', 'wallet', 'teal', 1, 0, ?)").run(NOW).lastInsertRowid);
        db().prepare("UPDATE accounts SET refetch_all = 1, refetch_from = '2026-01-01' WHERE id = ?").run(giro);
        // A bank balance the opening balance does not lead to
        db().prepare("INSERT INTO balances (account_id, amount, currency, booked_at, fetched_at) VALUES (?, 1000, 'EUR', '2026-10-31', ?)").run(giro, NOW);

        // Step 4: a proper pair, a one-sided pointer, a booking pointing to itself
        const [a, b] = [insertTx(cash), insertTx(cash, { amount: SECRET_AMOUNT })];
        point(a, b);
        point(b, a);
        const [c, d] = [insertTx(cash), insertTx(cash)];
        point(c, d);
        const self = insertTx(cash);
        point(self, self);
        // Step 5: a pending booking of the bank in a pair: today its link goes with the next fetch
        const pending = insertTx(giro, { source: "bank", status: "pending" });
        const other = insertTx(cash);
        point(pending, other);
        point(other, pending);

        // Step 3: a refund in two active decisions, refund ids and rejected parts without booking
        const [pay, refund] = [insertTx(cash), insertTx(cash, { amount: 500 })];
        const decide = db().prepare(
            "INSERT INTO funding_decisions (account_id, payment_id, refund_ids, source, state, made_by, confidence, model_version, created_at, changed_at, rejects) VALUES (?, ?, ?, 'credit', ?, 'auto', 900, 1, ?, ?, ?)",
        );
        decide.run(cash, pay, JSON.stringify([refund, 999999]), "active", NOW, NOW, "[]");
        decide.run(cash, null, JSON.stringify([refund]), "active", NOW, NOW, "[]");
        decide.run(cash, pay, "[]", "rejected", NOW, NOW, JSON.stringify(["source", "refund:999998", "unbekannt"]));

        // Step 7: a rule without action, one without accounts, one the form refuses for another reason
        const rule = db().prepare("INSERT INTO rules (name, query, category_id, extracts, all_accounts, position, created_at) VALUES ('', ?, ?, ?, ?, ?, ?)");
        rule.run("gegenseite:a", null, "[]", 1, 0, NOW);
        const category = Number(db().prepare("INSERT INTO categories (name, icon, color, position) VALUES ('Lebensmittel', 'tag', 'green', 0)").run().lastInsertRowid);
        rule.run("gegenseite:b", category, "[]", 0, 1, NOW);
        rule.run("gegenseite:c", category, JSON.stringify([{ id: "x", input: { field: "remittance" }, type: "unbekannt" }]), 1, 2, NOW);

        const sections = checkDatabase(db());
        expect(countOf(sections, "Konten mit „alles erneut abrufen“")).toBe(1);
        expect(countOf(sections, "Buchungen in mehr als einer aktiven Entscheidung")).toBe(1);
        expect(countOf(sections, "Erstattungen in refund_ids ohne Buchung")).toBe(1);
        expect(countOf(sections, "verworfene Teile mit Buchung, die es nicht mehr gibt")).toBe(1);
        expect(countOf(sections, "verworfene Teile in unbekannter Form")).toBe(1);
        expect(countOf(sections, "verknüpfte Paare")).toBe(2);
        // c → d only; the booking pointing to itself has its own line
        expect(countOf(sections, "Buchungen, deren Gegenbuchung nicht zurückzeigt")).toBe(1);
        expect(countOf(sections, "Buchungen, die auf sich selbst zeigen")).toBe(1);
        expect(countOf(sections, "vorgemerkte Buchungen mit Verknüpfung")).toBe(1);
        expect(countOf(sections, "Bankkonten, deren gespeicherter Anfangssaldo")).toBe(1);
        expect(countOf(sections, "letzte Salden ohne Tag im Verlauf")).toBe(1);
        expect(countOf(sections, "Regeln ohne Aktion")).toBe(1);
        expect(countOf(sections, "Regeln mit leerem Geltungsbereich")).toBe(1);
        expect(countOf(sections, "Regeln, die die Prüfung des Formulars aus anderen Gründen")).toBe(1);

        const text = formatCheck(sections).join("\n");
        expect(text).not.toContain(SECRET_NAME);
        expect(text).not.toContain(String(SECRET_AMOUNT));
        expect(text).not.toContain("1234");
        expect(text).toMatch(/Auffällig \(mit ! markiert\): \d+ Zeilen\./);
    });

    it("tells an older or newer schema apart", () => {
        db().prepare("INSERT INTO migrations (name, applied_at) VALUES ('9999-later', ?)").run(NOW);
        expect(schemaState(db())).toBe("newer");
        db().prepare("DELETE FROM migrations WHERE name IN ('9999-later', '0037-funding-credit-from-gap')").run();
        expect(schemaState(db())).toBe("older");
    });
});
