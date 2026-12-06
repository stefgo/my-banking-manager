import type { Migration } from "./index.js";
import { keepSequence, rebuildWithout, sequence } from "./rebuild.js";

// Step 3 of plans/datenbank-neuordnung.md: who takes part in a decision of the matcher becomes rows.
// - funding_decision_members: payment, refunds, repayment and the matcher's own booking (role
//   'entry') of a decision. `active` copies the decision's state: a partial index cannot look into
//   another table, and with it a booking is in one active decision at most. Only
//   server/src/services/fundingstore.ts writes members, rejections and the state.
// - funding_rejections: what the user threw out of a decision. 'source' names no booking;
//   'repayment' the repayment, 'refund' the refund, 'entry' the booking the matcher's own booking
//   was for (that one is gone by then).
// - funding_decisions loses payment_id, refund_ids, repayment_id and rejects; transactions loses
//   counter_match_id. The order of the refunds and of the rejections is the order of their rows.
// Taken over: every id that names a booking; ids without one go. A booking in two active decisions
// stays in the newest one. The bookings and the balance of each account stay as they are.
export const fundingMembers: Migration = {
    name: "0040-funding-members",
    foreignKeysOff: true,
    up: (db) => {
        const balances = () => JSON.stringify(db.prepare("SELECT account_id, count(*) AS n, SUM(amount) AS sum FROM transactions GROUP BY account_id ORDER BY account_id").all());
        const decisions = () => (db.prepare("SELECT count(*) AS n FROM funding_decisions").get() as { n: number }).n;
        const before = { balances: balances(), decisions: decisions() };
        const seq = sequence(db, "funding_decisions");

        db.exec(`
            CREATE TABLE funding_decision_members (
                decision_id INTEGER NOT NULL REFERENCES funding_decisions(id) ON DELETE CASCADE,
                transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
                role TEXT NOT NULL CHECK (role IN ('payment', 'refund', 'repayment', 'entry')),
                active INTEGER NOT NULL CHECK (active IN (0, 1)),   -- copy of the decision's state = 'active'
                PRIMARY KEY (decision_id, transaction_id)
            );
            CREATE UNIQUE INDEX fdm_active ON funding_decision_members (transaction_id) WHERE active = 1;
            CREATE UNIQUE INDEX fdm_payment ON funding_decision_members (decision_id) WHERE role = 'payment';
            CREATE UNIQUE INDEX fdm_repayment ON funding_decision_members (decision_id) WHERE role = 'repayment';
            CREATE INDEX fdm_transaction ON funding_decision_members (transaction_id, role);

            -- Newest decision first: a booking already active in a newer one is left out of an older one
            WITH m (decision_id, transaction_id, role, ord) AS (
                SELECT id, payment_id, 'payment', -2 FROM funding_decisions WHERE payment_id IS NOT NULL
                UNION ALL SELECT id, repayment_id, 'repayment', -1 FROM funding_decisions WHERE repayment_id IS NOT NULL
                UNION ALL SELECT d.id, j.value, 'refund', j.key FROM funding_decisions d, json_each(CASE WHEN json_valid(d.refund_ids) THEN d.refund_ids ELSE '[]' END) j
                    WHERE j.type = 'integer'
                UNION ALL SELECT counter_match_id, id, 'entry', 1000000 FROM transactions WHERE counter_match_id IS NOT NULL
            )
            INSERT OR IGNORE INTO funding_decision_members (decision_id, transaction_id, role, active)
                SELECT m.decision_id, m.transaction_id, m.role, d.state = 'active'
                FROM m JOIN funding_decisions d ON d.id = m.decision_id
                WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.id = m.transaction_id)
                ORDER BY m.decision_id DESC, m.ord;

            CREATE TABLE funding_rejections (
                decision_id INTEGER NOT NULL REFERENCES funding_decisions(id) ON DELETE CASCADE,
                part TEXT NOT NULL CHECK (part IN ('source', 'repayment', 'refund', 'entry')),
                transaction_id INTEGER REFERENCES transactions(id) ON DELETE CASCADE,
                CHECK ((part = 'source') = (transaction_id IS NULL))
            );
            CREATE INDEX funding_rejections_decision ON funding_rejections (decision_id);
            CREATE INDEX funding_rejections_transaction ON funding_rejections (transaction_id);

            WITH parts (decision_id, repayment_id, ord, v) AS (
                SELECT d.id, d.repayment_id, j.key, j.value FROM funding_decisions d, json_each(CASE WHEN json_valid(d.rejects) THEN d.rejects ELSE '[]' END) j
                WHERE j.type = 'text'
            ),
            r (decision_id, ord, part, transaction_id) AS (
                SELECT decision_id, ord, 'source', NULL FROM parts WHERE v = 'source'
                UNION ALL SELECT decision_id, ord, 'repayment', repayment_id FROM parts WHERE v = 'repayment' AND repayment_id IS NOT NULL
                UNION ALL SELECT decision_id, ord, substr(v, 1, instr(v, ':') - 1), CAST(substr(v, instr(v, ':') + 1) AS INTEGER) FROM parts
                    WHERE (v GLOB 'refund:[0-9]*' OR v GLOB 'entry:[0-9]*') AND substr(v, instr(v, ':') + 1) NOT GLOB '*[^0-9]*'
            )
            INSERT INTO funding_rejections (decision_id, part, transaction_id)
                SELECT decision_id, part, transaction_id FROM r
                WHERE transaction_id IS NULL OR EXISTS (SELECT 1 FROM transactions t WHERE t.id = r.transaction_id)
                ORDER BY decision_id, ord;

            CREATE TABLE funding_decisions_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                source TEXT CHECK (source IN ('credit', 'balance', 'debit', 'settled')),
                state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'rejected', 'replaced')),
                made_by TEXT NOT NULL CHECK (made_by IN ('auto', 'user')),
                open INTEGER NOT NULL DEFAULT 0 CHECK (open IN (0, 1)),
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
            INSERT INTO funding_decisions_new (id, account_id, source, state, made_by, open, features, confidence, prior_only, stale, model_version, user_id, created_at, changed_at, learn)
                SELECT id, account_id, source, state, made_by, open, features, confidence, prior_only, stale, model_version, user_id, created_at, changed_at, learn
                FROM funding_decisions;
            DROP TABLE funding_decisions;
            ALTER TABLE funding_decisions_new RENAME TO funding_decisions;
            CREATE INDEX funding_decisions_account ON funding_decisions (account_id, state);
        `);
        keepSequence(db, "funding_decisions", seq);
        rebuildWithout(db, "transactions", ", counter_match_id INTEGER REFERENCES funding_decisions(id) ON DELETE SET NULL", ["transactions_counter_match"]);

        if (balances() !== before.balances || decisions() !== before.decisions) {
            throw new Error("Migration 0040-funding-members would lose bookings or decisions.");
        }
    },
};
