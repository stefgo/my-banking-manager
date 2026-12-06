// What db-check counts (plans/datenbank-neuordnung.md, step 0b): for each step of the reordering, how
// many rows the migration has to take over, and how many contradict each other and need a repair
// rule (E3). Only counts: no names, amounts, dates, texts or ids leave this file. Reads the schema
// as migration 0037 leaves it and writes nothing.

import { CreateRuleRequest } from "@mbm/shared";
import type { Db } from "../db/database.js";

/** The schema these checks read: the state before the reordering. */
export const CHECK_SCHEMA = "0037-funding-credit-from-gap";

/** Whether the database is at CHECK_SCHEMA, older, or already past it. */
export function schemaState(db: Db): "ok" | "older" | "newer" {
    const names = (db.prepare("SELECT name FROM migrations").all() as { name: string }[]).map((r) => r.name);
    if (!names.includes(CHECK_SCHEMA)) return "older";
    return names.some((n) => n > CHECK_SCHEMA) ? "newer" : "ok";
}

export interface CheckLine {
    label: string;
    count: number;
    /** A contradiction the migration repairs (E3) or that must be zero; else a plain count. */
    problem: boolean;
}

export interface CheckSection {
    title: string;
    lines: CheckLine[];
}

const count = (db: Db, sql: string): number => (db.prepare(`SELECT count(*) AS n FROM (${sql})`).get() as { n: number }).n;
const info = (label: string, n: number): CheckLine => ({ label, count: n, problem: false });
const problem = (label: string, n: number): CheckLine => ({ label, count: n, problem: true });

/** Every role a live booking has in an active decision of the matcher. */
const ACTIVE_ROLES = `
    SELECT d.id AS decision, d.payment_id AS tx FROM funding_decisions d WHERE d.state = 'active' AND d.payment_id IS NOT NULL
    UNION ALL SELECT d.id, d.repayment_id FROM funding_decisions d WHERE d.state = 'active' AND d.repayment_id IS NOT NULL
    UNION ALL SELECT d.id, j.value FROM funding_decisions d, json_each(d.refund_ids) j WHERE d.state = 'active' AND json_valid(d.refund_ids)
    UNION ALL SELECT d.id, t.id FROM transactions t JOIN funding_decisions d ON d.id = t.counter_match_id WHERE d.state = 'active'`;

function stock(db: Db): CheckSection {
    return {
        title: "Bestand",
        lines: [
            info("Bankkonten", count(db, "SELECT 1 FROM accounts WHERE connection_id IS NOT NULL")),
            info("Offline-Konten", count(db, "SELECT 1 FROM accounts WHERE connection_id IS NULL")),
            info("Buchungen", count(db, "SELECT 1 FROM transactions WHERE deleted_at IS NULL")),
            info("gelöschte Buchungen", count(db, "SELECT 1 FROM transactions WHERE deleted_at IS NOT NULL")),
            info("vorgemerkte Buchungen der Bank", count(db, "SELECT 1 FROM transactions WHERE source = 'bank' AND status = 'pending'")),
            info("verknüpfte Paare", count(db, "SELECT 1 FROM transactions a JOIN transactions b ON b.id = a.counter_transaction_id WHERE a.id < b.id AND b.counter_transaction_id = a.id")),
            info("Entscheidungen des Zuordners (aktiv)", count(db, "SELECT 1 FROM funding_decisions WHERE state = 'active'")),
            info("Entscheidungen des Zuordners (gesamt)", count(db, "SELECT 1 FROM funding_decisions")),
            info("Regeln", count(db, "SELECT 1 FROM rules")),
        ],
    };
}

function step1(db: Db): CheckSection {
    return {
        title: "Schritt 1: Abrufzustand der Konten",
        lines: [
            info("Konten mit Zeitpunkt eines Abrufs (werden übernommen)", count(db, "SELECT 1 FROM accounts WHERE transactions_fetched_at IS NOT NULL OR orders_fetched_at IS NOT NULL OR refetch_all = 1 OR refetch_from IS NOT NULL")),
            problem("Konten mit „alles erneut abrufen“ und zugleich einem Tag (es gilt „alles“)", count(db, "SELECT 1 FROM accounts WHERE refetch_all = 1 AND refetch_from IS NOT NULL")),
            problem("Konten mit Referenzkonto (die Spalte entfällt)", count(db, "SELECT 1 FROM accounts WHERE reference_account_id IS NOT NULL")),
        ],
    };
}

