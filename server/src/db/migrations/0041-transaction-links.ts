import type { Migration } from "./index.js";
import { rebuildWithout } from "./rebuild.js";

// Step 4 of plans/datenbank-neuordnung.md: links between bookings get a table of their own.
// - transaction_links: one row per link. 'counter': a pair (from_id the side MBM made, else the
//   smaller id), with how it came about (origin), the rule that linked or made it and, for the
//   side MBM made, whether the user changed it (edited) or took its payment away (paid_released).
//   'return': a return (from_id) and the booking it gave back (to_id). 'paid': a counter booking a
//   rule made (from_id) and the payment it paid (to_id).
// - A booking is in one pair at most. An index cannot say so (it may stand in from_id or to_id):
//   only server/src/services/linkstore.ts writes links, and it checks first.
// - counter_sides: a view with one row per side of a pair, for reading by hand.
// - transactions loses counter_transaction_id, counter_created, counter_auto, counter_rule_id,
//   counter_edited, paid_tx_id, paid_released, return_of_id and funding_of_id (unused since 0028).
// Taken over: every pair both sides name. A pair only one side names is taken over too, unless one
// of the two is in another pair already. Of two rules at the sides, the one of the side MBM made
// counts. The bookings and the balance of each account stay as they are.
export const transactionLinks: Migration = {
    name: "0041-transaction-links",
    foreignKeysOff: true,
    up: (db) => {
        const balances = () => JSON.stringify(db.prepare("SELECT account_id, count(*) AS n, SUM(amount) AS sum FROM transactions GROUP BY account_id ORDER BY account_id").all());
        const before = balances();

        db.exec(`
            CREATE TABLE transaction_links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL CHECK (kind IN ('counter', 'return', 'paid')),
                from_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
                to_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
                created INTEGER NOT NULL DEFAULT 0 CHECK (created IN (0, 1)),             -- counter: MBM made from_id
                origin TEXT CHECK (origin IN ('user', 'auto', 'rule', 'matcher')),        -- counter: how the pair came about
                rule_id INTEGER REFERENCES rules(id) ON DELETE SET NULL,                  -- counter: the rule that linked or made it
                edited INTEGER NOT NULL DEFAULT 0 CHECK (edited IN (0, 1)),               -- counter: the user changed from_id, which MBM made
                paid_released INTEGER NOT NULL DEFAULT 0 CHECK (paid_released IN (0, 1)), -- counter: the user took the payment of from_id away
                created_at TEXT NOT NULL,
                CHECK (from_id <> to_id),
                CHECK ((kind = 'counter') = (origin IS NOT NULL))
            );
            CREATE UNIQUE INDEX tl_return_from ON transaction_links (from_id) WHERE kind = 'return';
            CREATE UNIQUE INDEX tl_return_to ON transaction_links (to_id) WHERE kind = 'return';
            CREATE UNIQUE INDEX tl_paid_from ON transaction_links (from_id) WHERE kind = 'paid';
            CREATE INDEX tl_from ON transaction_links (from_id, kind);
            CREATE INDEX tl_to ON transaction_links (to_id, kind);
            CREATE INDEX tl_rule ON transaction_links (rule_id);

            CREATE VIEW counter_sides AS
                SELECT id AS link_id, from_id AS tx_id, to_id AS partner_id, created AS self_created, 0 AS partner_created, origin, rule_id, edited, paid_released
                FROM transaction_links WHERE kind = 'counter'
                UNION ALL
                SELECT id, to_id, from_id, 0, created, origin, rule_id, edited, paid_released
                FROM transaction_links WHERE kind = 'counter';
        `);

        // Pairs: both sides naming each other first, then those only one side names
        interface Side {
            id: number;
            partner: number;
            created: number;
            auto: number;
            rule: number | null;
            edited: number;
            released: number;
            seen: string;
            entry: number;
            mutual: number;
        }
        const sides = db
            .prepare(
                `SELECT t.id, t.counter_transaction_id AS partner, t.counter_created AS created, t.counter_auto AS auto, t.counter_rule_id AS rule,
                        t.counter_edited AS edited, t.paid_released AS released, max(t.first_seen_at, o.first_seen_at) AS seen,
                        EXISTS (SELECT 1 FROM funding_decision_members m WHERE m.transaction_id IN (t.id, o.id) AND m.role = 'entry') AS entry,
                        o.counter_transaction_id IS t.id AS mutual
                 FROM transactions t JOIN transactions o ON o.id = t.counter_transaction_id
                 WHERE t.id <> o.id
                 ORDER BY mutual DESC, t.id`,
            )
            .all() as Side[];
        const byId = new Map(sides.map((s) => [s.id, s]));
        const paired = new Set<number>();
        const insert = db.prepare(
            "INSERT INTO transaction_links (kind, from_id, to_id, created, origin, rule_id, edited, paid_released, created_at) VALUES ('counter', ?, ?, ?, ?, ?, ?, ?, ?)",
        );
        for (const s of sides) {
            if (paired.has(s.id) || paired.has(s.partner)) continue;
            const other = s.mutual ? byId.get(s.partner) : undefined;
            // The side MBM made comes first; without one (or with two), the smaller id
            const otherCreated = other?.created ?? 0;
            const sFirst = s.created !== otherCreated ? s.created > otherCreated : s.id < s.partner;
            const [fromId, toId] = sFirst ? [s.id, s.partner] : [s.partner, s.id];
            const [from, to] = sFirst ? [s, other] : [other, s];
            const created = s.created || otherCreated ? 1 : 0;
            const rule = from?.rule ?? to?.rule ?? null;
            const origin = s.entry ? "matcher" : rule !== null ? "rule" : s.auto || other?.auto ? "auto" : "user";
            insert.run(fromId, toId, created, origin, rule, created ? (from?.edited ?? 0) : 0, created ? (from?.released ?? 0) : 0, s.seen);
            paired.add(s.id).add(s.partner);
        }

        db.exec(`
            INSERT INTO transaction_links (kind, from_id, to_id, created_at)
                SELECT 'return', t.id, t.return_of_id, t.first_seen_at FROM transactions t
                WHERE t.return_of_id IS NOT NULL AND t.return_of_id <> t.id AND EXISTS (SELECT 1 FROM transactions o WHERE o.id = t.return_of_id)
                ORDER BY t.id;
            INSERT INTO transaction_links (kind, from_id, to_id, created_at)
                SELECT 'paid', t.id, t.paid_tx_id, t.first_seen_at FROM transactions t
                WHERE t.paid_tx_id IS NOT NULL AND t.paid_tx_id <> t.id AND EXISTS (SELECT 1 FROM transactions o WHERE o.id = t.paid_tx_id)
                ORDER BY t.id;
        `);

        rebuildWithout(
            db,
            "transactions",
            ["counter_transaction_id", "counter_created", "counter_auto", "counter_rule_id", "counter_edited", "paid_tx_id", "paid_released", "return_of_id", "funding_of_id"],
            ["transactions_counter", "transactions_counter_rule", "transactions_paid", "transactions_return_of", "transactions_funding_of"],
        );

        if (balances() !== before) throw new Error("Migration 0041-transaction-links would lose bookings.");
    },
};
