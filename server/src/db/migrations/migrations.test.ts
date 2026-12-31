import { RuleDocument, SUPPLIED_RULES, upgradeRuleDocument } from "@mbm/shared";
import Database from "better-sqlite3-multiple-ciphers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initial } from "./0001-initial.js";
import { unread } from "./0002-unread.js";
import { bookingDetails } from "./0003-booking-details.js";
import { importFormats } from "./0004-import-formats.js";
import { bookingReturns } from "./0005-booking-returns.js";
import { counterpartyAccount } from "./0006-counterparty-account.js";
import { ruleActions } from "./0007-rule-actions.js";
import { bookingReferences } from "./0008-booking-references.js";
import { transactionsFetchedAt } from "./0009-transactions-fetched-at.js";
import { orderWrites } from "./0010-order-writes.js";
import { foreignKeyIndexes } from "./0011-foreign-key-indexes.js";
import { bookingGuards } from "./0012-booking-guards.js";
import { accountKind } from "./0013-account-kind.js";
import { transferChecks } from "./0014-transfer-checks.js";
import { psd2Connections } from "./0015-psd2-connections.js";
import { paypalFunding } from "./0016-paypal-funding.js";
import { bookingEdits } from "./0017-booking-edits.js";
import { psd2AccountConsents } from "./0018-psd2-account-consents.js";
import { accountClosed } from "./0019-account-closed.js";
import { stableIds } from "./0020-stable-ids.js";
import { ruleGroups } from "./0021-rule-groups.js";
import { counterCreated } from "./0022-counter-created.js";
import { counterAuto } from "./0023-counter-auto.js";
import { dropCounterDefault } from "./0024-drop-counter-default.js";
import { infoDates } from "./0025-info-dates.js";
import { paypalFromRules } from "./0028-paypal-from-rules.js";
import { balanceHistory } from "./0029-balance-history.js";
import { voidedHint } from "./0030-voided-hint.js";
import { declinedPayments } from "./0031-declined-payments.js";
import { transactionMarks } from "./0032-transaction-marks.js";
import { refundSettlements } from "./0033-refund-settlements.js";
import { fundingDecisions } from "./0034-funding-decisions.js";
import { accountSyncState } from "./0038-account-sync-state.js";
import { bankAccess } from "./0039-bank-access.js";
import { fundingMembers } from "./0040-funding-members.js";
import { transactionLinks } from "./0041-transaction-links.js";
import { ruleDefinitions } from "./0042-rule-definitions.js";
import { transactionRecords } from "./0043-transaction-records.js";
import { balancePoints } from "./0044-balance-points.js";
import { transactionViews } from "./0045-transaction-views.js";
import { connectorKind } from "./0046-connector-kind.js";
import { transferOrders } from "./0047-transfer-orders.js";
import { unusedColumns } from "./0048-unused-columns.js";
import { fundingExternal } from "./0049-funding-external.js";
import { fundingConfirmed } from "./0050-funding-confirmed.js";
import { categoryFlow } from "./0051-category-flow.js";
import { webConnections } from "./0052-web-connections.js";
import { activityRefs } from "./0054-activity-refs.js";
import { settingsIos } from "./0057-settings-ios.js";
import { severalFints } from "./0058-several-fints.js";
import { permissions } from "./0059-permissions.js";
import { accountIdent } from "./0060-account-ident.js";
import { ruleAccounts } from "./0061-rule-accounts.js";
import { accountTree } from "./0062-account-tree.js";
import { ruleTopics } from "./0063-rule-topics.js";
import { transferRules } from "./0064-transfer-rules.js";
import { SUPPLIED } from "../../services/suppliedrules.js";
import { applyMigration, migrations, type Migration } from "./index.js";

const columns = (db: Database.Database, table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);

describe("0001-initial", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        applyMigration(db, initial);
    });
    afterEach(() => db.close());

    it("keeps one slot for uncategorized bookings and lets it fall back to the top level when its parent goes", () => {
        db.exec("INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Freizeit', 'tag', 'green', 0)");
        db.exec("INSERT INTO uncategorized_slot (id, parent_id, position) VALUES (1, 1, 0)");
        expect(() => db.exec("INSERT INTO uncategorized_slot (id, parent_id, position) VALUES (2, NULL, NULL)")).toThrow();
        db.exec("DELETE FROM categories WHERE id = 1");
        expect(db.prepare("SELECT parent_id AS parentId FROM uncategorized_slot").get()).toEqual({ parentId: null });
    });

    it("limits overview cards to the 12-column grid and drops them with their user", () => {
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '2026-01-01T00:00:00Z');
            INSERT INTO dashboard_cards (id, user_id, position, type, width, title, config) VALUES (1, 1, 0, 'balance', 8, NULL, '{}');
        `);
        expect(db.prepare("SELECT height FROM dashboard_cards WHERE id = 1").get()).toEqual({ height: null });
        expect(() => db.exec("UPDATE dashboard_cards SET width = 13 WHERE id = 1")).toThrow();
        expect(() => db.exec("UPDATE dashboard_cards SET width = 0 WHERE id = 1")).toThrow();
        expect(() => db.exec("UPDATE dashboard_cards SET height = 1 WHERE id = 1")).toThrow();
        db.exec("UPDATE dashboard_cards SET width = 12, height = 6 WHERE id = 1");
        db.exec("DELETE FROM users WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM dashboard_cards").get()).toEqual({ n: 0 });
    });

    it("stores rules as a query and marks the preset category of counter bookings", () => {
        expect(columns(db, "category_rules")).toContain("query");
        expect(columns(db, "category_rules")).not.toContain("field");
        expect(columns(db, "categories")).toContain("counter_default");
        expect(columns(db, "categories")).not.toContain("system_key");
        db.exec(`
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Umbuchung', 'arrow-left-right', 'neutral', 0);
            INSERT INTO category_rules (query, category_id, position, created_at) VALUES ('gegenseite:rewe', 1, 0, '2026-01-01T00:00:00Z');
        `);
        expect(db.prepare("SELECT counter_default AS preset FROM categories WHERE id = 1").get()).toEqual({ preset: 0 });
        expect(db.prepare("SELECT active FROM category_rules").get()).toEqual({ active: 1 });
    });

    it("drops the ignored accounts with their bank access", () => {
        db.exec(`
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (1, 'Sparkasse', 'Sparkasse', '37050299', 'https://x.invalid', 'landmark', 'red', '2026-01-01T00:00:00Z');
            INSERT INTO bank_ignored_accounts (connection_id, external_id, created_at) VALUES (1, 'DE02', '2026-01-01T00:00:00Z');
        `);
        expect(() => db.exec("INSERT INTO bank_ignored_accounts (connection_id, external_id, created_at) VALUES (1, 'DE02', '2026-01-02T00:00:00Z')")).toThrow();
        db.exec("DELETE FROM bank_connections WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM bank_ignored_accounts").get()).toEqual({ n: 0 });
    });

    it("never hands out a booking id again and releases a counter booking with its booking", () => {
        db.exec(`
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Giro', 'giro', 'bank', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (2, 'Bargeld', 'offline', 'banknote', 'green', 1, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, counterparty_name, status, first_seen_at, source, counter_transaction_id)
                VALUES (1, 1, '2026-11-01', -5000, 'Automat', 'booked', '2026-11-01T00:00:00Z', 'bank', NULL),
                       (2, 2, '2026-11-01', 5000, '', 'booked', '2026-11-01T00:00:00Z', 'manual', 1),
                       (3, 1, '2026-11-02', -1200, 'Kino', 'pending', '2026-11-02T00:00:00Z', 'bank', NULL);
            UPDATE transactions SET counter_transaction_id = 2 WHERE id = 1;
        `);
        // The pending booking goes, a new one comes: it gets a fresh id, not 3
        db.exec("DELETE FROM transactions WHERE id = 3");
        const id = Number(db.prepare("INSERT INTO transactions (account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, '2026-11-03', -800, 'booked', '2026-11-03T00:00:00Z', 'bank')").run().lastInsertRowid);
        expect(id).toBe(4);
        db.exec("DELETE FROM transactions WHERE id = 1");
        expect(db.prepare("SELECT counter_transaction_id AS counter FROM transactions WHERE id = 2").get()).toEqual({ counter: null });
    });

    it("allows loan accounts, one account per bank access and external id, and keeps the full card number", () => {
        db.exec(`
            INSERT INTO accounts (id, connection_id, external_id, name, kind, icon, color, position, created_at)
                VALUES (1, 1, 'DE02', 'Giro', 'giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO accounts (id, name, kind, reference_account_id, icon, color, position, opening_balance, created_at)
                VALUES (2, 'Bargeld', 'offline', 1, 'banknote', 'green', 1, 1500, '2026-01-01T00:00:00Z');
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (3, 'Darlehen', 'loan', 'percent', 'red', 2, '2026-01-01T00:00:00Z');
            INSERT INTO accounts (id, connection_id, external_id, card_number, name, kind, icon, color, position, created_at)
                VALUES (4, 1, '4111000000001234', '4111000000001234', 'Visa', 'credit_card', 'credit-card', 'blue', 3, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-11-01', -5000, 'booked', '2026-11-01T00:00:00Z', 'bank');
        `);
        expect(columns(db, "accounts")).not.toContain("card_number_masked");
        expect(db.prepare("SELECT info_attributes AS a, info_notes AS n, orders_fetched_at AS o FROM accounts WHERE id = 3").get()).toEqual({ a: "[]", n: "", o: null });
        expect(() => db.exec("INSERT INTO accounts (name, kind, icon, color, position, created_at) VALUES ('Depot', 'depot', 'chart-line', 'red', 4, '2026-01-01T00:00:00Z')")).toThrow();
        expect(() => db.exec("INSERT INTO accounts (connection_id, external_id, name, kind, icon, color, position, created_at) VALUES (1, 'DE02', 'Doppelt', 'giro', 'landmark', 'blue', 5, '2026-01-01T00:00:00Z')")).toThrow();
        // Bookings go with their account, the reference account is released
        db.exec("DELETE FROM accounts WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM transactions").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT reference_account_id AS ref FROM accounts WHERE id = 2").get()).toEqual({ ref: null });
    });
});

describe("0002-unread", () => {
    it("starts with nothing new and drops marks with their booking or user", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        applyMigration(db, initial);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '2026-01-01T00:00:00Z'), (2, 'Ben', '2026-01-01T00:00:00Z');
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'offline', 'Bargeld', 'banknote', 'green', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-01-02', -100, 'booked', '2026-01-02T00:00:00Z', 'manual');
        `);
        applyMigration(db, unread);
        expect(db.prepare("SELECT count(*) AS n FROM transaction_unread").get()).toEqual({ n: 0 });
        db.exec("INSERT INTO transaction_unread (user_id, transaction_id) VALUES (1, 1), (2, 1)");
        expect(() => db.exec("INSERT INTO transaction_unread (user_id, transaction_id) VALUES (1, 1)")).toThrow();
        db.exec("DELETE FROM users WHERE id = 2");
        expect(db.prepare("SELECT user_id AS userId FROM transaction_unread").all()).toEqual([{ userId: 1 }]);
        db.exec("DELETE FROM transactions WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM transaction_unread").get()).toEqual({ n: 0 });
        db.close();
    });
});

describe("0003-booking-details", () => {
    it("adds booking text and ultimate party, empty for bookings already there", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        applyMigration(db, initial);
        applyMigration(db, unread);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, raw) VALUES
                (1, 1, '2026-01-02', -100, 'booked', '2026-01-02T00:00:00Z', 'bank', '{"bookingText":"KARTENZAHLUNG"}');
        `);
        applyMigration(db, bookingDetails);
        expect(db.prepare("SELECT booking_text AS t, ultimate_party AS u FROM transactions").get()).toEqual({ t: "", u: "" });
        db.close();
    });
});

describe("0004-import-formats", () => {
    it("adds the details, taking them from what was kept of a bank fetch only", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        applyMigration(db, initial);
        applyMigration(db, unread);
        applyMigration(db, bookingDetails);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, end_to_end_id, raw) VALUES
                (1, 1, '2026-01-02', -100, 'booked', '2026-01-02T00:00:00Z', 'bank', 'E2E-1', '{"mandateId":"M1","creditorId":"C1","counterpartyBic":"BYLADEM1001","bankReference":"B1"}'),
                (2, 1, '2026-01-03', -100, 'booked', '2026-01-03T00:00:00Z', 'bank', 'NOTPROVIDED', '{"mandateId":null}'),
                (3, 1, '2026-01-04', -100, 'booked', '2026-01-04T00:00:00Z', 'bank', NULL, 'kein JSON'),
                (4, 1, '2026-01-05', -100, 'booked', '2026-01-05T00:00:00Z', 'import', 'E2E-4', '{"mandateId":"M4"}');
        `);
        applyMigration(db, importFormats);
        const rows = db.prepare("SELECT reference AS r, mandate_id AS m, creditor_id AS c, counterparty_bic AS b FROM transactions ORDER BY id").all();
        expect(rows).toEqual([
            { r: "E2E-1", m: "M1", c: "C1", b: "BYLADEM1001" },
            { r: "", m: "", c: "", b: "" },
            { r: "", m: "", c: "", b: "" },
            { r: "", m: "", c: "", b: "" },
        ]);
        db.exec("INSERT INTO import_formats (name, definition, created_at, updated_at) VALUES ('Format', '{}', 'x', 'x')");
        expect(() => db.exec("INSERT INTO import_formats (name, definition, created_at, updated_at) VALUES ('FORMAT', '{}', 'x', 'x')")).toThrow();
        db.close();
    });
});

describe("0005-booking-returns", () => {
    it("marks stored return debits, links one return per booking and lets go when a booking is deleted", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of [initial, unread, bookingDetails, importFormats]) applyMigration(db, m);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, booking_text) VALUES
                (1, 1, '2026-01-02', -100, 'booked', 'x', 'bank', 'LASTSCHRIFT'),
                (2, 1, '2026-01-03', 100, 'booked', 'x', 'bank', 'RUECKLASTSCHRIFT'),
                (3, 1, '2026-01-04', 100, 'booked', 'x', 'bank', 'Rücklastschrift'),
                (4, 1, '2026-01-05', 100, 'booked', 'x', 'bank', 'RÜCKLASTSCHRIFT');
        `);
        applyMigration(db, bookingReturns);
        expect(db.prepare("SELECT id FROM transactions WHERE is_return = 1 ORDER BY id").all()).toEqual([{ id: 2 }, { id: 3 }, { id: 4 }]);
        db.exec("UPDATE transactions SET return_of_id = 1 WHERE id = 2");
        expect(() => db.exec("UPDATE transactions SET return_of_id = 1 WHERE id = 3")).toThrow();
        db.exec("DELETE FROM transactions WHERE id = 1");
        expect(db.prepare("SELECT return_of_id AS r FROM transactions WHERE id = 2").get()).toEqual({ r: null });
        db.close();
    });
});

describe("0006-counterparty-account", () => {
    it("adds account and bank code, empty for bookings already there", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of [initial, unread, bookingDetails, importFormats, bookingReturns]) applyMigration(db, m);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-01-02', -100, 'booked', 'x', 'bank');
        `);
        applyMigration(db, counterpartyAccount);
        expect(db.prepare("SELECT counterparty_account AS a, counterparty_bank_code AS b FROM transactions").get()).toEqual({ a: "", b: "" });
        db.close();
    });
});

describe("0007-rule-actions", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of [initial, unread, bookingDetails, importFormats, bookingReturns, counterpartyAccount]) applyMigration(db, m);
        db.exec(`
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Lebensmittel', 'tag', 'green', 0);
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Giro', 'giro', 'bank', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-01-01', -100, 'booked', '2026-01-01T00:00:00Z', 'bank'), (2, 1, '2026-01-02', -200, 'booked', '2026-01-01T00:00:00Z', 'bank');
            INSERT INTO category_rules (id, query, category_id, position, active, created_at) VALUES (7, 'gegenseite:rewe konto:giro', 1, 3, 0, '2026-01-01T00:00:00Z'), (9, 'zweck:miete', 1, 1, 1, '2026-01-02T00:00:00Z');
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (1, 1, -100, 'rule', 7);
        `);
        applyMigration(db, ruleActions);
    });
    afterEach(() => db.close());

    it("keeps ids, order, queries and the link of assigned categories", () => {
        expect(db.prepare("SELECT id, query, category_id, position, active, name, extracts, edits, all_accounts FROM rules ORDER BY position").all()).toEqual([
            { id: 9, query: "zweck:miete", category_id: 1, position: 1, active: 1, name: "", extracts: "[]", edits: "[]", all_accounts: 1 },
            { id: 7, query: "gegenseite:rewe konto:giro", category_id: 1, position: 3, active: 0, name: "", extracts: "[]", edits: "[]", all_accounts: 1 },
        ]);
        expect(db.prepare("SELECT rule_id FROM transaction_categories").get()).toEqual({ rule_id: 7 });
        expect((db.pragma("foreign_key_list(transaction_categories)") as { table: string; from: string }[]).find((f) => f.from === "rule_id")?.table).toBe("rules");
        db.exec("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (2, 1, -200, 'rule', 9)");
        expect(db.prepare("SELECT count(*) AS n FROM transaction_edits").get()).toEqual({ n: 0 });
    });

    it("clears the link when a rule goes and keeps a rule whose category goes", () => {
        db.exec("DELETE FROM rules WHERE id = 7");
        expect(db.prepare("SELECT rule_id FROM transaction_categories").get()).toEqual({ rule_id: null });
        db.exec("DELETE FROM categories WHERE id = 1");
        expect(db.prepare("SELECT category_id FROM rules WHERE id = 9").get()).toEqual({ category_id: null });
    });
});

describe("0008-booking-references", () => {
    it("adds customer and bank reference, the bank reference from what was kept of a bank fetch", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of [initial, unread, bookingDetails, importFormats, bookingReturns, counterpartyAccount, ruleActions]) applyMigration(db, m);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, raw) VALUES
                (1, 1, '2026-01-02', -100, 'booked', 'x', 'bank', '{"bankReference":" B1 "}'),
                (2, 1, '2026-01-03', -100, 'booked', 'x', 'bank', '{"bankReference":null}'),
                (3, 1, '2026-01-04', -100, 'booked', 'x', 'bank', 'kein JSON'),
                (4, 1, '2026-01-05', -100, 'booked', 'x', 'bank', NULL),
                (5, 1, '2026-01-06', -100, 'booked', 'x', 'import', '{"bankReference":"B5"}');
        `);
        applyMigration(db, bookingReferences);
        expect(db.prepare("SELECT customer_reference AS k, bank_reference AS b FROM transactions ORDER BY id").all()).toEqual([
            { k: "", b: "B1" },
            { k: "", b: "" },
            { k: "", b: "" },
            { k: "", b: "" },
            { k: "", b: "" },
        ]);
        db.close();
    });
});

describe("0009-transactions-fetched-at", () => {
    it("adds the time of the last fetch, empty for accounts already there", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of [initial, unread, bookingDetails, importFormats, bookingReturns, counterpartyAccount, ruleActions, bookingReferences]) applyMigration(db, m);
        db.exec("INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z')");
        applyMigration(db, transactionsFetchedAt);
        expect(db.prepare("SELECT transactions_fetched_at AS f FROM accounts").get()).toEqual({ f: null });
        db.close();
    });
});

describe("0010-order-writes", () => {
    it("lets a transfer row stand for an order write; earlier transfers are creations of 'now'", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of [initial, unread, bookingDetails, importFormats, bookingReturns, counterpartyAccount, ruleActions, bookingReferences, transactionsFetchedAt]) applyMigration(db, m);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '2026-01-01T00:00:00Z');
            INSERT INTO transfers (id, request_id, account_id, created_by_name, payee_name, payee_iban, amount, remittance, end_to_end_id, status, created_at, updated_at)
            VALUES (1, 'r1', 1, 'Anna', 'Erika', 'DE89370400440532013000', 100, '', 'MBM-1', 'executed', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
        `);
        applyMigration(db, orderWrites);
        expect(db.prepare("SELECT action, execution, order_id AS orderId, previous FROM transfers").get()).toEqual({ action: "create", execution: "now", orderId: null, previous: null });
        expect(() => db.exec("UPDATE transfers SET action = 'move'")).toThrow();
        expect(() => db.exec("UPDATE transfers SET unit = 'day'")).toThrow();
        expect(columns(db, "standing_orders")).toContain("end_to_end_id");
        expect(columns(db, "scheduled_transfers")).toContain("end_to_end_id");
        db.close();
    });
});

/** A database with every migration before `m`. */
function before(m: Migration): Database.Database {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    for (const x of migrations.slice(0, migrations.indexOf(m))) applyMigration(db, x);
    return db;
}

const T0 = "2026-01-01T00:00:00Z";

describe("0011-foreign-key-indexes", () => {
    // Foreign key columns that stay without an index: small tables, or rows that go one at a time
    // (a user, a device, a rule), where one pass through the child table costs nothing.
    const WITHOUT_INDEX = new Set([
        "accounts.group_id", // a few dozen accounts
        "account_groups.parent_id",
        "categories.parent_id",
        "uncategorized_slot.parent_id",
        "rules.category_id",
        "bank_logins.user_id", // one row per user and bank access
        "devices.user_id",
        "dashboard_cards.user_id",
        "imports.user_id", // the user ids: a user is removed once
        "transactions.created_by",
        "transfers.created_by",
        "transfers.login_id", // a bank login goes once
        "activity_log.user_id",
        "funding_decisions.user_id",
        "funding_decisions.confirmed_by",
    ]);

    it("gives every foreign key column an index, apart from the list above", () => {
        const db = new Database(":memory:");
        db.pragma("foreign_keys = ON");
        for (const m of migrations) applyMigration(db, m);
        const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((r) => r.name);
        const missing: string[] = [];
        for (const table of tables) {
            const info = db.pragma(`table_info(${table})`) as { name: string; type: string; pk: number }[];
            const pk = info.filter((c) => c.pk > 0);
            const leading = new Set((db.pragma(`index_list(${table})`) as { name: string }[]).map((i) => (db.pragma(`index_info(${i.name})`) as { seqno: number; name: string }[]).find((c) => c.seqno === 0)?.name));
            for (const fk of db.pragma(`foreign_key_list(${table})`) as { from: string }[]) {
                const rowid = pk.length === 1 && pk[0]!.name === fk.from && pk[0]!.type.toUpperCase() === "INTEGER";
                if (!rowid && !leading.has(fk.from) && !WITHOUT_INDEX.has(`${table}.${fk.from}`)) missing.push(`${table}.${fk.from}`);
            }
        }
        expect(missing).toEqual([]);
        db.close();
    });

    it("lets a booking with a counter booking and a transfer go without a scan", () => {
        const db = before(foreignKeyIndexes);
        applyMigration(db, foreignKeyIndexes);
        const plan = (sql: string) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(" ");
        expect(plan("SELECT id FROM transactions WHERE counter_transaction_id = 1")).toContain("transactions_counter");
        expect(plan("SELECT id FROM transfers WHERE transaction_id = 1")).toContain("transfers_transaction");
        db.close();
    });
});

