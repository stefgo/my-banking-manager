// db-compare: the migrations after 0037 run on a copy in
// memory; what they take over compares equal, what they repair shows as a difference, and the file
// stays as it was. Made-up data only.

import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyMigration, migrations } from "../db/migrations/index.js";
import { openDatabase, openDatabaseReadOnly, type Db } from "../db/database.js";
import { CHECK_SCHEMA, schemaState } from "./dbCheck.js";
import { compareDatabase, formatCompare, memoryCopy, pendingMigrations, type CompareSection } from "./dbCompare.js";

const T0 = "2026-01-01T00:00:00Z";
const SECRET_NAME = "Geheimname";
const SECRET_AMOUNT = 123457;
const EXTRACT = { id: "s1", input: { field: "remittance" }, type: "pattern", pattern: "{shop} {*}" };
const EDIT = { op: "set", field: "counterparty", value: "{shop}" };

const until0037 = migrations.slice(0, migrations.findIndex((m) => m.name === CHECK_SCHEMA) + 1);

/** Stores the migrations up to 0037 in `db` as done. */
function migrateTo0037(db: Db): void {
    db.exec("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    for (const m of until0037) {
        applyMigration(db, m);
        db.prepare("INSERT INTO migrations (name, applied_at) VALUES (?, ?)").run(m.name, T0);
    }
}

