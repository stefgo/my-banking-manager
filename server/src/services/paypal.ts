// What MBM knows about PayPal, in one place (plans/paypal-belege.md, G1). PayPal reports the payment,
// never the debit from current account or card that paid for it. This module touches PayPal accounts
// only: it lets them take counter bookings and offers rule drafts. Whatever goes beyond a PayPal
// account (current account, card) is done by the rules the user saves from these drafts, which the
// rule system runs like any other. Nothing here reads another account.

import type { PaypalTemplate, PaypalTemplates } from "@mbm/shared";
import type { Db } from "../db/database.js";
import { HttpError, notFound } from "../http/errors.js";
import { neutralCategory } from "./categories.js";

/** The booking text the connector gives a payout to the own bank account. */
const PAYOUT_TEXT = "Auszahlung auf Bankkonto";
/** Days the bank books a payout after PayPal; weekends and holidays included. */
const PAYOUT_DAYS = 8;
/** SQL: the ids of the bank accesses to PayPal. */
const PAYPAL_CONNECTIONS = "SELECT connection_id FROM psd2_connections WHERE lower(aspsp) = 'paypal'";

/** An account of a PayPal access. */
export function isPaypalAccount(db: Db, accountId: number): boolean {
    return !!db
        .prepare(`SELECT 1 FROM accounts WHERE id = ? AND connection_id IN (${PAYPAL_CONNECTIONS})`)
        .get(accountId);
}

/** Refuses any account that is not PayPal's; each write of this module is limited to PayPal accounts as well. */
export function requirePaypalAccount(db: Db, accountId: number): void {
    if (!isPaypalAccount(db, accountId)) throw new HttpError(404, "not_paypal", "Kein PayPal-Konto");
}

/**
 * A new account of a PayPal access takes counter bookings: PayPal never sends the debits it fetches
 * from current account or card, so the rules book them. Other accounts are left alone.
 */
export function acceptCountersIfPaypal(db: Db, accountId: number): void {
    db.prepare(`UPDATE accounts SET accepts_counters = 1 WHERE id = ? AND connection_id IN (${PAYPAL_CONNECTIONS})`).run(accountId);
}

/**
 * The rule drafts for a PayPal account (plans/paypal-belege.md, Baustein 1): its direct debits on a
 * current account (by mandate, which the user picks), its payments by card (the card the user picks)
 * and its payouts to a bank account. The first two book the counter booking in the PayPal account,
 * the third links the payout with the credit at the bank.
 */
/**
 * The payment a debit or card charge paid: the bank names the shop, PayPal books the payment up to
 * 13 days before (plans/herkunft-schritt-4b-5-6.md, B). Linked only where exactly one fits.
 */
const PAID_SEARCH = "konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1";

export function paypalTemplates(db: Db, accountId: number): PaypalTemplates {
    requirePaypalAccount(db, accountId);
    const account = db.prepare("SELECT name FROM accounts WHERE id = ?").get(accountId) as { name: string } | undefined;
    if (!account) throw notFound("Konto");
    const categoryId = neutralCategory(db);
    const name = (what: string) => `${account.name}: ${what}`.slice(0, 80);
    const templates: PaypalTemplate[] = [
        {
            key: "debits",
            name: name("Lastschriften"),
            query: "gegenseite:paypal <-0 mandat:",
            categoryId,
            accountIds: null,
            extracts: [{ id: "a", input: { field: "remittance" }, type: "pattern", pattern: "Ihr Einkauf bei {haendler:wort}" }],
            link: null,
            create: { accountId, matchQuery: PAID_SEARCH },
            gap: "mandate",
        },
        {
            key: "card",
            name: name("Kreditkarte"),
            query: "paypal",
            categoryId,
            accountIds: [],
            extracts: [{ id: "a", input: { field: "party" }, type: "pattern", pattern: "PAYPAL \\*{haendler:wort}" }],
            link: null,
            create: { accountId, matchQuery: PAID_SEARCH },
            gap: "accounts",
        },
        {
            key: "payouts",
            name: name("Auszahlungen"),
            query: `umsatzart:"${PAYOUT_TEXT}"`,
            categoryId,
            accountIds: [accountId],
            extracts: [],
            link: { query: `konto:anders gegenseite:paypal abstand>=0 abstand<=${PAYOUT_DAYS}` },
            create: null,
            gap: null,
        },
    ];
    const rules = (
        db.prepare("SELECT r.id FROM rules r JOIN rule_refs x ON x.rule_id = r.id WHERE x.role = 'create' AND x.account_id = ? ORDER BY r.position, r.id").all(accountId) as { id: number }[]
    ).map((r) => r.id);
    return { templates, rules };
}