describe("0012-booking-guards", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(bookingGuards);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'Giro', 'landmark', 'blue', 0, '${T0}'), (2, 'giro', 'Zweit', 'landmark', 'blue', 1, '${T0}');
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'A', 'tag', 'green', 0), (2, NULL, 'B', 'tag', 'green', 1);
            INSERT INTO transactions (id, account_id, fingerprint, booking_date, amount, status, first_seen_at, source) VALUES
                (1, 1, 'fp#1', '2026-01-02', -100, 'booked', '${T0}', 'bank'),
                (2, 1, 'fp#1', '2026-01-02', -100, 'booked', '${T0}', 'bank'),
                (3, 1, 'fp#1', '2026-01-02', -100, 'booked', '${T0}', 'bank'),
                (4, 2, 'fp#1', '2026-01-02', -100, 'booked', '${T0}', 'bank'),
                (5, 1, NULL, '2026-01-03', -500, 'booked', '${T0}', 'manual'),
                (6, 1, NULL, '2026-01-03', -100, 'booked', '${T0}', 'manual');
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES
                (1, 1, -100, 'rule'),
                (5, 1, -300, 'manual'),
                (6, 1, -20, 'manual'), (6, 2, -80, 'manual');
        `);
        applyMigration(db, bookingGuards);
    });
    afterEach(() => db.close());

    it("gives a single share the amount of its booking and leaves the shares of a split alone", () => {
        expect(db.prepare("SELECT transaction_id AS tx, category_id AS category, amount FROM transaction_categories ORDER BY transaction_id, category_id").all()).toEqual([
            { tx: 1, category: 1, amount: -100 },
            { tx: 5, category: 1, amount: -500 },
            { tx: 6, category: 1, amount: -20 },
            { tx: 6, category: 2, amount: -80 },
        ]);
    });

    it("keeps a fingerprint once per account and marks the younger duplicates instead of deleting them", () => {
        expect(db.prepare("SELECT id, fingerprint FROM transactions ORDER BY id").all()).toEqual([
            { id: 1, fingerprint: "fp#1" },
            { id: 2, fingerprint: "fp#1~2" },
            { id: 3, fingerprint: "fp#1~3" },
            { id: 4, fingerprint: "fp#1" },
            { id: 5, fingerprint: null },
            { id: 6, fingerprint: null },
        ]);
        expect(() => db.exec("UPDATE transactions SET fingerprint = 'fp#1' WHERE id = 2")).toThrow();
    });
});

describe("0013-account-kind", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(accountKind);
        db.exec(`
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (1, 'Sparkasse', 'Sparkasse', '37050299', 'https://x.invalid', 'landmark', 'red', '${T0}');
            INSERT INTO account_groups (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Alltag', 'wallet', 'blue', 0);
            INSERT INTO accounts (id, connection_id, external_id, card_number, name, kind, reference_account_id, group_id, icon, color, position, hidden, opening_balance, created_at, transactions_fetched_at) VALUES
                (1, 1, 'DE02', NULL, 'Giro', 'giro', NULL, 1, 'landmark', 'blue', 0, 0, 500, '${T0}', '${T0}'),
                (2, NULL, NULL, NULL, 'Bargeld', 'offline', NULL, 1, 'banknote', 'green', 1, 1, 1500, '${T0}', NULL),
                (3, NULL, NULL, '4111000000001234', 'Visa', 'offline', 1, NULL, 'credit-card', 'violet', 2, 0, -200, '${T0}', NULL),
                (4, 9, 'DE09', NULL, 'Verwaist', 'savings', NULL, NULL, 'piggy-bank', 'teal', 3, 0, NULL, '${T0}', NULL);
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 2, '2026-01-02', -100, 'booked', '${T0}', 'manual');
            INSERT INTO transfers (id, request_id, account_id, created_by_name, payee_name, payee_iban, amount, remittance, end_to_end_id, status, created_at, updated_at)
            VALUES (1, 'r1', 1, 'Anna', 'Erika', 'DE89370400440532013000', 100, '', 'MBM-1', 'executed', '${T0}', '${T0}');
        `);
        applyMigration(db, accountKind);
    });
    afterEach(() => db.close());

    it("turns the kind offline into other, or credit card with a card number, and keeps everything else", () => {
        expect(db.prepare("SELECT id, connection_id AS c, external_id AS e, kind, reference_account_id AS ref, group_id AS g, hidden, opening_balance AS ob, transactions_fetched_at AS f FROM accounts ORDER BY id").all()).toEqual([
            { id: 1, c: 1, e: "DE02", kind: "giro", ref: null, g: 1, hidden: 0, ob: 500, f: T0 },
            { id: 2, c: null, e: null, kind: "other", ref: null, g: 1, hidden: 1, ob: 1500, f: null },
            { id: 3, c: null, e: null, kind: "credit_card", ref: 1, g: null, hidden: 0, ob: -200, f: null },
            { id: 4, c: null, e: null, kind: "savings", ref: null, g: null, hidden: 0, ob: null, f: null },
        ]);
        expect(() => db.exec("UPDATE accounts SET kind = 'offline' WHERE id = 2")).toThrow();
        expect(columns(db, "accounts").at(-1)).toBe("transactions_fetched_at");
    });

    it("keeps the links of the other tables to the accounts", () => {
        for (const table of ["transactions", "transfers", "balances", "imports", "bank_login_accounts", "sync_runs", "rule_accounts"]) {
            expect((db.pragma(`foreign_key_list(${table})`) as { table: string; from: string }[]).filter((f) => f.from === "account_id").map((f) => f.table)).toEqual(["accounts"]);
        }
        db.exec("DELETE FROM accounts WHERE id = 2");
        expect(db.prepare("SELECT count(*) AS n FROM transactions").get()).toEqual({ n: 0 });
        db.exec("DELETE FROM accounts WHERE id = 1");
        expect(db.prepare("SELECT reference_account_id AS ref FROM accounts WHERE id = 3").get()).toEqual({ ref: null });
        expect(db.prepare("SELECT count(*) AS n FROM transfers").get()).toEqual({ n: 0 });
    });

    it("keeps a bank access while accounts hang on it, and links an account fully or not at all", () => {
        expect(() => db.exec("DELETE FROM bank_connections WHERE id = 1")).toThrow();
        expect(() => db.exec("UPDATE accounts SET external_id = NULL WHERE id = 1")).toThrow();
        expect(() => db.exec("UPDATE accounts SET external_id = 'X' WHERE id = 2")).toThrow();
        expect(() => db.exec("UPDATE accounts SET hidden = 2 WHERE id = 2")).toThrow();
        expect(() => db.exec("INSERT INTO accounts (connection_id, external_id, name, kind, icon, color, position, created_at) VALUES (1, 'DE02', 'Doppelt', 'giro', 'x', 'x', 9, 'x')")).toThrow();
        db.exec("UPDATE accounts SET connection_id = NULL, external_id = NULL WHERE id = 1");
        db.exec("DELETE FROM bank_connections WHERE id = 1");
    });
});

describe("0014-transfer-checks", () => {
    const insert = (db: Database.Database, id: number, columns: Record<string, string | number | null>) => {
        const all: Record<string, string | number | null> = {
            id, request_id: `r${id}`, account_id: 1, created_by_name: "Anna", payee_name: "Erika", payee_iban: "DE89370400440532013000", amount: 100, remittance: "",
            end_to_end_id: `MBM-${id}`, status: "executed", created_at: T0, updated_at: T0, ...columns,
        };
        db.prepare(`INSERT INTO transfers (${Object.keys(all).join(", ")}) VALUES (${Object.keys(all).map(() => "?").join(", ")})`).run(...Object.values(all));
    };
    const RHYTHM = { first_date: "2026-02-01", unit: "month", every: 1, execution_day: 1 };
    const prepared = () => {
        const db = before(transferChecks);
        db.exec(`INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'other', 'Giro', 'landmark', 'blue', 0, '${T0}')`);
        insert(db, 1, {});
        insert(db, 2, { execution: "date", execution_date: "2026-02-01" });
        insert(db, 3, { execution: "standing", ...RHYTHM, order_id: 4 });
        insert(db, 4, { execution: "standing", action: "change", ...RHYTHM, bank_order_id: "B1", previous: "{}" });
        insert(db, 5, { execution: "date", action: "delete", execution_date: "2026-02-01", bank_order_id: "B2", previous: "{}" });
        insert(db, 6, { bank_order_id: "B3" });
        return db;
    };

    it("keeps the rows and their indexes", () => {
        const db = prepared();
        applyMigration(db, transferChecks);
        expect(db.prepare("SELECT id, execution, action, bank_order_id AS b FROM transfers ORDER BY id").all()).toEqual([
            { id: 1, execution: "now", action: "create", b: null },
            { id: 2, execution: "date", action: "create", b: null },
            { id: 3, execution: "standing", action: "create", b: null },
            { id: 4, execution: "standing", action: "change", b: "B1" },
            { id: 5, execution: "date", action: "delete", b: "B2" },
            { id: 6, execution: "now", action: "create", b: "B3" },
        ]);
        const indexes = (db.pragma("index_list(transfers)") as { name: string }[]).map((i) => i.name);
        expect(indexes).toEqual(expect.arrayContaining(["transfers_account", "transfers_created", "transfers_transaction"]));
        db.close();
    });

    it("refuses rows that do not fit their kind", () => {
        const db = prepared();
        applyMigration(db, transferChecks);
        const refused: Record<string, string | number | null>[] = [
            { action: "change", bank_order_id: "B", previous: "{}" }, // now: only a creation
            { execution_date: "2026-02-01" }, // now: no date
            { ...RHYTHM }, // now: no rhythm
            { previous: "{}" }, // now: no previous order
            { execution: "date" }, // date: without a date
            { execution: "date", execution_date: "2026-02-01", ...RHYTHM }, // date: with a rhythm
            { execution: "standing", first_date: "2026-02-01", unit: "month", every: 1 }, // standing: without the day
            { execution: "standing", ...RHYTHM, execution_date: "2026-02-01" }, // standing: with a date
            { execution: "date", execution_date: "2026-02-01", action: "delete", previous: "{}" }, // without the bank's order
            { execution: "date", execution_date: "2026-02-01", action: "change", bank_order_id: "B" }, // without the order before
            { instant: 2 },
            { vop_structured: 2 },
            { unconfirmed: 2 },
        ];
        refused.forEach((columns, i) => expect(() => insert(db, 100 + i, columns), JSON.stringify(columns)).toThrow());
        db.close();
    });

    it("stops with the ids, and nothing else, when a stored row does not fit", () => {
        const db = prepared();
        db.exec("UPDATE transfers SET execution_date = NULL WHERE id = 2");
        db.exec("UPDATE transfers SET previous = NULL WHERE id = 5");
        expect(() => applyMigration(db, transferChecks)).toThrow("2 transfer rows do not fit their kind (ids 2, 5)");
        expect(columns(db, "transfers")).toContain("previous");
        db.close();
    });
});

describe("0015-psd2-connections", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(psd2Connections);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}');
            INSERT INTO bank_connections (id, name, bank_name, blz, bic, fints_url, icon, color, created_at) VALUES (1, 'Sparkasse', 'Sparkasse Musterstadt', '37050299', 'BYLADEM1001', 'https://x.invalid', 'landmark', 'red', '${T0}');
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, sealed_credentials, sealed_connector_state, save_pin, tan_method, tan_method_name, tan_medium, status, last_sync_at, last_error, created_at)
            VALUES (1, 1, 1, '••••7731', 'sealed', 'state', 0, '942', 'pushTAN', 'iPhone', 'ready', '${T0}', NULL, '${T0}'),
                   (2, 1, 2, '••••0001', NULL, NULL, 1, NULL, NULL, NULL, 'credentials_lost', NULL, 'weg', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, name, kind, icon, color, position, created_at) VALUES (1, 1, 'DE02', 'Giro', 'giro', 'landmark', 'blue', 0, '${T0}');
            INSERT INTO bank_login_accounts (login_id, account_id, account_ref, allowed_operations) VALUES (1, 1, '{}', '{}');
            INSERT INTO sync_runs (id, connection_id, login_id, user_id, account_id, started_at, trigger, result) VALUES (1, 1, 1, 1, 1, '${T0}', 'manual', 'ok');
        `);
        applyMigration(db, psd2Connections);
    });
    afterEach(() => db.close());

    it("keeps the FinTS accesses and logins as they were", () => {
        expect(db.prepare("SELECT id, connector, blz, bic, fints_url AS url, aspsp, country FROM bank_connections").all()).toEqual([
            { id: 1, connector: "fints", blz: "37050299", bic: "BYLADEM1001", url: "https://x.invalid", aspsp: "", country: "" },
        ]);
        expect(db.prepare("SELECT id, login_hint AS hint, sealed_credentials AS c, sealed_connector_state AS s, save_pin AS p, tan_method AS m, tan_medium AS tm, status, last_error AS e, consent_until AS cu FROM bank_logins ORDER BY id").all()).toEqual([
            { id: 1, hint: "••••7731", c: "sealed", s: "state", p: 0, m: "942", tm: "iPhone", status: "ready", e: null, cu: null },
            { id: 2, hint: "••••0001", c: null, s: null, p: 1, m: null, tm: null, status: "credentials_lost", e: "weg", cu: null },
        ]);
    });

    it("keeps the links of the other tables", () => {
        for (const [table, from] of [["bank_logins", "connection_id"], ["accounts", "connection_id"], ["sync_runs", "connection_id"], ["bank_ignored_accounts", "connection_id"]] as const) {
            expect((db.pragma(`foreign_key_list(${table})`) as { table: string; from: string }[]).filter((f) => f.from === from).map((f) => f.table)).toEqual(["bank_connections"]);
        }
        for (const table of ["bank_login_accounts", "sync_runs", "transfers"]) {
            expect((db.pragma(`foreign_key_list(${table})`) as { table: string; from: string }[]).filter((f) => f.from === "login_id").map((f) => f.table)).toEqual(["bank_logins"]);
        }
        db.exec("DELETE FROM bank_logins WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM bank_login_accounts").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT login_id AS l FROM sync_runs").get()).toEqual({ l: null });
    });

    it("takes PSD2 accesses, one per bank, and FinTS accesses once per bank code and address", () => {
        const psd2 = (id: number, aspsp: string) => db.exec(`INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (${id}, '${aspsp}', 'enablebanking', '${aspsp}', '', '', 'wallet', 'blue', '${T0}', '${aspsp}', 'DE')`);
        psd2(2, "PayPal");
        psd2(3, "N26");
        expect(() => psd2(4, "PayPal")).toThrow();
        expect(() => db.exec(`INSERT INTO bank_connections (name, bank_name, blz, fints_url, icon, color, created_at) VALUES ('x', 'x', '37050299', 'https://x.invalid', 'x', 'x', '${T0}')`)).toThrow();
        // A kind gets the fields of its kind and only those
        expect(() => db.exec(`INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at) VALUES ('x', 'enablebanking', 'x', '', '', 'x', 'x', '${T0}')`)).toThrow();
        expect(() => db.exec(`INSERT INTO bank_connections (name, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES ('x', 'x', '1', 'https://y.invalid', 'x', 'x', '${T0}', 'PayPal', 'DE')`)).toThrow();
        expect(() => db.exec(`INSERT INTO bank_connections (name, connector, bank_name, blz, fints_url, icon, color, created_at) VALUES ('x', 'other', 'x', '1', 'https://y.invalid', 'x', 'x', '${T0}')`)).toThrow();
    });

    it("knows the status consent_needed and when an approval ends", () => {
        db.exec("UPDATE bank_logins SET status = 'consent_needed', consent_until = '2027-05-25T10:00:00.000Z' WHERE id = 2");
        expect(() => db.exec("UPDATE bank_logins SET status = 'expired' WHERE id = 2")).toThrow();
        expect(() => db.exec(`INSERT INTO bank_logins (connection_id, user_id, login_hint, created_at) VALUES (1, 1, 'x', '${T0}')`)).toThrow();
    });
});

describe("0016-paypal-funding", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(paypalFunding);
        db.exec(`
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (1, 'Sparkasse', 'Sparkasse', '37050299', 'https://x.invalid', 'landmark', 'red', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (2, 'PayPal', 'enablebanking', 'PayPal', '', '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE'),
                (3, 'N26', 'enablebanking', 'N26', '', '', 'landmark', 'blue', '${T0}', 'N26', 'DE');
            INSERT INTO accounts (id, connection_id, external_id, name, kind, icon, color, position, created_at) VALUES
                (1, 1, 'DE02', 'Giro', 'giro', 'landmark', 'blue', 0, '${T0}'),
                (2, 2, 'PP1', 'PayPal', 'giro', 'wallet', 'blue', 1, '${T0}'),
                (3, 3, 'DE03', 'N26', 'giro', 'landmark', 'blue', 2, '${T0}'),
                (4, NULL, NULL, 'Bar', 'other', 'wallet', 'blue', 3, '${T0}');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 2, '2026-10-01', -1999, 'booked', '${T0}', 'bank');
        `);
        applyMigration(db, paypalFunding);
    });
    afterEach(() => db.close());

    it("fetches PayPal accounts once from the start, no others", () => {
        expect(db.prepare("SELECT id, refetch_all AS r FROM accounts ORDER BY id").all()).toEqual([
            { id: 1, r: 0 },
            { id: 2, r: 1 },
            { id: 3, r: 0 },
            { id: 4, r: 0 },
        ]);
    });

    it("lets an added booking go with its payment", () => {
        db.exec(`INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, funding_of_id) VALUES (2, 2, '2026-10-01', 1999, 'booked', '${T0}', 'bank', 1)`);
        db.exec("DELETE FROM transactions WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM transactions").get()).toEqual({ n: 0 });
    });
});

describe("0017-booking-edits", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(bookingEdits);
        db.exec(`
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Bar', 'other', 'wallet', 'blue', 0, '${T0}');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-10-01', -1999, 'booked', '${T0}', 'bank');
        `);
        applyMigration(db, bookingEdits);
    });
    afterEach(() => db.close());

    it("leaves stored bookings unchanged and undeleted", () => {
        expect(db.prepare("SELECT amount, booking_date AS d, deleted_at AS del, original_amount AS oa, original_booking_date AS od FROM transactions").get()).toEqual({ amount: -1999, d: "2026-10-01", del: null, oa: null, od: null });
    });
});

describe("0018-psd2-account-consents", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(psd2AccountConsents);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Alex', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (1, 'PayPal', 'enablebanking', 'PayPal', '', '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE');
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, created_at, consent_until) VALUES (1, 1, 1, 'App ••••0001', '${T0}', '2027-05-01T00:00:00.000Z');
            INSERT INTO accounts (id, connection_id, external_id, name, kind, icon, color, position, created_at) VALUES (1, 1, 'PP1', 'PayPal', 'giro', 'wallet', 'blue', 0, '${T0}');
            INSERT INTO bank_login_accounts (login_id, account_id, account_ref, allowed_operations) VALUES (1, 1, '{}', '{}');
        `);
        applyMigration(db, psd2AccountConsents);
    });
    afterEach(() => db.close());

    it("keeps the links, with no end per account yet", () => {
        expect(db.prepare("SELECT login_id, account_id, consent_until FROM bank_login_accounts").all()).toEqual([{ login_id: 1, account_id: 1, consent_until: null }]);
    });
});

describe("0019-account-closed", () => {
    it("leaves stored accounts open", () => {
        const db = before(accountClosed);
        db.exec(`INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Bar', 'other', 'wallet', 'blue', 0, '${T0}')`);
        applyMigration(db, accountClosed);
        expect(db.prepare("SELECT closed_on FROM accounts").get()).toEqual({ closed_on: null });
        db.close();
    });
});

