// From the answers of the VW Bank to the connector contract (plans/vwbank-konnektor.md, D5). The
// connector only reads: every account reports all payments and orders as not offered.

import type { ConnectorAccount, ConnectorAccountCapabilities, ConnectorBalance, ConnectorTransaction } from "@mbm/shared";
import { berlinDay } from "./berlin.js";
import { VwBankError } from "./http.js";
import type { VwAccount, VwCashflow, VwPaymentNote } from "./schemas.js";

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const orNull = (v: unknown): string | null => text(v) || null;

/**
 * An amount of the bank in cents: text with a dot ("1234.56", "0.5"), or a number. Read as text,
 * never through floating point. Null if it is no amount.
 */
export function decimalToCents(value: string | number | null | undefined): number | null {
    const s = typeof value === "number" ? (Number.isFinite(value) ? value.toFixed(2) : "") : text(value);
    const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) return null;
    const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
    return m[1] ? -cents : cents;
}

// ---------- Accounts ----------

/** Names for the categories the bank sends, used when an account has no product name. */
const CATEGORY_NAME: Record<string, string> = { CallMoneyAccount: "Tagesgeld", SavingAccount: "Festgeld" };

/** Holder names from `Owners`: text, or an object with a name in one of the usual fields. */
export function ownerNames(owners: readonly unknown[] | null | undefined): string {
    const names = (owners ?? []).map((o) => {
        if (typeof o === "string") return text(o);
        if (!o || typeof o !== "object") return "";
        const r = o as Record<string, unknown>;
        return text(r.Name) || text(r.FullName) || text(r.DisplayName) || [text(r.FirstName), text(r.LastName)].filter(Boolean).join(" ");
    });
    return [...new Set(names.filter(Boolean))].join(", ");
}

export const accountCurrency = (currency: string | null | undefined): string => {
    const c = text(currency).toUpperCase();
    return /^[A-Z]{3}$/.test(c) ? c : "EUR";
};

const normIban = (v: unknown): string | null => text(v).replace(/\s/g, "").toUpperCase() || null;

/** Nothing but reading: no transfers, no orders, neither listing nor writing them. */
export const READ_ONLY: ConnectorAccountCapabilities = Object.freeze({
    balance: true,
    transactions: true,
    cardTransactions: false,
    transfer: false,
    instantTransfer: false,
    standingOrders: false,
    scheduledTransfers: false,
    standingOrdersTan: false,
    scheduledTransfersTan: false,
    payeeVerification: false,
    createScheduledTransfer: false,
    changeScheduledTransfer: false,
    deleteScheduledTransfer: false,
    createStandingOrder: false,
    changeStandingOrder: false,
    deleteStandingOrder: false,
    orderRules: null,
    restatesBookings: false,
});

/** Tagesgeld and Festgeld are savings; the bank has more, all of them read the same way. */
export function connectorAccount(a: VwAccount): ConnectorAccount {
    const iban = normIban(a.Iban);
    const accountNumber = text(a.AccountNumber);
    return {
        accountNumber,
        subAccount: "",
        iban,
        bic: orNull(a.Bic),
        externalId: iban ?? accountNumber,
        name: text(a.ProductName) || CATEGORY_NAME[a.Category] || "VW Bank",
        owner: ownerNames(a.Owners),
        currency: accountCurrency(a.Currency),
        kind: "savings",
        capabilities: { ...READ_ONLY },
    };
}

// ---------- Balances ----------

export function connectorBalance(a: VwAccount, today: string): ConnectorBalance | null {
    const booked = decimalToCents(a.Balance);
    if (booked === null) return null;
    const account = connectorAccount(a);
    return {
        externalId: account.externalId,
        booked,
        currency: account.currency,
        date: berlinDay(a.DateOfAccountBalance) ?? today,
        pending: null,
        available: null,
        creditLine: null,
    };
}

// ---------- Transactions ----------

/** The text of a note: the fields beside `Type` that hold text (the probe confirms which one it is). */
export function noteText(note: VwPaymentNote): string {
    return Object.entries(note)
        .filter(([k, v]) => k !== "Type" && typeof v === "string")
        .map(([, v]) => text(v))
        .filter(Boolean)
        .join(" ");
}

const notesOf = (t: VwCashflow, type: string): string[] => (t.PaymentNotes ?? []).filter((n) => text(n.Type).toLowerCase() === type.toLowerCase()).map(noteText).filter(Boolean);

const CASHFLOW = "POST /CashFlowService/cashflow/list/get";

/** One side of a booking in cents, without sign; 0 when it is empty. An amount it cannot read throws. */
function sideCents(value: VwCashflow["CreditAmount"], field: string): number {
    if (value === null || value === undefined || (typeof value === "string" && text(value) === "")) return 0;
    const cents = decimalToCents(value);
    if (cents === null) throw new VwBankError("site_changed", `${CASHFLOW}: unexpected answer at CashflowList[].${field}.`);
    return Math.abs(cents);
}

/**
 * One booking. Exactly one of credit and debit holds an amount; the sign comes from which one. An
 * entry that does not fit throws `site_changed`: half a fetch is never delivered.
 */
export function connectorTransaction(t: VwCashflow, currency: string): ConnectorTransaction {
    const bookingDate = berlinDay(t.PostingDate);
    if (!bookingDate) throw new VwBankError("site_changed", `${CASHFLOW}: unexpected answer at CashflowList[].PostingDate.`);
    const creditCents = sideCents(t.CreditAmount, "CreditAmount");
    const debitCents = sideCents(t.DebitAmount, "DebitAmount");
    if (creditCents !== 0 && debitCents !== 0) throw new VwBankError("site_changed", `${CASHFLOW}: a booking with both credit and debit.`);
    const ref = t.ReferenceAccount;
    return {
        bookingDate,
        valueDate: berlinDay(t.ValueDate),
        amount: debitCents !== 0 ? -debitCents : creditCents,
        currency,
        status: "booked",
        counterpartyName: text(ref?.AccountHolder),
        ultimateParty: "",
        counterpartyIban: normIban(ref?.Iban),
        counterpartyBic: orNull(ref?.Bic),
        counterpartyAccount: text(ref?.AccountNumber),
        counterpartyBankCode: text(ref?.BankCode),
        remittance: notesOf(t, "Standard").join(" "),
        endToEndId: notesOf(t, "EndToEndReference")[0] ?? null,
        customerReference: null,
        mandateId: orNull(t.MandateId),
        creditorId: orNull(t.UniqueCreditorId),
        bookingText: text(t.TransactionTypeDescription),
        // The bank has no reference of its own per booking: doubles are found by the fingerprint.
        bankReference: null,
        isReturn: false,
        returnReason: "",
        replaces: null,
        transfer: null,
        declined: null,
        refund: false,
        voided: null,
        raw: { format: "vwbank", data: t },
    };
}

/** All bookings of one answer from `from` on (the bank may send a day more than asked for). */
export function connectorTransactions(list: readonly VwCashflow[], currency: string, from?: string): ConnectorTransaction[] {
    return list.map((t) => connectorTransaction(t, currency)).filter((t) => !from || t.bookingDate >= from);
}
