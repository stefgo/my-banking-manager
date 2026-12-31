// What paypal-info reads: the data directory opened read only with a user's password, and from it
// the PayPal accounts, the FinTS current accounts and credit cards, their booked bookings and the
// first active rule for each. Writes nothing; the database refuses writes anyway (query_only).

import { evaluateTopics, madeInMbm } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { readBookings, type Booking } from "../services/bookingview.js";
import { activeTopics, ruleBookings } from "../services/rules.js";
import { reportableShare } from "../services/transactions.js";
import type { AccountInfo, BalanceDay, Input, Row, RuleHit } from "./paypalAnalysis.js";

/** The oldest schema the queries below read: rules as documents. */
export const NEEDED_MIGRATION = "0044-balance-points";

export const isRecentEnough = (db: Db): boolean => db.prepare("SELECT 1 FROM migrations WHERE name = ?").get(NEEDED_MIGRATION) !== undefined;

function accounts(db: Db): AccountInfo[] {
    const rows = db
        .prepare(
            `SELECT a.id, a.kind, c.connector, lower(COALESCE(p.aspsp, '')) AS aspsp, s.transactions_fetched_at AS fetched_at
             FROM accounts a JOIN bank_connections c ON c.id = a.connection_id LEFT JOIN psd2_connections p ON p.connection_id = c.id
             LEFT JOIN account_sync_state s ON s.account_id = a.id ORDER BY a.id`,
        )
        .all() as { id: number; kind: string; connector: string; aspsp: string; fetched_at: string | null }[];
    return rows.flatMap((r): AccountInfo[] => {
        if (r.connector === "psd2" && r.aspsp === "paypal") return [{ id: r.id, kind: "paypal", fetchedAt: r.fetched_at }];
        if (r.connector === "fints" && r.kind === "giro") return [{ id: r.id, kind: "giro" }];
        if (r.connector === "fints" && r.kind === "credit_card") return [{ id: r.id, kind: "card" }];
        return [];
    });
}

/** A booking with whether its categories count in figures: null without one, true where one does. */
type Collected = Booking & { categoryCounts: number | null };

/** Booked, not deleted. */
function bookings(db: Db, ids: number[]): Collected[] {
    if (!ids.length) return [];
    return readBookings<{ categoryCounts: number | null }>(
        db,
        {
            columns: `(SELECT CASE WHEN COUNT(*) = 0 THEN NULL ELSE MAX(${reportableShare(db)}) END
                FROM transaction_categories tc WHERE tc.transaction_id = t.id) AS categoryCounts`,
            where: "t.status = 'booked' AND t.deleted_at IS NULL AND t.account_id IN (SELECT value FROM json_each(?))",
        },
        JSON.stringify(ids),
    );
}

/** Day and amount as the bank sent them, also where the user changed them. */
const toRow = (b: Collected): Row => ({
    id: b.id,
    accountId: b.accountId,
    date: b.recordDate,
    amount: b.recordAmount,
    valueDate: b.valueDate,
    counterparty: b.counterpartyName,
    ultimateParty: b.ultimateParty,
    iban: b.counterpartyIban ?? "",
    remittance: b.remittance,
    bookingText: b.bookingText,
    mandateId: b.mandateId,
    creditorId: b.creditorId,
    isReturn: b.isReturn,
    transfer: b.transfer,
    declined: b.declined,
    refund: b.refund,
    bankReference: b.bankReference,
    // The column is gone since 0041, derived bookings since 0028
    fundingOfId: null,
    counterId: b.counter?.transactionId ?? null,
    counterAuto: b.counter !== null && (b.counter.origin === "auto" || (b.counter.origin === "rule" && b.counter.made === null)),
    counterRuleId: b.counter?.ruleId ?? null,
    counterCreated: b.counter?.made === "self",
    categoryCounts: b.categoryCounts === null ? null : b.categoryCounts === 1,
    source: madeInMbm(b.source) ? "manual" : b.source,
    createdBy: b.createdBy,
});

/** The first of the user's own rules that acts on each booking, as the rules themselves decide it; on the values the bank sent. */
function ruleHits(db: Db, rows: Collected[]): Map<number, RuleHit> {
    const topics = activeTopics(db);
    const rank = new Map(topics.flatMap((t) => t.rules).filter((c) => c.rule.supplied === null).map((c, i) => [c.rule.id, i + 1]));
    const book = ruleBookings(db);
    const hits = new Map<number, RuleHit>();
    for (const b of rows) {
        const rule = evaluateTopics(topics, book({ ...b, bookingDate: b.recordDate, amount: b.recordAmount }))?.acting.find((r) => r.supplied === null);
        if (!rule) continue;
        const actions = [rule.categoryId !== null && "Kategorie", rule.edits.length > 0 && "Texte", rule.link != null && "Verknüpfen", rule.create != null && "Anlegen"].filter((a): a is string => Boolean(a));
        hits.set(b.id, { ruleId: rule.id, rank: rank.get(rule.id) ?? 0, actions });
    }
    return hits;
}

/** The balances per day of the PayPal accounts (balance_points). */
function balances(db: Db, ids: number[]): BalanceDay[] {
    if (!ids.length) return [];
    const rows = db
        .prepare("SELECT account_id, day, amount FROM balance_points WHERE account_id IN (SELECT value FROM json_each(?)) ORDER BY account_id, day")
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
