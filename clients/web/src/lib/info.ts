// Own information (label/value pairs, a note and, for accounts and groups, dates) of accounts, groups
// and categories: the rows of the edit dialog, what goes back to the server, and the coming dates.

import { addDaysIso, centsToInput, isClosed, isValidIsoDate, parseAmount, scopeParts, type Account, type AccountGroup, type AccountScope, type Info, type InfoDate } from "@mbm/shared";
import { accountsInScope, groupSubtree, hasBalance, sumBooked } from "./tree";

export type InfoTarget = "account" | "group" | "category";

/** A row of the edit dialog; `id` keeps React keys stable while rows move. */
export interface InfoRow {
    id: number;
    key: string;
    value: string;
}

/** Information of any node; only accounts and groups have dates. */
export type AnyInfo = Info & { dates?: InfoDate[] };

export const hasInfo = (info: AnyInfo): boolean => info.attributes.length > 0 || info.notes.trim() !== "" || (info.dates?.length ?? 0) > 0;

let nextId = 1;
export const newRow = (key = "", value = ""): InfoRow => ({ id: nextId++, key, value });

export const rowsOf = (info: Info): InfoRow[] => info.attributes.map((a) => newRow(a.key, a.value));

/**
 * What the dialog saves: rows without label and value are dropped, a value without a label and a
 * label used twice (case ignored) are errors, keyed by row id.
 */
export function infoFromRows(rows: InfoRow[], notes: string): { info: Info; errors: Record<number, string> } {
    const errors: Record<number, string> = {};
    const seen = new Set<string>();
    const attributes: Info["attributes"] = [];
    for (const r of rows) {
        const key = r.key.trim();
        const value = r.value.trim();
        if (!key && !value) continue;
        if (!key) {
            errors[r.id] = "Bitte eine Bezeichnung eingeben.";
            continue;
        }
        const k = key.toLocaleLowerCase("de");
        if (seen.has(k)) errors[r.id] = `„${key}“ gibt es schon.`;
        seen.add(k);
        attributes.push({ key, value });
    }
    return { info: { attributes, notes: notes.replace(/\s+$/, "") }, errors };
}

/** Moves the row at `from` to `to`. */
export function moveRow<T>(rows: T[], from: number, to: number): T[] {
    if (from === to || to < 0 || to >= rows.length) return rows;
    const out = [...rows];
    const [r] = out.splice(from, 1);
    out.splice(to, 0, r!);
    return out;
}

/** Labels used elsewhere, sorted, without those in `taken`. */
export function labelSuggestions(infos: Info[], taken: string[]): string[] {
    const skip = new Set(taken.map((k) => k.trim().toLocaleLowerCase("de")));
    const out = new Map<string, string>();
    for (const info of infos) {
        for (const a of info.attributes) {
            const k = a.key.toLocaleLowerCase("de");
            if (!skip.has(k) && !out.has(k)) out.set(k, a.key);
        }
    }
    return [...out.values()].sort((a, b) => a.localeCompare(b, "de"));
}

// ---------- Dates ----------

/** A date row of the edit dialog; the amount as typed, or the current balance in its place. */
export interface DateRow {
    id: number;
    key: string;
    date: string;
    amount: string;
    balance: boolean;
}

export const newDateRow = (key = "", date = "", amount = "", balance = false): DateRow => ({ id: nextId++, key, date, amount, balance });

export const dateRowsOf = (dates: InfoDate[]): DateRow[] => dates.map((d) => newDateRow(d.key, d.date, d.amount === null ? "" : centsToInput(d.amount), d.balance));

/** The field of a date row an error belongs to, and its text. */
export interface DateRowError {
    field: "key" | "date" | "amount";
    message: string;
}

/**
 * What the dialog saves of the dates: empty rows are dropped, the rest needs a label and a date and,
 * if given, an amount that reads as one; a row with the balance has no amount. Sorted by date (rows
 * of one day keep their order).
 */
