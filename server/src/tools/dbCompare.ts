// Before a beta: runs the migrations of the reordering
// on a copy of the database in memory and compares what they took over with what was there. Writes
// nothing: the database is opened read only, the copy lives in memory only and goes with the
// process, and the output holds counts and the internal numbers of accounts, never names, amounts,
// dates or texts.
//
// What is compared, before (schema of 0037) and after (the newest schema):
// - every table both have, row by row on the columns both have; bookings per account
// - per account: number of bookings and their sum
// - what moved: the state of fetching, the bank of each access, the approvals at the bank, the
//   members and rejections of each decision of the matcher, the links of each booking, each rule,
//   each booking with its record (all columns it had, the source as the API gives it), the balance
//   and opening balance of each account, and the bank's balance per day (0044)
// A reference to a booking that no longer exists counts as none: the app never showed it, and the
// migrations leave it out.

import { normalizeRuleDocument, RuleDocumentV1, ruleRefs, type RuleDocument } from "@mbm/shared";
import Database from "better-sqlite3-multiple-ciphers";
import type { Db } from "../db/database.js";
import { applyMigration, migrations } from "../db/migrations/index.js";
import { toAccounts, type RuleAccount } from "../db/migrations/0061-rule-accounts.js";
import { readRules } from "../services/rulestore.js";
import { CHECK_SCHEMA } from "./dbCheck.js";

/** The rows of one part of a section, by key; key and value are opaque and never printed. */
type Rows = Map<string, string>;

/** What a section holds before or after: rows per part ("" for the whole, else an account). */
type Parts = Map<string, Rows>;

/** A section of the comparison, read once before and once after the migrations. */
interface Facts {
    title: string;
    before: Parts;
    after: Parts;
    /** Keys only the state after has are no difference (new tables in sqlite_sequence, entries of the migrations in the log, copied groups, supplied rules). */
    ignoreNew?: boolean;
}

export interface CompareLine {
    /** "" for the whole section, else the part (an account). */
    part: string;
    /** Rows read before. */
    rows: number;
    /** Rows gone, new or changed. */
    differences: number;
}

export interface CompareSection {
    title: string;
    lines: CompareLine[];
}

const json = (v: unknown): string => JSON.stringify(v);

const account = (id: unknown): string => `Konto ${String(id)}`;

/** Rows of `sql` as parts: by `part(row)`, keyed by `key(row)`, the rest of the row as value. */
function read<T extends Record<string, unknown>>(db: Db, sql: string, key: (r: T) => unknown, part: (r: T) => string = () => ""): Parts {
    const parts: Parts = new Map();
    for (const r of db.prepare(sql).all() as T[]) {
        const p = part(r);
        let rows = parts.get(p);
        if (!rows) parts.set(p, (rows = new Map()));
        rows.set(json(key(r)), json(r));
    }
    return parts;
}

// ---- Tables as they are ------------------------------------------------------------------------

interface Table {
    columns: string[];
    /** Primary key; empty: the rowid. */
    key: string[];
    rows: Record<string, unknown>[];
}

const SKIP_TABLES = new Set(["migrations", "sqlite_stat1", "sqlite_stat4"]);
/**
 * Columns compared in a section of their own: a bank account's opening balance is read since 0044,
 * the kind of a bank access says 'psd2' instead of 'enablebanking' since 0046, a card names the groups
 * of its user's own tree since 0062, the records of the log name accounts by their ident since 0060.
 */
const SKIP_COLUMNS: Record<string, string[]> = { accounts: ["opening_balance"], bank_connections: ["connector"], dashboard_cards: ["config"], activity_refs: ["snapshot", "changes"] };