function step2(db: Db): CheckSection {
    return {
        title: "Schritt 2: Bankzugänge und Zustimmungen",
        lines: [
            info("FinTS-Zugänge", count(db, "SELECT 1 FROM bank_connections WHERE connector = 'fints'")),
            info("PSD2-Zugänge", count(db, "SELECT 1 FROM bank_connections WHERE connector = 'enablebanking'")),
            problem(
                "Zugänge ohne eindeutige Untertabelle",
                count(db, "SELECT 1 FROM bank_connections WHERE NOT ((connector = 'fints' AND blz <> '' AND fints_url <> '' AND aspsp = '' AND country = '') OR (connector = 'enablebanking' AND aspsp <> '' AND country <> '' AND blz = '' AND fints_url = ''))"),
            ),
            info("Zustimmungen, die entstehen (je Anmeldung und Ende)", count(db, "SELECT DISTINCT login_id, consent_until FROM bank_login_accounts WHERE consent_until IS NOT NULL")),
            info(
                "Anmeldungen mit einem Ende, das kein Konto trägt (Zustimmung ohne Konten)",
                count(db, "SELECT 1 FROM bank_logins l WHERE l.consent_until IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bank_login_accounts a WHERE a.login_id = l.id AND a.consent_until = l.consent_until)"),
            ),
            problem(
                "Konten mit Zustimmung an einem FinTS-Zugang",
                count(db, "SELECT 1 FROM bank_login_accounts a JOIN bank_logins l ON l.id = a.login_id JOIN bank_connections c ON c.id = l.connection_id WHERE c.connector = 'fints' AND a.consent_until IS NOT NULL"),
            ),
        ],
    };
}

function step3(db: Db): CheckSection {
    const refunds = "SELECT j.value AS id FROM funding_decisions d, json_each(d.refund_ids) j WHERE json_valid(d.refund_ids)";
    const rejects = "SELECT j.value AS part FROM funding_decisions d, json_each(d.rejects) j WHERE json_valid(d.rejects)";
    const rejectId = "CAST(substr(part, instr(part, ':') + 1) AS INTEGER)";
    return {
        title: "Schritt 3: Beteiligte einer Entscheidung",
        lines: [
            info("Beteiligte, die übernommen werden (Zahlung, Rückzahlung, Erstattung, Eintrag)", count(db, `SELECT 1 FROM funding_decisions WHERE payment_id IS NOT NULL UNION ALL SELECT 1 FROM funding_decisions WHERE repayment_id IS NOT NULL UNION ALL ${refunds} UNION ALL SELECT 1 FROM transactions WHERE counter_match_id IS NOT NULL`)),
            info("verworfene Teile, die übernommen werden", count(db, rejects)),
            problem("Buchungen in mehr als einer aktiven Entscheidung", count(db, `SELECT tx FROM (${ACTIVE_ROLES}) GROUP BY tx HAVING count(DISTINCT decision) > 1`)),
            problem("Buchungen mit zwei Rollen in derselben aktiven Entscheidung", count(db, `SELECT 1 FROM (${ACTIVE_ROLES}) GROUP BY decision, tx HAVING count(*) > 1`)),
            problem("Erstattungen in refund_ids ohne Buchung", count(db, `SELECT 1 FROM (${refunds}) r WHERE NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = r.id)`)),
            problem("verworfene Teile mit Buchung, die es nicht mehr gibt", count(db, `SELECT 1 FROM (${rejects}) WHERE (part GLOB 'refund:[0-9]*' OR part GLOB 'entry:[0-9]*') AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = ${rejectId})`)),
            problem("verworfene Teile in unbekannter Form", count(db, `SELECT 1 FROM (${rejects}) WHERE part NOT IN ('source', 'repayment') AND NOT part GLOB 'refund:[0-9]*' AND NOT part GLOB 'entry:[0-9]*'`)),
            problem("Entscheidungen mit ungültigem JSON in refund_ids oder rejects", count(db, "SELECT 1 FROM funding_decisions WHERE NOT json_valid(refund_ids) OR NOT json_valid(rejects)")),
            info("Kredite und Ausgleiche einer nicht aktiven Entscheidung", count(db, "SELECT 1 FROM transactions t JOIN funding_decisions d ON d.id = t.counter_match_id WHERE d.state <> 'active'")),
        ],
    };
}

