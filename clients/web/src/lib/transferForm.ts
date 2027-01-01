// The transfer form between draft and bank: how a draft or a sent transfer becomes the form, what
// a change touches, and the small texts of the history. Pure functions, no React.

import type { z } from "zod";
import {
    centsToInput,
    cleanIban,
    groupIban,
    parseAmount,
    remittanceText,
    SEPA_NAME_MAX,
    splitRemittance,
    toIsoDate,
    toTxQueryTarget,
    type Account,
    type AccountGroup,
    type ConnectorRecurrence,
    type StandingOrderChangeable,
    type Transfer,
    type TransferAccount as TransferAccountSchema,
    type TransferExecution,
    type TxQueryTarget,
} from "@mbm/shared";
import { dateText, fmt } from "./format";
import { accountPathOf } from "./querytarget";
import { dayOptions, earliestFirstRun, EXEC_FIELD, emptyForm, executionsOf, kindLabel, recurrenceOfForm, rhythmOptions, rhythmText, STATUS_LABEL, type Tone, type TransferForm } from "./transfer";
import type { OrderRef, TransferDraft } from "./ui";

/** An account the user may send from, as the server lists it. */
export type TransferAccount = z.infer<typeof TransferAccountSchema>;

/** A saved payee or a counterparty from the bookings, as the form takes it over. */
export type PayeePick = { name: string; iban: string; bic: string | null };

/** The ID of each form field, so an error can be shown at it and focused. */
export const FIELD_ID: Record<keyof TransferForm, string> = {
    kind: "tr-kind", toAccountId: "tr-to", accountId: "tr-acc", payeeName: "tr-name", payeeIban: "tr-iban", payeeBic: "tr-bic", amount: "tr-amount", remittance: "tr-purpose", storedRemittance: "tr-purpose", instant: "tr-instant", pin: "tr-pin",
    execution: "tr-exec", date: EXEC_FIELD.date, unit: EXEC_FIELD.rhythm, every: EXEC_FIELD.rhythm, executionDay: EXEC_FIELD.rhythm, firstDate: EXEC_FIELD.first, lastDate: EXEC_FIELD.last,
};

/** The first standing order the account's rules allow: monthly if offered, on the 1st. */
export function defaultRhythm(account: TransferAccount | undefined, today?: string): Pick<TransferForm, "unit" | "every" | "executionDay" | "firstDate"> {
    const rules = account?.orderRules?.standing;
    const first = rhythmOptions(rules)[0] ?? { unit: "month" as const, every: 1 };
    const executionDay = dayOptions(first.unit, rules)[0]?.value ?? 1;
    return { unit: first.unit, every: first.every, executionDay, firstDate: rules ? earliestFirstRun(rules, { unit: first.unit, executionDay }, today) : "" };
}

/** The execution an account can do: the asked one if it may, else its first. */
export function executionFor(account: TransferAccount | undefined, wanted: TransferExecution): TransferExecution {
    const allowed = executionsOf(account);
    return allowed.includes(wanted) ? wanted : (allowed[0] ?? "now");
}

/** The form for a draft: a new transfer, a prefilled one, or the change of an order. */
export function formOf(d: TransferDraft | null, accounts: TransferAccount[], today?: string): TransferForm {
    const account = accounts.find((a) => a.id === d?.accountId) ?? accounts[0];
    // A change starts from the order as it is, or from what was sent last time ("Ändern und neu senden")
    const prev = d?.change?.previous;
    const src = { payeeName: d?.payeeName ?? prev?.payeeName, payeeIban: d?.payeeIban ?? prev?.payeeIban, payeeBic: d?.payeeBic ?? prev?.payeeBic, amount: d?.amount ?? prev?.amount, remittance: d?.remittance ?? prev?.remittance };
    const r: ConnectorRecurrence | null | undefined = d?.recurrence ?? prev?.recurrence;
    const execution: TransferExecution = d?.change ? (d.change.kind === "standing" ? "standing" : "date") : executionFor(account, d?.execution ?? "now");
    return {
        ...emptyForm(account ? String(account.id) : ""),
        accountId: d?.change ? String(d.accountId ?? "") : account ? String(account.id) : "",
        payeeName: (src.payeeName ?? "").slice(0, SEPA_NAME_MAX),
        payeeIban: src.payeeIban ? groupIban(src.payeeIban) : "",
        payeeBic: src.payeeBic ?? "",
        amount: src.amount ? centsToInput(src.amount) : "",
        remittance: splitRemittance(src.remittance ?? ""),
        ...(src.remittance ? { storedRemittance: src.remittance } : {}),
        instant: execution === "now" && !!account?.instant && (!!d?.instant || !account.transfer),
        execution,
        date: d?.executionDate ?? prev?.executionDate ?? "",
        ...(r ? { unit: r.unit, every: r.every, executionDay: r.executionDay, firstDate: r.firstDate, lastDate: r.lastDate ?? "" } : defaultRhythm(account, today)),
    };
}

/** The value of "Überweisung" where a new transfer goes: to anyone, not to an own account. */
export const TO_ANYONE = "transfer";

/** The bank accounts a rebooking can go to, in the order given (that of the sidebar): open, with an IBAN, not the one it comes from. */
export const toAccountOptions = (accounts: readonly Account[], fromId: string): Account[] =>
    accounts.filter((a) => a.connectionId !== null && a.closedOn === null && a.iban !== null && String(a.id) !== fromId);