/** A bit of everything the reordering moves, in the schema of 0037, without contradictions. */
function fill(db: Db): void {
    db.exec(`
        INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}');
        INSERT INTO dashboard_cards (id, user_id, position, type, width, config) VALUES (1, 1, 0, 'balance', 6, '{"scope":"group:5"}'), (2, 2, 0, 'groups', 6, '{"groupIds":[5],"rootGroupId":null}');
        INSERT INTO bank_connections (id, name, connector, bank_name, blz, bic, fints_url, icon, color, created_at, aspsp, country) VALUES
            (1, 'Bank', 'fints', 'Bank', '37050299', 'COKSDE33XXX', 'https://fints.example.invalid/', 'landmark', 'red', '${T0}', '', ''),
            (2, 'PayPal', 'enablebanking', 'PayPal', '', NULL, '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE');
        INSERT INTO bank_logins (id, connection_id, user_id, login_hint, status, created_at, consent_until) VALUES
            (1, 1, 1, '••••0001', 'ready', '${T0}', NULL),
            (2, 2, 1, 'App ••••0002', 'ready', '${T0}', '2027-06-01T00:00:00.000Z');
        INSERT INTO account_groups (id, parent_id, name, icon, color, position) VALUES (5, NULL, 'Bank', 'folder', 'blue', 0);
        INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at, opening_balance, group_id) VALUES
            (1, 1, 'G', 'giro', '${SECRET_NAME}', 'landmark', 'red', 0, '${T0}', NULL, 5),
            (2, 2, 'P', 'giro', 'PayPal', 'wallet', 'blue', 1, '${T0}', 300, NULL),
            (3, NULL, NULL, 'other', 'Bargeld', 'wallet', 'teal', 2, '${T0}', 0, NULL);
        UPDATE accounts SET transactions_fetched_at = '${T0}', orders_fetched_at = '${T0}' WHERE id = 1;
        UPDATE accounts SET refetch_all = 1 WHERE id = 2;
        INSERT INTO bank_login_accounts (login_id, account_id, account_ref, allowed_operations, consent_until) VALUES
            (1, 1, '{}', '{}', NULL),
            (2, 2, '{}', '{}', '2027-06-01T00:00:00.000Z');
        INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Freizeit', 'tag', 'green', 0);
        INSERT INTO rules (id, name, query, category_id, extracts, edits, all_accounts, position, active, created_at, link_query, create_account_id, create_match_query) VALUES
            (1, 'Alles', 'rewe', 1, '${JSON.stringify([EXTRACT])}', '${JSON.stringify([EDIT])}', 0, 1, 1, '${T0}', NULL, 3, ''),
            (2, '', 'bar konto:bargeld', NULL, '[]', '[]', 1, 0, 0, '${T0}', 'konto:anders betrag:gegen', NULL, NULL);
        INSERT INTO rule_accounts (rule_id, account_id) VALUES (1, 2), (1, 1);
        INSERT INTO rule_groups (rule_id, group_id) VALUES (1, 5);
        INSERT INTO transactions (id, account_id, booking_date, amount, counterparty_name, status, first_seen_at, source, refund, transfer) VALUES
            (1, 1, '2026-10-01', -${SECRET_AMOUNT}, '${SECRET_NAME}', 'booked', '${T0}', 'bank', 0, ''),
            (2, 3, '2026-10-01', ${SECRET_AMOUNT}, '', 'booked', '${T0}', 'bank', 0, ''),
            (3, 1, '2026-10-02', -2000, '', 'booked', '${T0}', 'bank', 0, ''),
            (4, 3, '2026-10-02', 2000, '', 'booked', '${T0}', 'manual', 0, ''),
            (5, 2, '2026-10-03', -700, '', 'booked', '${T0}', 'bank', 0, ''),
            (6, 2, '2026-10-03', 700, '', 'booked', '${T0}', 'manual', 0, ''),
            (7, 2, '2026-10-04', 300, '', 'booked', '${T0}', 'bank', 1, ''),
            (8, 2, '2026-11-01', 400, '', 'booked', '${T0}', 'bank', 0, 'repayment'),
            (9, 1, '2026-10-06', -500, '', 'booked', '${T0}', 'bank', 0, ''),
            (10, 1, '2026-10-01', 500, '', 'booked', '${T0}', 'bank', 0, ''),
            (11, 3, '2026-10-07', -2000, '', 'booked', '${T0}', 'bank', 0, ''),
            (12, 1, '2026-10-08', -50, '', 'pending', '${T0}', 'bank', 0, '');
        UPDATE transactions SET deleted_at = '${T0}' WHERE id = 12;
        -- found by MBM; made by rule 1 and changed, its payment taken away; booked by the matcher
        UPDATE transactions SET counter_transaction_id = 2, counter_auto = 1 WHERE id = 1;
        UPDATE transactions SET counter_transaction_id = 1, counter_auto = 1 WHERE id = 2;
        UPDATE transactions SET counter_transaction_id = 4 WHERE id = 3;
        UPDATE transactions SET counter_transaction_id = 3, counter_created = 1, counter_rule_id = 1, counter_edited = 1, paid_released = 1, paid_tx_id = 11 WHERE id = 4;
        UPDATE transactions SET counter_transaction_id = 6 WHERE id = 5;
        UPDATE transactions SET counter_transaction_id = 5, counter_created = 1 WHERE id = 6;
        UPDATE transactions SET is_return = 1, return_of_id = 10 WHERE id = 9;
        INSERT INTO funding_decisions (id, account_id, payment_id, refund_ids, repayment_id, source, state, made_by, rejects, confidence, model_version, created_at, changed_at) VALUES
            (1, 2, 5, '[7]', 8, 'settled', 'active', 'auto', '[]', 900, 1, '${T0}', '${T0}'),
            (2, 2, 5, '[]', 8, 'credit', 'rejected', 'user', '["source", "repayment", "refund:7"]', 700, 1, '${T0}', '${T0}');
        UPDATE transactions SET counter_match_id = 1 WHERE id = 6;
        INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (3, 1, -2000, 'rule', 1);
        -- PayPal: two days of the bank's balance, the last fetch on a day of its own; opening balance 300
        -- plus its bookings (700) is the bank's 1000
        INSERT INTO balance_history (account_id, day, amount, fetched_at) VALUES (2, '2026-10-31', 900, '2026-10-31T08:00:00Z'), (2, '2026-11-01', 950, '2026-11-01T08:00:00Z');
        INSERT INTO balances (account_id, amount, currency, booked_at, pending, available, credit_line, fetched_at) VALUES (2, 1000, 'EUR', '2026-11-02', NULL, 1000, NULL, '2026-11-02T08:00:00Z');
    `);
}

const section = (sections: CompareSection[], title: string): CompareSection => {
    const s = sections.find((x) => x.title === title);
    if (!s) throw new Error(`no section ${title}`);
    return s;
};

