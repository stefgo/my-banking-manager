// What paypal-info reads: the data directory opened read only with a user's password, and from it
// the PayPal accounts, the FinTS current accounts and credit cards, their booked bookings and the
// first active rule for each. Writes nothing; the database refuses writes anyway (query_only).

import path from "node:path";
import { evaluateRules } from "@mbm/shared";
import { KeyStore } from "../crypto/keystore.js";
import { openDatabaseReadOnly, type Db } from "../db/database.js";
import { activeRules, ruleBookings, type BookingRow } from "../services/rules.js";
import type { AccountInfo, BalanceDay, Input, Row, RuleHit } from "./paypalAnalysis.js";

/** The rule action "Gegenbuchung anlegen" (and with it counter_created) must exist in the database. */
export const NEEDED_MIGRATION = "0033-refund-settlements";

/** Unlocks the data key with the password and opens the database read only; the key is wiped. */
export async function openReadOnly(dataDir: string, name: string, password: string): Promise<Db> {
    const { dataKey } = await new KeyStore(path.join(dataDir, "keystore.json")).unlockWithPassword({ name }, password);
    try {
        return openDatabaseReadOnly(path.join(dataDir, "mbm.db"), dataKey);
    } finally {
        dataKey.fill(0);
    }
}

export const isRecentEnough = (db: Db): boolean => db.prepare("SELECT 1 FROM migrations WHERE name = ?").get(NEEDED_MIGRATION) !== undefined;

function accounts(db: Db): AccountInfo[] {
    const rows = db
        .prepare(
            `SELECT a.id, a.kind, c.connector, lower(COALESCE(c.aspsp, '')) AS aspsp, a.transactions_fetched_at AS fetched_at
             FROM accounts a JOIN bank_connections c ON c.id = a.connection_id ORDER BY a.id`,
        )
        .all() as { id: number; kind: string; connector: string; aspsp: string; fetched_at: string | null }[];
    return rows.flatMap((r): AccountInfo[] => {
        if (r.connector === "enablebanking" && r.aspsp === "paypal") return [{ id: r.id, kind: "paypal", fetchedAt: r.fetched_at }];
        if (r.connector === "fints" && r.kind === "giro") return [{ id: r.id, kind: "giro" }];
        if (r.connector === "fints" && r.kind === "credit_card") return [{ id: r.id, kind: "card" }];
        return [];
    });
}

type DbRow = BookingRow & {
    id: number;
    value_date: string | null;
    is_return: number;
    transfer: string | null;
    declined: string | null;
    refund: number;
    bank_reference: string;
    funding_of_id: number | null;
    counter_transaction_id: number | null;
    counter_auto: number;
    counter_rule_id: number | null;
    counter_created: number;
    category_counts: number | null;
    source: string;
    created_by: number | null;
};

/** Booked, not deleted; day and amount as the bank sent them, also where the user changed them. */
function bookings(db: Db, ids: number[]): DbRow[] {
    if (!ids.length) return [];
    return db
        .prepare(
            `SELECT t.id, t.account_id, COALESCE(t.original_booking_date, t.booking_date) AS booking_date, COALESCE(t.original_booking_date, t.booking_date) AS bank_date,
                    COALESCE(t.original_amount, t.amount) AS amount, t.value_date, t.counterparty_name, t.ultimate_party, t.counterparty_iban, t.remittance,
                    t.booking_text, t.reference, t.mandate_id, t.creditor_id, NULL AS category_id, t.is_return, NULLIF(t.transfer, '') AS transfer, NULLIF(t.declined, '') AS declined,
                    t.refund, t.bank_reference, t.funding_of_id, t.counter_transaction_id, t.counter_auto, t.counter_rule_id, t.counter_created, t.source, t.created_by,
                    (SELECT CASE WHEN COUNT(*) = 0 THEN NULL ELSE MAX(c.excluded_from_stats = 0) END
                     FROM transaction_categories tc JOIN categories c ON c.id = tc.category_id WHERE tc.transaction_id = t.id) AS category_counts
             FROM transactions t
             WHERE t.status = 'booked' AND t.deleted_at IS NULL AND t.account_id IN (SELECT value FROM json_each(?))
             ORDER BY t.id`,
        )
        .all(JSON.stringify(ids)) as DbRow[];
}

const toRow = (r: DbRow): Row => ({
    id: r.id,
    accountId: r.account_id,
    date: r.booking_date,
    amount: r.amount,
    valueDate: r.value_date,
    counterparty: r.counterparty_name ?? "",
    ultimateParty: r.ultimate_party ?? "",
    iban: r.counterparty_iban ?? "",
    remittance: r.remittance ?? "",
    bookingText: r.booking_text ?? "",
    mandateId: r.mandate_id ?? "",
    creditorId: r.creditor_id ?? "",
    isReturn: r.is_return === 1,
    transfer: r.transfer,
    declined: r.declined === "rejected" || r.declined === "cancelled" ? r.declined : null,
    refund: r.refund === 1,
    bankReference: r.bank_reference ?? "",
    fundingOfId: r.funding_of_id,
    counterId: r.counter_transaction_id,
    counterAuto: r.counter_auto === 1,
    counterRuleId: r.counter_rule_id,
    counterCreated: r.counter_created === 1,
    categoryCounts: r.category_counts === null ? null : r.category_counts === 1,
    source: r.source,
    createdBy: r.created_by,
});

/** The first active rule for each booking, as the rules themselves decide it. */
function ruleHits(db: Db, rows: DbRow[]): Map<number, RuleHit> {
    const rules = activeRules(db);
    const rank = new Map(rules.map((c, i) => [c.rule.id, i + 1]));
    const book = ruleBookings(db);
    const hits = new Map<number, RuleHit>();
    for (const r of rows) {
        const result = evaluateRules(rules, book(r));
        if (!result) continue;
        const rule = result.rule;
        const actions = [rule.categoryId !== null && "Kategorie", rule.edits.length > 0 && "Texte", rule.link != null && "Verknüpfen", rule.create != null && "Anlegen"].filter((a): a is string => Boolean(a));
        hits.set(r.id, { ruleId: rule.id, rank: rank.get(rule.id) ?? 0, actions });
    }
    return hits;
}

/** The balances per day of the PayPal accounts (balance_history). */
function balances(db: Db, ids: number[]): BalanceDay[] {
    if (!ids.length) return [];
    const rows = db
        .prepare("SELECT account_id, day, amount FROM balance_history WHERE account_id IN (SELECT value FROM json_each(?)) ORDER BY account_id, day")
        .all(JSON.stringify(ids)) as { account_id: number; day: string; amount: number }[];
    return rows.map((b) => ({ accountId: b.account_id, day: b.day, amount: b.amount }));
}

/** Everything the analysis needs. */
export function collect(db: Db): Input {
    const list = accounts(db);
    const rows = bookings(
        db,
        list.map((a) => a.id),
    );
    const paypalIds = list.filter((a) => a.kind === "paypal").map((a) => a.id);
    return { accounts: list, rows: rows.map(toRow), ruleHits: ruleHits(db, rows), balances: balances(db, paypalIds) };
}