describe("0020-stable-ids", () => {
    const REBUILT = ["users", "devices", "dashboard_cards", "bank_connections", "bank_logins", "sync_runs", "account_groups", "accounts", "imports", "categories", "rules", "standing_orders", "scheduled_transfers", "transfers", "payees"];
    // Tables with an id that may stay without AUTOINCREMENT
    const REUSABLE = new Set([
        "uncategorized_slot", // one row with a fixed id
    ]);

    type Row = Record<string, unknown>;
    const tables = (db: Database.Database) => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    const sqlOf = (db: Database.Database, table: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string }).sql;
    const maxId = (db: Database.Database, table: string) => (db.prepare(`SELECT max(id) AS id FROM ${table}`).get() as { id: number | null }).id;

    /** Columns, foreign keys, indexes and definition of every table, without AUTOINCREMENT. */
    const shape = (db: Database.Database) =>
        Object.fromEntries(
            tables(db).map((t) => [
                t,
                {
                    columns: db.pragma(`table_xinfo(${t})`),
                    foreignKeys: db.pragma(`foreign_key_list(${t})`),
                    indexes: (db.pragma(`index_list(${t})`) as Row[])
                        .map((i) => ({ name: i.name as string, unique: i.unique, origin: i.origin, partial: i.partial, columns: db.pragma(`index_xinfo("${i.name as string}")`), sql: db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?").get(i.name) }))
                        .sort((a, b) => a.name.localeCompare(b.name)),
                    sql: sqlOf(db, t).slice(sqlOf(db, t).indexOf("(")).replace(" AUTOINCREMENT", ""),
                },
            ]),
        );
    const rows = (db: Database.Database) => Object.fromEntries(tables(db).map((t) => [t, db.prepare(`SELECT * FROM ${t}`).all().map((r) => JSON.stringify(r)).sort()]));

    let db: Database.Database;
    beforeEach(() => {
        db = before(stableIds);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}'), (7, 'Cora', '${T0}');
            INSERT INTO devices (id, user_id, name, kind, token_hash, created_at) VALUES (1, 1, 'Mac', 'web', 'h1', '${T0}'), (4, 2, 'Mac', 'web', 'h2', '${T0}');
            INSERT INTO dashboard_cards (id, user_id, position, type, width, config) VALUES (1, 1, 0, 'balance', 6, '{}'), (3, 1, 1, 'balance', 6, '{}');
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (3, 'Sparkasse', 'Sparkasse', '37050299', 'https://x.invalid', 'landmark', 'red', '${T0}');
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, created_at) VALUES (2, 3, 1, '••••7731', '${T0}');
            INSERT INTO account_groups (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'A', 'wallet', 'blue', 0), (2, 1, 'B', 'wallet', 'blue', 0), (5, 2, 'C', 'wallet', 'blue', 0);
            INSERT INTO accounts (id, connection_id, external_id, name, kind, reference_account_id, group_id, icon, color, position, created_at, refetch_all, closed_on) VALUES
                (1, 3, 'DE02', 'Giro', 'giro', NULL, 5, 'landmark', 'blue', 0, '${T0}', 1, NULL),
                (2, NULL, NULL, 'Visa', 'credit_card', 1, 1, 'credit-card', 'violet', 1, '${T0}', 0, '2026-01-01'),
                (6, NULL, NULL, 'Bargeld', 'other', NULL, NULL, 'banknote', 'green', 2, '${T0}', 0, NULL);
            INSERT INTO imports (id, account_id, file_name, imported_at, user_id, rows, imported, skipped, column_map) VALUES (3, 6, 'a.csv', '${T0}', 1, 1, 1, 0, '{}');
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (11, NULL, 'A', 'tag', NULL, 0), (12, 11, 'B', 'tag', NULL, 0), (15, 12, 'C', 'tag', NULL, 0);
            INSERT INTO rules (id, query, category_id, position, created_at) VALUES (4, 'rewe', 12, 0, '${T0}');
            INSERT INTO rule_accounts (rule_id, account_id) VALUES (4, 1);
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, import_id) VALUES (1, 6, '2026-01-02', -100, 'booked', '${T0}', 'import', 3), (2, 1, '2026-01-02', -100, 'booked', '${T0}', 'bank', NULL);
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (1, 15, -100, 'rule', 4);
            INSERT INTO transaction_unread (user_id, transaction_id) VALUES (1, 1);
            INSERT INTO sync_runs (id, connection_id, login_id, user_id, account_id, started_at, trigger) VALUES (9, 3, 2, 1, 1, '${T0}', 'manual');
            INSERT INTO standing_orders (id, account_id, payee_name, payee_iban, amount, remittance, unit, every, execution_day, first_date, fetched_at, end_to_end_id) VALUES (3, 1, 'Erika', 'DE89', 100, '', 'month', 1, 1, '2026-01-01', '${T0}', 'E2E');
            INSERT INTO scheduled_transfers (id, account_id, payee_name, payee_iban, amount, remittance, execution_date, fetched_at) VALUES (8, 1, 'Erika', 'DE89', 100, '', '2026-01-01', '${T0}');
            INSERT INTO transfers (id, request_id, account_id, login_id, created_by, created_by_name, payee_name, payee_iban, amount, remittance, end_to_end_id, status, transaction_id, created_at, updated_at)
            VALUES (5, 'r1', 1, 2, 1, 'Anna', 'Erika', 'DE89', 100, '', 'MBM-1', 'executed', 2, '${T0}', '${T0}');
            INSERT INTO payees (id, name, iban, created_at) VALUES (2, 'Erika', 'DE89', '${T0}');
            INSERT INTO activity_log (created_at, user_id, device_id, action) VALUES ('${T0}', 1, 4, 'x');
        `);
    });
    afterEach(() => db.close());

    it("changes nothing but AUTOINCREMENT: every definition, index, foreign key and row stays", () => {
        const before = { shape: shape(db), rows: rows(db) };
        for (const t of REBUILT) expect(before.rows[t]!.length, t).toBeGreaterThan(0);
        applyMigration(db, stableIds);
        expect(shape(db)).toEqual(before.shape);
        expect(rows(db)).toEqual(before.rows);
        expect(db.pragma("integrity_check", { simple: true })).toBe("ok");
        expect(db.pragma("foreign_key_check")).toEqual([]);
        expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
        for (const t of REBUILT) expect(sqlOf(db, t), t).toContain("id INTEGER PRIMARY KEY AUTOINCREMENT,");
    });

    it("counts on from the highest id of each table", () => {
        applyMigration(db, stableIds);
        for (const t of REBUILT) expect(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(t), t).toEqual({ seq: maxId(db, t) });
        expect(db.prepare("SELECT name FROM sqlite_sequence WHERE name LIKE '%_new'").all()).toEqual([]);
    });

    it("never hands out the highest id again", () => {
        applyMigration(db, stableIds);
        db.exec(`
            DELETE FROM accounts WHERE id = 6;
            INSERT INTO accounts (name, kind, icon, color, position, created_at) VALUES ('Neu', 'other', 'x', 'x', 0, '${T0}');
            DELETE FROM account_groups WHERE id = 5;
            INSERT INTO account_groups (name, icon, color, position) VALUES ('Neu', 'x', 'x', 0);
            DELETE FROM scheduled_transfers WHERE id = 8;
            INSERT INTO scheduled_transfers (account_id, payee_name, payee_iban, amount, remittance, execution_date, fetched_at) VALUES (1, 'x', 'x', 1, '', '2026-01-01', '${T0}');
            DELETE FROM users WHERE id = 7;
            INSERT INTO users (name, created_at) VALUES ('Neu', '${T0}');
        `);
        expect({ accounts: maxId(db, "accounts"), groups: maxId(db, "account_groups"), orders: maxId(db, "scheduled_transfers"), users: maxId(db, "users") }).toEqual({ accounts: 7, groups: 6, orders: 9, users: 8 });
    });

    it("keeps the rules of deletion", () => {
        applyMigration(db, stableIds);
        const count = (table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
        db.exec("DELETE FROM categories WHERE id = 11");
        expect({ categories: count("categories WHERE id IN (11, 12, 15)"), shares: count("transaction_categories") }).toEqual({ categories: 0, shares: 0 });
        db.exec("DELETE FROM account_groups WHERE id = 5");
        expect(db.prepare("SELECT group_id AS g FROM accounts WHERE id = 1").get()).toEqual({ g: null });
        expect(() => db.exec("DELETE FROM bank_connections WHERE id = 3")).toThrow();
        db.exec("DELETE FROM accounts WHERE id = 1");
        expect(db.prepare("SELECT reference_account_id AS r FROM accounts WHERE id = 2").get()).toEqual({ r: null });
        expect({ transfers: count("transfers"), standing: count("standing_orders"), scheduled: count("scheduled_transfers") }).toEqual({ transfers: 0, standing: 0, scheduled: 0 });
        db.exec("DELETE FROM users WHERE id = 1");
        expect({ logins: count("bank_logins"), cards: count("dashboard_cards"), devices: count("devices") }).toEqual({ logins: 0, cards: 0, devices: 1 });
    });

    it("leaves everything as it was when a definition is not the expected one", () => {
        // The last table of the list: all others are rebuilt by then
        db.exec("DROP TABLE payees; CREATE TABLE payees (id INTEGER NOT NULL, name TEXT)");
        const before = { shape: shape(db), rows: rows(db), sql: tables(db).map((t) => sqlOf(db, t)) };
        expect(() => applyMigration(db, stableIds)).toThrow("payees");
        expect({ shape: shape(db), rows: rows(db), sql: tables(db).map((t) => sqlOf(db, t)) }).toEqual(before);
        expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    });

    it("works on an empty database, and every table with an id has AUTOINCREMENT apart from the list above", () => {
        const empty = new Database(":memory:");
        empty.pragma("foreign_keys = ON");
        for (const m of migrations) applyMigration(empty, m);
        const missing = tables(empty).filter((t) => /\bid INTEGER PRIMARY KEY/.test(sqlOf(empty, t)) && !sqlOf(empty, t).includes("AUTOINCREMENT") && !REUSABLE.has(t));
        expect(missing).toEqual([]);
        empty.close();
    });
});

describe("0021-rule-groups", () => {
    it("leaves the rules as they are and ties a group to its rule and its group", () => {
        const db = before(ruleGroups);
        db.exec(`
            INSERT INTO account_groups (id, name, icon, color, position) VALUES (1, 'A', 'wallet', 'blue', 0), (2, 'B', 'wallet', 'blue', 1);
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Giro', 'giro', 'x', 'x', 0, 'x');
            INSERT INTO rules (id, query, all_accounts, position, created_at) VALUES (1, 'rewe', 1, 0, 'x'), (2, 'edeka', 0, 1, 'x');
            INSERT INTO rule_accounts (rule_id, account_id) VALUES (2, 1);
        `);
        const stored = () => [db.prepare("SELECT * FROM rules ORDER BY id").all(), db.prepare("SELECT * FROM rule_accounts").all()];
        const old = stored();
        applyMigration(db, ruleGroups);
        expect(stored()).toEqual(old);
        const groups = () => db.prepare("SELECT rule_id AS r, group_id AS g FROM rule_groups ORDER BY r, g").all();
        expect(groups()).toEqual([]);
        db.exec("INSERT INTO rule_groups (rule_id, group_id) VALUES (1, 1), (2, 1), (2, 2)");
        expect(() => db.exec("INSERT INTO rule_groups (rule_id, group_id) VALUES (2, 2)")).toThrow();
        expect(() => db.exec("INSERT INTO rule_groups (rule_id, group_id) VALUES (2, 99)")).toThrow();
        db.exec("DELETE FROM account_groups WHERE id = 1");
        expect(groups()).toEqual([{ r: 2, g: 2 }]);
        db.exec("DELETE FROM rules WHERE id = 2");
        expect(groups()).toEqual([]);
        db.close();
    });
});

describe("0022-counter-created", () => {
    it("marks the younger booking of each pair stored so far", () => {
        const db = before(counterCreated);
        db.exec(`
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Giro', 'giro', 'x', 'x', 0, 'x'), (2, 'Bargeld', 'other', 'x', 'x', 1, 'x');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES
                (1, 1, '2026-01-02', -100, 'booked', 'x', 'bank'), (2, 2, '2026-01-02', 100, 'booked', 'x', 'manual'), (3, 2, '2026-01-03', 100, 'booked', 'x', 'manual');
            UPDATE transactions SET counter_transaction_id = 3 - id WHERE id < 3;
        `);
        applyMigration(db, counterCreated);
        expect(db.prepare("SELECT id, counter_transaction_id AS other, counter_created AS made FROM transactions ORDER BY id").all()).toEqual([
            { id: 1, other: 2, made: 0 },
            { id: 2, other: 1, made: 1 },
            { id: 3, other: null, made: 0 },
        ]);
        db.close();
    });
});

describe("0023-counter-auto", () => {
    it("takes no pair stored so far for one MBM linked", () => {
        const db = before(counterAuto);
        db.exec(`
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Giro', 'giro', 'x', 'x', 0, 'x'), (2, 'Bargeld', 'other', 'x', 'x', 1, 'x');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES
                (1, 1, '2026-01-02', -100, 'booked', 'x', 'bank'), (2, 2, '2026-01-02', 100, 'booked', 'x', 'manual');
            UPDATE transactions SET counter_transaction_id = 3 - id;
        `);
        applyMigration(db, counterAuto);
        expect(db.prepare("SELECT counter_transaction_id AS other, counter_auto AS auto FROM transactions ORDER BY id").all()).toEqual([
            { other: 2, auto: 0 },
            { other: 1, auto: 0 },
        ]);
        db.close();
    });
});

describe("0024-drop-counter-default", () => {
    it("keeps the categories, their tree and what they were given to", () => {
        const db = before(dropCounterDefault);
        db.exec(`
            INSERT INTO categories (id, parent_id, name, icon, color, position, excluded_from_stats, counter_default) VALUES (1, NULL, 'Umbuchung', 'tag', 'neutral', 0, 1, 1), (2, 1, 'Sparen', 'tag', NULL, 0, 0, 0);
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at) VALUES (1, 'Giro', 'giro', 'x', 'x', 0, 'x');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-01-02', -100, 'booked', 'x', 'bank');
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (1, 1, -100, 'auto');
            INSERT INTO rules (id, query, category_id, position, created_at) VALUES (1, 'x', 2, 0, 'x');
        `);
        applyMigration(db, dropCounterDefault);
        expect(db.prepare("SELECT id, parent_id AS p, name, excluded_from_stats AS e FROM categories ORDER BY id").all()).toEqual([
            { id: 1, p: null, name: "Umbuchung", e: 1 },
            { id: 2, p: 1, name: "Sparen", e: 0 },
        ]);
        expect((db.pragma("table_info(categories)") as { name: string }[]).map((c) => c.name)).not.toContain("counter_default");
        expect(db.prepare("SELECT category_id AS c, source AS s FROM transaction_categories").all()).toEqual([{ c: 1, s: "auto" }]);
        expect(db.prepare("SELECT category_id AS c FROM rules").all()).toEqual([{ c: 2 }]);
        expect(db.pragma("foreign_key_check")).toEqual([]);
        db.close();
    });
});

describe("0025-info-dates", () => {
    it("gives accounts and groups an empty list of dates and keeps their information", () => {
        const db = before(infoDates);
        db.exec(`
            INSERT INTO account_groups (id, parent_id, name, icon, color, position, info_attributes, info_notes) VALUES (1, NULL, 'Verträge', 'folder', 'neutral', 0, '[{"key":"Nr","value":"1"}]', 'Notiz');
            INSERT INTO accounts (id, name, kind, icon, color, position, created_at, group_id, info_notes) VALUES (1, 'Giro', 'giro', 'x', 'x', 0, 'x', 1, 'Konto');
        `);
        applyMigration(db, infoDates);
        expect(db.prepare("SELECT info_attributes AS a, info_notes AS n, info_dates AS d FROM account_groups").all()).toEqual([{ a: '[{"key":"Nr","value":"1"}]', n: "Notiz", d: "[]" }]);
        expect(db.prepare("SELECT info_notes AS n, info_dates AS d FROM accounts").all()).toEqual([{ n: "Konto", d: "[]" }]);
        expect(columns(db, "categories")).not.toContain("info_dates");
        db.close();
    });
});

describe("0028-paypal-from-rules", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(paypalFromRules);
        db.exec(`
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (1, 'Sparkasse', 'Sparkasse', '37050299', 'https://x.invalid', 'landmark', 'red', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (2, 'PayPal', 'enablebanking', 'PayPal', '', '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE'),
                (3, 'N26', 'enablebanking', 'N26', '', '', 'landmark', 'blue', '${T0}', 'N26', 'DE');
            INSERT INTO accounts (id, connection_id, external_id, name, kind, icon, color, position, created_at, opening_balance) VALUES
                (1, 1, 'DE02', 'Giro', 'giro', 'landmark', 'blue', 0, '${T0}', 0),
                (2, 2, 'PP1', 'PayPal', 'giro', 'wallet', 'blue', 1, '${T0}', 1000),
                (3, 3, 'DE03', 'N26', 'giro', 'landmark', 'blue', 2, '${T0}', NULL),
                (4, NULL, NULL, 'Bar', 'other', 'wallet', 'blue', 3, '${T0}', NULL),
                (5, 2, 'PP2', 'PayPal 2', 'giro', 'wallet', 'blue', 4, '${T0}', NULL);
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, funding_of_id, deleted_at) VALUES
                (1, 2, '2026-10-01', -3000, 'booked', '${T0}', 'bank', NULL, NULL),
                (2, 2, '2026-10-01', 2000, 'booked', '${T0}', 'bank', 1, NULL),
                (3, 2, '2026-10-02', -500, 'booked', '${T0}', 'bank', NULL, NULL),
                (4, 2, '2026-10-02', 500, 'booked', '${T0}', 'bank', 3, '${T0}'),
                (5, 1, '2026-10-03', -2000, 'booked', '${T0}', 'bank', NULL, NULL),
                (6, 5, '2026-10-04', -700, 'booked', '${T0}', 'bank', NULL, NULL),
                (7, 5, '2026-10-04', 700, 'booked', '${T0}', 'bank', 6, NULL);
            UPDATE transactions SET counter_transaction_id = 5, counter_auto = 1 WHERE id = 2;
            UPDATE transactions SET counter_transaction_id = 2, counter_auto = 1 WHERE id = 5;
        `);
        applyMigration(db, paypalFromRules);
    });
    afterEach(() => db.close());

    it("lets accounts of a PayPal access take counter bookings, no others", () => {
        expect(db.prepare("SELECT id, accepts_counters AS a FROM accounts ORDER BY id").all()).toEqual([
            { id: 1, a: 0 },
            { id: 2, a: 1 },
            { id: 3, a: 0 },
            { id: 4, a: 0 },
            { id: 5, a: 1 },
        ]);
    });

    it("removes the worked-out bookings, deleted ones too, and frees their other side", () => {
        expect(db.prepare("SELECT id FROM transactions ORDER BY id").all()).toEqual([{ id: 1 }, { id: 3 }, { id: 5 }, { id: 6 }]);
        expect(db.prepare("SELECT counter_transaction_id AS c, counter_auto AS a FROM transactions WHERE id = 5").get()).toEqual({ c: null, a: 0 });
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("keeps each balance by the opening balance", () => {
        expect(db.prepare("SELECT id, opening_balance AS o FROM accounts ORDER BY id").all()).toEqual([
            { id: 1, o: 0 },
            { id: 2, o: 3000 },
            { id: 3, o: null },
            { id: 4, o: null },
            { id: 5, o: 700 },
        ]);
    });

    it("keeps the column, empty, with its index", () => {
        expect(db.prepare("SELECT count(*) AS n FROM transactions WHERE funding_of_id IS NOT NULL").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'transactions_funding_of'").all()).toHaveLength(1);
    });
});

describe("0029-balance-history", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(balanceHistory);
        db.exec(`
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (1, 'Sparkasse', 'Sparkasse', '37050299', 'https://x.invalid', 'landmark', 'red', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at) VALUES
                (1, 1, 'A', 'giro', 'Giro', 'landmark', 'blue', 0, '${T0}'),
                (2, 1, 'B', 'savings', 'Tagesgeld', 'landmark', 'blue', 1, '${T0}'),
                (3, NULL, NULL, 'other', 'Bargeld', 'wallet', 'green', 2, '${T0}');
            INSERT INTO balances (account_id, amount, currency, booked_at, fetched_at) VALUES
                (1, 12345, 'EUR', '2026-11-15', '2026-11-17T08:00:00.000Z'),
                (2, 500000, 'EUR', NULL, '2026-11-17T12:00:00.000Z');
        `);
        applyMigration(db, balanceHistory);
    });
    afterEach(() => db.close());

    it("starts with the balance held now, on the bank's date or the day of the fetch", () => {
        expect(db.prepare("SELECT id, account_id AS a, day, amount, fetched_at AS f FROM balance_history ORDER BY account_id").all()).toEqual([
            { id: 1, a: 1, day: "2026-11-15", amount: 12345, f: "2026-11-17T08:00:00.000Z" },
            { id: 2, a: 2, day: "2026-11-17", amount: 500000, f: "2026-11-17T12:00:00.000Z" },
        ]);
    });

    it("holds one balance per account and day, and goes with the account", () => {
        expect(() => db.prepare("INSERT INTO balance_history (account_id, day, amount, fetched_at) VALUES (1, '2026-11-15', 1, ?)").run(T0)).toThrow(/UNIQUE/);
        db.prepare("DELETE FROM balances WHERE account_id = 1").run();
        db.prepare("DELETE FROM accounts WHERE id = 1").run();
        expect(db.prepare("SELECT account_id AS a FROM balance_history").all()).toEqual([{ a: 2 }]);
    });
});

describe("0030-voided-hint", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(voidedHint);
        db.exec(`
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (1, 'PayPal', 'enablebanking', 'PayPal', '', '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at, refetch_all) VALUES (1, 1, 'P', 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}', 0);
        `);
        const tx = db.prepare("INSERT INTO transactions (id, account_id, booking_date, amount, counterparty_name, booking_text, status, raw, first_seen_at, source) VALUES (?, 1, '2026-10-28', ?, 'Laden', ?, 'booked', ?, ?, ?)");
        tx.run(1, 1650, "Erstattung zu abgelehnter Zahlung", JSON.stringify({ bookingText: "Erstattung zu abgelehnter Zahlung", bankReference: "R1", transfer: "refund" }), T0, "bank");
        tx.run(2, -2500, "Rückzahlung Später bezahlen", JSON.stringify({ bookingText: "Rückzahlung Später bezahlen", transfer: "repayment" }), T0, "bank");
        tx.run(3, 900, "Erstattung", JSON.stringify({ bookingText: "Erstattung" }), T0, "bank");
        tx.run(4, 400, "Erstattung zu abgelehnter Zahlung", null, T0, "import");
        applyMigration(db, voidedHint);
    });
    afterEach(() => db.close());

    it("turns the mark into a hint without day and status and gives back PayPal's booking text", () => {
        const rows = db.prepare("SELECT id, booking_text AS text, raw FROM transactions ORDER BY id").all() as { id: number; text: string; raw: string | null }[];
        expect(rows[0]).toMatchObject({ text: "Erstattung" });
        expect(JSON.parse(rows[0]!.raw!)).toEqual({ bookingText: "Erstattung", bankReference: "R1", voided: { date: null, status: null } });
        // Other marks, bookings without a mark and imported ones stay as they are
        expect(rows[1]).toMatchObject({ text: "Rückzahlung Später bezahlen" });
        expect(JSON.parse(rows[1]!.raw!).transfer).toBe("repayment");
        expect(JSON.parse(rows[2]!.raw!)).toEqual({ bookingText: "Erstattung" });
        expect(rows[3]).toMatchObject({ text: "Erstattung zu abgelehnter Zahlung", raw: null });
    });

    it("starts no fetch from the start", () => {
        expect(db.prepare("SELECT refetch_all FROM accounts").get()).toEqual({ refetch_all: 0 });
    });
});

describe("0031-declined-payments", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(declinedPayments);
        db.exec(`
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at, aspsp, country) VALUES (1, 'PayPal', 'enablebanking', 'PayPal', '', '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE');
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, fints_url, icon, color, created_at) VALUES (2, 'Bank', 'fints', 'Bank', '12030000', 'https://bank.example/', 'landmark', 'blue', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at) VALUES
                (1, 1, 'P', 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}'),
                (2, 1, 'Q', 'giro', 'PayPal leer', 'wallet', 'blue', 1, '${T0}'),
                (3, 2, 'G', 'giro', 'Girokonto', 'wallet', 'blue', 2, '${T0}');
        `);
        const tx = db.prepare("INSERT INTO transactions (id, account_id, booking_date, original_booking_date, amount, counterparty_name, status, raw, first_seen_at, source) VALUES (?, ?, ?, ?, ?, 'Laden', ?, ?, ?, ?)");
        // Imported before the fetch, a pending one and one the user moved: none sets the day but the bank's
        tx.run(1, 1, "2024-11-20", null, -500, "booked", null, T0, "import");
        tx.run(2, 1, "2025-01-10", null, 1650, "booked", JSON.stringify({ bookingText: "Erstattung", voided: { date: null, status: null } }), T0, "bank");
        tx.run(3, 1, "2024-12-01", "2025-01-05", -300, "booked", JSON.stringify({ bookingText: "Zahlung" }), T0, "bank");
        tx.run(4, 1, "2024-12-15", null, -200, "pending", null, T0, "bank");
        tx.run(5, 3, "2024-01-01", null, -100, "booked", JSON.stringify({ bookingText: "Lastschrift" }), T0, "bank");
        applyMigration(db, declinedPayments);
    });
    afterEach(() => db.close());

    it("fetches each PSD2 account once from the bank's oldest booked day, no other account", () => {
        expect(db.prepare("SELECT id, refetch_from AS rf, refetch_all AS r FROM accounts ORDER BY id").all()).toEqual([
            { id: 1, rf: "2025-01-05", r: 0 },
            { id: 2, rf: null, r: 0 },
            { id: 3, rf: null, r: 0 },
        ]);
    });

    it("drops the hint voided and keeps the rest of raw", () => {
        const raw = (id: number) => (db.prepare("SELECT raw FROM transactions WHERE id = ?").get(id) as { raw: string | null }).raw;
        expect(JSON.parse(raw(2)!)).toEqual({ bookingText: "Erstattung" });
        expect(JSON.parse(raw(3)!)).toEqual({ bookingText: "Zahlung" });
        expect(raw(1)).toBeNull();
    });
});

describe("0032-transaction-marks", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(transactionMarks);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at) VALUES (1, 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}');
        `);
        const tx = db.prepare("INSERT INTO transactions (id, account_id, booking_date, amount, status, raw, first_seen_at, source) VALUES (?, 1, '2026-11-01', -500, 'booked', ?, ?, ?)");
        tx.run(1, JSON.stringify({ bookingText: "Zahlung", declined: "rejected" }), T0, "bank");
        tx.run(2, JSON.stringify({ bookingText: "Rückzahlung", transfer: "repayment" }), T0, "bank");
        tx.run(3, JSON.stringify({ declined: "cancelled", transfer: "payout" }), T0, "bank");
        // No marks: values that are none, a mark of older connectors, no JSON, nothing
        tx.run(4, JSON.stringify({ declined: "weg", transfer: "refund" }), T0, "bank");
        tx.run(5, "kein JSON", T0, "bank");
        tx.run(6, null, T0, "manual");
        applyMigration(db, transactionMarks);
    });
    afterEach(() => db.close());

    it("takes the valid marks from raw into their columns", () => {
        expect(db.prepare("SELECT id, declined, transfer FROM transactions ORDER BY id").all()).toEqual([
            { id: 1, declined: "rejected", transfer: "" },
            { id: 2, declined: "", transfer: "repayment" },
            { id: 3, declined: "cancelled", transfer: "payout" },
            { id: 4, declined: "", transfer: "" },
            { id: 5, declined: "", transfer: "" },
            { id: 6, declined: "", transfer: "" },
        ]);
    });

    it("empties raw, whose rest were copies of columns", () => {
        expect(db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE raw IS NOT NULL").get()).toEqual({ n: 0 });
    });

    it("refuses values that are no marks", () => {
        expect(() => db.prepare("UPDATE transactions SET declined = 'weg' WHERE id = 1").run()).toThrow(/CHECK/);
        expect(() => db.prepare("UPDATE transactions SET transfer = 'refund' WHERE id = 1").run()).toThrow(/CHECK/);
    });
});

