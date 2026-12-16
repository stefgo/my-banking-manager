// The answers of the VW Bank's online banking, as far as the connector reads them. Taken from a
// recorded session (plans/vwbank-konnektor.md, Schritt 0), only fields and codes, no contents.
// Objects stay open: fields the bank adds do not break the fetch, missing or changed ones do.

import { z } from "zod";
import { VwBankError, type AllowedCall } from "./http.js";

/** Text, or null when the bank leaves it out. */
const OptText = z.string().nullish();

/** An amount: text with a dot ("1234.56"); a number is accepted as well. */
export const Decimal = z.union([z.string(), z.number()]);

export const StatusAnswer = z.looseObject({ Status: z.string() });
export type StatusAnswer = z.infer<typeof StatusAnswer>;

export const VwAccount = z.looseObject({
    /** CallMoneyAccount (Tagesgeld), SavingAccount (Festgeld), others possible. */
    Category: z.string(),
    /** Owner, or Disposal (power of attorney). */
    Ownership: z.string().nullish(),
    AccountNumber: z.string().min(1),
    Iban: OptText,
    Bic: OptText,
    ProductName: OptText,
    /** Holders: objects with CompleteName (often empty), FirstName, LastName; read leniently, the name is only a label. */
    Owners: z.array(z.unknown()).nullish(),
    Balance: Decimal.nullish(),
    DateOfAccountBalance: OptText,
    ContractExpirationDate: OptText,
    Currency: OptText,
});
export type VwAccount = z.infer<typeof VwAccount>;

export const AccountListAnswer = z.looseObject({ Accounts: z.array(VwAccount) });

export const VwReferenceAccount = z.looseObject({
    Iban: OptText,
    Bic: OptText,
    AccountNumber: OptText,
    BankCode: OptText,
    AccountHolder: OptText,
});

/**
 * One note of a booking: `Type` Standard is a line of the purpose, EndToEndReference the end-to-end
 * ID; the content is `Text`. Beside them the bank sends `Id` and `TypeDescription` (probe 2026-12-16).
 */
export const VwPaymentNote = z.looseObject({ Type: z.string().nullish(), Text: OptText });
export type VwPaymentNote = z.infer<typeof VwPaymentNote>;

export const VwCashflow = z.looseObject({
    PostingDate: z.string(),
    ValueDate: OptText,
    CreditAmount: Decimal.nullish(),
    DebitAmount: Decimal.nullish(),
    TransactionTypeDescription: OptText,
    ReferenceAccount: VwReferenceAccount.nullish(),
    PaymentNotes: z.array(VwPaymentNote).nullish(),
    MandateId: OptText,
    UniqueCreditorId: OptText,
    PaymentMethod: OptText,
});
export type VwCashflow = z.infer<typeof VwCashflow>;

export const CashflowAnswer = z.looseObject({
    StartBalance: Decimal.nullish(),
    EndBalance: Decimal.nullish(),
    CashflowList: z.array(VwCashflow),
});
export type CashflowAnswer = z.infer<typeof CashflowAnswer>;

/**
 * The answer of `call` in the form of `schema`, else `site_changed`. The message names the call and
 * the paths of the fields that do not fit, never a value of the answer.
 */
export function parseAnswer<T>(schema: z.ZodType<T>, json: unknown, call: AllowedCall): T {
    const result = schema.safeParse(json);
    if (result.success) return result.data;
    const paths = [...new Set(result.error.issues.map((i) => i.path.map((p) => (typeof p === "number" ? "[]" : String(p))).join(".").replaceAll(".[]", "[]") || "(answer)"))];
    throw new VwBankError("site_changed", `${call}: unexpected answer at ${paths.slice(0, 5).join(", ")}${paths.length > 5 ? " …" : ""}.`);
}

/** A status code of the bank fit for a message: a short word, never free text. */
export function safeCode(value: unknown): string {
    return typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(value) ? value : "(unknown)";
}
