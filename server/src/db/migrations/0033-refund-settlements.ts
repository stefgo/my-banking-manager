import type { Migration } from "./index.js";

// Payments the bank reported as rejected or cancelled and refunds are settled in the balance
// (plans/paypal-ausgleich-abgelehnt-erstattung.md). PayPal reports a payment as booked first and as
// rejected once it is refunded.
// - transactions.refund: the bank reported the booking as a refund; the next fetch sets it.
// - The same payment stored twice, once as booked and once, by a later fetch, as rejected (same
//   account, bank reference and amount): one stays with the mark and the fingerprint of the rejected
//   one, the other goes. The live one stays, of two the older; a category goes over to a winner
//   without one. A counter booking MBM made for the one that goes goes with it.
// - Each rejected or cancelled payment that can be settled gets its settling booking: the opposite
//   amount on its day, the counterparty of the payment, kind of booking "Ausgleich", made by MBM,
//   with the first category left out of figures.
// - The opening balance of the accounts touched is set again, so that the balance stays the bank's.
export const refundSettlements: Migration = {
    name: "0033-refund-settlements",
    up: (db) => {
        db.exec("ALTER TABLE transactions ADD COLUMN refund INTEGER NOT NULL DEFAULT 0 CHECK (refund IN (0, 1))");
        const touched = new Set<number>();

        // ---------- The same payment twice ----------
        type Row = { id: number; account_id: number; fingerprint: string | null; declined: string; raw: string | null; deleted_at: string | null };
        const pairs = db
            .prepare(
                `SELECT o.id AS old_id, n.id AS new_id FROM transactions o JOIN transactions n
                   ON n.account_id = o.account_id AND n.bank_reference = o.bank_reference
                  AND COALESCE(n.original_amount, n.amount) = COALESCE(o.original_amount, o.amount)
                 WHERE o.source = 'bank' AND n.source = 'bank' AND o.status = 'booked' AND n.status = 'booked'
                   AND o.bank_reference <> '' AND o.declined = '' AND n.declined <> ''
                 ORDER BY n.id, o.id`,
            )
            .all() as { old_id: number; new_id: number }[];
        const rowOf = db.prepare("SELECT id, account_id, fingerprint, declined, raw, deleted_at FROM transactions WHERE id = ?");
        const hasCategory = db.prepare("SELECT 1 FROM transaction_categories WHERE transaction_id = ?");
        const used = new Set<number>();
        for (const p of pairs) {
            if (used.has(p.old_id) || used.has(p.new_id)) continue;
            used.add(p.old_id);
            used.add(p.new_id);
            const plain = rowOf.get(p.old_id) as Row;
            const marked = rowOf.get(p.new_id) as Row;
            // The live one stays; of two live or two deleted ones the older
            const [winner, loser] = !plain.deleted_at || marked.deleted_at ? [plain, marked] : [marked, plain];
            if (!hasCategory.get(winner.id)) db.prepare("UPDATE transaction_categories SET transaction_id = ? WHERE transaction_id = ?").run(winner.id, loser.id);
            const made = db.prepare("SELECT c.id, c.account_id FROM transactions c JOIN transactions l ON l.counter_transaction_id = c.id WHERE l.id = ? AND c.counter_created = 1 AND c.counter_transaction_id = l.id").get(loser.id) as
                | { id: number; account_id: number }
                | undefined;
            if (made) {
                db.prepare("DELETE FROM transactions WHERE id = ?").run(made.id);
                touched.add(made.account_id);
            }
            db.prepare("DELETE FROM transactions WHERE id = ?").run(loser.id);
            db.prepare("UPDATE transactions SET fingerprint = ?, declined = ?, raw = COALESCE(?, raw) WHERE id = ?").run(marked.fingerprint, marked.declined, marked.raw, winner.id);
            touched.add(winner.account_id);
        }

        // ---------- Settling the rejected payments ----------
        const categories = db.prepare("SELECT id, parent_id AS parent, excluded_from_stats AS excluded FROM categories ORDER BY position, id").all() as {
            id: number;
            parent: number | null;
            excluded: number;
        }[];
        // The first category left out of figures, depth first in the order of the tree
        const neutral = (parent: number | null): number | null => {
            for (const c of categories.filter((x) => x.parent === parent)) {
                if (c.excluded) return c.id;
                const below = neutral(c.id);
                if (below !== null) return below;
            }
            return null;
        };
        const categoryId = neutral(null);
        const open = db
            .prepare(
                `SELECT t.id, t.account_id, t.booking_date, t.amount, t.counterparty_name, t.remittance FROM transactions t JOIN accounts a ON a.id = t.account_id
                 WHERE t.declined <> '' AND t.status = 'booked' AND t.deleted_at IS NULL AND t.amount <> 0 AND t.counter_transaction_id IS NULL
                   AND a.closed_on IS NULL AND EXISTS (SELECT 1 FROM balances b WHERE b.account_id = a.id)
                   AND NOT EXISTS (SELECT 1 FROM transactions ro WHERE ro.id = t.return_of_id AND ro.deleted_at IS NULL)
                   AND NOT EXISTS (SELECT 1 FROM transactions rb WHERE rb.return_of_id = t.id AND rb.deleted_at IS NULL)
                 ORDER BY t.id`,
            )
            .all() as { id: number; account_id: number; booking_date: string; amount: number; counterparty_name: string; remittance: string }[];
        const now = new Date().toISOString();
        const insert = db.prepare(
            `INSERT INTO transactions (account_id, booking_date, value_date, amount, counterparty_name, remittance, booking_text, status, first_seen_at, source, counter_transaction_id, counter_created)
             VALUES (?, ?, ?, ?, ?, ?, 'Ausgleich', 'booked', ?, 'manual', ?, 1)`,
        );
        const link = db.prepare(
            "UPDATE transactions SET counter_transaction_id = ?, counter_created = 0, counter_auto = 0, counter_rule_id = NULL, counter_dropped_at = NULL, counter_dropped_account_id = NULL WHERE id = ?",
        );
        const categorize = db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (?, ?, ?, 'auto', NULL)");
        for (const t of open) {
            const id = Number(insert.run(t.account_id, t.booking_date, t.booking_date, -t.amount, t.counterparty_name, t.remittance || t.counterparty_name, now, t.id).lastInsertRowid);
            link.run(id, t.id);
            if (categoryId !== null) categorize.run(id, categoryId, -t.amount);
            touched.add(t.account_id);
        }

        // ---------- The balance stays the bank's ----------
        const align = db.prepare(
            `UPDATE accounts SET opening_balance = (SELECT b.amount FROM balances b WHERE b.account_id = accounts.id)
                 - (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t WHERE t.account_id = accounts.id AND NOT (t.source = 'bank' AND t.status = 'pending') AND t.deleted_at IS NULL)
             WHERE id = ? AND EXISTS (SELECT 1 FROM balances b WHERE b.account_id = accounts.id)`,
        );
        for (const id of touched) align.run(id);
    },
};