describe("0033-refund-settlements", () => {
    let db: Database.Database;
    const row = (id: number) => db.prepare("SELECT id, fingerprint AS fp, declined, raw, deleted_at AS gone FROM transactions WHERE id = ?").get(id);

    beforeEach(() => {
        db = before(refundSettlements);
        db.exec(`
            INSERT INTO categories (id, name, icon, position) VALUES (1, 'Einkauf', 'tag', 0);
            INSERT INTO categories (id, name, icon, position, excluded_from_stats) VALUES (2, 'Umbuchung', 'tag', 1, 1);
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at, opening_balance) VALUES
                (1, 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}', 0),
                (2, 'giro', 'Ohne Saldo', 'wallet', 'blue', 1, '${T0}', 0);
            INSERT INTO balances (account_id, amount, currency, fetched_at) VALUES (1, 1000, 'EUR', '${T0}');
        `);
        const tx = db.prepare("INSERT INTO transactions (id, account_id, booking_date, amount, counterparty_name, remittance, status, fingerprint, bank_reference, declined, raw, deleted_at, first_seen_at, source) VALUES (?, ?, ?, ?, ?, '', 'booked', ?, ?, ?, ?, ?, ?, 'bank')");
        // Twice, both live: the older one stays, with the newer one's mark; it has the category
        tx.run(1, 1, "2026-10-12", -2750, "Gartenwelt", "fp1", "A1", "", '{"format":"enablebanking","data":{"status":"BOOK"}}', null, T0);
        tx.run(2, 1, "2026-10-12", -2750, "Gartenwelt", "fp2", "A1", "rejected", '{"format":"enablebanking","data":{"status":"RJCT"}}', null, T0);
        // Twice, the older one deleted: the newer one stays and takes the category of the other
        tx.run(3, 1, "2026-10-13", -900, "Laden", "fp3", "B1", "", null, T0, T0);
        tx.run(4, 1, "2026-10-13", -900, "Laden", "fp4", "B1", "cancelled", null, null, T0);
        // No pair: another reference, another amount, no reference
        tx.run(5, 1, "2026-10-14", -500, "Shop", "fp5", "C1", "", null, null, T0);
        tx.run(6, 1, "2026-10-14", -500, "Shop", "fp6", "C2", "rejected", null, null, T0);
        tx.run(7, 1, "2026-10-15", -600, "Shop", "fp7", "", "", null, null, T0);
        tx.run(8, 1, "2026-10-15", -600, "Shop", "fp8", "", "rejected", null, null, T0);
        // Rejected on an account without a bank balance: not settled
        tx.run(9, 2, "2026-10-16", -700, "Shop", "fp9", "D1", "rejected", null, null, T0);
        db.exec(`
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (1, 1, -2750, 'manual'), (3, 1, -900, 'manual');
            UPDATE accounts SET opening_balance = 1000 - (SELECT SUM(amount) FROM transactions WHERE account_id = 1 AND deleted_at IS NULL) WHERE id = 1;
        `);
        applyMigration(db, refundSettlements);
    });
    afterEach(() => db.close());

    it("keeps one of the same payment stored twice, with the mark of the rejected one", () => {
        expect(row(1)).toEqual({ id: 1, fp: "fp2", declined: "rejected", raw: '{"format":"enablebanking","data":{"status":"RJCT"}}', gone: null });
        expect(row(2)).toBeUndefined();
        expect(row(3)).toBeUndefined();
        expect(row(4)).toEqual({ id: 4, fp: "fp4", declined: "cancelled", raw: null, gone: null });
        expect(db.prepare("SELECT transaction_id AS id, category_id AS c FROM transaction_categories WHERE category_id = 1 ORDER BY transaction_id").all()).toEqual([
            { id: 1, c: 1 },
            { id: 4, c: 1 },
        ]);
        expect(db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE id IN (5, 6, 7, 8)").get()).toEqual({ n: 4 });
    });

    it("settles each rejected or cancelled payment of an account with a bank balance", () => {
        const settling = db
            .prepare("SELECT s.counter_transaction_id AS of, s.amount, s.booking_date AS d, s.counterparty_name AS name, s.booking_text AS text, s.source, s.counter_created AS made, c.category_id AS cat FROM transactions s LEFT JOIN transaction_categories c ON c.transaction_id = s.id WHERE s.source = 'manual' ORDER BY s.counter_transaction_id")
            .all();
        expect(settling).toEqual([
            { of: 1, amount: 2750, d: "2026-10-12", name: "Gartenwelt", text: "Ausgleich", source: "manual", made: 1, cat: 2 },
            { of: 4, amount: 900, d: "2026-10-13", name: "Laden", text: "Ausgleich", source: "manual", made: 1, cat: 2 },
            { of: 6, amount: 500, d: "2026-10-14", name: "Shop", text: "Ausgleich", source: "manual", made: 1, cat: 2 },
            { of: 8, amount: 600, d: "2026-10-15", name: "Shop", text: "Ausgleich", source: "manual", made: 1, cat: 2 },
        ]);
        expect(db.prepare("SELECT counter_transaction_id AS c FROM transactions WHERE id = 1").get()).toEqual({ c: expect.any(Number) });
        expect(db.prepare("SELECT counter_transaction_id AS c FROM transactions WHERE id = 9").get()).toEqual({ c: null });
    });

    it("keeps the bank's balance and adds the column refund", () => {
        const sum = db.prepare("SELECT a.opening_balance + (SELECT SUM(amount) FROM transactions WHERE account_id = 1 AND deleted_at IS NULL) AS b FROM accounts a WHERE a.id = 1").get();
        expect(sum).toEqual({ b: 1000 });
        expect(db.prepare("SELECT DISTINCT refund FROM transactions").all()).toEqual([{ refund: 0 }]);
        expect(() => db.prepare("UPDATE transactions SET refund = 2 WHERE id = 1").run()).toThrow(/CHECK/);
    });
});

describe("0034-funding-decisions", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(fundingDecisions);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at, opening_balance) VALUES (1, 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}', 0), (2, 'giro', 'Bargeld', 'wallet', 'blue', 1, '${T0}', 0);
            INSERT INTO balances (account_id, amount, currency, fetched_at) VALUES (1, 1000, 'EUR', '${T0}');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, declined, refund) VALUES
                (1, 1, '2026-10-12', -2750, 'booked', '${T0}', 'bank', 'rejected', 0),
                (2, 1, '2026-10-20', 2750, 'booked', '${T0}', 'bank', '', 1),
                (3, 1, '2026-10-21', -900, 'booked', '${T0}', 'bank', 'rejected', 0),
                (4, 1, '2026-10-22', -500, 'booked', '${T0}', 'bank', 'rejected', 0),
                (5, 1, '2026-10-23', -300, 'booked', '${T0}', 'bank', '', 0);
            -- What 0033 or a fetch made: settling bookings of 1 and 2
            INSERT INTO transactions (id, account_id, booking_date, amount, booking_text, status, first_seen_at, source, counter_transaction_id, counter_created) VALUES
                (11, 1, '2026-10-12', 2750, 'Ausgleich', 'booked', '${T0}', 'manual', 1, 1),
                (12, 1, '2026-10-20', -2750, 'Ausgleich', 'booked', '${T0}', 'manual', 2, 1);
            -- A settlement by hand (3) and a counter booking in another account (4): not the matcher's
            INSERT INTO transactions (id, account_id, booking_date, amount, booking_text, status, first_seen_at, source, counter_transaction_id, counter_created, created_by) VALUES
                (13, 1, '2026-10-21', 900, 'Ausgleich', 'booked', '${T0}', 'manual', 3, 1, 1),
                (14, 2, '2026-10-22', 500, 'Ausgleich', 'booked', '${T0}', 'manual', 4, 1, NULL);
            UPDATE transactions SET counter_transaction_id = 11 WHERE id = 1;
            UPDATE transactions SET counter_transaction_id = 12 WHERE id = 2;
            UPDATE transactions SET counter_transaction_id = 13 WHERE id = 3;
            UPDATE transactions SET counter_transaction_id = 14 WHERE id = 4;
        `);
        applyMigration(db, fundingDecisions);
    });
    afterEach(() => db.close());

    it("gives each settling booking MBM made a decision of its own, on the start knowledge", () => {
        expect(db.prepare("SELECT account_id AS a, payment_id AS p, refund_ids AS r, repayment_id AS rep, source, state, made_by AS by, open, prior_only AS prior, confidence AS c FROM funding_decisions ORDER BY id").all()).toEqual([
            { a: 1, p: 1, r: "[]", rep: null, source: "settled", state: "active", by: "auto", open: 0, prior: 1, c: 1000 },
            { a: 1, p: null, r: "[2]", rep: null, source: "settled", state: "active", by: "auto", open: 0, prior: 1, c: 1000 },
        ]);
        const ids = (db.prepare("SELECT id FROM funding_decisions ORDER BY id").all() as { id: number }[]).map((r) => r.id);
        expect(db.prepare("SELECT id, counter_match_id AS m FROM transactions WHERE counter_match_id IS NOT NULL ORDER BY id").all()).toEqual([
            { id: 11, m: ids[0] },
            { id: 12, m: ids[1] },
        ]);
    });

    it("makes and removes no booking", () => {
        expect(db.prepare("SELECT COUNT(*) AS n FROM transactions").get()).toEqual({ n: 9 });
    });

    it("allows one active decision per payment and repayment", () => {
        const add = db.prepare("INSERT INTO funding_decisions (account_id, payment_id, source, state, made_by, confidence, model_version, created_at, changed_at) VALUES (1, 1, 'balance', ?, 'user', 1000, 1, ?, ?)");
        expect(() => add.run("active", T0, T0)).toThrow(/UNIQUE/);
        add.run("rejected", T0, T0);
        expect(() => db.prepare("INSERT INTO funding_decisions (account_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES (1, 'later', 'auto', 1000, 1, ?, ?)").run(T0, T0)).toThrow(/CHECK/);
    });

    it("starts the settings of an account with the defaults and lets them go with it", () => {
        db.prepare("INSERT INTO funding_settings (account_id) VALUES (1)").run();
        expect(db.prepare("SELECT * FROM funding_settings").get()).toEqual({
            account_id: 1,
            enabled: 1,
            repayment_days: 60,
            refund_days: 365,
            tolerance_cents: 0,
            wait_days: 10,
            quiet_days: 30,
            assign_level: "likely",
            level_sure: 950,
            level_likely: 700,
            level_possible: 300,
        });
        db.prepare("DELETE FROM transactions WHERE account_id = 1").run();
        db.prepare("DELETE FROM accounts WHERE id = 1").run();
        expect(db.prepare("SELECT COUNT(*) AS n FROM funding_settings").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT COUNT(*) AS n FROM funding_decisions").get()).toEqual({ n: 0 });
    });
});

describe("0038-account-sync-state", () => {
    let db: Database.Database;
    const SHARED = "id, connection_id, external_id, iban, bic, card_number, name, currency, kind, group_id, icon, color, position, hidden, opening_balance, created_at, info_attributes, info_notes, closed_on, info_dates, accepts_counters";
    let accountsBefore: unknown[];

    beforeEach(() => {
        db = before(accountSyncState);
        db.exec(`
            INSERT INTO account_groups (id, name, icon, color, position) VALUES (1, 'Privat', 'folder', 'blue', 0);
            INSERT INTO bank_connections (id, name, bank_name, blz, fints_url, icon, color, created_at) VALUES (1, 'Bank', 'Bank', '12030000', 'https://bank.example.invalid/', 'landmark', 'blue', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, iban, name, kind, group_id, icon, color, position, hidden, opening_balance, created_at, info_attributes, info_notes,
                                  orders_fetched_at, transactions_fetched_at, refetch_all, refetch_from, closed_on, info_dates, accepts_counters) VALUES
                (1, 1, 'G', 'DE00123', 'Giro', 'giro', 1, 'landmark', 'blue', 0, 0, 100, '${T0}', '[{"key":"Vertrag","value":"1"}]', 'Notiz',
                    '2026-11-19T08:00:00Z', '2026-11-20T08:00:00Z', 1, '2026-02-01', NULL, '[]', 0),
                (2, 1, 'S', NULL, 'Sparbuch', 'savings', NULL, 'piggy-bank', 'green', 1, 1, 0, '${T0}', '[]', '', NULL, '2026-11-18T08:00:00Z', 0, '2026-03-01', '2026-10-31', '[]', 1),
                (3, NULL, NULL, NULL, 'Bargeld', 'other', NULL, 'wallet', 'teal', 2, 0, 0, '${T0}', '[]', '', NULL, NULL, 0, NULL, NULL, '[{"key":"Termin","date":"2026-12-01","amount":null}]', 0),
                (4, 1, 'K', NULL, 'Karte', 'credit_card', NULL, 'credit-card', 'red', 3, 0, 0, '${T0}', '[]', '', '2026-11-17T08:00:00Z', NULL, 0, NULL, NULL, '[]', 0),
                (9, NULL, NULL, NULL, 'Weg', 'other', NULL, 'wallet', 'teal', 4, 0, 0, '${T0}', '[]', '', NULL, NULL, 0, NULL, NULL, '[]', 0);
            UPDATE accounts SET reference_account_id = 1 WHERE id = 4;
            DELETE FROM accounts WHERE id = 9;
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-11-01', -500, 'booked', '${T0}', 'bank');
            INSERT INTO balances (account_id, amount, currency, fetched_at) VALUES (1, -400, 'EUR', '${T0}');
        `);
        accountsBefore = db.prepare(`SELECT ${SHARED} FROM accounts ORDER BY id`).all();
        applyMigration(db, accountSyncState);
    });
    afterEach(() => db.close());

    it("takes the fetch state of each account with one into its own row, \"all\" before a day", () => {
        expect(db.prepare("SELECT account_id AS a, transactions_fetched_at AS t, orders_fetched_at AS o, refetch AS r FROM account_sync_state ORDER BY account_id").all()).toEqual([
            { a: 1, t: "2026-11-20T08:00:00Z", o: "2026-11-19T08:00:00Z", r: "all" },
            { a: 2, t: "2026-11-18T08:00:00Z", o: null, r: "2026-03-01" },
            { a: 4, t: null, o: "2026-11-17T08:00:00Z", r: null },
        ]);
    });

    it("keeps every other column, row and link of the accounts, and their ids", () => {
        expect(columns(db, "accounts")).toEqual(SHARED.split(", "));
        expect(db.prepare(`SELECT ${SHARED} FROM accounts ORDER BY id`).all()).toEqual(accountsBefore);
        expect(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'accounts_external'").get()).toEqual({
            sql: "CREATE UNIQUE INDEX accounts_external ON accounts (connection_id, external_id) WHERE connection_id IS NOT NULL",
        });
        expect(db.pragma("foreign_key_check")).toEqual([]);
        // The id of the deleted account does not come back
        const id = db.prepare("INSERT INTO accounts (name, kind, icon, color, position, created_at) VALUES ('Neu', 'other', 'wallet', 'teal', 5, ?)").run(T0).lastInsertRowid;
        expect(id).toBe(10);
        expect(() => db.exec("INSERT INTO accounts (connection_id, name, kind, icon, color, position, created_at) VALUES (1, 'X', 'giro', 'x', 'x', 6, '2026-01-01')")).toThrow(/CHECK/);
    });

    it("lets the state go with its account and refuses what is no state", () => {
        expect(() => db.exec("UPDATE account_sync_state SET refetch = 'bald' WHERE account_id = 1")).toThrow(/CHECK/);
        expect(() => db.exec("UPDATE account_sync_state SET refetch = '2026-3-1' WHERE account_id = 1")).toThrow(/CHECK/);
        expect(() => db.exec("INSERT INTO account_sync_state (account_id) VALUES (99)")).toThrow(/FOREIGN KEY/);
        db.exec("DELETE FROM accounts WHERE id = 1");
        expect(db.prepare("SELECT account_id AS a FROM account_sync_state ORDER BY account_id").all()).toEqual([{ a: 2 }, { a: 4 }]);
        expect(db.prepare("SELECT count(*) AS n FROM transactions").get()).toEqual({ n: 0 });
    });
});

describe("0039-bank-access", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(bankAccess);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, blz, bic, fints_url, icon, color, created_at, aspsp, country) VALUES
                (1, 'Sparkasse', 'fints', 'Kreissparkasse Köln', '37050299', 'COKSDE33XXX', 'https://fints.example.invalid/', 'landmark', 'red', '${T0}', '', ''),
                (2, 'PayPal', 'enablebanking', 'PayPal', '', NULL, '', 'wallet', 'blue', '${T0}', 'PayPal', 'DE'),
                (3, 'Neobank', 'enablebanking', 'Neobank', '', NULL, '', 'landmark', 'teal', '${T0}', 'Neobank', 'DE'),
                (5, 'Weg', 'fints', 'Weg', '37050299', NULL, 'https://weg.example.invalid/', 'landmark', 'red', '${T0}', '', '');
            DELETE FROM bank_connections WHERE id = 5;
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, status, tan_method, created_at, consent_until) VALUES
                (1, 1, 1, '••••7731', 'ready', '942', '${T0}', NULL),
                (2, 2, 1, 'App ••••0001', 'ready', NULL, '${T0}', '2027-06-01T00:00:00.000Z'),
                (3, 3, 1, 'App ••••0002', 'setup', NULL, '${T0}', NULL),
                (4, 2, 2, 'App ••••0003', 'ready', NULL, '${T0}', '2027-07-01T00:00:00.000Z'),
                (9, 3, 2, 'App ••••0009', 'setup', NULL, '${T0}', NULL);
            DELETE FROM bank_logins WHERE id = 9;
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at) VALUES
                (1, 1, 'G', 'giro', 'Giro', 'landmark', 'red', 0, '${T0}'),
                (2, 2, 'P1', 'giro', 'PayPal', 'wallet', 'blue', 1, '${T0}'),
                (3, 2, 'P2', 'giro', 'PayPal 2', 'wallet', 'blue', 2, '${T0}'),
                (4, 3, 'N', 'giro', 'Neo', 'landmark', 'teal', 3, '${T0}');
            INSERT INTO bank_login_accounts (login_id, account_id, account_ref, allowed_operations, last_seen_at, missing_since, consent_until) VALUES
                (1, 1, '{}', '{"transactions":true}', '${T0}', NULL, NULL),
                (2, 2, '{}', '{}', '${T0}', NULL, '2027-06-01T00:00:00.000Z'),
                (2, 3, '{}', '{}', '${T0}', '2026-11-01T00:00:00Z', '2027-03-01T00:00:00.000Z'),
                (3, 4, '{}', '{}', '${T0}', NULL, '2027-04-01T00:00:00.000Z'),
                (4, 2, '{}', '{}', '${T0}', NULL, '2027-05-01T00:00:00.000Z');
            INSERT INTO sync_runs (connection_id, login_id, user_id, account_id, started_at, trigger) VALUES (2, 2, 1, 2, '${T0}', 'manual');
        `);
        applyMigration(db, bankAccess);
    });
    afterEach(() => db.close());

    it("moves what only one connector has into its own table, one row per access", () => {
        expect(columns(db, "bank_connections")).toEqual(["id", "name", "connector", "bank_name", "icon", "color", "created_at"]);
        expect(db.prepare("SELECT id, name, connector, bank_name AS bank, icon, color FROM bank_connections ORDER BY id").all()).toEqual([
            { id: 1, name: "Sparkasse", connector: "fints", bank: "Kreissparkasse Köln", icon: "landmark", color: "red" },
            { id: 2, name: "PayPal", connector: "enablebanking", bank: "PayPal", icon: "wallet", color: "blue" },
            { id: 3, name: "Neobank", connector: "enablebanking", bank: "Neobank", icon: "landmark", color: "teal" },
        ]);
        expect(db.prepare("SELECT * FROM fints_connections").all()).toEqual([{ connection_id: 1, blz: "37050299", fints_url: "https://fints.example.invalid/", bic: "COKSDE33XXX" }]);
        expect(db.prepare("SELECT * FROM psd2_connections ORDER BY connection_id").all()).toEqual([
            { connection_id: 2, aspsp: "PayPal", country: "DE" },
            { connection_id: 3, aspsp: "Neobank", country: "DE" },
        ]);
        expect(() => db.exec("INSERT INTO psd2_connections (connection_id, aspsp, country) VALUES (1, 'PayPal', 'DE')")).toThrow(/UNIQUE/);
        expect(() => db.exec("INSERT INTO fints_connections (connection_id, blz, fints_url) VALUES (2, '37050299', '')")).toThrow(/CHECK/);
    });

    it("makes one approval per login and end, keeps the login's end and drops the approvals of a login without one", () => {
        expect(db.prepare("SELECT login_id AS login, valid_until AS until FROM bank_consents ORDER BY login_id, valid_until").all()).toEqual([
            { login: 2, until: "2027-03-01T00:00:00.000Z" },
            { login: 2, until: "2027-06-01T00:00:00.000Z" },
            { login: 4, until: "2027-05-01T00:00:00.000Z" },
            { login: 4, until: "2027-07-01T00:00:00.000Z" },
        ]);
        expect(
            db.prepare("SELECT a.login_id AS login, a.account_id AS account, a.missing_since AS missing, c.valid_until AS until FROM bank_login_accounts a LEFT JOIN bank_consents c ON c.id = a.consent_id ORDER BY 1, 2").all(),
        ).toEqual([
            { login: 1, account: 1, missing: null, until: null },
            { login: 2, account: 2, missing: null, until: "2027-06-01T00:00:00.000Z" },
            { login: 2, account: 3, missing: "2026-11-01T00:00:00Z", until: "2027-03-01T00:00:00.000Z" },
            { login: 3, account: 4, missing: null, until: null },
            { login: 4, account: 2, missing: null, until: "2027-05-01T00:00:00.000Z" },
        ]);
        // When the approvals of a login end, as bank_logins.consent_until had it
        expect(db.prepare("SELECT l.id, (SELECT MAX(valid_until) FROM bank_consents c WHERE c.login_id = l.id) AS until FROM bank_logins l ORDER BY l.id").all()).toEqual([
            { id: 1, until: null },
            { id: 2, until: "2027-06-01T00:00:00.000Z" },
            { id: 3, until: null },
            { id: 4, until: "2027-07-01T00:00:00.000Z" },
        ]);
        expect(columns(db, "bank_logins")).not.toContain("consent_until");
        expect(() => db.exec("INSERT INTO bank_consents (login_id, valid_until, created_at) VALUES (2, '2027-06-01T00:00:00.000Z', '2026-01-01')")).toThrow(/UNIQUE/);
    });

    it("keeps the ids, the links of other tables and the deletion rules", () => {
        expect(db.pragma("foreign_key_check")).toEqual([]);
        expect(db.prepare("SELECT tan_method AS tan, status FROM bank_logins WHERE id = 1").get()).toEqual({ tan: "942", status: "ready" });
        expect(db.prepare("INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES ('Neu', 'fints', 'Neu', 'x', 'x', ?)").run(T0).lastInsertRowid).toBe(6);
        expect(db.prepare("INSERT INTO bank_logins (connection_id, user_id, login_hint, created_at) VALUES (3, 2, 'x', ?)").run(T0).lastInsertRowid).toBe(10);
        // An approval that goes leaves the account linked
        db.exec("DELETE FROM bank_consents WHERE login_id = 4");
        expect(db.prepare("SELECT consent_id AS c FROM bank_login_accounts WHERE login_id = 4").get()).toEqual({ c: null });
        // An access that goes takes its row, logins and approvals with it
        db.exec("DELETE FROM accounts WHERE connection_id = 2; DELETE FROM bank_connections WHERE id = 2");
        expect(db.prepare("SELECT count(*) AS n FROM psd2_connections WHERE connection_id = 2").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT count(*) AS n FROM bank_consents").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT count(*) AS n FROM sync_runs").get()).toEqual({ n: 0 });
    });
});

