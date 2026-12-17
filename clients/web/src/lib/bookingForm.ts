// The booking forms (dialogs/Booking.tsx): a booking by hand, and the change of one from the bank or
// a file. Their values as typed and the checks before saving, by field id in the order of the form.

import { centsToInput, isValidIsoDate, parseAmount, todayIso, type Transaction } from "@mbm/shared";
import { shownParty, shownPurpose } from "./format";
import type { FieldErrors } from "./fields";

export const MAX_PARTY = 140;
export const MAX_PURPOSE = 400;

/** A booking by hand as typed. */
export interface BookingValues {
    accountId: string;
    dir: "out" | "in";
    amount: string;
    date: string;
    name: string;
    purpose: string;
    pending: boolean;
}

/** A booking from the bank or a file as typed: amount, date and the texts shown instead of its own. */
export type TxEditValues = Pick<BookingValues, "dir" | "amount" | "date" | "name" | "purpose">;

export const emptyBooking = (accountId: number | undefined, today = todayIso()): BookingValues => ({
    accountId: accountId === undefined ? "" : String(accountId),
    dir: "out",
    amount: "",
    date: today,
    name: "",
    purpose: "",
    pending: false,
});

/** The fields as a booking shows them: its adjusted texts where it has them. */
export const bookingValuesOf = (tx: Transaction): BookingValues => ({
    accountId: String(tx.accountId),
    ...txEditValuesOf(tx),
    pending: tx.status === "pending",
});

export const txEditValuesOf = (tx: Transaction): TxEditValues => ({
    dir: tx.amount < 0 ? "out" : "in",
    amount: centsToInput(Math.abs(tx.amount)),
    date: tx.bookingDate,
    name: shownParty(tx),
    purpose: shownPurpose(tx),
});

/** A new booking needs more than 0; a change may set the amount to 0. */
function amountProblem(amount: string, zero: boolean): string | undefined {
    const c = parseAmount(amount);
    if (c !== null && (zero ? c >= 0 : c > 0)) return undefined;
    return zero ? "Bitte einen Betrag eingeben." : "Bitte einen Betrag größer als 0 eingeben.";
}

const dateProblem = (date: string): string | undefined => (isValidIsoDate(date) ? undefined : "Bitte ein Datum wählen.");
const tooLong = (text: string, max: number): string | undefined => (text.length > max ? `Höchstens ${max} Zeichen.` : undefined);

/** Errors of a booking by hand; `editing` allows an amount of 0. */
export function checkBooking(v: BookingValues, editing: boolean): FieldErrors {
    const name = v.name.trim();
    return {
        "bk-acc": v.accountId ? undefined : "Bitte ein Konto wählen.",
        "bk-amount": amountProblem(v.amount, editing),
        "bk-date": dateProblem(v.date),
        "bk-name": name ? tooLong(name, MAX_PARTY) : "Bitte eine Gegenseite angeben.",
        "bk-purpose": tooLong(v.purpose, MAX_PURPOSE),
    };
}

/** Errors of the change of a booking from the bank or a file; an emptied text is allowed. */
export function checkTxEdit(v: TxEditValues): FieldErrors {
    return {
        "tx-amount": amountProblem(v.amount, true),
        "tx-date": dateProblem(v.date),
        "tx-name": tooLong(v.name, MAX_PARTY),
        "tx-purpose": tooLong(v.purpose, MAX_PURPOSE),
    };
}
