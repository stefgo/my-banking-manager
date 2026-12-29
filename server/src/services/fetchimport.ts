// Takes fetched bookings and the balance of a bank account into the database.
//
// - Booked: a fingerprint (booking date, amount, counterparty IBAN, remittance, end-to-end id,
//   plus a running number for equal bookings on one day) keeps every booking once.
// - Pending: matched with the bank's current list at every fetch. A pending booking that comes again,
//   or as booked now, keeps its id and all that hangs on it (category, texts, read state, deletion,
//   links, decisions) and takes the new record of the bank (migration 0043). One the bank no longer
//   sends goes.
// - New bookings run through the rules, which fill only what is empty; a pending booking that
//   merely comes back keeps its values and skips them. Nothing else sets a category.
// - Moves between own accounts: what came as booked first gets the counter booking a rule's action
//   "Gegenbuchung anlegen" makes, then is linked to its other side where that is sure (counterlink.ts,
//   then the rules' links), whichever of the two accounts is fetched first.
// - Returns: a counter booking MBM made for the booking given back goes (returns.ts).
// - New bookings are new (unread) for every user; a pending booking that comes again stays read for
//   whoever had read it.
// - Imported or by hand: a booked booking the bank delivers for the first time takes over an equal
//   booking from a CSV import or entered by hand (same comparison as the import), which keeps its
//   id, category and read state and gets the bank's record; where the bank sends nothing, the value
//   of the file stays.
// - Deleted by the user: a booked one keeps its fingerprint and so never comes again; a pending one
//   stays deleted when it comes again. Deleted bookings get no rules, are not new and do not count in
//   the balance.
// - Changed by the user (amount, booking date): the record keeps what the bank or the file gave,
//   matching goes by it.
// - Returns: linked to the booking they give back, whose category they take. One stored with this
//   account as its counterparty is corrected in place, since the corrected IBAN changes its fingerprint.
// - The balance: the bank's booked balance becomes the point of its day (balance_points). The
//   account's balance is read from the newest point plus the bank's pending bookings; the balance
//   series runs back from it (migration 0044).
// - Moves between own pockets the connector marks (PayPal: repayment of "Pay in 30 days", payout)
//   keep the mark in the column transfer. A fetch from the start (`refetchAll`) gives stored bookings
//   the marks too. Where the money came from is up to the rules.
// - A payment the bank reported as rejected or cancelled comes as booked with the mark `declined`,
//   kept in its column and shown; the user decides whether it moved money.
//   The mark goes into its fingerprint, so that it never shifts the running number of a stored booking.
//   The hint `voided` of older connectors is ignored.
// - After each fetch the matcher works out where the money of payments came from and books what
//   follows: a credit at a purchase paid later, a settlement at rejected payments and refunds
//   (services/funding.ts). What the user removed does not come back.
// - A bank that changes bookings later and keeps each one's reference (PayPal: a payment turns rejected
//   once refunded; `byReference`): a booking with a bank reference is known by it, its fingerprint is
//   "r:" and a hash of it. A booking stored before by its content takes that fingerprint when the
//   bank sends it again. On each match the bank's marks and raw data are taken; amount and day stay.
// - What the bank sent for a booking goes into raw as it came. A stored
//   booking without it gets it when the bank sends the booking again; what raw holds stays.

import { createHash } from "node:crypto";
import { duplicateKey, normalizeText, sameCounterparty, todayIso, type ConnectorBalance, type ConnectorTransaction } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { createByRules, evaluateNew, linkByRules, linkPaidCounters, writeRuleCategories, writeRuleTexts } from "./rules.js";
import { PAID_CATCH_UP_DAYS } from "./rulepaid.js";
import { cleanIban, dropCountersOfReturns, inheritReturnCategories, linkReturns } from "./returns.js";
import { runAccountFunding } from "./funding.js";
import { requireBooking } from "./bookingview.js";
import { followAmount, releaseCounter, separateCounter } from "./transactions.js";
import { deleteBookings, insertBooking, recordOf, replaceRecord, type RecordInput } from "./bookingstore.js";
import { autoLinkCounters } from "./counterlink.js";
import { linkBookedTransfers } from "./transferlinks.js";
import { markNew } from "./unread.js";
import { declinedMark, rawText, transferMark } from "./rawdata.js";