describe("0040-funding-members", () => {
    let db: Database.Database;
    let indexesBefore: string[];
    const bookings = () => db.prepare("SELECT id, account_id, amount, counter_transaction_id AS counter FROM transactions ORDER BY id").all();
    let bookingsBefore: unknown[];

    beforeEach(() => {
        db = before(fundingMembers);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at, opening_balance) VALUES (1, 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}', 0);
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source, refund, transfer) VALUES
                (1, 1, '2026-10-01', -5000, 'booked', '${T0}', 'bank', 0, ''),
                (2, 1, '2026-10-02', 1000, 'booked', '${T0}', 'bank', 1, ''),
                (3, 1, '2026-10-03', 2000, 'booked', '${T0}', 'bank', 1, ''),
                (4, 1, '2026-11-01', 5000, 'booked', '${T0}', 'bank', 0, 'repayment'),
                (5, 1, '2026-10-05', -700, 'booked', '${T0}', 'bank', 0, ''),
                (6, 1, '2026-10-06', -900, 'booked', '${T0}', 'bank', 0, ''),
                (20, 1, '2026-10-01', 5000, 'booked', '${T0}', 'manual', 0, ''),
                (30, 1, '2026-10-07', -100, 'booked', '${T0}', 'manual', 0, '');
            DELETE FROM transactions WHERE id = 30;
            UPDATE transactions SET counter_transaction_id = 20, counter_created = 0 WHERE id = 1;
            UPDATE transactions SET counter_transaction_id = 1, counter_created = 1 WHERE id = 20;
            INSERT INTO funding_decisions (id, account_id, payment_id, refund_ids, repayment_id, source, state, made_by, rejects, confidence, model_version, created_at, changed_at) VALUES
                -- replaced: refunds in their order, one id without a booking
                (1, 1, 1, '[3, 999, 2]', NULL, 'credit', 'replaced', 'auto', '[]', 800, 1, '${T0}', '${T0}'),
                -- rejected: every kind of part, two without a booking, one in an unknown form
                (2, 1, 5, '[]', 4, 'credit', 'rejected', 'auto', '["source", "repayment", "refund:2", "refund:999", "entry:6", "entry:30", "nonsense"]', 700, 1, '${T0}', '${T0}'),
                -- active, with its credit
                (3, 1, 1, '[3, 2]', 4, 'credit', 'active', 'auto', '[]', 900, 1, '${T0}', '${T0}'),
                -- active as well, older than 4, with refund 2 that 4 has too
                (4, 1, NULL, '[2]', NULL, 'settled', 'active', 'user', '[]', 1000, 1, '${T0}', '${T0}'),
                (5, 1, 6, '[2]', NULL, 'balance', 'active', 'user', '[]', 1000, 1, '${T0}', '${T0}');
            UPDATE transactions SET counter_match_id = 3 WHERE id = 20;
        `);
        indexesBefore = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'transactions' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((r) => r.name);
        bookingsBefore = bookings();
        applyMigration(db, fundingMembers);
    });
    afterEach(() => db.close());

    const members = () => db.prepare("SELECT decision_id AS d, transaction_id AS t, role, active FROM funding_decision_members ORDER BY decision_id, rowid").all();

    it("makes a row of each booking of a decision, refunds in their order, and keeps a booking in the newest active decision only", () => {
        expect(members()).toEqual([
            { d: 1, t: 1, role: "payment", active: 0 },
            { d: 1, t: 3, role: "refund", active: 0 },
            { d: 1, t: 2, role: "refund", active: 0 },
            { d: 2, t: 5, role: "payment", active: 0 },
            { d: 2, t: 4, role: "repayment", active: 0 },
            { d: 3, t: 1, role: "payment", active: 1 },
            { d: 3, t: 4, role: "repayment", active: 1 },
            { d: 3, t: 3, role: "refund", active: 1 },
            { d: 3, t: 20, role: "entry", active: 1 },
            // Refund 2 is active in decision 5, the newest: 3 and 4 lose it
            { d: 5, t: 6, role: "payment", active: 1 },
            { d: 5, t: 2, role: "refund", active: 1 },
        ]);
    });

    it("keeps what was thrown out, in its order, without the parts that name no booking", () => {
        expect(db.prepare("SELECT decision_id AS d, part, transaction_id AS t FROM funding_rejections ORDER BY rowid").all()).toEqual([
            { d: 2, part: "source", t: null },
            { d: 2, part: "repayment", t: 4 },
            { d: 2, part: "refund", t: 2 },
            { d: 2, part: "entry", t: 6 },
        ]);
        expect(() => db.exec("INSERT INTO funding_rejections (decision_id, part, transaction_id) VALUES (2, 'source', 1)")).toThrow(/CHECK/);
        expect(() => db.exec("INSERT INTO funding_rejections (decision_id, part) VALUES (2, 'refund')")).toThrow(/CHECK/);
    });

    it("drops the old columns and keeps the bookings, their indexes and the ids", () => {
        expect(columns(db, "funding_decisions")).toEqual(["id", "account_id", "source", "state", "made_by", "open", "features", "confidence", "prior_only", "stale", "model_version", "user_id", "created_at", "changed_at", "learn"]);
        expect(columns(db, "transactions")).not.toContain("counter_match_id");
        expect(bookings()).toEqual(bookingsBefore);
        const indexes = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'transactions' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((r) => r.name);
        expect(indexes).toEqual(indexesBefore.filter((n) => n !== "transactions_counter_match"));
        expect(db.pragma("foreign_key_check")).toEqual([]);
        // Ids of deleted bookings and decisions do not come back
        expect(db.prepare("INSERT INTO transactions (account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, '2026-11-02', -1, 'booked', ?, 'manual')").run(T0).lastInsertRowid).toBe(31);
        expect(db.prepare("INSERT INTO funding_decisions (account_id, made_by, confidence, model_version, created_at, changed_at) VALUES (1, 'auto', 0, 1, ?, ?)").run(T0, T0).lastInsertRowid).toBe(6);
    });

    it("lets a booking be in one active decision only, and members and rejections go with their booking or decision", () => {
        expect(() => db.exec("INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (4, 1, 'payment', 1)")).toThrow(/UNIQUE/);
        expect(() => db.exec("INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (3, 6, 'payment', 0)")).toThrow(/UNIQUE/);
        db.exec("INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (4, 1, 'payment', 0)");
        db.exec("DELETE FROM transactions WHERE id = 20");
        expect(db.prepare("SELECT count(*) AS n FROM funding_decision_members WHERE role = 'entry'").get()).toEqual({ n: 0 });
        db.exec("DELETE FROM funding_decisions WHERE id = 2");
        expect(db.prepare("SELECT count(*) AS n FROM funding_rejections").get()).toEqual({ n: 0 });
    });
});

describe("0041-transaction-links", () => {
    let db: Database.Database;
    let indexesBefore: string[];
    const bookings = () => db.prepare("SELECT id, account_id, amount, booking_date FROM transactions ORDER BY id").all();
    let bookingsBefore: unknown[];

    beforeEach(() => {
        db = before(transactionLinks);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at, opening_balance) VALUES
                (1, 'giro', 'Giro', 'wallet', 'blue', 0, '${T0}', 0), (2, 'other', 'Bargeld', 'wallet', 'teal', 1, '${T0}', 0);
            INSERT INTO rules (id, query, position, created_at) VALUES (1, 'automat', 0, '${T0}'), (2, 'bar', 1, '${T0}');
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES
                (1, 1, '2026-10-01', -5000, 'booked', '2026-10-01T00:00:00Z', 'bank'),
                (2, 2, '2026-10-01', 5000, 'booked', '2026-10-02T00:00:00Z', 'bank'),
                (3, 1, '2026-10-02', -2000, 'booked', '${T0}', 'bank'),
                (4, 2, '2026-10-02', 2000, 'booked', '${T0}', 'manual'),
                (5, 1, '2026-10-03', -700, 'booked', '${T0}', 'bank'),
                (6, 1, '2026-10-03', 700, 'booked', '${T0}', 'manual'),
                (7, 1, '2026-10-04', -300, 'booked', '${T0}', 'bank'),
                (8, 2, '2026-10-04', 300, 'booked', '${T0}', 'bank'),
                (9, 1, '2026-10-05', -5000, 'booked', '${T0}', 'bank'),
                (10, 1, '2026-10-05', 10, 'booked', '${T0}', 'bank'),
                (11, 2, '2026-10-06', -5000, 'booked', '${T0}', 'bank'),
                (12, 2, '2026-10-01', 5000, 'booked', '${T0}', 'bank'),
                (14, 2, '2026-10-07', -2000, 'booked', '${T0}', 'bank'),
                (16, 2, '2026-10-08', -1, 'booked', '${T0}', 'bank');
            DELETE FROM transactions WHERE id = 16;
            -- found by MBM: both sides marked
            UPDATE transactions SET counter_transaction_id = 2, counter_auto = 1 WHERE id = 1;
            UPDATE transactions SET counter_transaction_id = 1, counter_auto = 1 WHERE id = 2;
            -- made by rule 1, changed by the user, payment taken away; the other side names rule 2
            UPDATE transactions SET counter_transaction_id = 4, counter_rule_id = 2 WHERE id = 3;
            UPDATE transactions SET counter_transaction_id = 3, counter_created = 1, counter_rule_id = 1, counter_edited = 1, paid_released = 1, paid_tx_id = 14 WHERE id = 4;
            -- booked by the matcher
            UPDATE transactions SET counter_transaction_id = 6 WHERE id = 5;
            UPDATE transactions SET counter_transaction_id = 5, counter_created = 1 WHERE id = 6;
            INSERT INTO funding_decisions (id, account_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES (1, 1, 'settled', 'auto', 900, 1, '${T0}', '${T0}');
            INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (1, 6, 'entry', 1);
            -- named by one side only; then one whose other side is in a pair already, and one naming itself
            UPDATE transactions SET counter_transaction_id = 8 WHERE id = 7;
            UPDATE transactions SET counter_transaction_id = 2 WHERE id = 9;
            UPDATE transactions SET counter_transaction_id = 10, funding_of_id = 1 WHERE id = 10;
            UPDATE transactions SET is_return = 1, return_of_id = 12 WHERE id = 11;
        `);
        indexesBefore = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'transactions' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((r) => r.name);
        bookingsBefore = bookings();
        applyMigration(db, transactionLinks);
    });
    afterEach(() => db.close());

    const links = () => db.prepare("SELECT kind, from_id AS f, to_id AS t, created AS c, origin, rule_id AS rule, edited AS e, paid_released AS r FROM transaction_links ORDER BY id").all();

    it("makes one row of each pair, the side MBM made first, and keeps a booking in one pair", () => {
        expect(links()).toEqual([
            { kind: "counter", f: 1, t: 2, c: 0, origin: "auto", rule: null, e: 0, r: 0 },
            // The rule of the side MBM made counts
            { kind: "counter", f: 4, t: 3, c: 1, origin: "rule", rule: 1, e: 1, r: 1 },
            { kind: "counter", f: 6, t: 5, c: 1, origin: "matcher", rule: null, e: 0, r: 0 },
            // Named by one side only: taken over; 9 names 2, which is paired with 1, and 10 itself: not
            { kind: "counter", f: 7, t: 8, c: 0, origin: "user", rule: null, e: 0, r: 0 },
            { kind: "return", f: 11, t: 12, c: 0, origin: null, rule: null, e: 0, r: 0 },
            { kind: "paid", f: 4, t: 14, c: 0, origin: null, rule: null, e: 0, r: 0 },
        ]);
        expect(db.prepare("SELECT created_at FROM transaction_links WHERE from_id = 1").get()).toEqual({ created_at: "2026-10-02T00:00:00Z" });
    });

    it("shows each side of a pair in counter_sides", () => {
        expect(db.prepare("SELECT tx_id, partner_id, self_created, partner_created FROM counter_sides WHERE tx_id IN (3, 4) ORDER BY tx_id").all()).toEqual([
            { tx_id: 3, partner_id: 4, self_created: 0, partner_created: 1 },
            { tx_id: 4, partner_id: 3, self_created: 1, partner_created: 0 },
        ]);
    });

    it("drops the old columns and keeps the bookings, their other indexes and the ids", () => {
        const gone = ["counter_transaction_id", "counter_created", "counter_auto", "counter_rule_id", "counter_edited", "paid_tx_id", "paid_released", "return_of_id", "funding_of_id"];
        expect(columns(db, "transactions").filter((c) => gone.includes(c))).toEqual([]);
        expect(columns(db, "transactions")).toContain("counter_dropped_at");
        expect(bookings()).toEqual(bookingsBefore);
        const indexes = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'transactions' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((r) => r.name);
        expect(indexes).toEqual(indexesBefore.filter((n) => !["transactions_counter", "transactions_counter_rule", "transactions_paid", "transactions_return_of", "transactions_funding_of"].includes(n)));
        expect(db.pragma("foreign_key_check")).toEqual([]);
        expect(db.prepare("INSERT INTO transactions (account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, '2026-11-02', -1, 'booked', ?, 'manual')").run(T0).lastInsertRowid).toBe(17);
    });

    it("keeps a return to one booking each way and a payment to one counter booking, and links go with their booking or rule", () => {
        const add = (kind: string, from: number, to: number) => db.prepare("INSERT INTO transaction_links (kind, from_id, to_id, created_at) VALUES (?, ?, ?, ?)").run(kind, from, to, T0);
        expect(() => add("return", 11, 8)).toThrow(/UNIQUE/);
        expect(() => add("return", 9, 12)).toThrow(/UNIQUE/);
        expect(() => add("paid", 4, 9)).toThrow(/UNIQUE/);
        expect(() => add("counter", 9, 10)).toThrow(/CHECK/);
        expect(() => db.exec(`INSERT INTO transaction_links (kind, from_id, to_id, origin, created_at) VALUES ('return', 9, 9, NULL, '${T0}')`)).toThrow(/CHECK/);
        db.exec("DELETE FROM rules WHERE id = 1");
        expect(db.prepare("SELECT rule_id, origin FROM transaction_links WHERE from_id = 4 AND kind = 'counter'").get()).toEqual({ rule_id: null, origin: "rule" });
        db.exec("DELETE FROM transactions WHERE id = 4");
        expect(db.prepare("SELECT count(*) AS n FROM transaction_links WHERE 4 IN (from_id, to_id)").get()).toEqual({ n: 0 });
    });
});

