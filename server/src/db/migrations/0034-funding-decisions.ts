import type { Migration } from "./index.js";

// The origin of payments (plans/herkunft-zuordner.md): the matcher decides where the money of a
// payment came from and books what follows; it replaces the settling of migration 0033.
// - funding_decisions: one row per decision about a case (a payment with its refunds and repayment,
//   or a refund without a payment), by the matcher (auto) or the user.
// - transactions.counter_match_id: at a credit or settling booking the matcher made, its decision.
// - funding_settings: the matcher's settings of an account; without a row the defaults hold.
// - Each settling booking 0033 or a fetch since made (same account, kind "Ausgleich", made by MBM,
//   at a booking with a mark) gets a decision "settled" of its own, made by the matcher on the start
//   knowledge. No booking is made or removed: the next run of the matcher assesses them again.
export const fundingDecisions: Migration = {
    name: "0034-funding-decisions",
    up: (db) => {
        db.exec(`
            CREATE TABLE funding_decisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                payment_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
                refund_ids TEXT NOT NULL DEFAULT '[]',
                repayment_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
                source TEXT CHECK (source IN ('credit', 'balance', 'debit', 'settled')),
                state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'rejected', 'replaced')),
                made_by TEXT NOT NULL CHECK (made_by IN ('auto', 'user')),
                open INTEGER NOT NULL DEFAULT 0 CHECK (open IN (0, 1)),
                rejects TEXT NOT NULL DEFAULT '[]',
                features TEXT NOT NULL DEFAULT '{}',
                confidence INTEGER NOT NULL CHECK (confidence BETWEEN 0 AND 1000),
                prior_only INTEGER NOT NULL DEFAULT 0 CHECK (prior_only IN (0, 1)),
                stale INTEGER NOT NULL DEFAULT 0 CHECK (stale IN (0, 1)),
                model_version INTEGER NOT NULL,
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                created_at TEXT NOT NULL,
                changed_at TEXT NOT NULL,
                learn INTEGER NOT NULL DEFAULT 1 CHECK (learn IN (0, 1))
            );
            CREATE INDEX funding_decisions_account ON funding_decisions (account_id, state);
            CREATE UNIQUE INDEX funding_decisions_payment ON funding_decisions (payment_id) WHERE state = 'active' AND payment_id IS NOT NULL;
            CREATE INDEX funding_decisions_payment_all ON funding_decisions (payment_id);
            CREATE UNIQUE INDEX funding_decisions_repayment ON funding_decisions (repayment_id) WHERE state = 'active' AND repayment_id IS NOT NULL;
            CREATE INDEX funding_decisions_repayment_all ON funding_decisions (repayment_id);

            ALTER TABLE transactions ADD COLUMN counter_match_id INTEGER REFERENCES funding_decisions(id) ON DELETE SET NULL;
            CREATE INDEX transactions_counter_match ON transactions (counter_match_id);

            CREATE TABLE funding_settings (
                account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
                enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
                repayment_days INTEGER NOT NULL DEFAULT 60,
                refund_days INTEGER NOT NULL DEFAULT 365,
                tolerance_cents INTEGER NOT NULL DEFAULT 0,
                wait_days INTEGER NOT NULL DEFAULT 10,
                quiet_days INTEGER NOT NULL DEFAULT 30,
                assign_level TEXT NOT NULL DEFAULT 'likely' CHECK (assign_level IN ('sure', 'likely')),
                level_sure INTEGER NOT NULL DEFAULT 950,
                level_likely INTEGER NOT NULL DEFAULT 700,
                level_possible INTEGER NOT NULL DEFAULT 300
            );
        `);

        // ---------- The settling bookings made so far ----------
        const settled = db
            .prepare(
                `SELECT e.id AS entry, x.id, x.account_id, x.amount FROM transactions e JOIN transactions x ON x.id = e.counter_transaction_id AND x.counter_transaction_id = e.id
                 WHERE e.counter_created = 1 AND e.source = 'manual' AND e.created_by IS NULL AND e.counter_rule_id IS NULL AND e.booking_text = 'Ausgleich'
                   AND x.account_id = e.account_id AND (x.declined <> '' OR x.refund = 1)
                 ORDER BY x.id`,
            )
            .all() as { entry: number; id: number; account_id: number; amount: number }[];
        const now = new Date().toISOString();
        const insert = db.prepare(
            `INSERT INTO funding_decisions (account_id, payment_id, refund_ids, source, made_by, confidence, prior_only, model_version, created_at, changed_at)
             VALUES (?, ?, ?, 'settled', 'auto', 1000, 1, 1, ?, ?)`,
        );
        const mark = db.prepare("UPDATE transactions SET counter_match_id = ? WHERE id = ?");
        for (const s of settled) {
            const id = insert.run(s.account_id, s.amount < 0 ? s.id : null, s.amount < 0 ? "[]" : `[${s.id}]`, now, now).lastInsertRowid;
            mark.run(id, s.entry);
        }
    },
};
