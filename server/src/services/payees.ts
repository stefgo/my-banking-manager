// Counterparties and mandates seen in the bookings, and the payees of transfers.

import type { Mandate, TransferPayee } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import { notFound } from "../errors.js";
import { accountFilter, type Viewer } from "./access.js";
import { live, recordDay } from "./bookingsql.js";

// ---------- Counterparties used before ----------

export function payees(db: Db, viewer: Viewer, accountId?: number): { name: string; iban: string | null; uses: number }[] {
    const rows = db
        .prepare(
            `SELECT counterparty_name AS name, MAX(counterparty_iban) AS iban, count(*) AS uses, MAX(booking_date) AS last
             FROM transactions_full WHERE ${live()} AND counterparty_name <> '' AND source <> 'adjustment' AND ${accountFilter(viewer, "account_id")} ${accountId ? "AND account_id = ?" : ""}
             GROUP BY counterparty_name COLLATE NOCASE ORDER BY uses DESC, last DESC LIMIT 200`,
        )
        .all(...(accountId ? [accountId] : [])) as { name: string; iban: string | null; uses: number }[];
    return rows.map(({ name, iban, uses }) => ({ name, iban, uses }));
}

/**
 * The SEPA mandates of the stored bookings, one per mandate, creditor and account, most used first:
 * the counterparty their debits name most often and the days of the first and last one.
 */
export function mandates(db: Db, viewer: Viewer): Mandate[] {
    return db
        .prepare(
            `SELECT t.mandate_id AS mandateId, t.creditor_id AS creditorId, t.account_id AS accountId, count(*) AS count,
                    MIN(${recordDay("t")}) AS first, MAX(${recordDay("t")}) AS last,
                    (SELECT COALESCE(NULLIF(x.ultimate_party, ''), x.counterparty_name) AS name FROM transactions_full x
                     WHERE x.mandate_id = t.mandate_id AND x.creditor_id = t.creditor_id AND x.account_id = t.account_id AND ${live("x")}
                     GROUP BY name ORDER BY count(*) DESC, name LIMIT 1) AS counterparty
             FROM transactions_full t WHERE t.mandate_id <> '' AND ${live("t")} AND ${accountFilter(viewer, "t.account_id")}
             GROUP BY t.mandate_id, t.creditor_id, t.account_id ORDER BY count DESC, last DESC LIMIT 500`,
        )
        .all() as Mandate[];
}

// ---------- Payees ----------

interface PayeeRow {
    id: number;
    name: string;
    iban: string;
    bic: string | null;
    last_used_at: string | null;
}

const payeeToApi = (r: PayeeRow): TransferPayee => ({ id: r.id, name: r.name, iban: r.iban, bic: r.bic, lastUsedAt: r.last_used_at });

/** Adds the payee of an executed transfer, or brings it to the top with the name last used. */
export function upsertPayee(db: Db, name: string, iban: string, bic: string | null): void {
    const now = nowIso();
    db.prepare(
        `INSERT INTO payees (name, iban, bic, last_used_at, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (iban) DO UPDATE SET name = excluded.name, bic = COALESCE(excluded.bic, payees.bic), last_used_at = excluded.last_used_at`,
    ).run(name, iban, bic, now, now);
}

/** The saved payees and suggestions. The list belongs to no account: a member sees those paid from, or booked in, their accounts. */
export function listPayees(db: Db, viewer: Viewer) {
    const known = viewer.all
        ? "1"
        : `(iban IN (SELECT payee_iban FROM transfers WHERE ${accountFilter(viewer, "account_id")}) OR iban IN (SELECT counterparty_iban FROM transactions_full WHERE ${accountFilter(viewer, "account_id")} AND deleted_at IS NULL))`;
    const payees = (db.prepare(`SELECT * FROM payees WHERE ${known} ORDER BY last_used_at IS NULL, last_used_at DESC, name COLLATE NOCASE`).all() as PayeeRow[]).map(payeeToApi);
    // Counterparties of debits with an IBAN, with the name of their latest booking
    const suggestions = db
        .prepare(
            `SELECT t.counterparty_name AS name, t.counterparty_iban AS iban, MAX(t.booking_date) AS lastDate
             FROM transactions_full t
             WHERE t.deleted_at IS NULL AND t.amount < 0 AND t.counterparty_iban IS NOT NULL AND t.counterparty_iban != '' AND ${accountFilter(viewer, "t.account_id")} AND t.counterparty_name != ''
               AND t.counterparty_iban NOT IN (SELECT iban FROM payees)
             GROUP BY t.counterparty_iban ORDER BY lastDate DESC LIMIT 200`,
        )
        .all() as { name: string; iban: string; lastDate: string }[];
    return { payees, suggestions: suggestions.map((s) => ({ ...s, bic: null })) };
}

/** Deletes a stored payee; returns its name for the log. */
export function deletePayee(db: Db, id: number): string {
    const row = db.prepare("SELECT name FROM payees WHERE id = ?").get(id) as { name: string } | undefined;
    if (!row) throw notFound("Empfänger");
    db.prepare("DELETE FROM payees WHERE id = ?").run(id);
    return row.name;
}