function step4(db: Db): CheckSection {
    const pairs = "transactions a JOIN transactions b ON b.id = a.counter_transaction_id AND b.counter_transaction_id = a.id WHERE a.id < b.id";
    return {
        title: "Schritt 4: Verknüpfungen zwischen Buchungen",
        lines: [
            info("Rücklastschriften mit Verknüpfung", count(db, "SELECT 1 FROM transactions WHERE return_of_id IS NOT NULL")),
            info("Gegenbuchungen mit bezahlter Zahlung", count(db, "SELECT 1 FROM transactions WHERE paid_tx_id IS NOT NULL")),
            problem("Buchungen, deren Gegenbuchung nicht zurückzeigt", count(db, "SELECT 1 FROM transactions a JOIN transactions b ON b.id = a.counter_transaction_id WHERE b.counter_transaction_id IS NOT a.id")),
            problem("Buchungen, die auf sich selbst zeigen", count(db, "SELECT 1 FROM transactions WHERE counter_transaction_id = id OR return_of_id = id OR paid_tx_id = id")),
            problem("Buchungen, auf die mehr als eine andere als Gegenbuchung zeigt", count(db, "SELECT counter_transaction_id FROM transactions WHERE counter_transaction_id IS NOT NULL GROUP BY counter_transaction_id HAVING count(*) > 1")),
            problem("Paare, deren beide Seiten als angelegt gelten", count(db, `SELECT 1 FROM ${pairs} AND a.counter_created = 1 AND b.counter_created = 1`)),
            problem("Paare mit verschiedener Regel an den Seiten", count(db, `SELECT 1 FROM ${pairs} AND a.counter_rule_id IS NOT b.counter_rule_id`)),
            problem("Paare mit verschiedener Angabe „automatisch“", count(db, `SELECT 1 FROM ${pairs} AND a.counter_auto <> b.counter_auto`)),
            problem("„geändert“ an einer Buchung, die keine angelegte Gegenbuchung ist", count(db, "SELECT 1 FROM transactions WHERE counter_edited = 1 AND NOT (counter_created = 1 AND counter_transaction_id IS NOT NULL)")),
            problem("„Zahlung gelöst“ an einer Buchung ohne Gegenbuchung", count(db, "SELECT 1 FROM transactions WHERE paid_released = 1 AND counter_transaction_id IS NULL")),
            problem("Buchungen mit funding_of_id (seit 0028 unbenutzt)", count(db, "SELECT 1 FROM transactions WHERE funding_of_id IS NOT NULL")),
        ],
    };
}

function step5(db: Db): CheckSection {
    const linked = `t.counter_transaction_id IS NOT NULL OR t.return_of_id IS NOT NULL OR t.paid_tx_id IS NOT NULL OR t.counter_match_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM transactions o WHERE o.counter_transaction_id = t.id OR o.return_of_id = t.id OR o.paid_tx_id = t.id)
        OR t.id IN (SELECT tx FROM (${ACTIVE_ROLES}))`;
    const created = "counter_created = 1 AND counter_transaction_id IS NOT NULL";
    return {
        title: "Schritt 5: Daten der Quelle und gezählte Buchung",
        lines: [
            problem("vorgemerkte Buchungen mit Verknüpfung oder Entscheidung (gehen heute beim nächsten Abruf verloren)", count(db, `SELECT 1 FROM transactions t WHERE t.source = 'bank' AND t.status = 'pending' AND (${linked})`)),
            info("Doppel aus der Zeit vor 0012 (Fingerprint mit ~)", count(db, "SELECT 1 FROM transactions WHERE fingerprint LIKE '%~%'")),
            info("Buchungen mit geändertem Betrag oder Tag", count(db, "SELECT 1 FROM transactions WHERE original_amount IS NOT NULL OR original_booking_date IS NOT NULL")),
            info("von Hand: Gegenbuchungen (Quelle counter)", count(db, `SELECT 1 FROM transactions WHERE source = 'manual' AND ${created} AND counter_match_id IS NULL`)),
            info("von Hand: Kredit oder Ausgleich des Zuordners (Quelle matcher)", count(db, "SELECT 1 FROM transactions WHERE source = 'manual' AND counter_match_id IS NOT NULL")),
            info("von Hand: Saldo-Abgleich (Quelle adjustment)", count(db, `SELECT 1 FROM transactions WHERE source = 'manual' AND counterparty_name = 'Saldo-Abgleich' AND NOT (${created}) AND counter_match_id IS NULL`)),
            info("von Hand: übrige (Quelle manual)", count(db, `SELECT 1 FROM transactions WHERE source = 'manual' AND NOT (${created}) AND counter_match_id IS NULL AND counterparty_name <> 'Saldo-Abgleich'`)),
        ],
    };
}