const norm = (s: string | null | undefined): string => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** The end-to-end reference to show; banks send "NOTPROVIDED" when there is none. */
const referenceOf = (t: ConnectorTransaction): string => {
    const reference = (t.endToEndId ?? "").trim();
    return reference.toUpperCase() === "NOTPROVIDED" ? "" : reference;
};

/** A customer or bank reference as stored; "" if none. */
const refOf = (s: string | null | undefined): string => (s ?? "").trim();


export const fingerprintBase = (t: ConnectorTransaction): string =>
    createHash("sha256")
        // The mark only where it is set: stored bookings keep their fingerprint
        .update([t.bookingDate, t.amount, t.counterpartyIban ?? "", norm(t.remittance), t.endToEndId ?? "", t.status, ...(t.declined ? [t.declined] : [])].join("|"))
        .digest("hex")
        .slice(0, 32);

/** The fingerprint of a booking known by its bank reference. */
export const referenceFingerprint = (reference: string): string => `r:${createHash("sha256").update(reference).digest("hex").slice(0, 32)}`;

/**
 * Fingerprints with a running number for equal bookings within the list. `byReference`: a booking
 * with a bank reference is known by it alone (the bank keeps it when it changes the booking).
 */
function fingerprints(txs: ConnectorTransaction[], byReference = false): string[] {
    const seen = new Map<string, number>();
    return txs.map((t) => {
        const reference = refOf(t.bankReference);
        if (byReference && reference) return referenceFingerprint(reference);
        const base = fingerprintBase(t);
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return `${base}#${n}`;
    });
}

const daysBetween = (a: string, b: string): number => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

interface OldPending {
    id: number;
    fingerprint: string | null;
    booking_date: string;
    amount: number;
    counterparty_name: string;
    counterparty_iban: string | null;
    remittance: string;
    /** Deleted by the user: it stays deleted when it comes again. */
    deleted_at: string | null;
}

/**
 * Is this booking the one a pending booking became? Two empty names say nothing, so without a name
 * the purposes must overlap; a booking often carries more text than its pending form.
 */
function samePendingParty(p: OldPending, t: ConnectorTransaction): boolean {
    if (p.counterparty_iban && p.counterparty_iban === t.counterpartyIban) return true;
    const pendingName = norm(p.counterparty_name);
    const bookedName = norm(t.counterpartyName);
    if (pendingName || bookedName) return pendingName === bookedName;
    const pendingPurpose = normalizeText(p.remittance);
    const bookedPurpose = normalizeText(t.remittance);
    return !!pendingPurpose && !!bookedPurpose && (pendingPurpose.includes(bookedPurpose) || bookedPurpose.includes(pendingPurpose));
}

export interface FetchResult {
    newTransactions: number;
    newIds: number[];
}

export interface FetchOptions {
    /** The fetch reached back as far as the bank allows, to give stored bookings what is new about them. */
    refetchAll?: boolean;
    /**
     * The bank changes bookings later and keeps each one's reference (capability restatesBookings):
     * a booking with a bank reference is known by it, not by its content.
     */
    byReference?: boolean;
    /** Only a part of the bookings came: a pending one that is missing may be in the rest and stays. */
    incomplete?: boolean;
}

/**
 * The day a booking of the bank counts for: a pending one has no final booking day, so its value date
 * where the bank sends one. The fingerprint keeps the bank's booking day.
 */
const dayOf = (t: ConnectorTransaction): string => (t.status === "pending" && t.valueDate ? t.valueDate : t.bookingDate);

