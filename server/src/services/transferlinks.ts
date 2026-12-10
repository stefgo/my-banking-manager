// Transfers and orders the bank confirmed after all: by the booking a fetch brought, or by the orders
// a fetch listed (see the comment at the top of transfers.ts).

import { formatCents } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { nowIso } from "../db/database.js";
import type { ScheduledRow, StandingRow } from "./orders.js";
import { upsertPayee } from "./payees.js";
import { describeRow, orderColumn, orderIdOf, type OrderKind, type TransferRow } from "./transfers.js";
import { logActivity } from "./users.js";

// ---------- Bookings ----------

/**
 * Links transfers of the account to the booking a fetch brought, by the end-to-end ID. A transfer
 * whose outcome was unknown is executed after all: its payee joins the list and the activity log
 * says so. Call after the account's bookings changed.
 */
export function linkBookedTransfers(db: Db, accountId: number): number {
    const rows = db
        .prepare(
            `SELECT tr.*, (SELECT t.id FROM transactions_full t WHERE t.account_id = tr.account_id AND t.end_to_end_id = tr.end_to_end_id AND t.is_return = 0 ORDER BY t.status = 'booked' DESC, t.id LIMIT 1) AS tx,
                    (SELECT a.name FROM accounts a WHERE a.id = tr.account_id) AS account_name
             FROM transfers tr WHERE tr.account_id = ? AND tr.transaction_id IS NULL AND tr.status IN ('executed', 'unknown') AND tr.execution IN ('now', 'date') AND tr.action = 'create'`,
        )
        .all(accountId) as (TransferRow & { tx: number | null; account_name: string | null })[];
    let linked = 0;
    for (const r of rows) {
        if (r.tx === null) continue;
        linked++;
        if (r.status !== "unknown") {
            db.prepare("UPDATE transfers SET transaction_id = ? WHERE id = ?").run(r.tx, r.id);
            continue;
        }
        db.prepare("UPDATE transfers SET transaction_id = ?, status = 'executed', bank_message = 'Die Buchung ist angekommen: Die Überweisung wurde ausgeführt.', updated_at = ? WHERE id = ?").run(r.tx, nowIso(), r.id);
        upsertPayee(db, r.payee_name, r.payee_iban, r.payee_bic);
        logActivity(db, { userId: r.created_by, userName: r.created_by_name, deviceId: null }, "transfer_executed", r.account_name, `an ${r.payee_name}, ${formatCents(r.amount)}, durch die Buchung bestätigt`);
    }
    return linked;
}

// ---------- Orders after a fetch ----------

/**
 * After a fetch replaced the orders of `kind` of the account: links the transfers that created or
 * changed an order to it, and settles those whose outcome was unknown. A new or changed order is
 * found by the own end-to-end ID or by the identification the bank gave; a change also by its new
 * data; a deletion counts as done once the order is gone. An order still listed after a deletion
 * may be marked for deletion only, so that stays unknown.
 */
export function resolveOrderTransfers(db: Db, accountId: number, kind: OrderKind, now: number): number {
    const table = kind === "standing" ? "standing_orders" : "scheduled_transfers";
    const execution = kind === "standing" ? "standing" : "date";
    const column = orderColumn[kind];
    const rows = db
        .prepare(
            `SELECT tr.*, (SELECT a.name FROM accounts a WHERE a.id = tr.account_id) AS account_name FROM transfers tr
             WHERE tr.account_id = ? AND tr.execution = ? AND (tr.status = 'unknown' OR (tr.status = 'executed' AND tr.action != 'delete' AND tr.finished_at >= ?))`,
        )
        .all(accountId, execution, new Date(now - 24 * 3600_000).toISOString()) as (TransferRow & { account_name: string | null })[];
    const orders = db.prepare(`SELECT * FROM ${table} WHERE account_id = ?`).all(accountId) as (StandingRow & ScheduledRow)[];
    let settled = 0;
    for (const r of rows) {
        const sameData = (o: StandingRow & ScheduledRow) =>
            o.payee_iban === r.payee_iban && o.amount === r.amount && o.payee_name.trim() === r.payee_name.trim() && o.remittance.trim() === r.remittance.trim() &&
            (kind === "scheduled" ? o.execution_date === r.execution_date : o.unit === r.unit && o.every === r.every && o.execution_day === r.execution_day && o.last_date === r.last_date);
        let hit: (StandingRow & ScheduledRow) | undefined;
        if (r.action === "delete") {
            if (r.status !== "unknown" || orders.some((o) => o.bank_order_id === r.bank_order_id)) continue;
        } else {
            hit =
                orders.find((o) => o.end_to_end_id === r.end_to_end_id) ??
                (r.bank_order_id ? orders.find((o) => o.bank_order_id === r.bank_order_id && (r.action === "create" || sameData(o))) : undefined) ??
                (r.action === "change" && orderIdOf(r) !== null ? orders.find((o) => o.id === orderIdOf(r) && sameData(o)) : undefined);
            if (!hit) continue;
            if (r.status === "executed") {
                if (orderIdOf(r) !== hit.id) db.prepare(`UPDATE transfers SET ${column} = ?, bank_order_id = COALESCE(bank_order_id, ?) WHERE id = ?`).run(hit.id, hit.bank_order_id, r.id);
                continue;
            }
        }
        settled++;
        const message = r.action === "delete" ? "Der Auftrag ist nicht mehr im Bestand der Bank: Er wurde gelöscht." : "Der Bestand der Bank zeigt den Auftrag: Er wurde ausgeführt.";
        db.prepare(`UPDATE transfers SET status = 'executed', bank_message = ?, ${column} = COALESCE(?, ${column}), bank_order_id = COALESCE(bank_order_id, ?), updated_at = ? WHERE id = ?`).run(
            message, hit?.id ?? null, hit?.bank_order_id ?? null, nowIso(), r.id,
        );
        if (r.action !== "delete") upsertPayee(db, r.payee_name, r.payee_iban, r.payee_bic);
        logActivity(db, { userId: r.created_by, userName: r.created_by_name, deviceId: null }, "transfer_executed", r.account_name, `${describeRow(r)} an ${r.payee_name}, ${formatCents(r.amount)}, durch den Bestand der Bank bestätigt`);
    }
    return settled;
}
