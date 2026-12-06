// Turns bookings into targets of the search syntax (`shared/src/txquery.ts`). Category and account
// paths are loaded once per operation, not once per booking.

import { toTxQueryTarget, type TxQueryOrigin, type TxQueryTarget } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { getSlot } from "./categories.js";

export interface QueryRow {
    account_id: number;
    booking_date: string;
    /** The bank's day where the booking date was changed; default: the booking date. */
    bank_date?: string | null;
    amount: number;
    counterparty_name: string;
    ultimate_party: string;
    counterparty_iban: string | null;
    /** SEPA mandate; "" or missing without one. */
    mandate_id?: string;
    remittance: string;
    booking_text: string;
    category_id: number | null;
    /** Texts shown instead of the bank's; the search finds both. Rules never pass them. */
    edit_counterparty?: string | null;
    edit_remittance?: string | null;
    /** 1 when new for the user searching. */
    unread?: number;
    /** The counter booking, if any. Rules never pass it. */
    counter_transaction_id?: number | null;
    counter_auto?: number;
    /** For `ist:ausgeglichen`: whether either side was made by MBM, and the account of the other side. */
    counter_created?: number;
    partner_created?: number | null;
    partner_account_id?: number | null;
    /** For `ist:abgelehnt`: the connector's mark `declined`; "" or null without one. */
    declined?: string | null;
    /** For `herkunft:` and `ist:herkunft-offen`: the active decision of the matcher of the origin of payments (JSON). */
    funding_json?: string | null;
    /** For `ist:bezahlt`: the payment a counter booking paid, and the counter booking that paid a payment. */
    paid_tx_id?: number | null;
    paid_by?: number | null;
}

interface Node {
    name: string;
    parent: number | null;
}

/** Names of a node and all its parents; guards against cycles. */
function pathOf(nodes: Map<number, Node>, id: number | null, cache: Map<number | null, string[]>): string[] {
    const known = cache.get(id);
    if (known) return known;
    const names: string[] = [];
    for (let n = id === null ? undefined : nodes.get(id); n && names.length < 100; n = n.parent === null ? undefined : nodes.get(n.parent)) names.push(n.name);
    cache.set(id, names);
    return names;
}

export function queryTargets(db: Db): (row: QueryRow) => TxQueryTarget {
    const cats = new Map(
        (db.prepare("SELECT id, name, parent_id FROM categories").all() as { id: number; name: string; parent_id: number | null }[]).map((c) => [c.id, { name: c.name, parent: c.parent_id }]),
    );
    const groups = new Map(
        (db.prepare("SELECT id, name, parent_id FROM account_groups").all() as { id: number; name: string; parent_id: number | null }[]).map((g) => [g.id, { name: g.name, parent: g.parent_id }]),
    );
    const accounts = new Map(
        (db.prepare("SELECT id, name, iban, group_id FROM accounts").all() as { id: number; name: string; iban: string | null; group_id: number | null }[]).map((a) => [a.id, a]),
    );
    const catPaths = new Map<number | null, string[]>();
    const groupPaths = new Map<number | null, string[]>();
    const accountPaths = new Map<number, string[]>();
    // "Ohne Kategorie" below a category belongs to it like a subcategory
    const slotParent = getSlot(db).parentId;
    const accountPath = (id: number): string[] => {
        let p = accountPaths.get(id);
        if (!p) {
            const a = accounts.get(id);
            p = a ? [a.name, ...pathOf(groups, a.group_id, groupPaths)] : [];
            accountPaths.set(id, p);
        }
        return p;
    };
    return (r) => {
        const funding = r.funding_json ? (JSON.parse(r.funding_json) as { source: TxQueryOrigin | null; open: number; stale: number }) : null;
        return toTxQueryTarget({
            counterparty: r.counterparty_name,
            ultimateParty: r.ultimate_party,
            counterpartyEdited: r.edit_counterparty ?? null,
            remittance: r.remittance,
            remittanceEdited: r.edit_remittance ?? null,
            bookingText: r.booking_text,
            iban: r.counterparty_iban,
            mandateId: r.mandate_id ?? null,
            amount: r.amount,
            category: r.category_id ? (cats.get(r.category_id)?.name ?? "") : "",
            categoryPath: pathOf(cats, r.category_id ?? slotParent, catPaths),
            uncategorized: r.category_id === null,
            accountPath: accountPath(r.account_id),
            accountIban: accounts.get(r.account_id)?.iban ?? null,
            bookingDate: r.booking_date,
            bankDate: r.bank_date ?? null,
            accountId: r.account_id,
            unread: r.unread === 1,
            linked: r.counter_transaction_id != null,
            autoLinked: r.counter_transaction_id != null && r.counter_auto === 1,
            // A counter booking MBM made in the same account settles the other side (settlementOf)
            settled: r.counter_transaction_id != null && r.partner_account_id === r.account_id && (r.counter_created === 1 || r.partner_created === 1),
            declined: r.declined === "rejected" || r.declined === "cancelled",
            paid: r.paid_tx_id != null || r.paid_by != null,
            origin: funding?.source ?? null,
            fundingOpen: !!funding && (funding.open === 1 || funding.stale === 1),
        });
    };
}
