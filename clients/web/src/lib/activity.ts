// How the log shows what an entry changed: the raw values of
// a change as text, amounts apart (they hide with the amounts).

import { activityFieldLabel, type ActivityAccount, type ActivityChange, type ActivityValue, type FundingSource } from "@mbm/shared";
import { dateText } from "./format";
import { SOURCE_NAME } from "./funding";

/** A value as shown: a text, an amount in cents, or nothing. */
export type Shown = { text: string } | { cents: number } | { none: true };

const NONE: Shown = { none: true };

const ROLE_NAME: Record<string, string> = { refund: "Erstattung", repayment: "Rückzahlung", entry: "Ausgleich" };

/** `<role>:<source or none>[:open]` as the server writes the origin of a payment. */
function fundingText(value: string): string {
    const [role, source, open] = value.split(":");
    const name = source && source !== "none" ? (SOURCE_NAME[source as FundingSource] ?? source) : "keine";
    const text = role === "payment" ? name : role && ROLE_NAME[role] ? `${ROLE_NAME[role]}${source !== "none" ? ` (${name})` : ""}` : value;
    return open ? `${text}, Vorschlag` : text;
}

/** An account of the log: its name and, where known, its ident. */
export const accountText = (a: ActivityAccount): string => (a.ident === null ? a.name : `${a.name} (${a.ident})`);

export function shownValue(field: string, value: ActivityValue): Shown {
    if (value === null) return NONE;
    if (field === "amount" && typeof value === "number") return { cents: value };
    if ((field === "bookingDate" || field === "valueDate") && typeof value === "string") return { text: dateText(value) };
    if (field === "status") return { text: value === "pending" ? "vorgemerkt" : "gebucht" };
    if ((field === "counterpartyEdit" || field === "remittanceEdit") && value === false) return { text: "Wert der Bank" };
    if (field === "funding" && typeof value === "string") return { text: fundingText(value) };
    if (typeof value === "boolean") return { text: value ? "ja" : "nein" };
    if (typeof value === "object") return { text: accountText(value) };
    if (value === "") return { text: "leer" };
    return { text: String(value) };
}

/** One line of a change: a field with its value before and after, or a statement of its own. */
export type ChangeLine = { label: string; before: Shown; after: Shown } | { label: string; statement: string };

export function changeLine(c: ActivityChange): ChangeLine {
    if (c.field === "purged") return { label: "Zustand", statement: "endgültig gelöscht" };
    if (c.field === "deleted") return { label: "Zustand", statement: c.after === true ? "gelöscht" : "wiederhergestellt" };
    if (c.field === "paid") return { label: "Bezahlt", statement: c.after === true ? "mit der Zahlung verknüpft" : "von der Zahlung gelöst" };
    return { label: activityFieldLabel(c.field), before: shownValue(c.field, c.before), after: shownValue(c.field, c.after) };
}

/** A new booking (it had no booking day before): only its values are shown. */
export const isCreation = (changes: readonly ActivityChange[]): boolean => changes.some((c) => c.field === "bookingDate" && c.before === null);