/**
 * The payee of a rebooking: the account's IBAN, its holder as the bank reports it, else the name
 * last used for that IBAN (a saved payee), else none, to be entered.
 */
export function rebookPayee(to: Account, payees: readonly { name: string; iban: string }[] = []): Pick<TransferForm, "payeeName" | "payeeIban" | "payeeBic"> {
    const iban = cleanIban(to.iban ?? "");
    const name = to.owner ?? payees.find((p) => cleanIban(p.iban) === iban)?.name ?? "";
    return { payeeName: name.slice(0, SEPA_NAME_MAX), payeeIban: groupIban(iban), payeeBic: "" };
}

/** The form as a rebooking to `to`, its payee taken from the account. */
export const rebookTo = (f: TransferForm, to: Account, payees?: readonly { name: string; iban: string }[]): TransferForm => ({ ...f, kind: "rebook", toAccountId: String(to.id), ...rebookPayee(to, payees) });

/** The form as a transfer to anyone: a payee taken from an own account goes. */
export const transferToAnyone = (f: TransferForm): TransferForm => (f.kind === "transfer" ? f : { ...f, kind: "transfer", toAccountId: "", payeeName: "", payeeIban: "", payeeBic: "" });

/** The order as it was, in the fields of the form: to tell what a change touches. */
export function changedFields(f: TransferForm, prev: OrderRef["previous"]): { label: string; before: string; after: string }[] {
    const out: { label: string; before: string; after: string }[] = [];
    const add = (label: string, before: string, after: string) => before !== after && out.push({ label, before, after });
    add("Empfänger", prev.payeeName, f.payeeName.trim());
    add("IBAN", groupIban(prev.payeeIban), groupIban(cleanIban(f.payeeIban)));
    add("Betrag", fmt(prev.amount), fmt(parseAmount(f.amount) ?? 0));
    add("Verwendungszweck", prev.remittance, remittanceText(f.remittance, f.storedRemittance));
    if (prev.executionDate) add("Ausführung", dateText(prev.executionDate), f.date ? dateText(f.date) : "");
    if (prev.recurrence) add("Turnus", rhythmText(prev.recurrence), rhythmText(recurrenceOfForm(f)));
    return out;
}

const ALL_CHANGEABLE: StandingOrderChangeable = { payeeAccount: true, payeeName: true, amount: true, remittance: true, firstDate: true, unit: false, every: true, executionDay: true, lastDate: true };

/** What a change may touch: all of a scheduled transfer, of a standing order what the bank allows. */
export function changeableOf(change: OrderRef | undefined, account: TransferAccount | undefined): StandingOrderChangeable | null {
    if (!change) return null;
    if (change.kind === "scheduled") return ALL_CHANGEABLE;
    return account?.orderRules?.standingChange?.changeable ?? ALL_CHANGEABLE;
}

/** The kind of order a transfer created, changed or deleted. */
export const orderKindOf = (t: Pick<Transfer, "execution">): "standing" | "scheduled" => (t.execution === "standing" ? "standing" : "scheduled");

/** A transfer as a form again; a change stays a change of the same order. */
export const draftOf = (t: Transfer): TransferDraft => ({
    accountId: t.accountId,
    payeeName: t.payeeName,
    payeeIban: t.payeeIban,
    payeeBic: t.payeeBic,
    amount: t.amount,
    remittance: t.remittance,
    instant: t.instant,
    execution: t.execution,
    executionDate: t.executionDate,
    recurrence: t.recurrence,
    ...(t.action === "change" && t.orderId !== null && t.previous ? { change: { kind: orderKindOf(t), orderId: t.orderId, previous: t.previous, nextDate: null } } : {}),
});

/** The day a transfer was started, in the browser's time zone. */
export const localDate = (ts: string): string => toIsoDate(new Date(ts));

/** A transfer as the search of the history sees it: as an expense, on the local day it was made. */
export function transferTarget(t: Transfer, accounts: readonly Account[], groups: readonly AccountGroup[]): TxQueryTarget {
    const { path, number, ident } = accountPathOf(t.accountId, accounts, groups);
    const kind = kindLabel(t);
    return toTxQueryTarget({
        counterparty: t.payeeName,
        remittance: t.remittance,
        bookingText: kind,
        iban: t.payeeIban,
        amount: -t.amount,
        category: "",
        categoryPath: [],
        uncategorized: false,
        accountPath: path,
        accountNumber: number,
        accountIdent: ident,
        bookingDate: localDate(t.createdAt),
        // What the row shows besides; a plain transfer does not name its kind there
        extra: [STATUS_LABEL[t.status], t.execution === "now" ? "" : kind, t.createdByName],
    });
}

/** The colour of a transfer's state in the history. */
export const statusTone = (t: Pick<Transfer, "status">): Tone =>
    t.status === "executed" ? "ok" : t.status === "rejected" || t.status === "failed" ? "bad" : t.status === "unknown" || t.status === "awaiting_vop_confirm" ? "warn" : "neutral";

/** A transfer's state as the tone of `Status`. */
export const statusToneOf = (t: Pick<Transfer, "status">): "ok" | "warn" | "bad" | "off" => {
    const tone = statusTone(t);
    return tone === "neutral" ? "off" : tone;
};