function readTables(db: Db): Map<string, Table> {
    const tables = new Map<string, Table>();
    const names = (db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    for (const name of names) {
        if (SKIP_TABLES.has(name)) continue;
        const info = db.prepare(`PRAGMA table_info("${name}")`).all() as { name: string; pk: number }[];
        const key = name === "sqlite_sequence" ? ["name"] : info.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
        const rows = db.prepare(key.length ? `SELECT * FROM "${name}"` : `SELECT rowid AS __rowid, * FROM "${name}"`).all() as Record<string, unknown>[];
        tables.set(name, { columns: info.map((c) => c.name), key, rows });
    }
    return tables;
}

/** Tables both states have, on the columns both have; bookings per account. */
function tableFacts(before: Map<string, Table>, after: Map<string, Table>): Facts[] {
    const facts: Facts[] = [];
    for (const [name, b] of before) {
        const a = after.get(name);
        if (!a) continue;
        const columns = b.columns.filter((c) => a.columns.includes(c) && !SKIP_COLUMNS[name]?.includes(c));
        const key = b.key.length && b.key.every((k) => a.columns.includes(k)) ? b.key : ["__rowid"];
        const parts = (t: Table): Parts => {
            const out: Parts = new Map();
            for (const r of t.rows) {
                // The counter of a table that went (0044: balance_history) moved with its rows; copied trees took ids (0062)
                if (name === "sqlite_sequence" && (["account_groups", "rules"].includes(String(r.name)) || !(before.has(String(r.name)) && after.has(String(r.name))))) continue;
                const p = name === "transactions" ? account(r.account_id) : "";
                let rows = out.get(p);
                if (!rows) out.set(p, (rows = new Map()));
                rows.set(json(key.map((k) => r[k])), json(columns.map((c) => r[c])));
            }
            return out;
        };
        facts.push({ title: `Tabelle ${name}`, before: parts(b), after: parts(a), ignoreNew: ["sqlite_sequence", "activity_log", "account_groups", "rules"].includes(name) });
    }
    return facts;
}

// ---- What moved ---------------------------------------------------------------------------------

/** What each section reads; `before` in the schema of 0037, `after` in the newest. */
type Reader = (db: Db) => Parts;

const balancesOf =
    (table: string): Reader =>
    (db) =>
        read(
            db,
            `SELECT account_id, count(*) AS n, COALESCE(SUM(amount), 0) AS sum, SUM(deleted_at IS NULL) AS kept, COALESCE(SUM(CASE WHEN deleted_at IS NULL AND status = 'booked' THEN amount END), 0) AS booked FROM ${table} GROUP BY account_id`,
            (r) => r.account_id,
            (r) => account(r.account_id),
        );

// Every column a booking had, as the app reads it: the source's day and amount where the user
// changed them, and whether the user did (0043); the currency went with 0048
const BOOKING_COLUMNS = `id, account_id, fingerprint, booking_date, value_date, amount, counterparty_name, counterparty_iban, remittance, end_to_end_id, status, raw,
    first_seen_at, import_id, created_by, booking_text, ultimate_party, reference, mandate_id, creditor_id, counterparty_bic, is_return, return_reason,
    counterparty_account, counterparty_bank_code, customer_reference, bank_reference, deleted_at, counter_dropped_at, counter_dropped_account_id, declined, transfer, refund`;
const bookingsBefore: Reader = (db) =>
    read(
        db,
        `SELECT ${BOOKING_COLUMNS}, source, COALESCE(original_amount, amount) AS bank_amount, COALESCE(original_booking_date, booking_date) AS bank_date,
                original_amount IS NOT NULL OR original_booking_date IS NOT NULL AS changed
         FROM transactions`,
        (r) => r.id,
        (r) => account(r.account_id),
    );
const bookingsAfter: Reader = (db) =>
    read(
        db,
        // Before 0043 a booking made in MBM had the source manual (0045: the view no longer folds it)
        `SELECT ${BOOKING_COLUMNS}, CASE WHEN source IN ('bank', 'import') THEN source ELSE 'manual' END AS source, record_amount AS bank_amount, record_date AS bank_date,
                source IN ('bank', 'import') AND (amount <> record_amount OR booking_date <> record_date) AS changed
         FROM transactions_full`,
        (r) => r.id,
        (r) => account(r.account_id),
    );

// The balance as the app shows it, and the opening balance (an offline account without one has 0)
const accountBalancesBefore: Reader = (db) =>
    read(
        db,
        `SELECT a.id, COALESCE(a.opening_balance, 0) + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.deleted_at IS NULL), 0) AS balance,
                COALESCE(a.opening_balance, 0) AS opening
         FROM accounts a`,
        (r) => r.id,
        (r) => account(r.id),
    );
const accountBalancesAfter: Reader = (db) =>
    read(db, "SELECT account_id AS id, balance, COALESCE(opening_balance, 0) AS opening FROM account_balances", (r) => r.id, (r) => account(r.id));

// The bank's balance per day, the newest with its time; the day of balances as 0044 finds it. Currency,
// pending, available and credit line went with 0048
const LATEST_DAY = "COALESCE(b.booked_at, (SELECT h.day FROM balance_history h WHERE h.account_id = b.account_id AND h.fetched_at = b.fetched_at), substr(b.fetched_at, 1, 10))";
const bankBalancesBefore: Reader = (db) =>
    read(
        db,
        `SELECT h.account_id, h.day, COALESCE((SELECT b.amount FROM balances b WHERE b.account_id = h.account_id AND ${LATEST_DAY} = h.day), h.amount) AS amount FROM balance_history h
         UNION ALL SELECT b.account_id, ${LATEST_DAY}, b.amount FROM balances b
             WHERE NOT EXISTS (SELECT 1 FROM balance_history h WHERE h.account_id = b.account_id AND h.day = ${LATEST_DAY})
         UNION ALL SELECT b.account_id, 'latest', json_array(b.amount, b.fetched_at) FROM balances b`,
        (r) => [r.account_id, r.day],
        (r) => account(r.account_id),
    );
const bankBalancesAfter: Reader = (db) =>
    read(
        db,
        `SELECT account_id, day, amount FROM balance_points
         UNION ALL SELECT p.account_id, 'latest', json_array(p.amount, p.fetched_at)
             FROM account_balances ab JOIN balance_points p ON p.id = (SELECT q.id FROM balance_points q WHERE q.account_id = ab.account_id ORDER BY q.fetched_at DESC, q.day DESC LIMIT 1)
             WHERE ab.has_bank_balance = 1`,
        (r) => [r.account_id, r.day],
        (r) => account(r.account_id),
    );

const syncBefore: Reader = (db) =>
    read(
        db,
        `SELECT id, transactions_fetched_at, orders_fetched_at, CASE WHEN refetch_all = 1 THEN 'all' ELSE refetch_from END AS refetch FROM accounts
         WHERE transactions_fetched_at IS NOT NULL OR orders_fetched_at IS NOT NULL OR refetch_all = 1 OR refetch_from IS NOT NULL`,
        (r) => r.id,
    );
const syncAfter: Reader = (db) => read(db, "SELECT account_id AS id, transactions_fetched_at, orders_fetched_at, refetch FROM account_sync_state", (r) => r.id);

const banksBefore: Reader = (db) =>
    read(
        db,
        `SELECT id, connector, CASE WHEN connector = 'fints' THEN json_array(blz, fints_url, bic) ELSE json_array(aspsp, country) END AS bank FROM bank_connections`,
        (r) => r.id,
    );
const banksAfter: Reader = (db) =>
    read(
        db,
        // 0046: a PSD2 access says 'psd2' instead of 'enablebanking'
        `SELECT c.id, CASE c.connector WHEN 'psd2' THEN 'enablebanking' ELSE c.connector END AS connector,
                CASE WHEN c.connector = 'fints' THEN json_array(f.blz, f.fints_url, f.bic) ELSE json_array(p.aspsp, p.country) END AS bank
         FROM bank_connections c LEFT JOIN fints_connections f ON f.connection_id = c.id LEFT JOIN psd2_connections p ON p.connection_id = c.id`,
        (r) => r.id,
    );

// A login without an end of its own had no valid approval, whatever its accounts said (0039)
const consentsBefore: Reader = (db) => {
    const parts = read(db, "SELECT id, consent_until FROM bank_logins", (r) => ["login", r.id]);
    const accounts = read(
        db,
        "SELECT a.login_id, a.account_id, CASE WHEN l.consent_until IS NULL THEN NULL ELSE a.consent_until END AS until FROM bank_login_accounts a JOIN bank_logins l ON l.id = a.login_id",
        (r) => ["account", r.login_id, r.account_id],
    );
    for (const [k, v] of accounts.get("") ?? []) (parts.get("") ?? parts.set("", new Map()).get("")!).set(k, v);
    return parts;
};
const consentsAfter: Reader = (db) => {
    const parts = read(db, "SELECT l.id, (SELECT MAX(c.valid_until) FROM bank_consents c WHERE c.login_id = l.id) AS consent_until FROM bank_logins l", (r) => ["login", r.id]);
    const accounts = read(
        db,
        "SELECT a.login_id, a.account_id, c.valid_until AS until FROM bank_login_accounts a LEFT JOIN bank_consents c ON c.id = a.consent_id",
        (r) => ["account", r.login_id, r.account_id],
    );
    for (const [k, v] of accounts.get("") ?? []) (parts.get("") ?? parts.set("", new Map()).get("")!).set(k, v);
    return parts;
};

/** A decision of the matcher as the app reads it. */
interface Decision {
    payment: number | null;
    repayment: number | null;
    refunds: number[];
    entries: number[];
    rejects: string[];
}

const decisionParts = (db: Db, decisions: Map<number, Decision>): Parts => {
    const accountOf = new Map((db.prepare("SELECT id, account_id FROM funding_decisions").all() as { id: number; account_id: number }[]).map((r) => [r.id, r.account_id]));
    const parts: Parts = new Map();
    for (const [id, d] of decisions) {
        const p = account(accountOf.get(id));
        let rows = parts.get(p);
        if (!rows) parts.set(p, (rows = new Map()));
        rows.set(json(id), json({ ...d, entries: [...d.entries].sort((a, b) => a - b) }));
    }
    return parts;
};

const decisionsBefore: Reader = (db) => {
    const exists = new Set((db.prepare("SELECT id FROM transactions").all() as { id: number }[]).map((r) => r.id));
    const known = (id: unknown): id is number => typeof id === "number" && exists.has(id);
    const parse = (text: string): unknown[] => {
        try {
            const v = JSON.parse(text) as unknown;
            return Array.isArray(v) ? v : [];
        } catch {
            return [];
        }
    };
    const rows = db.prepare("SELECT id, payment_id, repayment_id, refund_ids, rejects FROM funding_decisions").all() as {
        id: number;
        payment_id: number | null;
        repayment_id: number | null;
        refund_ids: string;
        rejects: string;
    }[];
    const decisions = new Map<number, Decision>();
    for (const r of rows) {
        const rejects = parse(r.rejects).flatMap((v): string[] => {
            if (v === "source") return ["source"];
            if (v === "repayment") return known(r.repayment_id) ? [`repayment:${r.repayment_id}`] : [];
            const m = typeof v === "string" ? /^(refund|entry):(\d+)$/.exec(v) : null;
            return m && known(Number(m[2])) ? [`${m[1]}:${m[2]}`] : [];
        });
        decisions.set(r.id, {
            payment: known(r.payment_id) ? r.payment_id : null,
            repayment: known(r.repayment_id) ? r.repayment_id : null,
            refunds: parse(r.refund_ids).filter(known),
            entries: [],
            rejects,
        });
    }
    for (const t of db.prepare("SELECT id, counter_match_id AS d FROM transactions WHERE counter_match_id IS NOT NULL").all() as { id: number; d: number }[]) {
        decisions.get(t.d)?.entries.push(t.id);
    }
    return decisionParts(db, decisions);
};

const decisionsAfter: Reader = (db) => {
    const decisions = new Map<number, Decision>();
    for (const { id } of db.prepare("SELECT id FROM funding_decisions").all() as { id: number }[]) {
        decisions.set(id, { payment: null, repayment: null, refunds: [], entries: [], rejects: [] });
    }
    for (const m of db.prepare("SELECT decision_id, transaction_id, role FROM funding_decision_members ORDER BY rowid").all() as { decision_id: number; transaction_id: number; role: string }[]) {
        const d = decisions.get(m.decision_id)!;
        if (m.role === "payment") d.payment = m.transaction_id;
        else if (m.role === "repayment") d.repayment = m.transaction_id;
        else if (m.role === "refund") d.refunds.push(m.transaction_id);
        else d.entries.push(m.transaction_id);
    }
    for (const r of db.prepare("SELECT decision_id, part, transaction_id FROM funding_rejections ORDER BY rowid").all() as { decision_id: number; part: string; transaction_id: number | null }[]) {
        decisions.get(r.decision_id)!.rejects.push(r.transaction_id === null ? r.part : `${r.part}:${r.transaction_id}`);
    }
    return decisionParts(db, decisions);
};

// The links of each booking as transactions had them: the partner it names, if that booking exists.
// A pair counts as 0041 took it over: its side that MBM made (else the smaller id) carries edited,
// released and the rule; "linked by MBM" holds for both sides.
const FROM_SIDE = "(t.counter_created > o.counter_created OR (t.counter_created = o.counter_created AND t.id < o.id))";
const linksBefore: Reader = (db) =>
    read(
        db,
        `SELECT t.id, t.account_id, o.id AS partner,
                CASE WHEN o.id IS NULL THEN 0 ELSE t.counter_created END AS created,
                CASE WHEN o.id IS NULL THEN 0 ELSE o.counter_created END AS partner_created,
                CASE WHEN o.id IS NULL OR max(t.counter_created, o.counter_created) = 0 THEN 0 WHEN ${FROM_SIDE} THEN t.counter_edited ELSE o.counter_edited END AS edited,
                CASE WHEN o.id IS NULL OR max(t.counter_created, o.counter_created) = 0 THEN 0 WHEN ${FROM_SIDE} THEN t.paid_released ELSE o.paid_released END AS released,
                CASE WHEN o.id IS NULL THEN NULL WHEN ${FROM_SIDE} THEN COALESCE(t.counter_rule_id, o.counter_rule_id) ELSE COALESCE(o.counter_rule_id, t.counter_rule_id) END AS rule,
                CASE WHEN o.id IS NULL THEN 0 ELSE max(t.counter_auto, o.counter_auto) END AS auto,
                (SELECT r.id FROM transactions r WHERE r.id = t.return_of_id AND r.id <> t.id) AS return_of,
                (SELECT p.id FROM transactions p WHERE p.id = t.paid_tx_id AND p.id <> t.id) AS paid
         FROM transactions t LEFT JOIN transactions o ON o.id = t.counter_transaction_id AND o.id <> t.id`,
        (r) => r.id,
        (r) => account(r.account_id),
    );

const linksAfter: Reader = (db) =>
    read(
        db,
        `SELECT t.id, t.account_id, x.counter_transaction_id AS partner, x.counter_created AS created, x.partner_created,
                x.edited, x.released, x.counter_rule_id AS rule, x.counter_auto AS auto, x.return_of, x.paid
         FROM transactions t JOIN (
             SELECT t.id, CASE WHEN cl.from_id = t.id THEN cl.to_id ELSE cl.from_id END AS counter_transaction_id,
                    COALESCE(cl.created = 1 AND cl.from_id = t.id, 0) AS counter_created, COALESCE(cl.created = 1 AND cl.to_id = t.id, 0) AS partner_created,
                    COALESCE(cl.origin = 'auto' OR (cl.origin = 'rule' AND cl.created = 0), 0) AS counter_auto, cl.rule_id AS counter_rule_id,
                    COALESCE(cl.edited, 0) AS edited, COALESCE(cl.paid_released, 0) AS released,
                    (SELECT l.to_id FROM transaction_links l WHERE l.kind = 'return' AND l.from_id = t.id) AS return_of,
                    (SELECT l.to_id FROM transaction_links l WHERE l.kind = 'paid' AND l.from_id = t.id) AS paid
             FROM transactions t LEFT JOIN transaction_links cl ON cl.kind = 'counter' AND (cl.from_id = t.id OR cl.to_id = t.id)
         ) x ON x.id = t.id`,
        (r) => r.id,
        (r) => account(r.account_id),
    );

/** In place of the ident of an account, which 0060 draws anew in every copy. */
const standIn = (id: number): string => String(id).padStart(10, "0");

const rulesBefore: Reader = (db) => {
    interface Old {
        id: number;
        name: string;
        query: string;
        category_id: number | null;
        extracts: string;
        edits: string;
        all_accounts: number;
        link_query: string | null;
        create_account_id: number | null;
        create_match_query: string | null;
        position: number;
        active: number;
    }
    const ids = (sql: string, id: number) => (db.prepare(sql).all(id) as { id: number }[]).map((r) => r.id);
    const rows: Rows = new Map();
    const accounts = db.prepare("SELECT id, name, iban, CASE WHEN iban IS NULL THEN external_id END AS bank_number, group_id FROM accounts ORDER BY id").all() as Omit<RuleAccount, "ident">[];
    const convert = toAccounts(db, accounts.map((a) => ({ ...a, ident: standIn(a.id) })));
    for (const r of db.prepare("SELECT * FROM rules").all() as Old[]) {
        const all = r.all_accounts === 1;
        // As 0061 writes it: accounts in place of groups, idents in place of names
        const rule = convert.rule(RuleDocumentV1.parse({
            name: r.name,
            query: r.query,
            categoryId: r.category_id,
            accountIds: all ? null : ids("SELECT account_id AS id FROM rule_accounts WHERE rule_id = ?", r.id),
            groupIds: all ? [] : ids("SELECT group_id AS id FROM rule_groups WHERE rule_id = ?", r.id),
            extracts: JSON.parse(r.extracts) as unknown,
            edits: JSON.parse(r.edits) as unknown,
            link: r.link_query === null ? null : { query: r.link_query },
            create: r.create_account_id === null ? null : { accountId: r.create_account_id, matchQuery: r.create_match_query || null },
        }));
        const doc = normalizeRuleDocument(rule.doc);
        rows.set(json(r.id), json({ position: r.position, active: r.active === 1 && !rule.off, doc, refs: ruleRefs(doc) }));
    }
    return new Map([["", rows]]);
};

const rulesAfter: Reader = (db) => {
    const accounts = db.prepare("SELECT id, ident FROM accounts").all() as { id: number; ident: string }[];
    const known = (doc: RuleDocument) => JSON.parse(accounts.reduce((text, a) => text.replaceAll(`konto:${a.ident}`, `konto:${standIn(a.id)}`), JSON.stringify(doc))) as unknown;
    const refs = db.prepare("SELECT role, category_id AS categoryId, account_id AS accountId FROM rule_refs WHERE rule_id = ? ORDER BY rowid");
    const rows: Rows = new Map();
    // The supplied rules come with 0064
    for (const r of readRules(db).filter((x) => x.supplied === null)) rows.set(json(r.id), json({ position: r.position, active: r.active, doc: known(r.doc), refs: refs.all(r.id) }));
    return new Map([["", rows]]);
};

/** The names of a group and those above it, as the user reads the tree; the ids change where a tree is copied (0062). */
function groupPaths(db: Db): (id: unknown) => string | null {
    const groups = new Map((db.prepare("SELECT id, parent_id, name, position FROM account_groups").all() as { id: number; parent_id: number | null; name: string; position: number }[]).map((g) => [g.id, g]));
    return (id) => {
        const path: unknown[] = [];
        for (let g = groups.get(id as number); g && path.length < 100; g = g.parent_id === null ? undefined : groups.get(g.parent_id)) path.push([g.name, g.position]);
        return path.length ? json(path) : null;
    };
}

/** Where each user finds each account: until 0062 all in the same tree, now each in their own. */
const treesOf =
    (sql: string): Reader =>
    (db) => {
        const pathOf = groupPaths(db);
        const rows: Rows = new Map();
        for (const r of db.prepare(sql).all() as { user_id: number; account_id: number; group_id: number | null; position: number; hidden: number }[]) {
            rows.set(json([r.user_id, r.account_id]), json([pathOf(r.group_id), r.position, r.hidden]));
        }
        return new Map([["", rows]]);
    };

/** The cards of the overview with the groups they name by their place in the tree; `groupsOf`: the ids of the groups that are the user's. */
const cardsOf = (groupsOf: string): Reader => (db) => {
    const path = groupPaths(db);
    const own = db.prepare(groupsOf);
    const rows: Rows = new Map();
    for (const r of db.prepare("SELECT id, user_id, config FROM dashboard_cards").all() as { id: number; user_id: number; config: string }[]) {
        const ids = new Set((own.all({ user: r.user_id }) as { id: number }[]).map((g) => g.id));
        const pathOf = (id: unknown) => (ids.has(id as number) ? path(id) : null);
        const c = JSON.parse(r.config) as { scope?: string; groupIds?: number[] | null; rootGroupId?: number | null };
        rows.set(
            json(r.id),
            json({
                ...c,
                scope: c.scope?.split(",").map((p) => (p.startsWith("group:") ? pathOf(Number(p.slice(6))) : p)),
                groupIds: c.groupIds?.map(pathOf),
                rootGroupId: pathOf(c.rootGroupId),
            }),
        );
    }
    return new Map([["", rows]]);
};

const MOVED: { title: string; before: Reader; after: Reader }[] = [
    { title: "Buchungen und Summe je Konto", before: balancesOf("transactions"), after: balancesOf("transactions_full") },
    { title: "Buchungen mit ihrem Datensatz", before: bookingsBefore, after: bookingsAfter },
    { title: "Abrufzustand der Konten", before: syncBefore, after: syncAfter },
    { title: "Bank der Bankzugänge", before: banksBefore, after: banksAfter },
    { title: "Zustimmungen bei der Bank", before: consentsBefore, after: consentsAfter },
    { title: "Entscheidungen des Zuordners", before: decisionsBefore, after: decisionsAfter },
    { title: "Verknüpfungen der Buchungen", before: linksBefore, after: linksAfter },
    { title: "Regeln", before: rulesBefore, after: rulesAfter },
    {
        title: "Kontobaum je Benutzer",
        before: treesOf("SELECT u.id AS user_id, a.id AS account_id, a.group_id, a.position, a.hidden FROM users u CROSS JOIN accounts a"),
        after: treesOf("SELECT user_id, account_id, group_id, position, hidden FROM account_views"),
    },
    { title: "Karten der Übersicht", before: cardsOf("SELECT id FROM account_groups WHERE @user = @user"), after: cardsOf("SELECT id FROM account_groups WHERE user_id = @user") },
    { title: "Saldo und Anfangssaldo je Konto", before: accountBalancesBefore, after: accountBalancesAfter },
    { title: "Saldo der Bank je Tag", before: bankBalancesBefore, after: bankBalancesAfter },
];

// ---- Comparing ----------------------------------------------------------------------------------

function compareFacts(f: Facts): CompareSection {
    const lines: CompareLine[] = [];
    const partNames = [...new Set([...f.before.keys(), ...f.after.keys()])].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
    for (const part of partNames) {
        const b = f.before.get(part) ?? new Map<string, string>();
        const a = f.after.get(part) ?? new Map<string, string>();
        let differences = 0;
        for (const [k, v] of b) if (a.get(k) !== v) differences++;
        if (!f.ignoreNew) for (const k of a.keys()) if (!b.has(k)) differences++;
        lines.push({ part, rows: b.size, differences });
    }
    return { title: f.title, lines };
}

/** The migrations after 0037, which the comparison runs. */
export function pendingMigrations() {
    return migrations.slice(migrations.findIndex((m) => m.name === CHECK_SCHEMA) + 1);
}

/**
 * Copies `db` into memory, unencrypted there only. The copy has a journal of its own, so writing to
 * it never touches the file. The bytes read are wiped once the copy has them.
 */
export function memoryCopy(db: Db): Db {
    const bytes = db.serialize();
    try {
        // Bytes 18 and 19 of the header say WAL (2); SQLite opens such a copy in memory only as a
        // database with a rollback journal (1)
        bytes[18] = 1;
        bytes[19] = 1;
        const copy = new Database(bytes);
        copy.pragma("foreign_keys = ON");
        return copy;
    } finally {
        bytes.fill(0);
    }
}

/**
 * Runs the migrations after 0037 on a copy of `db` in memory and compares before and after. `db`
 * must have the schema of 0037; it stays as it is.
 */
export function compareDatabase(db: Db): CompareSection[] {
    const copy = memoryCopy(db);
    try {
        const tablesBefore = readTables(copy);
        const before = MOVED.map((m) => m.before(copy));
        for (const m of pendingMigrations()) applyMigration(copy, m);
        const tablesAfter = readTables(copy);
        const moved = MOVED.map((m, i): Facts => ({ title: m.title, before: before[i]!, after: m.after(copy) }));
        return [...moved, ...tableFacts(tablesBefore, tablesAfter)].map(compareFacts);
    } finally {
        copy.close();
    }
}

/** The lines to print: "gleich", or how many rows differ, per part where one does. */
export function formatCompare(sections: readonly CompareSection[]): string[] {
    const out: string[] = [];
    let total = 0;
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    for (const s of sections) {
        const rows = s.lines.reduce((n, l) => n + l.rows, 0);
        const off = s.lines.filter((l) => l.differences > 0);
        total += off.reduce((n, l) => n + l.differences, 0);
        if (!off.length) {
            out.push(`  ${s.title}: gleich (${plural(rows, "Zeile", "Zeilen")})`);
            continue;
        }
        out.push(`! ${s.title}: ${plural(off.reduce((n, l) => n + l.differences, 0), "Abweichung", "Abweichungen")}`);
        for (const l of off) out.push(`    ${l.part || "gesamt"}: ${plural(l.differences, "Abweichung", "Abweichungen")} bei ${plural(l.rows, "Zeile", "Zeilen")}`);
    }
    out.push("", total === 0 ? "Alles gleich." : `${plural(total, "Abweichung", "Abweichungen")} insgesamt.`);
    return out;
}