describe("0042-rule-definitions", () => {
    let db: Database.Database;
    const EXTRACT = { id: "s1", input: { field: "remittance" }, type: "pattern", pattern: "{shop} {*}" };
    const EDIT = { op: "set", field: "counterparty", value: "{shop}" };

    beforeEach(() => {
        db = before(ruleDefinitions);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at, opening_balance) VALUES
                (1, 'giro', 'Giro', 'wallet', 'blue', 0, '${T0}', 0), (2, 'other', 'Bargeld', 'wallet', 'teal', 1, '${T0}', 0);
            INSERT INTO account_groups (id, parent_id, name, icon, color, position) VALUES (5, NULL, 'Bank', 'folder', 'blue', 0);
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Freizeit', 'tag', 'green', 0);
            INSERT INTO rules (id, name, query, category_id, extracts, edits, all_accounts, position, active, created_at, link_query, create_account_id, create_match_query) VALUES
                (1, 'Alles', 'rewe', 1, '${JSON.stringify([EXTRACT])}', '${JSON.stringify([EDIT])}', 0, 2, 1, '2026-01-02T00:00:00Z', NULL, 2, ''),
                (2, '', 'bar', NULL, '[]', '[]', 1, 0, 0, '${T0}', 'konto:anders betrag:gegen', NULL, NULL),
                (3, '', 'nichts', NULL, '[]', '[]', 0, 1, 1, '${T0}', NULL, 2, 'betrag:gegen'),
                (4, '', 'weg', 1, '[]', '[]', 1, 3, 1, '${T0}', NULL, NULL, NULL);
            DELETE FROM rules WHERE id = 4;
            INSERT INTO rule_accounts (rule_id, account_id) VALUES (1, 2), (1, 1);
            INSERT INTO rule_groups (rule_id, group_id) VALUES (1, 5);
            -- groups of a rule for all accounts have no meaning
            INSERT INTO rule_groups (rule_id, group_id) VALUES (2, 5);
            INSERT INTO transactions (id, account_id, booking_date, amount, status, first_seen_at, source) VALUES (1, 1, '2026-10-01', -100, 'booked', '${T0}', 'bank');
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (1, 1, -100, 'rule', 1);
        `);
        applyMigration(db, ruleDefinitions);
    });
    afterEach(() => db.close());

    const rules = () =>
        (db.prepare("SELECT id, position, active, definition, version, created_at, updated_at FROM rules ORDER BY id").all() as { definition: string }[]).map((r) => ({ ...r, definition: JSON.parse(r.definition) as unknown }));

    it("makes a document of each rule, with its accounts and groups, and keeps order, state and times", () => {
        expect(rules()).toEqual([
            {
                id: 1,
                position: 2,
                active: 1,
                definition: { name: "Alles", query: "rewe", categoryId: 1, accountIds: [1, 2], groupIds: [5], extracts: [EXTRACT], edits: [EDIT], link: null, create: { accountId: 2, matchQuery: null } },
                version: 1,
                created_at: "2026-01-02T00:00:00Z",
                updated_at: "2026-01-02T00:00:00Z",
            },
            {
                id: 2,
                position: 0,
                active: 0,
                definition: { name: "", query: "bar", categoryId: null, accountIds: null, groupIds: [], extracts: [], edits: [], link: { query: "konto:anders betrag:gegen", several: "none" }, create: null },
                version: 1,
                created_at: T0,
                updated_at: T0,
            },
            // Without accounts left it stays as it is
            {
                id: 3,
                position: 1,
                active: 1,
                definition: { name: "", query: "nichts", categoryId: null, accountIds: [], groupIds: [], extracts: [], edits: [], link: null, create: { accountId: 2, matchQuery: "betrag:gegen" } },
                version: 1,
                created_at: T0,
                updated_at: T0,
            },
        ]);
    });

    it("names what each rule points to in rule_refs, and nothing can go while a rule names it", () => {
        expect(db.prepare("SELECT rule_id AS r, role, category_id AS c, account_id AS a, group_id AS g FROM rule_refs ORDER BY rule_id, rowid").all()).toEqual([
            { r: 1, role: "category", c: 1, a: null, g: null },
            { r: 1, role: "scope", c: null, a: 1, g: null },
            { r: 1, role: "scope", c: null, a: 2, g: null },
            { r: 1, role: "scope", c: null, a: null, g: 5 },
            { r: 1, role: "create", c: null, a: 2, g: null },
            { r: 3, role: "create", c: null, a: 2, g: null },
        ]);
        expect(() => db.exec("DELETE FROM categories WHERE id = 1")).toThrow(/FOREIGN KEY/);
        expect(() => db.exec("DELETE FROM account_groups WHERE id = 5")).toThrow(/FOREIGN KEY/);
        expect(() => db.exec("INSERT INTO rule_refs (rule_id, role, account_id) VALUES (2, 'category', 1)")).toThrow(/CHECK/);
        expect(() => db.exec("INSERT INTO rule_refs (rule_id, role, category_id, account_id) VALUES (2, 'scope', 1, 1)")).toThrow(/CHECK/);
        db.exec("DELETE FROM rules WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM rule_refs WHERE rule_id = 1").get()).toEqual({ n: 0 });
        expect(db.prepare("SELECT rule_id FROM transaction_categories").get()).toEqual({ rule_id: null });
    });

    it("drops the old tables and columns and keeps the ids", () => {
        expect(columns(db, "rules")).toEqual(["id", "position", "active", "definition", "version", "created_at", "updated_at"]);
        expect(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('rule_accounts', 'rule_groups', 'rules_create_account')").all()).toEqual([]);
        expect(db.pragma("foreign_key_check")).toEqual([]);
        expect(db.prepare("INSERT INTO rules (position, definition, version, created_at, updated_at) VALUES (9, '{}', 1, ?, ?)").run(T0, T0).lastInsertRowid).toBe(5);
        expect(() => db.prepare("INSERT INTO rules (position, definition, version, created_at, updated_at) VALUES (9, 'kein JSON', 1, ?, ?)").run(T0, T0)).toThrow(/CHECK/);
    });

    it("stops at a rule whose values do not fit the document", () => {
        const broken = before(ruleDefinitions);
        broken.exec(`INSERT INTO rules (id, query, extracts, position, created_at) VALUES (1, 'x', '[{"type": "unknown"}]', 0, '${T0}')`);
        expect(() => applyMigration(broken, ruleDefinitions)).toThrow();
        expect(columns(broken, "rules")).toContain("query");
        broken.close();
    });
});

describe("0043-transaction-records", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(transactionRecords);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO accounts (id, kind, name, icon, color, position, created_at, opening_balance) VALUES
                (1, 'giro', 'Giro', 'wallet', 'blue', 0, '${T0}', 0), (2, 'other', 'Bargeld', 'wallet', 'teal', 1, '${T0}', 0);
            INSERT INTO imports (id, account_id, file_name, imported_at, user_id, rows, imported, skipped, column_map) VALUES (1, 1, 'a.csv', '${T0}', 1, 1, 1, 0, '{}');
            INSERT INTO transactions (id, account_id, fingerprint, booking_date, value_date, amount, counterparty_name, remittance, status, raw, first_seen_at, source, import_id, created_by,
                                      original_amount, original_booking_date, declined, deleted_at, counter_dropped_at, counter_dropped_account_id) VALUES
                -- from the bank, day and amount changed by the user
                (1, 1, 'f1', '2026-10-03', '2026-10-01', -5000, 'Laden', 'Einkauf', 'booked', '{"format":"enablebanking"}', '2026-10-01T08:00:00Z', 'bank', NULL, NULL, -4000, '2026-10-01', 'rejected', NULL, NULL, NULL),
                (2, 1, NULL, '2026-10-04', NULL, -700, 'Datei', '', 'pending', NULL, '${T0}', 'import', 1, 1, NULL, NULL, '', NULL, NULL, NULL),
                (3, 2, NULL, '2026-10-05', '2026-10-05', -300, 'Von Hand', '', 'booked', NULL, '${T0}', 'manual', NULL, 1, NULL, NULL, '', NULL, NULL, NULL),
                -- the counter booking MBM made of booking 1, and the settlement of the matcher at booking 6
                (4, 2, NULL, '2026-10-03', '2026-10-03', 5000, 'Giro', 'Einkauf', 'booked', NULL, '${T0}', 'manual', NULL, 1, NULL, NULL, '', NULL, NULL, NULL),
                (5, 1, NULL, '2026-10-06', '2026-10-06', 900, 'Shop', '', 'booked', NULL, '${T0}', 'manual', NULL, NULL, NULL, NULL, '', NULL, NULL, NULL),
                (6, 1, 'f6', '2026-10-06', NULL, -900, 'Shop', '', 'booked', NULL, '${T0}', 'bank', NULL, NULL, NULL, NULL, '', NULL, NULL, NULL),
                (7, 2, NULL, '2026-10-07', '2026-10-07', 120, 'Saldo-Abgleich', 'Gezählt', 'booked', NULL, '${T0}', 'manual', NULL, 1, NULL, NULL, '', NULL, NULL, NULL),
                -- deleted, with the hint of a counter booking dropped
                (8, 1, 'f8', '2026-10-08', NULL, -50, 'Weg', '', 'booked', NULL, '${T0}', 'bank', NULL, NULL, NULL, NULL, '', '${T0}', '${T0}', 2),
                (9, 1, NULL, '2026-10-09', NULL, -1, '', '', 'booked', NULL, '${T0}', 'manual', NULL, NULL, NULL, NULL, '', NULL, NULL, NULL);
            DELETE FROM transactions WHERE id = 9;
            INSERT INTO transaction_links (kind, from_id, to_id, created, origin, created_at) VALUES ('counter', 4, 1, 1, 'user', '${T0}'), ('counter', 5, 6, 1, 'matcher', '${T0}');
            INSERT INTO funding_decisions (id, account_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES (1, 1, 'settled', 'auto', 900, 1, '${T0}', '${T0}');
            INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (1, 6, 'payment', 1), (1, 5, 'entry', 1);
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Freizeit', 'tag', 'green', 0);
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES (1, 1, -5000, 'manual');
        `);
        applyMigration(db, transactionRecords);
    });
    afterEach(() => db.close());

    it("gives each booking a record with its own id, the source's values and who delivered it", () => {
        expect(db.prepare("SELECT id, source, amount, booking_date, import_id FROM transaction_records ORDER BY id").all()).toEqual([
            { id: 1, source: "bank", amount: -4000, booking_date: "2026-10-01", import_id: null },
            { id: 2, source: "import", amount: -700, booking_date: "2026-10-04", import_id: 1 },
            { id: 3, source: "manual", amount: -300, booking_date: "2026-10-05", import_id: null },
            { id: 4, source: "counter", amount: 5000, booking_date: "2026-10-03", import_id: null },
            { id: 5, source: "matcher", amount: 900, booking_date: "2026-10-06", import_id: null },
            { id: 6, source: "bank", amount: -900, booking_date: "2026-10-06", import_id: null },
            { id: 7, source: "adjustment", amount: 120, booking_date: "2026-10-07", import_id: null },
            { id: 8, source: "bank", amount: -50, booking_date: "2026-10-08", import_id: null },
        ]);
        expect(columns(db, "transactions")).toEqual(["id", "account_id", "record_id", "booking_date", "amount", "deleted_at", "created_by", "counter_dropped_at", "counter_dropped_account_id"]);
        expect(db.prepare("SELECT id, record_id, booking_date, amount, deleted_at IS NOT NULL AS deleted, counter_dropped_account_id AS dropped FROM transactions WHERE id IN (1, 8) ORDER BY id").all()).toEqual([
            { id: 1, record_id: 1, booking_date: "2026-10-03", amount: -5000, deleted: 0, dropped: null },
            { id: 8, record_id: 8, booking_date: "2026-10-08", amount: -50, deleted: 1, dropped: 2 },
        ]);
    });

    it("shows a booking with its record under the former names, the source as the API gives it", () => {
        expect(db.prepare("SELECT source, record_source, fingerprint, raw, declined, bank_amount, bank_date, value_date, counterparty_name FROM transactions_full WHERE id = 1").get()).toEqual({
            source: "bank",
            record_source: "bank",
            fingerprint: "f1",
            raw: '{"format":"enablebanking"}',
            declined: "rejected",
            bank_amount: -4000,
            bank_date: "2026-10-01",
            value_date: "2026-10-01",
            counterparty_name: "Laden",
        });
        expect(db.prepare("SELECT id, source, record_source FROM transactions_full WHERE id IN (4, 5, 7) ORDER BY id").all()).toEqual([
            { id: 4, source: "manual", record_source: "counter" },
            { id: 5, source: "manual", record_source: "matcher" },
            { id: 7, source: "manual", record_source: "adjustment" },
        ]);
        expect((db.prepare("SELECT id FROM live_transactions ORDER BY id").all() as { id: number }[]).map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        // What hangs on the bookings stays
        expect(db.prepare("SELECT count(*) AS n FROM transaction_categories").get()).toEqual({ n: 1 });
        expect(db.prepare("SELECT count(*) AS n FROM transaction_links").get()).toEqual({ n: 2 });
        expect(db.prepare("SELECT count(*) AS n FROM funding_decision_members").get()).toEqual({ n: 2 });
    });

    it("never hands out an id again, keeps a fingerprint once per account and a record with its booking", () => {
        expect(db.prepare("SELECT name, seq FROM sqlite_sequence WHERE name IN ('transactions', 'transaction_records') ORDER BY name").all()).toEqual([
            { name: "transaction_records", seq: 9 },
            { name: "transactions", seq: 9 },
        ]);
        const record = Number(db.prepare(`INSERT INTO transaction_records (account_id, source, status, booking_date, amount, first_seen_at) VALUES (2, 'manual', 'booked', '2026-10-10', 1, '${T0}')`).run().lastInsertRowid);
        expect(record).toBe(10);
        expect(db.prepare("INSERT INTO transactions (account_id, record_id, booking_date, amount) VALUES (2, ?, '2026-10-10', 1)").run(record).lastInsertRowid).toBe(10);
        expect(() => db.exec(`INSERT INTO transaction_records (account_id, source, status, booking_date, amount, first_seen_at, fingerprint) VALUES (1, 'bank', 'booked', '2026-10-10', 1, '${T0}', 'f1')`)).toThrow(/UNIQUE/);
        expect(() => db.exec("INSERT INTO transactions (account_id, record_id, booking_date, amount) VALUES (2, 10, '2026-10-10', 1)")).toThrow(/UNIQUE/);
        expect(() => db.exec("DELETE FROM transaction_records WHERE id = 1")).toThrow(/FOREIGN KEY/);
        expect(() => db.exec(`INSERT INTO transaction_records (account_id, source, status, booking_date, amount, first_seen_at) VALUES (1, 'other', 'booked', '2026-10-10', 1, '${T0}')`)).toThrow(/CHECK/);
        // An account takes its bookings and their records along
        db.exec("DELETE FROM accounts WHERE id = 2");
        expect(db.prepare("SELECT count(*) AS n FROM transaction_records WHERE account_id = 2").get()).toEqual({ n: 0 });
    });
});

describe("0044-balance-points", () => {
    let db: Database.Database;
    const book = (id: number, account: number, amount: number, source: string, status = "booked") => {
        db.prepare(`INSERT INTO transaction_records (id, account_id, source, status, booking_date, amount, first_seen_at) VALUES (?, ?, ?, ?, '2026-10-01', ?, '${T0}')`).run(id, account, source, status, amount);
        db.prepare("INSERT INTO transactions (id, account_id, record_id, booking_date, amount) VALUES (?, ?, ?, '2026-10-01', ?)").run(id, account, id, amount);
    };
    const balances = () => db.prepare("SELECT account_id AS id, balance, opening_balance AS opening, pending_sum AS pending, pending_count AS n, transaction_count AS count, has_bank_balance AS bank FROM account_balances ORDER BY account_id").all();

    beforeEach(() => {
        db = before(balancePoints);
        db.exec(`
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (1, 'Bank', 'fints', 'Bank', 'landmark', 'blue', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, opening_balance, created_at) VALUES
                -- a bank account whose opening balance leads to the bank's balance plus its pending booking
                (1, 1, 'G', 'giro', 'Giro', 'landmark', 'blue', 0, 1320, '${T0}'),
                -- a bank account the bank sends no balance for
                (2, 1, 'H', 'credit_card', 'Karte', 'landmark', 'blue', 1, NULL, '${T0}'),
                (3, NULL, NULL, 'other', 'Bargeld', 'wallet', 'teal', 2, 500, '${T0}'),
                (4, NULL, NULL, 'other', 'Dose', 'wallet', 'teal', 3, NULL, '${T0}'),
                -- an opening balance a deleted pending booking left behind: the bank's balance counts now
                (5, 1, 'J', 'savings', 'Tagesgeld', 'landmark', 'blue', 4, 999, '${T0}'),
                (6, NULL, NULL, 'other', 'Weg', 'wallet', 'teal', 5, 0, '${T0}');
            DELETE FROM accounts WHERE id = 6;
            INSERT INTO balance_history (account_id, day, amount, fetched_at) VALUES
                (1, '2026-11-01', 900, '2026-11-01T08:00:00Z'), (1, '2026-11-02', 990, '2026-11-02T08:00:00Z'), (3, '2026-09-01', 400, '2026-09-01T08:00:00Z');
            INSERT INTO balances (account_id, amount, currency, booked_at, pending, available, credit_line, fetched_at) VALUES
                (1, 1000, 'EUR', '2026-11-02', -50, 2000, 1000, '2026-11-02T08:00:00Z'),
                (5, 200, 'EUR', NULL, NULL, NULL, NULL, '2026-11-03T09:00:00Z');
        `);
        book(1, 1, -300, "bank");
        book(2, 1, -50, "bank", "pending");
        book(3, 1, -20, "manual");
        book(4, 2, 70, "bank");
        book(5, 3, 10, "manual");
        applyMigration(db, balancePoints);
    });
    afterEach(() => db.close());

    it("takes over each day of the bank's balance, the newest with all it holds", () => {
        expect(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('balances', 'balance_history')").all()).toEqual([]);
        expect(db.prepare("SELECT account_id AS id, day, amount, currency, pending, available, credit_line, fetched_at FROM balance_points ORDER BY account_id, day").all()).toEqual([
            { id: 1, day: "2026-11-01", amount: 900, currency: "EUR", pending: null, available: null, credit_line: null, fetched_at: "2026-11-01T08:00:00Z" },
            { id: 1, day: "2026-11-02", amount: 1000, currency: "EUR", pending: -50, available: 2000, credit_line: 1000, fetched_at: "2026-11-02T08:00:00Z" },
            { id: 3, day: "2026-09-01", amount: 400, currency: "EUR", pending: null, available: null, credit_line: null, fetched_at: "2026-09-01T08:00:00Z" },
            { id: 5, day: "2026-11-03", amount: 200, currency: "EUR", pending: null, available: null, credit_line: null, fetched_at: "2026-11-03T09:00:00Z" },
        ]);
        // Never behind the history's counter (an upsert may take a number of its own)
        expect((db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'balance_points'").get() as { seq: number }).seq).toBeGreaterThanOrEqual(4);
    });

    it("reads the balance: the bank's plus pending bookings, offline the opening balance plus bookings", () => {
        expect(balances()).toEqual([
            { id: 1, balance: 950, opening: 1320, pending: -50, n: 1, count: 3, bank: 1 },
            { id: 2, balance: 70, opening: null, pending: 0, n: 0, count: 1, bank: 0 },
            { id: 3, balance: 510, opening: 500, pending: 0, n: 0, count: 1, bank: 0 },
            { id: 4, balance: 0, opening: 0, pending: 0, n: 0, count: 0, bank: 0 },
            { id: 5, balance: 200, opening: 200, pending: 0, n: 0, count: 0, bank: 1 },
        ]);
        expect(db.prepare("SELECT id, opening_balance AS opening FROM accounts ORDER BY id").all()).toEqual([
            { id: 1, opening: null },
            { id: 2, opening: null },
            { id: 3, opening: 500 },
            { id: 4, opening: 0 },
            { id: 5, opening: null },
        ]);
    });

    it("keeps the opening balance to offline accounts, the ids, and the points with their account", () => {
        expect(() => db.exec("UPDATE accounts SET opening_balance = 1 WHERE id = 1")).toThrow(/CHECK/);
        expect(() => db.exec(`INSERT INTO accounts (kind, name, icon, color, position, created_at) VALUES ('other', 'Neu', 'wallet', 'teal', 6, '${T0}')`)).toThrow(/CHECK/);
        expect(db.prepare(`INSERT INTO accounts (kind, name, icon, color, position, opening_balance, created_at) VALUES ('other', 'Neu', 'wallet', 'teal', 6, 0, '${T0}')`).run().lastInsertRowid).toBe(7);
        expect(() => db.exec("INSERT INTO balance_points (account_id, day, amount, currency, fetched_at) VALUES (1, '2026-11-02', 1, 'EUR', 'x')")).toThrow(/UNIQUE/);
        db.exec("DELETE FROM transactions WHERE account_id = 1; DELETE FROM transaction_records WHERE account_id = 1; DELETE FROM accounts WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM balance_points WHERE account_id = 1").get()).toEqual({ n: 0 });
    });
});

describe("0045-transaction-views", () => {
    let db: Database.Database;
    const book = (id: number, source: string, amount: number, day: string, record: { amount: number; day: string }, deleted: string | null = null) => {
        db.prepare(`INSERT INTO transaction_records (id, account_id, source, status, booking_date, amount, first_seen_at) VALUES (?, 1, ?, 'booked', ?, ?, '${T0}')`).run(id, source, record.day, record.amount);
        db.prepare("INSERT INTO transactions (id, account_id, record_id, booking_date, amount, deleted_at) VALUES (?, 1, ?, ?, ?, ?)").run(id, id, day, amount, deleted);
    };

    beforeEach(() => {
        db = before(transactionViews);
        db.exec(`INSERT INTO accounts (id, kind, name, icon, color, position, opening_balance, created_at) VALUES (1, 'other', 'Bargeld', 'wallet', 'teal', 0, 0, '${T0}')`);
        // A booking the user changed, one MBM made, one deleted
        book(1, "bank", -900, "2026-10-05", { amount: -1000, day: "2026-10-01" });
        book(2, "counter", 500, "2026-10-02", { amount: 500, day: "2026-10-02" });
        book(3, "adjustment", 20, "2026-10-03", { amount: 20, day: "2026-10-03" }, T0);
        applyMigration(db, transactionViews);
    });
    afterEach(() => db.close());

    it("names the columns as the tables do, the booking's first, and folds no source", () => {
        const names = columns(db, "transactions_full");
        expect(names.slice(0, 9)).toEqual(columns(db, "transactions"));
        expect(names).toContain("record_date");
        expect(names).toContain("record_amount");
        for (const gone of ["record_source", "bank_amount", "bank_date"]) expect(names).not.toContain(gone);
        expect(db.prepare("SELECT id, source, booking_date, amount, record_date, record_amount FROM transactions_full ORDER BY id").all()).toEqual([
            { id: 1, source: "bank", booking_date: "2026-10-05", amount: -900, record_date: "2026-10-01", record_amount: -1000 },
            { id: 2, source: "counter", booking_date: "2026-10-02", amount: 500, record_date: "2026-10-02", record_amount: 500 },
            { id: 3, source: "adjustment", booking_date: "2026-10-03", amount: 20, record_date: "2026-10-03", record_amount: 20 },
        ]);
        expect(columns(db, "live_transactions")).toEqual(names);
        expect((db.prepare("SELECT id FROM live_transactions ORDER BY id").all() as { id: number }[]).map((r) => r.id)).toEqual([1, 2]);
    });
});

describe("0046-connector-kind", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(connectorKind);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES
                (1, 'Sparkasse', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}'),
                (2, 'PayPal', 'enablebanking', 'PayPal', 'wallet', 'blue', '${T0}'),
                (4, 'Weg', 'fints', 'Weg', 'landmark', 'red', '${T0}');
            DELETE FROM bank_connections WHERE id = 4;
            INSERT INTO fints_connections (connection_id, blz, fints_url, bic) VALUES (1, '12030000', 'https://fints.example.invalid/', NULL);
            INSERT INTO psd2_connections (connection_id, aspsp, country) VALUES (2, 'PayPal', 'DE');
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, status, created_at) VALUES (1, 1, 1, '••••1234', 'ready', '${T0}'), (2, 2, 1, 'App ••••0001', 'ready', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (1, 2, 'P', 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}');
        `);
        applyMigration(db, connectorKind);
    });
    afterEach(() => db.close());

    it("names a PSD2 access 'psd2' and keeps every column, id and link", () => {
        expect(columns(db, "bank_connections")).toEqual(["id", "name", "connector", "bank_name", "icon", "color", "created_at"]);
        expect(db.prepare("SELECT id, name, connector, bank_name AS bank FROM bank_connections ORDER BY id").all()).toEqual([
            { id: 1, name: "Sparkasse", connector: "fints", bank: "Beispielbank" },
            { id: 2, name: "PayPal", connector: "psd2", bank: "PayPal" },
        ]);
        expect(db.pragma("foreign_key_check")).toEqual([]);
        expect(db.prepare("INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES ('Neu', 'psd2', 'Neu', 'x', 'x', ?)").run(T0).lastInsertRowid).toBe(5);
    });

    it("refuses the old word and lets logins, accounts and the bank go with their access", () => {
        expect(() => db.exec(`INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES ('Alt', 'enablebanking', 'Alt', 'x', 'x', '${T0}')`)).toThrow(/CHECK/);
        db.exec("DELETE FROM accounts WHERE connection_id = 2; DELETE FROM bank_connections WHERE id = 2");
        expect(db.prepare("SELECT (SELECT count(*) FROM psd2_connections) AS bank, (SELECT count(*) FROM bank_logins WHERE connection_id = 2) AS logins").get()).toEqual({ bank: 0, logins: 0 });
    });
});

describe("0047-transfer-orders", () => {
    let db: Database.Database;
    const insert = (id: number | null, columns: Record<string, string | number | null>) => {
        const all: Record<string, string | number | null> = {
            id, request_id: `r${id}`, account_id: 1, created_by_name: "Anna", payee_name: "Erika", payee_iban: "DE89370400440532013000", amount: 100, remittance: "",
            end_to_end_id: `MBM-${id}`, status: "executed", created_at: T0, updated_at: T0, ...columns,
        };
        db.prepare(`INSERT INTO transfers (${Object.keys(all).join(", ")}) VALUES (${Object.keys(all).map(() => "?").join(", ")})`).run(...Object.values(all));
    };
    const RHYTHM = { first_date: "2026-02-01", unit: "month", every: 1, execution_day: 1 };

    beforeEach(() => {
        db = before(transferOrders);
        db.exec(`
            INSERT INTO accounts (id, kind, name, icon, color, position, opening_balance, created_at) VALUES (1, 'other', 'Giro', 'landmark', 'blue', 0, 0, '${T0}');
            INSERT INTO standing_orders (id, account_id, payee_name, payee_iban, amount, remittance, unit, every, execution_day, first_date, fetched_at)
                VALUES (4, 1, 'Miete', 'DE89370400440532013000', 85000, '', 'month', 1, 1, '2026-01-01', '${T0}');
            INSERT INTO scheduled_transfers (id, account_id, payee_name, payee_iban, amount, remittance, execution_date, fetched_at)
                VALUES (7, 1, 'Rechnung', 'DE89370400440532013000', 4300, '', '2026-02-01', '${T0}');
        `);
        insert(1, {});
        insert(2, { execution: "date", execution_date: "2026-02-01", order_id: 7 });
        insert(3, { execution: "standing", ...RHYTHM, order_id: 4 });
        // An order the bank no longer reports, an id of the other kind, an id at a one-off transfer
        insert(4, { execution: "standing", ...RHYTHM, order_id: 99 });
        insert(5, { execution: "date", execution_date: "2026-02-01", order_id: 4 });
        insert(6, { order_id: 7 });
        insert(9, {});
        db.exec("DELETE FROM transfers WHERE id = 9");
        applyMigration(db, transferOrders);
    });
    afterEach(() => db.close());

    it("names the order in the column of its kind, NULL where it points nowhere, and keeps the rest", () => {
        const names = columns(db, "transfers");
        expect(names).not.toContain("order_id");
        expect(names.slice(names.indexOf("last_date"), names.indexOf("last_date") + 4)).toEqual(["last_date", "standing_order_id", "scheduled_transfer_id", "bank_order_id"]);
        expect(db.prepare("SELECT id, execution, standing_order_id AS standing, scheduled_transfer_id AS scheduled FROM transfers ORDER BY id").all()).toEqual([
            { id: 1, execution: "now", standing: null, scheduled: null },
            { id: 2, execution: "date", standing: null, scheduled: 7 },
            { id: 3, execution: "standing", standing: 4, scheduled: null },
            { id: 4, execution: "standing", standing: null, scheduled: null },
            { id: 5, execution: "date", standing: null, scheduled: null },
            { id: 6, execution: "now", standing: null, scheduled: null },
        ]);
        const indexes = (db.pragma("index_list(transfers)") as { name: string }[]).map((i) => i.name);
        expect(indexes).toEqual(expect.arrayContaining(["transfers_account", "transfers_created", "transfers_transaction", "transfers_standing_order", "transfers_scheduled_transfer"]));
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("lets the link go with its order, refuses an order of the other kind and never hands out an id again", () => {
        db.exec("DELETE FROM standing_orders WHERE id = 4; DELETE FROM scheduled_transfers WHERE id = 7");
        expect(db.prepare("SELECT count(*) AS n FROM transfers WHERE standing_order_id IS NOT NULL OR scheduled_transfer_id IS NOT NULL").get()).toEqual({ n: 0 });
        db.exec(`INSERT INTO standing_orders (id, account_id, payee_name, payee_iban, amount, remittance, unit, every, execution_day, first_date, fetched_at)
                 VALUES (5, 1, 'Miete', 'DE89370400440532013000', 85000, '', 'month', 1, 1, '2026-01-01', '${T0}')`);
        expect(() => db.exec("UPDATE transfers SET standing_order_id = 5 WHERE id = 2")).toThrow(/CHECK/);
        expect(() => db.exec("UPDATE transfers SET standing_order_id = 5 WHERE id = 1")).toThrow(/CHECK/);
        db.exec("UPDATE transfers SET standing_order_id = 5 WHERE id = 3");
        expect(() => db.exec("UPDATE transfers SET standing_order_id = 77 WHERE id = 3")).toThrow(/FOREIGN KEY/);
        // No id given: the next one after the highest ever handed out
        insert(null, {});
        expect(db.prepare("SELECT max(id) AS id FROM transfers").get()).toEqual({ id: 10 });
    });
});

describe("0048-unused-columns", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(unusedColumns);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (1, 'Bank', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}');
            INSERT INTO fints_connections (connection_id, blz, fints_url) VALUES (1, '12030000', 'https://fints.example.invalid/');
            INSERT INTO accounts (id, connection_id, external_id, iban, bic, kind, name, currency, icon, color, position, created_at)
                VALUES (1, 1, 'G', 'DE02120300000000202051', 'BYLADEM1001', 'giro', 'Giro', 'EUR', 'landmark', 'red', 0, '${T0}');
            INSERT INTO balance_points (account_id, day, amount, currency, pending, available, credit_line, fetched_at) VALUES (1, '2026-01-01', 5000, 'EUR', -100, 9000, 4000, '${T0}');
            INSERT INTO transaction_records (id, account_id, source, status, booking_date, amount, currency, first_seen_at) VALUES (1, 1, 'bank', 'booked', '2026-01-01', -500, 'EUR', '${T0}');
            INSERT INTO transactions (id, account_id, record_id, booking_date, amount) VALUES (1, 1, 1, '2026-01-01', -500);
            INSERT INTO sync_runs (connection_id, user_id, account_id, started_at, trigger, result) VALUES (1, 1, 1, '${T0}', 'manual', 'ok');
        `);
        applyMigration(db, unusedColumns);
    });
    afterEach(() => db.close());

    it("drops what was never read and keeps every row", () => {
        expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'sync_runs'").get()).toBeUndefined();
        expect(columns(db, "balance_points")).toEqual(["id", "account_id", "day", "amount", "fetched_at"]);
        expect(columns(db, "accounts")).not.toContain("bic");
        expect(columns(db, "accounts")).toContain("currency");
        expect(columns(db, "transaction_records")).not.toContain("currency");
        expect(db.prepare("SELECT account_id AS a, day, amount FROM balance_points").all()).toEqual([{ a: 1, day: "2026-01-01", amount: 5000 }]);
        expect(db.prepare("SELECT iban, currency FROM accounts").get()).toEqual({ iban: "DE02120300000000202051", currency: "EUR" });
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("makes the views again without the currency, the booking's columns first", () => {
        const names = columns(db, "transactions_full");
        expect(names.slice(0, 9)).toEqual(columns(db, "transactions"));
        expect(names).not.toContain("currency");
        expect(db.prepare("SELECT id, source, amount, record_amount FROM live_transactions").all()).toEqual([{ id: 1, source: "bank", amount: -500, record_amount: -500 }]);
        expect(db.prepare("SELECT balance FROM account_balances WHERE account_id = 1").get()).toEqual({ balance: 5000 });
    });
});