/** The record of a booking the bank sent, as stored. */
function bankRecord(t: ConnectorTransaction, fp: string, now: string): RecordInput {
    return {
        source: "bank",
        fingerprint: fp,
        status: t.status,
        booking_date: dayOf(t),
        value_date: t.valueDate,
        amount: t.amount,
        counterparty_name: t.counterpartyName,
        ultimate_party: t.ultimateParty,
        counterparty_iban: t.counterpartyIban,
        remittance: t.remittance,
        end_to_end_id: t.endToEndId,
        booking_text: t.bookingText,
        reference: referenceOf(t),
        mandate_id: t.mandateId ?? "",
        creditor_id: t.creditorId ?? "",
        counterparty_bic: t.counterpartyBic ?? "",
        counterparty_account: t.counterpartyAccount,
        counterparty_bank_code: t.counterpartyBankCode,
        customer_reference: refOf(t.customerReference),
        bank_reference: refOf(t.bankReference),
        is_return: t.isReturn ? 1 : 0,
        return_reason: t.returnReason,
        declined: declinedMark(t),
        refund: t.refund ? 1 : 0,
        transfer: transferMark(t),
        raw: rawText(t.raw),
        first_seen_at: now,
    };
}

/** SQL: the booking of record `transaction_records` in an UPDATE of records. */
const BOOKING_OF_RECORD = "(SELECT bt.id FROM transactions bt WHERE bt.record_id = transaction_records.id)";
/** SQL: the record of booking ?, for `WHERE id = …`. */
const RECORD_OF_BOOKING = "(SELECT rt.record_id FROM transactions rt WHERE rt.id = ?)";

