// Turns bookings into targets of the search syntax (`shared/src/txquery.ts`). Category and account
// paths are loaded once per operation, not once per booking.

import { isAutoLinked, isCounterCreated, isHandLinked, settlementOf, toTxQueryTarget, type FundingSource, type TxQueryTarget } from "@mbm/shared";
import type { Db } from "../db/database.js";
import type { Booking } from "./bookingview.js";
import type { Viewer } from "./access.js";
import { numberOf, ownTerms } from "./accountviews.js";
import { getSlot } from "./categories.js";
import { ruleNames } from "./rulestore.js";

/**
 * What the search reads of a booking. Rules and the searches of their actions pass only the texts
 * (they never read stored results); the list passes the whole booking.
 */
export type QueryBooking = Pick<Booking, "accountId" | "bookingDate" | "amount" | "counterpartyName" | "ultimateParty" | "counterpartyIban" | "remittance" | "bookingText"> &
    Partial<Pick<Booking, "recordDate" | "reference" | "mandateId" | "counter" | "declined" | "status" | "paidId" | "paidById" | "paidByAmount">>;

/** What the search reads besides the booking: its category, the texts shown instead of the bank's, and its state for the user. */
export interface QueryState {
    categoryId?: number | null;
    /** Texts shown instead of the bank's; the search finds both. */
    edits?: { counterparty: string | null; remittance: string | null };
    /** New for the user searching. */
    unread?: boolean;
    /** For `herkunft:` and `ist:herkunft-offen`: the active decision of the matcher of the origin of payments. */
    funding?: { source: FundingSource | null; open: boolean; stale: boolean } | null;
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

/**
 * `viewer`: `konto:` finds an account by its ident and its number at the bank, and for a user also by
 * its names and their groups it lies in. Stored searches (rules, matcher) read as SYSTEM: their result
 * must not depend on what an account is called or where it lies. `regel:` finds something only for a
 * viewer who sees the names of the rules.
 */
export function queryTargets(db: Db, viewer: Viewer): (b: QueryBooking, state?: QueryState) => TxQueryTarget {
    const cats = new Map(
        (db.prepare("SELECT id, name, parent_id FROM categories").all() as { id: number; name: string; parent_id: number | null }[]).map((c) => [c.id, { name: c.name, parent: c.parent_id }]),
    );
    const accounts = new Map(
        (db.prepare("SELECT id, ident, name, iban, bank_number FROM accounts").all() as { id: number; ident: string; name: string; iban: string | null; bank_number: string | null }[]).map((a) => [a.id, a]),
    );
    const terms = ownTerms(db, viewer);
    // The rules are the administrators', and their names may tell of other accounts
    const rules = viewer.all ? ruleNames(db) : null;
    const catPaths = new Map<number | null, string[]>();
    const accountPaths = new Map<number, string[]>();
    // "Ohne Kategorie" below a category belongs to it like a subcategory
    const slotParent = getSlot(db).parentId;
    const accountPath = (id: number): string[] => {
        let p = accountPaths.get(id);
        if (!p) {
            const a = accounts.get(id);
            p = a && viewer.self !== null ? [a.name, ...terms(id)] : [];
            accountPaths.set(id, p);
        }
        return p;
    };
    return (b, state = {}) => {
        const account = accounts.get(b.accountId);
        const categoryId = state.categoryId ?? null;
        const counter = b.counter ?? null;
        return toTxQueryTarget({
            counterparty: b.counterpartyName,
            ultimateParty: b.ultimateParty,
            counterpartyEdited: state.edits?.counterparty ?? null,
            remittance: b.remittance,
            remittanceEdited: state.edits?.remittance ?? null,
            bookingText: b.bookingText,
            iban: b.counterpartyIban,
            mandateId: b.mandateId ?? null,
            amount: b.amount,
            category: categoryId ? (cats.get(categoryId)?.name ?? "") : "",
            categoryPath: pathOf(cats, categoryId ?? slotParent, catPaths),
            uncategorized: categoryId === null,
            accountPath: accountPath(b.accountId),
            accountNumber: account ? numberOf(account) : null,
            accountIdent: account?.ident ?? null,
            accountIban: account?.iban ?? null,
            reference: b.reference ?? "",
            bookingDate: b.bookingDate,
            bankDate: b.recordDate ?? null,
            accountId: b.accountId,
            unread: state.unread ?? false,
            linked: counter !== null,
            autoLinked: isAutoLinked(counter),
            handLinked: isHandLinked(counter),
            counterCreated: isCounterCreated({ accountId: b.accountId, counter }),
            settled: counter !== null && settlementOf({ accountId: b.accountId, counter }) !== null,
            declined: (b.declined ?? null) !== null,
            pending: b.status === "pending",
            paid: (b.paidId ?? null) !== null || (b.paidById ?? null) !== null,
            origin: state.funding?.source ?? null,
            paidShare: (b.paidById ?? null) === null ? null : (b.paidByAmount ?? 0) < -b.amount ? "part" : "whole",
            counterRule: counter?.ruleId == null ? null : (rules?.get(counter.ruleId) ?? null),
            fundingOpen: !!state.funding && (state.funding.open || state.funding.stale),
        });
    };
}