describe("0049-funding-external", () => {
    let db: Database.Database;
    const T1 = "2026-11-05T10:00:00Z";
    const indexes = () => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'funding_decisions' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    let indexesBefore: string[];

    beforeEach(() => {
        db = before(fundingExternal);
        const booking = (id: number, account: number, source: string, amount: number, name: string, over = "") =>
            `INSERT INTO transaction_records (id, account_id, source, status, booking_date, amount, counterparty_name, first_seen_at${over ? ", " + over.split("=")[0] : ""})
                 VALUES (${id}, ${account}, '${source}', 'booked', '2026-11-02', ${amount}, '${name}', '${T0}'${over ? ", " + over.split("=")[1] : ""});
             INSERT INTO transactions (id, account_id, record_id, booking_date, amount, created_by) VALUES (${id}, ${account}, ${id}, '2026-11-02', ${amount}, ${source === "counter" ? 1 : "NULL"});`;
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (1, 'Bank', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}');
            INSERT INTO fints_connections (connection_id, blz, fints_url) VALUES (1, '12030000', 'https://fints.example.invalid/');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, currency, icon, color, position, created_at) VALUES
                (1, 1, 'W', 'giro', 'Wallet', 'EUR', 'wallet', 'blue', 0, '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, currency, icon, color, position, created_at, closed_on) VALUES
                (2, 1, 'C', 'giro', 'Alt', 'EUR', 'wallet', 'blue', 1, '${T0}', '2026-11-30');
            INSERT INTO balance_points (account_id, day, amount, fetched_at) VALUES (1, '2026-11-01', 10000, '${T0}'), (2, '2026-11-01', 0, '${T0}');
            INSERT INTO categories (id, name, icon, color, position, excluded_from_stats) VALUES (1, 'Umbuchung', 'tag', 'gray', 0, 1), (2, 'Einkauf', 'tag', 'green', 1, 0);
            ${booking(1, 1, "bank", -5000, "Gutscheinladen")}
            ${booking(2, 1, "counter", 5000, "Unbekannt")}
            ${booking(3, 1, "bank", -2750, "Gartenwelt", "declined='rejected'")}
            ${booking(4, 1, "bank", 900, "Gartenwelt", "refund=1")}
            ${booking(5, 1, "matcher", -900, "Gartenwelt")}
            ${booking(6, 1, "counter", 2750, "Unbekannt")}
            ${booking(7, 1, "bank", 2000, "Freund")}
            ${booking(8, 1, "counter", -2000, "Unbekannt")}
            ${booking(9, 1, "bank", -1000, "Möbelhaus")}
            ${booking(10, 1, "matcher", 1000, "Möbelhaus")}
            ${booking(11, 2, "bank", -400, "Kiosk")}
            ${booking(12, 2, "counter", 400, "Unbekannt")}
            INSERT INTO transaction_links (kind, from_id, to_id, created, origin, created_at) VALUES
                ('counter', 2, 1, 1, 'user', '${T1}'), ('counter', 5, 4, 1, 'matcher', '${T0}'), ('counter', 6, 3, 1, 'user', '${T1}'),
                ('counter', 8, 7, 1, 'user', '${T1}'), ('counter', 10, 9, 1, 'matcher', '${T0}'), ('counter', 12, 11, 1, 'user', '${T1}');
            INSERT INTO funding_decisions (id, account_id, source, made_by, confidence, model_version, created_at, changed_at) VALUES
                (1, 1, 'settled', 'auto', 1000, 2, '${T0}', '${T0}'), (2, 1, 'credit', 'auto', 950, 2, '${T0}', '${T0}');
            INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES
                (1, 3, 'payment', 1), (1, 4, 'refund', 1), (1, 5, 'entry', 1), (2, 9, 'payment', 1), (2, 10, 'entry', 1);
            INSERT INTO transaction_categories (transaction_id, category_id, amount, source) VALUES
                (2, 1, 5000, 'auto'), (5, 1, -900, 'auto'), (8, 1, -2000, 'auto'), (10, 2, 1000, 'manual'), (1, 2, -5000, 'manual');
        `);
        indexesBefore = indexes();
        applyMigration(db, fundingExternal);
    });
    afterEach(() => db.close());

    const decisions = () => db.prepare("SELECT id, source, state, made_by AS by, user_id AS user, created_at AS at FROM funding_decisions ORDER BY id").all();
    const members = (id: number) => db.prepare("SELECT transaction_id AS tx, role, active FROM funding_decision_members WHERE decision_id = ? ORDER BY transaction_id").all(id);

    it("lets a decision say 'external' and keeps every decision, its indexes and its counter", () => {
        expect(indexes()).toEqual(indexesBefore);
        expect(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'funding_decisions'").get()).toEqual({ seq: 4 });
        expect(db.prepare("SELECT count(*) AS n FROM funding_decisions").get()).toEqual({ n: 4 });
        expect(() => db.exec("UPDATE funding_decisions SET source = 'nowhere' WHERE id = 1")).toThrow();
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("turns a settlement by hand at a payment into the user's decision 'external', with the refunds of its decision", () => {
        expect(decisions()).toEqual([
            { id: 1, source: "settled", state: "replaced", by: "auto", user: null, at: T0 },
            { id: 2, source: "credit", state: "active", by: "auto", user: null, at: T0 },
            { id: 3, source: "external", state: "active", by: "user", user: 1, at: T1 },
            { id: 4, source: "external", state: "active", by: "user", user: 1, at: T1 },
        ]);
        expect(members(3)).toEqual([
            { tx: 1, role: "payment", active: 1 },
            { tx: 2, role: "entry", active: 1 },
        ]);
        // The settlement of the refund comes along; the old decision keeps its bookings, inactive
        expect(members(4)).toEqual([
            { tx: 3, role: "payment", active: 1 },
            { tx: 4, role: "refund", active: 1 },
            { tx: 5, role: "entry", active: 1 },
            { tx: 6, role: "entry", active: 1 },
        ]);
        expect(members(1)).toEqual([
            { tx: 3, role: "payment", active: 0 },
            { tx: 4, role: "refund", active: 0 },
        ]);
        expect(db.prepare("SELECT from_id AS id, origin FROM transaction_links ORDER BY from_id").all()).toEqual([
            { id: 2, origin: "matcher" },
            { id: 5, origin: "matcher" },
            { id: 6, origin: "matcher" },
            { id: 8, origin: "user" },
            { id: 10, origin: "matcher" },
            { id: 12, origin: "user" },
        ]);
        expect(db.prepare("SELECT id, source, counterparty_name AS name FROM transaction_records WHERE id IN (2, 6, 8, 12) ORDER BY id").all()).toEqual([
            { id: 2, source: "matcher", name: "Gutscheinladen" },
            { id: 6, source: "matcher", name: "Gartenwelt" },
            { id: 8, source: "counter", name: "Unbekannt" },
            { id: 12, source: "counter", name: "Unbekannt" },
        ]);
        expect(db.prepare("SELECT id, amount, booking_date AS day FROM transactions WHERE id IN (2, 6) ORDER BY id").all()).toEqual([
            { id: 2, amount: 5000, day: "2026-11-02" },
            { id: 6, amount: 2750, day: "2026-11-02" },
        ]);
    });

    it("takes a category left out of figures from the matcher's bookings and keeps any other", () => {
        expect(db.prepare("SELECT transaction_id AS tx, category_id AS cat FROM transaction_categories ORDER BY transaction_id").all()).toEqual([
            { tx: 1, cat: 2 },
            { tx: 8, cat: 1 },
            { tx: 10, cat: 2 },
        ]);
    });
});

describe("0050-funding-confirmed", () => {
    let db: Database.Database;
    const T1 = "2026-12-01T08:00:00.000Z";
    const indexes = () => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'funding_decisions' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    let indexesBefore: string[];

    beforeEach(() => {
        db = before(fundingConfirmed);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (1, 'Bank', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, currency, icon, color, position, created_at) VALUES (1, 1, 'W', 'giro', 'Wallet', 'EUR', 'wallet', 'blue', 0, '${T0}');
            INSERT INTO transaction_records (id, account_id, source, status, booking_date, amount, counterparty_name, first_seen_at) VALUES (1, 1, 'bank', 'booked', '2026-11-02', -5000, 'Laden', '${T0}');
            INSERT INTO transactions (id, account_id, record_id, booking_date, amount) VALUES (1, 1, 1, '2026-11-02', -5000);
            INSERT INTO funding_decisions (id, account_id, source, state, made_by, open, prior_only, confidence, model_version, user_id, created_at, changed_at) VALUES
                (1, 1, 'credit', 'active', 'auto', 0, 0, 950, 3, NULL, '${T0}', '${T0}'),
                (2, 1, 'balance', 'active', 'auto', 1, 0, 400, 3, NULL, '${T0}', '${T0}'),
                (3, 1, 'settled', 'active', 'auto', 0, 1, 500, 3, NULL, '${T0}', '${T0}'),
                (4, 1, 'debit', 'active', 'user', 0, 0, 1000, 3, 1, '${T0}', '${T0}'),
                (5, 1, 'credit', 'replaced', 'auto', 0, 0, 950, 3, NULL, '${T0}', '${T0}');
            DELETE FROM funding_decisions WHERE id = 5;
            INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (1, 1, 'payment', 1);
            INSERT INTO funding_rejections (decision_id, part, transaction_id) VALUES (4, 'source', NULL);
            INSERT INTO user_settings (user_id, scope, key, value, updated_at) VALUES
                (1, 'all', 'fundingSeen', '{"1":5}', '${T1}'),
                (2, 'all', 'other', '{}', '${T1}');
        `);
        indexesBefore = indexes();
        applyMigration(db, fundingConfirmed);
    });
    afterEach(() => db.close());

    it("keeps every decision, its members, rejections, indexes and counter, and confirms none", () => {
        expect(db.prepare("SELECT id, made_by AS by, confirmed_by AS cBy, confirmed_at AS cAt FROM funding_decisions ORDER BY id").all()).toEqual([
            { id: 1, by: "auto", cBy: null, cAt: null },
            { id: 2, by: "auto", cBy: null, cAt: null },
            { id: 3, by: "auto", cBy: null, cAt: null },
            { id: 4, by: "user", cBy: null, cAt: null },
        ]);
        expect(indexes()).toEqual(indexesBefore);
        expect(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'funding_decisions'").get()).toEqual({ seq: 5 });
        expect(db.prepare("SELECT COUNT(*) AS n FROM funding_decision_members").get()).toEqual({ n: 1 });
        expect(db.prepare("SELECT COUNT(*) AS n FROM funding_rejections").get()).toEqual({ n: 1 });
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("drops the marks 'seen' and keeps other settings", () => {
        expect(db.prepare("SELECT user_id AS user, key FROM user_settings ORDER BY user_id, key").all()).toEqual([{ user: 2, key: "other" }]);
    });

    it("lets only a decision of the matcher that is neither open nor at the start knowledge be confirmed, and needs the time", () => {
        const confirm = (id: number) => () => db.prepare("UPDATE funding_decisions SET confirmed_by = 2, confirmed_at = ? WHERE id = ?").run(T1, id);
        expect(confirm(1)).not.toThrow();
        expect(confirm(2)).toThrow();
        expect(confirm(3)).toThrow();
        expect(confirm(4)).toThrow();
        expect(() => db.exec("UPDATE funding_decisions SET confirmed_at = NULL WHERE id = 1")).toThrow();
        db.exec("DELETE FROM users WHERE id = 2");
        expect(db.prepare("SELECT confirmed_by AS by, confirmed_at AS at FROM funding_decisions WHERE id = 1").get()).toEqual({ by: null, at: T1 });
    });
});

describe("0051-category-flow", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(categoryFlow);
        // 2 excluded with a counting child 3 (and grandchild 4), 5 excluded below an excluded 2, with child 6
        db.exec(`
            INSERT INTO categories (id, parent_id, name, icon, color, position, excluded_from_stats) VALUES
                (1, NULL, 'Einkaufen', 'tag', 'blue', 0, 0),
                (2, NULL, 'Umbuchung', 'tag', 'neutral', 1, 1),
                (3, 2, 'Sparen', 'tag', NULL, 0, 0),
                (4, 3, 'Tagesgeld', 'tag', NULL, 0, 0),
                (5, 2, 'Depot', 'tag', NULL, 1, 1),
                (6, 5, 'Fonds', 'tag', NULL, 0, 0);
        `);
        applyMigration(db, categoryFlow);
    });

    it("turns an excluded category into none and keeps what counted below it counting by sign", () => {
        expect(db.prepare("SELECT id, flow FROM categories ORDER BY id").all()).toEqual([
            { id: 1, flow: null },
            { id: 2, flow: "none" },
            { id: 3, flow: "sign" },
            { id: 4, flow: null },
            { id: 5, flow: "none" },
            { id: 6, flow: "sign" },
        ]);
    });

    it("drops excluded_from_stats", () => {
        expect((db.pragma("table_info(categories)") as { name: string }[]).map((c) => c.name)).not.toContain("excluded_from_stats");
    });

    it("takes only sign, income, expense and none", () => {
        for (const flow of ["sign", "income", "expense", "none"]) expect(() => db.prepare("UPDATE categories SET flow = ? WHERE id = 1").run(flow)).not.toThrow();
        expect(() => db.exec("UPDATE categories SET flow = 'other' WHERE id = 1")).toThrow();
    });
});

describe("0052-web-connections", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(webConnections);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES
                (1, 'Sparkasse', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}'),
                (2, 'PayPal', 'psd2', 'PayPal', 'wallet', 'blue', '${T0}'),
                (4, 'Weg', 'fints', 'Weg', 'landmark', 'red', '${T0}');
            DELETE FROM bank_connections WHERE id = 4;
            INSERT INTO fints_connections (connection_id, blz, fints_url, bic) VALUES (1, '12030000', 'https://fints.example.invalid/', NULL);
            INSERT INTO psd2_connections (connection_id, aspsp, country) VALUES (2, 'PayPal', 'DE');
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, status, created_at) VALUES (1, 1, 1, '••••1234', 'ready', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, kind, name, icon, color, position, created_at) VALUES (1, 2, 'P', 'giro', 'PayPal', 'wallet', 'blue', 0, '${T0}');
        `);
        applyMigration(db, webConnections);
    });
    afterEach(() => db.close());

    it("keeps every access, id and link and takes 'web' with its site", () => {
        expect(db.prepare("SELECT id, connector FROM bank_connections ORDER BY id").all()).toEqual([
            { id: 1, connector: "fints" },
            { id: 2, connector: "psd2" },
        ]);
        expect(db.pragma("foreign_key_check")).toEqual([]);
        const id = db.prepare("INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES ('VW Bank', 'web', 'Volkswagen Bank', 'x', 'x', ?)").run(T0).lastInsertRowid;
        expect(id).toBe(5);
        db.prepare("INSERT INTO web_connections (connection_id, site) VALUES (?, 'vwbank')").run(id);
        expect(() => db.prepare("INSERT INTO web_connections (connection_id, site) VALUES (1, 'vwbank')").run()).toThrow(/UNIQUE/);
        expect(() => db.prepare("INSERT INTO web_connections (connection_id, site) VALUES (1, '')").run()).toThrow(/CHECK/);
    });

    it("refuses another kind and lets the site, logins and accounts go with their access", () => {
        expect(() => db.exec(`INSERT INTO bank_connections (name, connector, bank_name, icon, color, created_at) VALUES ('X', 'vwbank', 'X', 'x', 'x', '${T0}')`)).toThrow(/CHECK/);
        db.exec(`
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (6, 'VW Bank', 'web', 'Volkswagen Bank', 'x', 'x', '${T0}');
            INSERT INTO web_connections (connection_id, site) VALUES (6, 'vwbank');
            INSERT INTO bank_logins (id, connection_id, user_id, login_hint, status, created_at) VALUES (2, 6, 1, '••••anna', 'setup', '${T0}');
            DELETE FROM bank_connections WHERE id = 6;
        `);
        expect(db.prepare("SELECT (SELECT count(*) FROM web_connections) AS site, (SELECT count(*) FROM bank_logins WHERE connection_id = 6) AS logins").get()).toEqual({ site: 0, logins: 0 });
        expect(db.prepare("SELECT count(*) AS n FROM bank_logins WHERE connection_id = 1").get()).toEqual({ n: 1 });
    });
});

describe("0054-activity-refs", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(activityRefs);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}');
            INSERT INTO devices (id, user_id, name, kind, token_hash, created_at) VALUES (4, 1, 'Mac', 'web', 'h', '${T0}');
            INSERT INTO activity_log (id, created_at, user_id, user_name, device_id, action, target, details) VALUES
                (1, '${T0}', 1, 'Anna', 4, 'login', 'Anna', NULL),
                (7, '${T0}', NULL, NULL, NULL, 'sync', 'Sparkasse', '3 neue Umsätze');
            DELETE FROM activity_log WHERE id = 7;
            INSERT INTO activity_log (id, created_at, action) VALUES (5, '${T0}', 'lock');
        `);
        applyMigration(db, activityRefs);
    });
    afterEach(() => db.close());

    it("keeps every entry with its id and counts on from the highest", () => {
        expect(db.prepare("SELECT id, user_id, user_name, device_id, action, target, details FROM activity_log ORDER BY id").all()).toEqual([
            { id: 1, user_id: 1, user_name: "Anna", device_id: 4, action: "login", target: "Anna", details: null },
            { id: 5, user_id: null, user_name: null, device_id: null, action: "lock", target: null, details: null },
        ]);
        db.exec("DELETE FROM activity_log WHERE id = 5");
        expect(db.prepare(`INSERT INTO activity_log (created_at, action) VALUES ('${T0}', 'x')`).run().lastInsertRowid).toBe(6);
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("lets the records of an entry go with it, and a record once per entry", () => {
        db.exec(`INSERT INTO activity_refs (activity_id, kind, ref_id, snapshot) VALUES (1, 'transaction', 42, '{}'), (1, 'import', 42, '{}')`);
        expect(() => db.exec(`INSERT INTO activity_refs (activity_id, kind, ref_id, snapshot) VALUES (1, 'transaction', 42, '{}')`)).toThrow(/UNIQUE/);
        expect(db.prepare("SELECT changes FROM activity_refs WHERE kind = 'transaction'").get()).toEqual({ changes: "[]" });
        db.exec("DELETE FROM activity_log WHERE id = 1");
        expect(db.prepare("SELECT count(*) AS n FROM activity_refs").get()).toEqual({ n: 0 });
    });

    it("keeps entries when user and device go", () => {
        db.exec("DELETE FROM users WHERE id = 1");
        expect(db.prepare("SELECT user_id, user_name, device_id FROM activity_log WHERE id = 1").get()).toEqual({ user_id: null, user_name: "Anna", device_id: null });
    });
});

