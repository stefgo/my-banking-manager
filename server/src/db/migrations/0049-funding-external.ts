import type { Migration } from "./index.js";
import { keepSequence, sequence } from "./rebuild.js";

// The origin "external" (plans/herkunft-andere-quelle.md): the money of a payment came from a source
// MBM does not fetch. It replaces "Mit unbekannter Buchung ausgleichen".
// 1. funding_decisions.source allows 'external' (a CHECK changes only by rebuilding the table).
// 2. A settlement by hand at a payment in an open account with a bank balance becomes the user's
//    decision "external": the payment, its refunds from its active decision (which is replaced) and
//    the settlement as its booking. The settlement keeps id, category, read state and edits; its
//    link and record become the matcher's, its counterparty the payment's. Others stay as they are.
// 3. Bookings of the matcher never count in figures and have no category: a category left out of
//    figures goes, any other one stays (it no longer counts either).
export const fundingExternal: Migration = {
    name: "0049-funding-external",
    // Dropping the old table must not cascade to its members and rejections
    foreignKeysOff: true,
    up: (db) => {
        // ---------- 1. The CHECK ----------
        const OLD = "source IN ('credit', 'balance', 'debit', 'settled')";
        const NEW = "source IN ('credit', 'balance', 'debit', 'external', 'settled')";
        const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'funding_decisions'").get() as { sql: string };
        if (!sql.includes(OLD)) throw new Error("Migration 0049-funding-external: funding_decisions.source has an unknown CHECK.");
        const indexes = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'funding_decisions' AND sql IS NOT NULL").all() as { sql: string }[]).map((r) => r.sql);
        const seq = sequence(db, "funding_decisions");
        const count = () => (db.prepare("SELECT COUNT(*) AS n FROM funding_decisions").get() as { n: number }).n;
        const rows = count();
        db.exec(sql.replace(/^CREATE TABLE\s+("?)funding_decisions\1/, "CREATE TABLE funding_decisions_new").replace(OLD, NEW));
        db.exec(`
            INSERT INTO funding_decisions_new SELECT * FROM funding_decisions;
            DROP TABLE funding_decisions;
            ALTER TABLE funding_decisions_new RENAME TO funding_decisions;
        `);
        for (const index of indexes) db.exec(index);
        keepSequence(db, "funding_decisions", seq);
        if (count() !== rows) throw new Error("Migration 0049-funding-external would lose decisions.");

        // ---------- 2. Settlements by hand ----------
        const settlements = db
            .prepare(
                `SELECT l.id AS link, l.from_id AS entry, l.to_id AS payment, p.account_id AS account, e.record_id AS record, e.created_by AS user,
                        p.counterparty_name AS counterparty, l.created_at AS at
                 FROM transaction_links l
                 JOIN transactions_full e ON e.id = l.from_id
                 JOIN transactions_full p ON p.id = l.to_id
                 JOIN accounts a ON a.id = p.account_id
                 JOIN account_balances b ON b.account_id = p.account_id
                 WHERE l.kind = 'counter' AND l.origin = 'user' AND l.created = 1 AND e.account_id = p.account_id
                   AND p.amount < 0 AND p.transfer = '' AND p.refund = 0 AND p.deleted_at IS NULL AND p.status = 'booked' AND p.source IN ('bank', 'import')
                   AND a.closed_on IS NULL AND b.has_bank_balance = 1
                 ORDER BY l.id`,
            )
            .all() as { link: number; entry: number; payment: number; account: number; record: number; user: number | null; counterparty: string; at: string }[];
        const activeOf = db.prepare("SELECT decision_id AS id FROM funding_decision_members WHERE transaction_id = ? AND active = 1");
        const refundsOf = db.prepare("SELECT transaction_id AS id FROM funding_decision_members WHERE decision_id = ? AND role = 'refund' ORDER BY transaction_id");
        const replace = db.prepare("UPDATE funding_decisions SET state = 'replaced', changed_at = ? WHERE id = ?");
        const deactivate = db.prepare("UPDATE funding_decision_members SET active = 0 WHERE decision_id = ? AND role <> 'entry'");
        const moveEntries = db.prepare("UPDATE funding_decision_members SET decision_id = ? WHERE decision_id = ? AND role = 'entry'");
        const insertDecision = db.prepare(
            `INSERT INTO funding_decisions (account_id, source, state, made_by, open, features, confidence, prior_only, stale, model_version, user_id, created_at, changed_at, learn)
             VALUES (?, 'external', 'active', 'user', 0, '{}', 1000, 0, 0, 3, ?, ?, ?, 1)`,
        );
        const member = db.prepare("INSERT INTO funding_decision_members (decision_id, transaction_id, role, active) VALUES (?, ?, ?, 1)");
        const toMatcher = db.prepare("UPDATE transaction_links SET origin = 'matcher' WHERE id = ?");
        const record = db.prepare("UPDATE transaction_records SET source = 'matcher', counterparty_name = ? WHERE id = ?");
        for (const s of settlements) {
            const old = activeOf.get(s.payment) as { id: number } | undefined;
            const refunds = old ? (refundsOf.all(old.id) as { id: number }[]).map((r) => r.id) : [];
            const id = Number(insertDecision.run(s.account, s.user, s.at, s.at).lastInsertRowid);
            if (old) {
                replace.run(s.at, old.id);
                deactivate.run(old.id);
                // The settlements of its refunds belong to the new decision now
                moveEntries.run(id, old.id);
            }
            member.run(id, s.payment, "payment");
            for (const r of refunds) member.run(id, r, "refund");
            member.run(id, s.entry, "entry");
            toMatcher.run(s.link);
            record.run(s.counterparty, s.record);
        }

        // ---------- 3. Categories of the matcher's bookings ----------
        db.exec(`
            DELETE FROM transaction_categories
            WHERE transaction_id IN (SELECT transaction_id FROM funding_decision_members WHERE role = 'entry')
              AND category_id IN (SELECT id FROM categories WHERE excluded_from_stats = 1);
        `);
    },
};