describe("db-compare in memory", () => {
    let db: Db;

    beforeEach(() => {
        db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        migrateTo0037(db);
        fill(db);
    });
    afterEach(() => db.close());

    it("finds what the migrations take over equal and leaves the database at 0037", () => {
        const sections = compareDatabase(db);
        const lines = formatCompare(sections);
        expect(lines.filter((l) => l.startsWith("!"))).toEqual([]);
        expect(lines.at(-1)).toBe("Alles gleich.");
        // Every part read something, and the tables both states have are compared too
        for (const title of [
            "Buchungen und Summe je Konto",
            "Buchungen mit ihrem Datensatz",
            "Abrufzustand der Konten",
            "Bank der Bankzugänge",
            "Zustimmungen bei der Bank",
            "Entscheidungen des Zuordners",
            "Verknüpfungen der Buchungen",
            "Regeln",
            "Saldo und Anfangssaldo je Konto",
            "Saldo der Bank je Tag",
        ]) {
            expect(section(sections, title).lines.reduce((n, l) => n + l.rows, 0)).toBeGreaterThan(0);
        }
        expect(section(sections, "Tabelle transactions").lines.map((l) => l.part)).toEqual(["Konto 1", "Konto 2", "Konto 3"]);
        expect(sections.some((s) => s.title === "Tabelle sqlite_sequence")).toBe(true);
        expect(sections.some((s) => s.title === "Tabelle migrations")).toBe(false);

        expect(schemaState(db)).toBe("ok");
        expect(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name IN ('transaction_links', 'rule_refs')").get()).toEqual({ n: 0 });
    });

    it("counts what the migrations repair per account and prints no names or amounts", () => {
        // 11 names 4, which is in a pair already: 0041 drops the pointer; a refund id without booking
        db.exec(`
            UPDATE transactions SET counter_transaction_id = 4 WHERE id = 11;
            UPDATE funding_decisions SET refund_ids = '[7, 999]' WHERE id = 1;
            UPDATE rules SET name = '${SECRET_NAME}' WHERE id = 1;
        `);
        const sections = compareDatabase(db);
        expect(section(sections, "Verknüpfungen der Buchungen").lines.filter((l) => l.differences > 0)).toEqual([{ part: "Konto 3", rows: 3, differences: 1 }]);
        // An id without a booking was never shown: no difference
        expect(section(sections, "Entscheidungen des Zuordners").lines.every((l) => l.differences === 0)).toBe(true);
        expect(section(sections, "Buchungen und Summe je Konto").lines.every((l) => l.differences === 0)).toBe(true);

        const text = formatCompare(sections).join("\n");
        expect(text).toContain("! Verknüpfungen der Buchungen: 1 Abweichung");
        expect(text).toContain("    Konto 3: 1 Abweichung bei 3 Zeilen");
        expect(text).toContain("1 Abweichung insgesamt.");
        expect(text).not.toContain(SECRET_NAME);
        expect(text).not.toContain(String(SECRET_AMOUNT));
        expect(text).not.toContain("37050299");
    });

    it("sees in every part what a faulty migration loses", () => {
        migrations.push({
            name: "9999-faulty",
            up: (x) =>
                x.exec(`
                    DELETE FROM account_sync_state WHERE account_id = 2;
                    UPDATE fints_connections SET bic = NULL;
                    DELETE FROM bank_login_accounts WHERE account_id = 2;
                    DELETE FROM funding_rejections WHERE part = 'refund';
                    UPDATE transaction_links SET rule_id = NULL WHERE rule_id = 1;
                    UPDATE rules SET definition = json_set(definition, '$.query', 'edeka') WHERE id = 2;
                    DELETE FROM rule_refs WHERE rule_id = 1 AND role = 'scope';
                    UPDATE transactions SET amount = amount + 1 WHERE id = 9;
                    DELETE FROM transaction_categories;
                    UPDATE balance_points SET amount = amount + 1 WHERE day = '2026-10-31';
                    UPDATE account_views SET group_id = NULL WHERE user_id = 2 AND account_id = 1;
                    UPDATE dashboard_cards SET config = '{"groupIds":[5],"rootGroupId":null}' WHERE id = 2;
                `),
        });
        try {
            const sections = compareDatabase(db);
            const off = (title: string) => section(sections, title).lines.filter((l) => l.differences > 0);
            expect(off("Abrufzustand der Konten")).toEqual([{ part: "", rows: 2, differences: 1 }]);
            expect(off("Bank der Bankzugänge")).toEqual([{ part: "", rows: 2, differences: 1 }]);
            expect(off("Zustimmungen bei der Bank")).toEqual([{ part: "", rows: 4, differences: 1 }]);
            expect(off("Entscheidungen des Zuordners")).toEqual([{ part: "Konto 2", rows: 2, differences: 1 }]);
            expect(off("Verknüpfungen der Buchungen")).toEqual([
                { part: "Konto 1", rows: 5, differences: 1 },
                { part: "Konto 3", rows: 3, differences: 1 },
            ]);
            expect(off("Regeln")).toEqual([{ part: "", rows: 2, differences: 2 }]);
            expect(off("Kontobaum je Benutzer")).toEqual([{ part: "", rows: 6, differences: 1 }]);
            expect(off("Karten der Übersicht")).toEqual([{ part: "", rows: 2, differences: 1 }]);
            expect(off("Buchungen und Summe je Konto")).toEqual([{ part: "Konto 1", rows: 1, differences: 1 }]);
            expect(off("Buchungen mit ihrem Datensatz")).toEqual([{ part: "Konto 1", rows: 5, differences: 1 }]);
            expect(off("Tabelle transactions")).toEqual([{ part: "Konto 1", rows: 5, differences: 1 }]);
            expect(off("Tabelle transaction_categories")).toEqual([{ part: "", rows: 1, differences: 1 }]);
            expect(off("Tabelle bank_login_accounts")).toEqual([{ part: "", rows: 2, differences: 1 }]);
            // Konto 1 has no balance of the bank: its balance is the sum of its bookings
            expect(off("Saldo und Anfangssaldo je Konto")).toEqual([{ part: "Konto 1", rows: 1, differences: 1 }]);
            expect(off("Saldo der Bank je Tag")).toEqual([{ part: "Konto 2", rows: 4, differences: 1 }]);
            expect(formatCompare(sections).at(-1)).toBe("17 Abweichungen insgesamt.");
        } finally {
            migrations.pop();
        }
    });

    it("runs exactly the migrations after 0037", () => {
        expect(pendingMigrations().map((m) => m.name)).toEqual(migrations.slice(until0037.length).map((m) => m.name));
        expect(pendingMigrations()[0]?.name).toBe("0038-account-sync-state");
    });
});

describe("db-compare on the encrypted file", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), "mbm-compare-"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("reads the file read only, while the server has it open, and writes nothing", () => {
        const key = randomBytes(32);
        const file = path.join(dir, "mbm.db");
        const server = openDatabase(file, key);
        try {
            migrateTo0037(server);
            fill(server);
            const files = () => readdirSync(dir).sort();
            // Every reader marks its place in mbm.db-shm, the index of the WAL SQLite shares between
            // connections; it holds no content. The database and its WAL stay as they are.
            const hashes = () =>
                files()
                    .filter((f) => !f.endsWith("-shm"))
                    .map((f) => createHash("sha256").update(readFileSync(path.join(dir, f))).digest("hex"));
            const [namesBefore, hashesBefore] = [files(), hashes()];

            const ro = openDatabaseReadOnly(file, key);
            try {
                expect(formatCompare(compareDatabase(ro)).at(-1)).toBe("Alles gleich.");
                // The copy is writable, the file is not
                const copy = memoryCopy(ro);
                copy.exec("DELETE FROM transaction_categories");
                copy.close();
                expect(() => ro.exec("DELETE FROM transaction_categories")).toThrow();
            } finally {
                ro.close();
            }

            expect(files()).toEqual(namesBefore);
            expect(hashes()).toEqual(hashesBefore);
            expect(schemaState(server)).toBe("ok");
            expect(server.prepare("SELECT count(*) AS n FROM transaction_categories").get()).toEqual({ n: 1 });
            for (const f of files()) expect(readFileSync(path.join(dir, f)).includes(SECRET_NAME)).toBe(false);
        } finally {
            server.close();
        }
    });
});