describe("0057-settings-ios", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(settingsIos);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}');
            INSERT INTO user_settings (user_id, scope, key, value, updated_at) VALUES
                (1, 'web', 'theme', '"light"', '${T0}'),
                (1, 'macos', 'theme', '"dark"', '${T0}'),
                (2, 'all', 'other', '1', '${T0}');
        `);
        applyMigration(db, settingsIos);
    });
    afterEach(() => db.close());

    it("keeps every setting and takes the scope 'ios'", () => {
        expect(db.prepare("SELECT user_id AS user, scope, key, value FROM user_settings ORDER BY user_id, scope").all()).toEqual([
            { user: 1, scope: "macos", key: "theme", value: '"dark"' },
            { user: 1, scope: "web", key: "theme", value: '"light"' },
            { user: 2, scope: "all", key: "other", value: "1" },
        ]);
        db.exec(`INSERT INTO user_settings (user_id, scope, key, value, updated_at) VALUES (1, 'ios', 'theme', '"system"', '${T0}')`);
        expect(() => db.exec(`INSERT INTO user_settings (user_id, scope, key, value, updated_at) VALUES (1, 'android', 'theme', '"x"', '${T0}')`)).toThrow(/CHECK/);
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });

    it("lets the settings go with their user", () => {
        db.exec("DELETE FROM users WHERE id = 1");
        expect(db.prepare("SELECT user_id AS user FROM user_settings").all()).toEqual([{ user: 2 }]);
    });
});

describe("0058-several-fints", () => {
    let db: Database.Database;

    beforeEach(() => {
        db = before(severalFints);
        db.exec(`
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES
                (1, 'Privat', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}'),
                (2, 'Zweite', 'fints', 'Beispielbank', 'landmark', 'red', '${T0}');
            INSERT INTO fints_connections (connection_id, blz, fints_url, bic) VALUES (1, '12030000', 'https://fints.example.invalid/', 'BYLADEM1001');
        `);
        applyMigration(db, severalFints);
    });
    afterEach(() => db.close());

    it("keeps the accesses and takes a second one to the same bank", () => {
        expect(db.prepare("SELECT * FROM fints_connections").all()).toEqual([{ connection_id: 1, blz: "12030000", fints_url: "https://fints.example.invalid/", bic: "BYLADEM1001" }]);
        db.exec("INSERT INTO fints_connections (connection_id, blz, fints_url) VALUES (2, '12030000', 'https://fints.example.invalid/')");
        expect(() => db.exec("UPDATE fints_connections SET blz = '' WHERE connection_id = 2")).toThrow(/CHECK/);
        db.exec("DELETE FROM bank_connections WHERE id = 1");
        expect(db.prepare("SELECT connection_id AS id FROM fints_connections").all()).toEqual([{ id: 2 }]);
        expect(db.pragma("foreign_key_check")).toEqual([]);
    });
});

describe("0059-permissions", () => {
    it("makes whoever is there an administrator, new users members, and ties levels to user and account", () => {
        const db = before(permissions);
        db.exec(`
            INSERT INTO users (id, name, created_at) VALUES (1, 'Anna', '${T0}'), (2, 'Ben', '${T0}');
            INSERT INTO accounts (id, name, kind, icon, color, position, opening_balance, created_at) VALUES (1, 'Giro', 'giro', 'wallet', 'blue', 0, 0, '${T0}');
        `);
        applyMigration(db, permissions);
        db.exec(`INSERT INTO users (id, name, created_at) VALUES (3, 'Cora', '${T0}')`);
        expect(db.prepare("SELECT id, role FROM users ORDER BY id").all()).toEqual([{ id: 1, role: "admin" }, { id: 2, role: "admin" }, { id: 3, role: "member" }]);
        const grant = (user: number, level: string) => db.exec(`INSERT INTO account_access (user_id, account_id, level, granted_by, granted_at) VALUES (${user}, 1, '${level}', 1, '${T0}')`);
        expect(() => grant(3, "all")).toThrow(/CHECK/);
        grant(3, "read");
        grant(2, "edit");
        expect(() => db.exec("UPDATE users SET role = 'owner' WHERE id = 3")).toThrow(/CHECK/);
        db.exec("DELETE FROM users WHERE id = 1");
        expect(db.prepare("SELECT granted_by AS by FROM account_access").all()).toEqual([{ by: null }, { by: null }]);
        db.exec("DELETE FROM users WHERE id = 3");
        db.exec("DELETE FROM accounts WHERE id = 1");
        expect(db.prepare("SELECT * FROM account_access").all()).toEqual([]);
        db.close();
    });
});

describe("0060-account-ident", () => {
    it("gives every account ten random digits and names the accounts of the log by them where a record proves it", () => {
        const db = before(accountIdent);
        db.exec(`
            INSERT INTO accounts (id, name, kind, icon, color, position, opening_balance, created_at) VALUES
                (1, 'Giro', 'giro', 'wallet', 'blue', 0, 0, '${T0}'), (2, 'Bargeld', 'other', 'wallet', 'blue', 0, 0, '${T0}'), (9, 'Weg', 'other', 'wallet', 'blue', 0, 0, '${T0}');
            DELETE FROM accounts WHERE id = 9;
            INSERT INTO imports (id, account_id, file_name, imported_at, rows, imported, skipped, column_map) VALUES (5, 2, 'a.csv', '${T0}', 1, 1, 0, '{}');
            INSERT INTO activity_log (id, created_at, action, target) VALUES (1, '${T0}', 'import', 'Bargeld'), (2, '${T0}', 'counter_booking', 'Giro');
        `);
        const ref = db.prepare("INSERT INTO activity_refs (activity_id, kind, ref_id, snapshot, changes) VALUES (?, ?, ?, ?, ?)");
        ref.run(1, "import", 5, JSON.stringify({ name: "a.csv", account: "Bargeld" }), "[]");
        // A booking that is gone, and an old name of the import's account
        ref.run(1, "transaction", 77, JSON.stringify({ account: "Giro", amount: -100 }), JSON.stringify([{ field: "counter", before: "Giro", after: "Bargeld" }, { field: "amount", before: 1, after: 2 }]));
        ref.run(2, "import", 5, JSON.stringify({ name: "a.csv", account: "Kasse" }), "[]");
        applyMigration(db, accountIdent);

        const idents = (db.prepare("SELECT ident FROM accounts ORDER BY id").all() as { ident: string }[]).map((a) => a.ident);
        expect(new Set(idents).size).toBe(2);
        for (const ident of idents) expect(ident).toMatch(/^[1-9]\d{9}$/);
        const refs = (db.prepare("SELECT snapshot, changes FROM activity_refs ORDER BY rowid").all() as { snapshot: string; changes: string }[]).map((r) => [JSON.parse(r.snapshot), JSON.parse(r.changes)] as unknown[]);
        const cash = { ident: idents[1], name: "Bargeld" };
        expect(refs).toEqual([
            [{ name: "a.csv", account: cash }, []],
            [{ account: { ident: null, name: "Giro" }, amount: -100 }, [{ field: "counter", before: { ident: null, name: "Giro" }, after: cash }, { field: "amount", before: 1, after: 2 }]],
            [{ name: "a.csv", account: { ident: idents[1], name: "Kasse" } }, []],
        ]);
        // The next account gets one too, and an id is never given again
        db.exec(`INSERT INTO accounts (name, kind, icon, color, position, opening_balance, created_at) VALUES ('Neu', 'other', 'x', 'x', 0, 0, '${T0}')`);
        expect(db.prepare("SELECT id, length(ident) AS n FROM accounts WHERE name = 'Neu'").get()).toEqual({ id: 10, n: 10 });
        expect(() => db.exec("UPDATE accounts SET ident = (SELECT ident FROM accounts WHERE id = 1) WHERE id = 2")).toThrow(/UNIQUE/);
        expect(db.prepare("SELECT count(*) AS n FROM account_balances").get()).toEqual({ n: 3 });
        expect(db.pragma("foreign_key_check")).toEqual([]);
        db.close();
    });

    it("keeps the number the bank knows an account without an IBAN by, also for one that leaves its bank access", () => {
        const db = before(accountIdent);
        db.exec(`
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (1, 'Bank', 'fints', 'Bank', 'landmark', 'red', '${T0}');
            INSERT INTO accounts (id, connection_id, external_id, iban, name, kind, icon, color, position, opening_balance, created_at) VALUES
                (1, 1, 'DE02120300000000202051', 'DE02120300000000202051', 'Giro', 'giro', 'x', 'x', 0, NULL, '${T0}'),
                (2, 1, '4111000000000001', NULL, 'Giro', 'credit_card', 'x', 'x', 0, NULL, '${T0}'),
                (3, NULL, NULL, NULL, 'Bargeld', 'other', 'x', 'x', 0, 0, '${T0}');
        `);
        applyMigration(db, accountIdent);
        // Two accounts may have the same name
        expect(db.prepare("SELECT name, bank_number AS n FROM accounts ORDER BY id").all()).toEqual([{ name: "Giro", n: null }, { name: "Giro", n: "4111000000000001" }, { name: "Bargeld", n: null }]);
        db.close();
    });
});

describe("0061-rule-accounts", () => {
    const IBAN = "DE02120300000000202051";
    const run = (rules: { query: string; accountIds?: number[] | null; groupIds?: number[]; link?: string; match?: string; active?: number }[], neverCredit: string | null = null) => {
        const db = before(ruleAccounts);
        db.exec(`
            INSERT INTO account_groups (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Alltag', 'folder', 'blue', 0), (2, 1, 'Karten', 'folder', 'blue', 0), (3, NULL, 'Leer', 'folder', 'blue', 1), (4, NULL, 'Dosen', 'folder', 'blue', 2);
            INSERT INTO bank_connections (id, name, connector, bank_name, icon, color, created_at) VALUES (1, 'Bank', 'fints', 'Bank', 'landmark', 'red', '${T0}');
            INSERT INTO accounts (id, ident, connection_id, external_id, iban, bank_number, name, kind, icon, color, position, opening_balance, created_at, group_id) VALUES
                (1, '1000000001', 1, '${IBAN}', '${IBAN}', NULL, 'Giro', 'giro', 'wallet', 'blue', 0, NULL, '${T0}', 1),
                (2, '1000000002', 1, '4111000000000001', NULL, '4111000000000001', 'Visa', 'credit_card', 'wallet', 'blue', 0, NULL, '${T0}', 2),
                (3, '1000000003', NULL, NULL, NULL, NULL, 'Bargeld', 'other', 'wallet', 'blue', 0, 0, '${T0}', NULL),
                (4, '1000000004', NULL, NULL, NULL, NULL, 'Dose', 'other', 'wallet', 'blue', 0, 0, '${T0}', 4),
                (5, '1000000005', NULL, NULL, NULL, NULL, 'Dose alt', 'other', 'wallet', 'blue', 0, 0, '${T0}', NULL);
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Essen', 'tag', 'green', 0);
        `);
        const add = db.prepare("INSERT INTO rules (id, position, active, definition, version, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)");
        const ref = db.prepare("INSERT INTO rule_refs (rule_id, role, category_id, account_id, group_id) VALUES (?, ?, ?, ?, ?)");
        rules.forEach((r, i) => {
            const create = r.match === undefined ? null : { accountId: 3, matchQuery: r.match };
            add.run(i + 1, i, r.active ?? 1, JSON.stringify({ name: `R${i + 1}`, query: r.query, categoryId: 1, accountIds: r.accountIds ?? (r.groupIds ? [] : null), groupIds: r.groupIds ?? [], extracts: [], edits: [], link: r.link ? { query: r.link } : null, create }), T0, T0);
            ref.run(i + 1, "category", 1, null, null);
            for (const g of r.groupIds ?? []) ref.run(i + 1, "scope", null, null, g);
        });
        if (neverCredit) db.prepare("INSERT INTO funding_settings (account_id, never_credit_query) VALUES (3, ?)").run(neverCredit);
        applyMigration(db, ruleAccounts);
        expect(db.pragma("foreign_key_check")).toEqual([]);
        const after = (db.prepare("SELECT active, version, definition, updated_at FROM rules ORDER BY id").all() as { active: number; version: number; definition: string; updated_at: string }[]).map((r) => ({
            active: r.active === 1,
            changed: r.updated_at !== T0,
            doc: upgradeRuleDocument(r.version, JSON.parse(r.definition))!,
        }));
        const log = db.prepare("SELECT target, details, account_ident AS ident FROM activity_log ORDER BY id").all() as { target: string; details: string; ident: string | null }[];
        return { db, after, log };
    };

    it("puts the accounts of a group, also below it, in its place and switches a rule without any off", () => {
        const { db, after, log } = run([{ query: "a", accountIds: [3], groupIds: [1] }, { query: "b", groupIds: [3] }, { query: "c", groupIds: [3], active: 0 }, { query: "d" }]);
        expect(after.map((r) => [r.doc.accountIds, r.active, r.changed])).toEqual([[[1, 2, 3], true, true], [[], false, true], [[], false, true], [null, true, false]]);
        expect(log).toEqual([
            { target: "R1", details: "Gruppen durch ihre Konten ersetzt", ident: null },
            { target: "R2", details: "Gruppen ohne Konten entfernt; Regel abgeschaltet", ident: null },
            { target: "R3", details: "Gruppen ohne Konten entfernt", ident: null },
        ]);
        expect(db.prepare("SELECT account_id AS a FROM rule_refs WHERE rule_id = 1 AND role = 'scope' ORDER BY a").all()).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }]);
        db.close();
    });

    it("replaces a konto: that meant names or groups by the idents of its accounts, and leaves numbers and unknown names", () => {
        const { db, after, log } = run(
            [
                { query: "rewe -konto:alltag >5" },
                { query: 'konto:"Karten" ODER edeka' },
                { query: `konto:${IBAN} ODER konto:DE02*` },
                { query: "konto:unbekannt" },
                { query: "a", link: "konto:anders konto: dose betrag:gegen", match: "konto:gleich konto:karten" },
                // Only one of two accounts whose names both begin so
                { query: "konto:dosen" },
            ],
            "konto:karten ist:neu",
        );
        expect(after.map((r) => r.doc.query)).toEqual(["rewe -(konto:1000000001 ODER konto:1000000002) >5", "konto:1000000002 ODER edeka", `konto:${IBAN} ODER konto:DE02*`, "konto:unbekannt", "a", "konto:1000000004"]);
        expect(after[4]!.doc.link).toEqual({ query: "konto:anders (konto:1000000004 ODER konto:1000000005) betrag:gegen", several: "none" });
        expect(after[4]!.doc.create).toEqual({ accountId: 3, matchQuery: "konto:gleich konto:1000000002" });
        expect(after.map((r) => [r.active, r.changed])).toEqual([[true, true], [true, true], [true, false], [true, false], [true, true], [true, true]]);
        expect(db.prepare("SELECT never_credit_query AS q FROM funding_settings").get()).toEqual({ q: "konto:1000000002 ist:neu" });
        const details = "konto: durch den Ident der gemeinten Konten ersetzt";
        expect(log).toEqual([...["R1", "R2", "R5", "R6"].map((target) => ({ target, details, ident: null })), { target: "Bargeld", details: `Nie auf Kredit: ${details}`, ident: "1000000003" }]);
        db.close();
    });

    it("switches a rule off whose search gets too long or would find an account it did not find, and says so", () => {
        const long = `konto:alltag ${"x".repeat(170)}`;
        const { db, after, log } = run([{ query: long }, { query: long, active: 0 }, { query: "konto:4111*" }], long);
        expect(after.map((r) => [r.doc.query, r.active])).toEqual([[long, false], [long, false], ["konto:4111*", false]]);
        expect(db.prepare("SELECT never_credit_query AS q FROM funding_settings").get()).toEqual({ q: long });
        const lost = "konto: findet keine Namen und Gruppen mehr, bitte anpassen";
        expect(log.map((l) => l.details)).toEqual([`${lost}; Regel abgeschaltet`, lost, `${lost}; Regel abgeschaltet`, `Nie auf Kredit: ${lost}`]);
        db.close();
    });

    it("switches a rule off that finds an account by an extracted value: it may be a name", () => {
        const { db, after, log } = run([{ query: "a", link: "betrag:gegen konto:{ziel}" }, { query: "b", link: "-konto:{ziel} konto:giro" }, { query: "c", match: "konto:gleich konto:{ziel}" }, { query: "d", link: "konto:gleich gegenseite:{ziel}" }]);
        expect(after.map((r) => r.active)).toEqual([false, false, false, true]);
        // What can be replaced is, for whoever switches the rule on again
        expect(after[1]!.doc.link).toEqual({ query: "-konto:{ziel} konto:1000000001", several: "none" });
        expect(log.map((l) => l.target)).toEqual(["R1", "R2", "R3"]);
        expect(log[0]!.details).toBe("konto:{…} findet keine Namen mehr, bitte prüfen; Regel abgeschaltet");
        db.close();
    });
});

describe("0062-account-tree", () => {
    it("leaves the tree to the first administrator and gives everybody else a copy of what they saw", () => {
        const db = before(accountTree);
        const card = (user: number, type: string, config: object) => db.prepare("INSERT INTO dashboard_cards (user_id, position, type, width, config) VALUES (?, 0, ?, 6, ?)").run(user, type, JSON.stringify(config));
        db.exec(`
            INSERT INTO users (id, name, role, created_at) VALUES (1, 'Cora', 'member', '${T0}'), (2, 'Anna', 'admin', '${T0}'), (3, 'Ben', 'admin', '${T0}');
            INSERT INTO account_groups (id, parent_id, name, icon, color, position, info_notes) VALUES (1, 2, 'Karten', 'folder', 'blue', 1, ''), (2, NULL, 'Alltag', 'folder', 'red', 0, 'Notiz'), (3, NULL, 'Leer', 'folder', 'blue', 1, ''), (9, NULL, 'Weg', 'folder', 'blue', 2, '');
            DELETE FROM account_groups WHERE id = 9;
            INSERT INTO accounts (id, name, kind, icon, color, position, hidden, opening_balance, created_at, group_id) VALUES
                (1, 'Giro', 'giro', 'wallet', 'blue', 0, 0, 0, '${T0}', 2),
                (2, 'Visa', 'credit_card', 'wallet', 'blue', 0, 1, 0, '${T0}', 1),
                (3, 'Bargeld', 'other', 'wallet', 'blue', 2, 0, 0, '${T0}', NULL);
            INSERT INTO account_access (user_id, account_id, level, granted_at) VALUES (1, 2, 'read', '${T0}');
        `);
        card(2, "balance", { scope: "group:1,account:3" });
        card(3, "balance", { scope: "group:1,account:3", days: 30 });
        card(3, "groups", { groupIds: [3, 1], rootGroupId: 2 });
        card(1, "groups", { groupIds: [3, 1], rootGroupId: null });
        applyMigration(db, accountTree);

        const group = (user: number) => db.prepare("SELECT id, parent_id AS parent, name, position FROM account_groups WHERE user_id = ? ORDER BY id").all(user);
        expect(group(2)).toEqual([{ id: 1, parent: 2, name: "Karten", position: 1 }, { id: 2, parent: null, name: "Alltag", position: 0 }, { id: 3, parent: null, name: "Leer", position: 1 }]);
        expect(group(3)).toEqual([{ id: 10, parent: 11, name: "Karten", position: 1 }, { id: 11, parent: null, name: "Alltag", position: 0 }, { id: 12, parent: null, name: "Leer", position: 1 }]);
        // The member: only the way to their account
        expect(group(1)).toEqual([{ id: 13, parent: 14, name: "Karten", position: 1 }, { id: 14, parent: null, name: "Alltag", position: 0 }]);
        expect(db.prepare("SELECT info_notes AS n, color FROM account_groups WHERE id = 14").get()).toEqual({ n: "Notiz", color: "red" });

        const view = (user: number) => db.prepare("SELECT account_id AS a, group_id AS g, position AS p, hidden AS h, name FROM account_views WHERE user_id = ? ORDER BY account_id").all(user);
        expect(view(2)).toEqual([{ a: 1, g: 2, p: 0, h: 0, name: null }, { a: 2, g: 1, p: 0, h: 1, name: null }, { a: 3, g: null, p: 2, h: 0, name: null }]);
        expect(view(3)).toMatchObject([{ g: 11 }, { g: 10, h: 1 }, { g: null, p: 2 }]);
        expect(view(1)).toEqual([{ a: 2, g: 13, p: 0, h: 1, name: null }]);

        expect((db.prepare("SELECT config FROM dashboard_cards ORDER BY id").all() as { config: string }[]).map((c) => JSON.parse(c.config) as unknown)).toEqual([
            { scope: "group:1,account:3" },
            { scope: "group:10,account:3", days: 30 },
            { groupIds: [12, 10], rootGroupId: 11 },
            { groupIds: [3, 13], rootGroupId: null },
        ]);
        expect(columns(db, "accounts")).not.toEqual(expect.arrayContaining(["group_id"]));
        expect(columns(db, "accounts").filter((c) => ["group_id", "position", "hidden"].includes(c))).toEqual([]);
        expect(db.prepare("SELECT count(*) AS n FROM account_balances").get()).toEqual({ n: 3 });
        expect(db.pragma("foreign_key_check")).toEqual([]);
        // Nobody's account or group lies in a group of somebody else; a user takes their whole tree along
        expect(() => db.exec("UPDATE account_views SET group_id = 1 WHERE user_id = 3")).toThrow(/FOREIGN KEY/);
        expect(() => db.exec("UPDATE account_groups SET parent_id = 2 WHERE id = 10")).toThrow(/FOREIGN KEY/);
        db.exec("DELETE FROM users WHERE id = 3");
        expect(group(3)).toEqual([]);
        db.close();
    });
});

describe("0063-rule-topics", () => {
    it("puts every rule into one topic of mode first, in its order", () => {
        const db = before(ruleTopics);
        const add = db.prepare("INSERT INTO rules (id, position, active, definition, version, created_at, updated_at) VALUES (?, ?, ?, '{}', 2, ?, ?)");
        for (const [id, position, active] of [[3, 0, 1], [1, 1, 0], [9, 2, 1]]) add.run(id, position, active, T0, T0);
        db.exec(`
            INSERT INTO categories (id, parent_id, name, icon, color, position) VALUES (1, NULL, 'Essen', 'tag', 'green', 0);
            INSERT INTO rule_refs (rule_id, role, category_id) VALUES (3, 'category', 1);
            DELETE FROM rules WHERE id = 9;
        `);
        applyMigration(db, ruleTopics);
        expect(db.prepare("SELECT * FROM rule_topics").all()).toEqual([{ id: 1, name: "Allgemein", mode: "first", active: 1, position: 0 }]);
        expect(db.prepare("SELECT id, topic_id, position, active, updated_at FROM rules ORDER BY position").all()).toEqual([
            { id: 3, topic_id: 1, position: 0, active: 1, updated_at: T0 },
            { id: 1, topic_id: 1, position: 1, active: 0, updated_at: T0 },
        ]);
        expect(db.prepare("SELECT rule_id FROM rule_refs").all()).toEqual([{ rule_id: 3 }]);
        expect(() => db.exec("DELETE FROM rule_topics")).toThrow();
        // An id never comes back
        expect(db.prepare("INSERT INTO rules (topic_id, position, definition, version, created_at, updated_at) VALUES (1, 9, '{}', 2, ?, ?)").run(T0, T0).lastInsertRowid).toBe(10);
        db.close();
    });
});

describe("0064-transfer-rules", () => {
    const documents = (db: Database.Database) =>
        (db.prepare("SELECT supplied, definition FROM rules WHERE supplied IS NOT NULL ORDER BY position").all() as { supplied: string; definition: string }[]).map((r) => [r.supplied, RuleDocument.parse(JSON.parse(r.definition))]);

    it("puts the supplied rules in a topic of their own above all others", () => {
        const db = before(transferRules);
        db.prepare("INSERT INTO rules (topic_id, position, definition, version, created_at, updated_at) VALUES (1, 0, '{}', 2, ?, ?)").run(T0, T0);
        db.exec("INSERT INTO rule_topics (name, mode, position) VALUES ('Texte', 'all', 1)");
        applyMigration(db, transferRules);
        expect(db.prepare("SELECT name, mode, active, position FROM rule_topics ORDER BY position").all()).toEqual([
            { name: "Umbuchungen", mode: "all", active: 1, position: 0 },
            { name: "Allgemein", mode: "first", active: 1, position: 1 },
            { name: "Texte", mode: "all", active: 1, position: 2 },
        ]);
        expect(db.prepare("SELECT supplied, position, topic_id FROM rules WHERE id = 1").get()).toEqual({ supplied: null, position: 0, topic_id: 1 });
        // What "Mitgelieferte Regeln wiederherstellen" would make
        expect(documents(db)).toEqual(SUPPLIED_RULES.map((k) => [k, SUPPLIED[k]]));
        db.close();
    });

    it("takes another name where the user has that topic already", () => {
        const db = before(transferRules);
        db.exec("INSERT INTO rule_topics (name, mode, position) VALUES ('umbuchungen', 'first', 1)");
        applyMigration(db, transferRules);
        expect(db.prepare("SELECT name FROM rule_topics ORDER BY position LIMIT 1").get()).toEqual({ name: "Umbuchungen 2" });
        db.close();
    });
});