export function applyFetch(db: Db, accountId: number, txs: ConnectorTransaction[], balance: ConnectorBalance | null, userId: number | null, options: FetchOptions = {}): FetchResult {
    return db.transaction((): FetchResult => {
        const now = new Date().toISOString();
        const booked = txs.filter((t) => t.status === "booked");
        const pending = txs.filter((t) => t.status === "pending");

        // Pending bookings of the bank from the last fetch, by the values of their records. Their
        // fingerprints go now: each gets the one of its new record, or the booking goes at the end.
        const oldPending = db
            .prepare(
                `SELECT t.id, t.fingerprint, t.record_date AS booking_date, t.record_amount AS amount, t.counterparty_name, t.counterparty_iban, t.remittance, t.deleted_at
                 FROM transactions_full t WHERE t.account_id = ? AND t.source = 'bank' AND t.status = 'pending' ORDER BY t.id`,
            )
            .all(accountId) as OldPending[];
        db.prepare("UPDATE transaction_records SET fingerprint = NULL WHERE account_id = ? AND source = 'bank' AND status = 'pending'").run(accountId);
        const usedPending = new Set<number>();

        const existing = new Set((db.prepare("SELECT fingerprint FROM transaction_records WHERE account_id = ? AND fingerprint IS NOT NULL").all(accountId) as { fingerprint: string }[]).map((r) => r.fingerprint));
        const rawOf = (t: ConnectorTransaction) => rawText(t.raw);

        const newIds: number[] = [];
        // Stored before by hand or from a file, now delivered by the bank
        const adoptedIds: number[] = [];
        // Pending bookings the user deleted, come again: no rules, not new
        const deletedIds = new Set<number>();
        // A pending booking that comes back is not new to the rules
        const returning = new Set<number>();
        let newBooked = 0;
        const insert = (t: ConnectorTransaction, fp: string, carried: OldPending | undefined) => {
            let id: number;
            if (carried) {
                // The same booking: it keeps its id and everything on it, with the bank's new record
                id = carried.id;
                const before = (db.prepare("SELECT amount FROM transactions WHERE id = ?").get(id) as { amount: number }).amount;
                replaceRecord(db, id, bankRecord(t, fp, now), true);
                if (t.amount !== before) followAmount(db, id, t.amount);
                if (t.status === "pending") returning.add(id);
                if (carried.deleted_at) deletedIds.add(id);
            } else {
                id = insertBooking(db, accountId, bankRecord(t, fp, now), { createdBy: userId });
                markNew(db, [id]);
            }
            existing.add(fp);
            newIds.push(id);
            return id;
        };

        // A pending booking that matches: same fingerprint, or same amount and counterparty within 10 days
        // (by booking day or value date: a pending one is stored under its value date)
        const successorOf = (t: ConnectorTransaction, fp?: string): OldPending | undefined => {
            const exact = fp ? oldPending.find((p) => !usedPending.has(p.id) && p.fingerprint === fp) : undefined;
            const match =
                exact ??
                oldPending.find(
                    (p) =>
                        !usedPending.has(p.id) &&
                        p.amount === t.amount &&
                        [t.bookingDate, t.valueDate].some((day) => day !== null && daysBetween(p.booking_date, day) <= 10) &&
                        samePendingParty(p, t),
                );
            if (match) usedPending.add(match.id);
            return match;
        };

        // Bookings from a CSV import or entered by hand, by day and amount (as the file gave them);
        // each one stands for one booking of the bank. What MBM made (counter bookings, bookings of the
        // matcher, reconciling) stands for none. A deleted one is taken over as well and stays deleted.
        const imported = new Map<string, { id: number; iban: string | null; name: string; purpose: string }[]>();
        const importedRows = db
            .prepare(
                `SELECT id, record_date AS booking_date, record_amount AS amount, counterparty_iban AS iban, counterparty_name AS name, remittance AS purpose
                 FROM transactions_full WHERE account_id = ? AND source IN ('import', 'manual') ORDER BY id`,
            )
            .all(accountId) as { id: number; booking_date: string; amount: number; iban: string | null; name: string; purpose: string }[];
        for (const r of importedRows) {
            const key = duplicateKey(r.booking_date, r.amount);
            imported.set(key, [...(imported.get(key) ?? []), { id: r.id, iban: r.iban, name: r.name, purpose: r.purpose }]);
        }
        const takeImported = (t: ConnectorTransaction): number | undefined => {
            const candidates = imported.get(duplicateKey(t.bookingDate, t.amount)) ?? [];
            // The imported booking holds the text of the file, the bank's is the complete one
            // A file may name a batch by its first item, as earlier versions of the fetch did
            const party = { iban: t.replaces?.counterpartyIban ?? t.counterpartyIban, name: t.counterpartyName, purpose: t.replaces?.remittance ?? t.remittance };
            const at = candidates.findIndex((c) => sameCounterparty(party, c));
            return at < 0 ? undefined : candidates.splice(at, 1)[0]!.id;
        };
        // The booking gets the bank's record. The bank's details win; where it sends nothing, the
        // file's value stays. Day and amount stay those the file gave (the bank's are the same).
        const adoptImported = (id: number, t: ConnectorTransaction, fp: string) => {
            const old = recordOf(db, id);
            const bank = bankRecord(t, fp, now);
            const text = (k: "counterparty_name" | "ultimate_party" | "remittance" | "booking_text" | "reference" | "mandate_id" | "creditor_id" | "counterparty_bic" | "counterparty_account" | "counterparty_bank_code" | "customer_reference" | "bank_reference" | "return_reason") =>
                bank[k] || old[k];
            replaceRecord(
                db,
                id,
                {
                    ...bank,
                    booking_date: old.booking_date,
                    amount: old.amount,
                    first_seen_at: old.first_seen_at,
                    value_date: bank.value_date ?? old.value_date,
                    counterparty_name: text("counterparty_name"),
                    ultimate_party: text("ultimate_party"),
                    counterparty_iban: bank.counterparty_iban ?? old.counterparty_iban,
                    remittance: text("remittance"),
                    booking_text: text("booking_text"),
                    reference: text("reference"),
                    mandate_id: text("mandate_id"),
                    creditor_id: text("creditor_id"),
                    counterparty_bic: text("counterparty_bic"),
                    counterparty_account: text("counterparty_account"),
                    counterparty_bank_code: text("counterparty_bank_code"),
                    customer_reference: text("customer_reference"),
                    bank_reference: text("bank_reference"),
                    is_return: Math.max(bank.is_return ?? 0, old.is_return),
                    return_reason: text("return_reason"),
                    status: "booked",
                    raw: bank.raw ?? old.raw,
                },
                false,
            );
        };
        // A pending booking the taken-over one stood for: its category (where the taken-over one has
        // none), its texts and its deletion go over, then it goes
        const mergePending = (id: number, from: OldPending) => {
            if (!db.prepare("SELECT 1 FROM transaction_categories WHERE transaction_id = ?").get(id)) {
                const shares = db.prepare("SELECT category_id, amount, source FROM transaction_categories WHERE transaction_id = ? ORDER BY category_id").all(from.id) as { category_id: number; amount: number; source: string }[];
                const amount = (db.prepare("SELECT amount FROM transactions WHERE id = ?").get(id) as { amount: number }).amount;
                const add = db.prepare("INSERT INTO transaction_categories (transaction_id, category_id, amount, source, rule_id) VALUES (?, ?, ?, ?, NULL)");
                // A single category takes the booking's amount; a split keeps its shares
                for (const c of shares) add.run(id, c.category_id, shares.length === 1 ? amount : c.amount, c.source);
            }
            db.prepare("INSERT OR IGNORE INTO transaction_edits (transaction_id, field, value, source) SELECT ?, field, value, source FROM transaction_edits WHERE transaction_id = ?").run(id, from.id);
            if (from.deleted_at) {
                releaseCounter(db, requireBooking(db, id));
                db.prepare("UPDATE transactions SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL").run(from.deleted_at, id);
                deletedIds.add(id);
            }
            separateCounter(db, from.id);
            deleteBookings(db, [from.id]);
        };
        // Known by its bank reference: the stored booking with that fingerprint, or one stored before
        // by its content (it takes the new fingerprint); the live one first, of several the oldest
        const byFingerprint = db.prepare("SELECT id, declined, refund FROM transactions_full WHERE account_id = ? AND fingerprint = ?");
        const byReference = db.prepare(
            `SELECT id, declined, refund FROM transactions_full
             WHERE account_id = ? AND source = 'bank' AND status = 'booked' AND bank_reference = ? AND (fingerprint IS NULL OR fingerprint NOT LIKE 'r:%')
             ORDER BY deleted_at IS NOT NULL, id LIMIT 1`,
        );
        // The bank's state of a booking it changed later: its marks and what it sent; amount and day stay.
        // A mark the bank no longer sends stays, and so does what the matcher booked for it.
        const takeBankState = db.prepare(
            `UPDATE transaction_records SET fingerprint = ?, declined = CASE WHEN ? <> '' THEN ? ELSE declined END, refund = MAX(refund, ?), raw = COALESCE(?, raw) WHERE id = ${RECORD_OF_BOOKING}`,
        );
        const takeKnown = (t: ConnectorTransaction, fp: string, row: { id: number; declined: string; refund: number }) => {
            takeBankState.run(fp, declinedMark(t), declinedMark(t), t.refund ? 1 : 0, rawOf(t), row.id);
        };
        const markReturn = db.prepare("UPDATE transaction_records SET is_return = 1, return_reason = COALESCE(NULLIF(?, ''), return_reason) WHERE account_id = ? AND fingerprint = ?");
        // Stored before the account was kept; the fingerprint does not hold it, so it can follow
        const fillAccount = db.prepare(
            `UPDATE transaction_records SET counterparty_account = CASE WHEN counterparty_account = '' THEN ? ELSE counterparty_account END,
                counterparty_bank_code = CASE WHEN counterparty_bank_code = '' THEN ? ELSE counterparty_bank_code END
             WHERE account_id = ? AND fingerprint = ? AND counterparty_iban IS NULL`,
        );
        // Stored before the references were kept; the fingerprint does not hold them either
        const fillReferences = db.prepare(
            `UPDATE transaction_records SET customer_reference = CASE WHEN customer_reference = '' THEN ? ELSE customer_reference END,
                bank_reference = CASE WHEN bank_reference = '' THEN ? ELSE bank_reference END
             WHERE account_id = ? AND fingerprint = ?`,
        );
        // A batch stored under its first item: that item's counterparty goes, the category stays.
        // A linked return keeps its mark, the link depends on it.
        const linkedReturn = `EXISTS (SELECT 1 FROM transaction_links l_r WHERE l_r.kind = 'return' AND l_r.from_id = ${BOOKING_OF_RECORD})`;
        const correctBatch = db.prepare(
            `UPDATE transaction_records SET fingerprint = ?, counterparty_name = '', ultimate_party = '', counterparty_iban = NULL, counterparty_bic = '',
                counterparty_account = '', counterparty_bank_code = '', remittance = ?, end_to_end_id = NULL, booking_text = ?, reference = '',
                mandate_id = '', creditor_id = '', customer_reference = '', bank_reference = ?, is_return = CASE WHEN ${linkedReturn} THEN is_return ELSE ? END,
                return_reason = CASE WHEN ${linkedReturn} THEN return_reason ELSE '' END, raw = COALESCE(?, raw)
             WHERE account_id = ? AND fingerprint = ?`,
        );

        // Bookings stored with this account as their own counterparty, as returns once were. Their
        // fingerprint holds that IBAN, so the corrected booking would otherwise arrive as a new one.
        const ownIban = cleanIban((db.prepare("SELECT iban FROM accounts WHERE id = ?").get(accountId) as { iban: string | null } | undefined)?.iban);
        const selfKey = (date: string, amount: number, remittance: string | null, endToEndId: string | null) => [date, amount, norm(remittance), endToEndId ?? ""].join("|");
        const selfBooked = new Map<string, number[]>();
        if (ownIban) {
            const rows = db
                .prepare(
                    `SELECT id, record_date AS booking_date, record_amount AS amount, remittance, end_to_end_id
                     FROM transactions_full WHERE account_id = ? AND source = 'bank' AND status = 'booked' AND UPPER(REPLACE(counterparty_iban, ' ', '')) = ? ORDER BY id`,
                )
                .all(accountId, ownIban) as { id: number; booking_date: string; amount: number; remittance: string; end_to_end_id: string | null }[];
            for (const r of rows) {
                const key = selfKey(r.booking_date, r.amount, r.remittance, r.end_to_end_id);
                selfBooked.set(key, [...(selfBooked.get(key) ?? []), r.id]);
            }
        }
        const takeSelfBooked = (t: ConnectorTransaction): number | undefined =>
            cleanIban(t.counterpartyIban) === ownIban ? undefined : selfBooked.get(selfKey(t.bookingDate, t.amount, t.remittance, t.endToEndId))?.shift();
        const correctParty = db.prepare(
            `UPDATE transaction_records SET fingerprint = ?, counterparty_name = COALESCE(NULLIF(?, ''), counterparty_name), ultimate_party = ?, counterparty_iban = ?,
                counterparty_bic = COALESCE(NULLIF(?, ''), counterparty_bic),
                counterparty_account = COALESCE(NULLIF(?, ''), counterparty_account), counterparty_bank_code = COALESCE(NULLIF(?, ''), counterparty_bank_code),
                customer_reference = COALESCE(NULLIF(?, ''), customer_reference), bank_reference = COALESCE(NULLIF(?, ''), bank_reference),
                is_return = MAX(is_return, ?), return_reason = COALESCE(NULLIF(?, ''), return_reason), raw = COALESCE(?, raw)
             WHERE id = ${RECORD_OF_BOOKING}`,
        );

        // A fetch from the start: a stored booking takes the connector's mark and its texts
        const takeMark = db.prepare(
            `UPDATE transaction_records SET booking_text = ?, counterparty_name = COALESCE(NULLIF(?, ''), counterparty_name), transfer = ?
             WHERE account_id = ? AND fingerprint = ?`,
        );
        // Stored before raw held the bank's data, or by a connector that sent none
        const fillRaw = db.prepare("UPDATE transaction_records SET raw = ? WHERE account_id = ? AND fingerprint = ? AND raw IS NULL");

        const bookedFps = fingerprints(booked, options.byReference);
        // Numbered over the whole list as before, so that equal bookings keep their old fingerprint
        const earlierFps = fingerprints(booked.map((t) => (t.replaces ? { ...t, ...t.replaces } : t)));
        booked.forEach((t, i) => {
            const fp = bookedFps[i]!;
            const known = fp.startsWith("r:") ? ((byFingerprint.get(accountId, fp) ?? byReference.get(accountId, refOf(t.bankReference))) as { id: number; declined: string; refund: number } | undefined) : undefined;
            if (known) {
                takeKnown(t, fp, known);
                existing.add(fp);
            }
            if (known || existing.has(fp)) {
                if (t.isReturn) markReturn.run(t.returnReason, accountId, fp);
                if (t.counterpartyAccount || t.counterpartyBankCode) fillAccount.run(t.counterpartyAccount, t.counterpartyBankCode, accountId, fp);
                if (t.customerReference || t.bankReference) fillReferences.run(refOf(t.customerReference), refOf(t.bankReference), accountId, fp);
                if (options.refetchAll && transferMark(t)) takeMark.run(t.bookingText, t.counterpartyName, transferMark(t), accountId, fp);
                const raw = rawOf(t);
                if (raw !== null) fillRaw.run(raw, accountId, fp);
                return;
            }
            const earlierFp = earlierFps[i]!;
            if (t.replaces && existing.has(earlierFp)) {
                correctBatch.run(fp, t.remittance, t.bookingText, refOf(t.bankReference), t.isReturn ? 1 : 0, rawOf(t), accountId, earlierFp);
                existing.delete(earlierFp);
                existing.add(fp);
                return;
            }
            const selfId = takeSelfBooked(t);
            if (selfId !== undefined) {
                correctParty.run(fp, t.counterpartyName, t.ultimateParty, t.counterpartyIban, t.counterpartyBic ?? "", t.counterpartyAccount, t.counterpartyBankCode, refOf(t.customerReference), refOf(t.bankReference), t.isReturn ? 1 : 0, t.returnReason, rawOf(t), selfId);
                return;
            }
            const importedId = takeImported(t);
            if (importedId !== undefined) {
                adoptImported(importedId, t, fp);
                existing.add(fp);
                const carried = successorOf(t);
                if (carried) mergePending(importedId, carried);
                adoptedIds.push(importedId);
                return;
            }
            // A pending booking known by its reference has the same fingerprint
            const carried = successorOf(t, fp.startsWith("r:") ? fp : undefined);
            insert(t, fp, carried);
            if (!carried?.deleted_at) newBooked++;
        });
        const pendingFps = fingerprints(pending, options.byReference);
        pending.forEach((t, i) => {
            const fp = pendingFps[i]!;
            // Known by its reference and already booked: the booked state is the bank's
            if (fp.startsWith("r:") && existing.has(fp)) return;
            insert(t, fp, successorOf(t, fp));
        });
        // Pending bookings the bank no longer sends go, as do their links; after a part of an answer nobody knows
        for (const p of oldPending) {
            if (usedPending.has(p.id)) continue;
            if (options.incomplete) {
                if (p.fingerprint && !existing.has(p.fingerprint)) db.prepare(`UPDATE transaction_records SET fingerprint = ? WHERE id = ${RECORD_OF_BOOKING}`).run(p.fingerprint, p.id);
                continue;
            }
            separateCounter(db, p.id);
            deleteBookings(db, [p.id]);
        }

        // A linked return takes the category of its booking, whatever the rules say. That booking may
        // have come with this fetch, so its category is written first; the texts of a return follow.
        const linkedReturns = linkReturns(db, accountId);
        const linked = new Set(linkedReturns);
        const results = evaluateNew(db, newIds.filter((id) => !returning.has(id) && !deletedIds.has(id)));
        writeRuleCategories(db, results, linked);
        inheritReturnCategories(db, linkedReturns);
        dropCountersOfReturns(db, linkedReturns);
        writeRuleTexts(db, results);
        // Transfers from MBM find their booking by the end-to-end ID
        linkBookedTransfers(db, accountId);

        const toCheck = [...newIds, ...adoptedIds];
        if (balance) {
            // The balance of each day stays: the bank's date, else today; the
            // last fetch of a day wins. The newest is the account's balance (migration 0044).
            db.prepare(
                `INSERT INTO balance_points (account_id, day, amount, fetched_at) VALUES (?, ?, ?, ?)
                 ON CONFLICT (account_id, day) DO UPDATE SET amount = excluded.amount, fetched_at = excluded.fetched_at`,
            ).run(accountId, balance.date ?? todayIso(), balance.booked, now);
        }
        // Each booking is checked once, when a fetch brings it as booked: counter bookings the rules
        // make first, then the fixed features, then the links of the rules
        // The matcher first: a booking with its settling booking is no
        // candidate for the links that follow
        runAccountFunding(db, accountId);
        createByRules(db, toCheck);
        autoLinkCounters(db, toCheck);
        linkByRules(db, toCheck);
        // Counter bookings find the payment they paid, also those made before the payment came; the
        // matcher of those accounts looks again
        for (const id of linkPaidCounters(db, PAID_CATCH_UP_DAYS)) runAccountFunding(db, id);
        return { newTransactions: newBooked, newIds };
    })();
}