function step6(db: Db): CheckSection {
    const counted = "SELECT COALESCE(SUM(t.amount), 0) FROM transactions t WHERE t.account_id = a.id AND t.deleted_at IS NULL AND NOT (t.source = 'bank' AND t.status = 'pending')";
    return {
        title: "Schritt 6: Saldo",
        lines: [
            info("Tage im Saldo-Verlauf der Bank", count(db, "SELECT 1 FROM balance_history")),
            problem("Bankkonten, deren gespeicherter Anfangssaldo vom berechneten abweicht", count(db, `SELECT 1 FROM accounts a JOIN balances b ON b.account_id = a.id WHERE a.connection_id IS NOT NULL AND a.opening_balance IS NOT (b.amount - (${counted}))`)),
            info("Bankkonten ohne Saldo der Bank", count(db, "SELECT 1 FROM accounts a WHERE a.connection_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM balances b WHERE b.account_id = a.id)")),
            info("Offline-Konten mit Saldo-Verlauf der Bank", count(db, "SELECT DISTINCT h.account_id FROM balance_history h JOIN accounts a ON a.id = h.account_id WHERE a.connection_id IS NULL")),
            info("letzte Salden ohne Tag im Verlauf (die Migration ergänzt ihn)", count(db, "SELECT 1 FROM balances b WHERE NOT EXISTS (SELECT 1 FROM balance_history h WHERE h.account_id = b.account_id AND h.day = COALESCE(b.booked_at, substr(b.fetched_at, 1, 10)))")),
        ],
    };
}

/** Issues of the form's checks that step 7 counts on their own lines. */
const KNOWN_ISSUES = [/^Die Regel braucht mindestens eine Aktion\./, /^Ausschnitte allein ändern nichts/, /^Bitte mindestens ein Konto oder eine Gruppe wählen/];

interface RuleRow {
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
}

function step7(db: Db): CheckSection {
    const rows = db.prepare("SELECT id, name, query, category_id, extracts, edits, all_accounts, link_query, create_account_id, create_match_query FROM rules").all() as RuleRow[];
    const accounts = db.prepare("SELECT account_id FROM rule_accounts WHERE rule_id = ? ORDER BY account_id");
    const groups = db.prepare("SELECT group_id FROM rule_groups WHERE rule_id = ? ORDER BY group_id");
    let invalid = 0;
    for (const r of rows) {
        try {
            const parsed = CreateRuleRequest.safeParse({
                name: r.name,
                query: r.query,
                categoryId: r.category_id,
                accountIds: r.all_accounts === 1 ? null : (accounts.all(r.id) as { account_id: number }[]).map((x) => x.account_id),
                groupIds: r.all_accounts === 1 ? [] : (groups.all(r.id) as { group_id: number }[]).map((x) => x.group_id),
                extracts: JSON.parse(r.extracts) as unknown,
                edits: JSON.parse(r.edits) as unknown,
                link: r.link_query === null ? null : { query: r.link_query },
                create: r.create_account_id === null ? null : { accountId: r.create_account_id, matchQuery: r.create_match_query },
            });
            if (!parsed.success && parsed.error.issues.some((i) => !KNOWN_ISSUES.some((k) => k.test(i.message)))) invalid++;
        } catch {
            invalid++;
        }
    }
    return {
        title: "Schritt 7: Regeln",
        lines: [
            problem("Regeln ohne Aktion", count(db, "SELECT 1 FROM rules WHERE category_id IS NULL AND edits = '[]' AND link_query IS NULL AND create_account_id IS NULL")),
            problem("Regeln mit leerem Geltungsbereich", count(db, "SELECT 1 FROM rules r WHERE r.all_accounts = 0 AND NOT EXISTS (SELECT 1 FROM rule_accounts x WHERE x.rule_id = r.id) AND NOT EXISTS (SELECT 1 FROM rule_groups g WHERE g.rule_id = r.id)")),
            problem("Regeln, die die Prüfung des Formulars aus anderen Gründen nicht bestehen", invalid),
        ],
    };
}

/** All checks, by step. */
export function checkDatabase(db: Db): CheckSection[] {
    return [stock(db), step1(db), step2(db), step3(db), step4(db), step5(db), step6(db), step7(db)];
}

/** The report as lines: problems marked with "!", a sum at the end. */
export function formatCheck(sections: readonly CheckSection[]): string[] {
    const out: string[] = [];
    for (const s of sections) {
        out.push("", s.title);
        for (const l of s.lines) out.push(`  ${l.problem && l.count > 0 ? "!" : " "} ${l.label}: ${l.count}`);
    }
    const found = sections.flatMap((s) => s.lines).filter((l) => l.problem && l.count > 0).length;
    out.push("", found === 0 ? "Keine Auffälligkeiten." : `Auffällig (mit ! markiert): ${found} Zeilen.`);
    return out;
}