export function datesFromRows(rows: DateRow[]): { dates: InfoDate[]; errors: Record<number, DateRowError> } {
    const errors: Record<number, DateRowError> = {};
    const dates: InfoDate[] = [];
    for (const r of rows) {
        const key = r.key.trim();
        const amountText = r.balance ? "" : r.amount.trim();
        if (!key && !r.date && !amountText && !r.balance) continue;
        const amount = amountText ? parseAmount(amountText) : null;
        if (!key) errors[r.id] = { field: "key", message: "Bitte eine Bezeichnung eingeben." };
        else if (!isValidIsoDate(r.date)) errors[r.id] = { field: "date", message: "Bitte ein Datum eingeben." };
        else if (amountText && amount === null) errors[r.id] = { field: "amount", message: "Bitte einen Betrag wie 1.234,56 eingeben." };
        else dates.push({ key, date: r.date, amount, balance: r.balance });
    }
    return { dates: dates.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), errors };
}

/** Labels of dates used elsewhere, sorted, once each. */
export function dateLabelSuggestions(infos: AnyInfo[]): string[] {
    const out = new Map<string, string>();
    for (const info of infos) {
        for (const d of info.dates ?? []) {
            const k = d.key.toLocaleLowerCase("de");
            if (!out.has(k)) out.set(k, d.key);
        }
    }
    return [...out.values()].sort((a, b) => a.localeCompare(b, "de"));
}

/** A date with the account or group it belongs to and what it shows: its amount, or the balance of today. */
export interface ComingDate extends InfoDate {
    owner: { kind: "account" | "group"; id: number; name: string };
    value: number | null;
}

/**
 * The current balance of an account or a group without pending bookings, the one dates with `balance` show: that of the
 * account, or the sum of the open accounts of the group and its subgroups; null for a closed account
 * and a group without an open account.
 */
export function currentBalance(owner: { kind: "account" | "group"; id: number }, groups: AccountGroup[], accounts: Account[]): number | null {
    const of = owner.kind === "account" ? accounts.filter((a) => a.id === owner.id) : accountsInScope(`group:${owner.id}`, groups, accounts);
    return hasBalance(of) ? sumBooked(of) : null;
}

/** What a date shows: its amount, the balance given, or nothing. */
export const dateValue = (d: InfoDate, balance: number | null): number | null => (d.balance ? balance : d.amount);

/**
 * Dates from `from` on, within `days` days, of the accounts and groups in `scope`: all of them;
 * each chosen group with its subgroups and their accounts; each chosen account. Closed accounts do not count.
 * Sorted by date, groups before accounts on the same day; at most `count`.
 */
export function comingDates(scope: AccountScope, groups: AccountGroup[], accounts: Account[], from: string, days: number, count: number): ComingDate[] {
    const to = addDaysIso(from, days);
    const groupIds = scope === "all" ? null : new Set(scopeParts(scope).flatMap((p) => (p.kind === "group" ? groupSubtree(groups, p.id) : [])));
    const owners: { kind: "account" | "group"; id: number; name: string; dates: InfoDate[] }[] = [
        ...groups.filter((g) => groupIds === null || groupIds.has(g.id)).map((g) => ({ kind: "group" as const, id: g.id, name: g.name, dates: g.info.dates })),
        ...accountsInScope(scope, groups, accounts)
            .filter((a) => !isClosed(a))
            .map((a) => ({ kind: "account" as const, id: a.id, name: a.name, dates: a.info.dates })),
    ];
    const out: ComingDate[] = [];
    for (const o of owners) {
        const coming = o.dates.filter((d) => d.date >= from && d.date <= to);
        if (coming.length === 0) continue;
        const balance = coming.some((d) => d.balance) ? currentBalance(o, groups, accounts) : null;
        for (const d of coming) out.push({ ...d, owner: { kind: o.kind, id: o.id, name: o.name }, value: dateValue(d, balance) });
    }
    // A stable sort keeps groups before accounts on the same day
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, count);
}
