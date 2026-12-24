import type { Transaction } from "@mbm/shared";
import { fromIsoDate, todayIso, addDaysIso } from "@mbm/shared";

export { formatCents as fmt, formatSignedCents as fmtSigned } from "@mbm/shared";

// Dates on screen take one of these forms:
//   day heading   dayLabel   "Heute", "Gestern", "Mittwoch, 18. November"   lists grouped by day
//   full          dateText   "18.11.2026"                                     the default, in rows and sentences
//   short         shortDay   "18.11." this year, else "18.11.2025"           a date as side note in a tight row
//   with time     dateTime   "20.11.2026, 10:29"                              fetched at, as of, log
//   axis          shortDate  "25. Okt."                                       chart axes
//   margin        marginDay  ["18", "Mi"], another month ["28", "Okt"]          first booking of a day
//   tile          chipDate   ["18", "NOV"]                                    only dates still to come
const fDay = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" });
const fDayYear = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fDate = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const fDM = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit" });
const fShort = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" });
const fTime = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const dateText = (iso: string): string => fDate.format(fromIsoDate(iso));
/** "18.11." without the year; on screen use shortDay, which adds the year when it is not this one. */
export const dayMonth = (iso: string): string => fDM.format(fromIsoDate(iso));
/** "18.11." in the year of `today`, else "18.11.2025". */
export const shortDay = (iso: string, today = todayIso()): string => (iso.slice(0, 4) === today.slice(0, 4) ? fDM.format(fromIsoDate(iso)) : fDate.format(fromIsoDate(iso)));
export const shortDate = (iso: string): string => fShort.format(fromIsoDate(iso));
const fMonthYear = new Intl.DateTimeFormat("de-DE", { month: "short", year: "numeric" });
export const monthYear = (iso: string): string => fMonthYear.format(fromIsoDate(iso));
const fMonthYearShort = new Intl.DateTimeFormat("de-DE", { month: "short", year: "2-digit" });
/** "Nov. 26" (chart axis). */
export const monthYearShort = (iso: string): string => fMonthYearShort.format(fromIsoDate(iso));
const fMonthYearLong = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" });
/** "November 2026". */
export const monthYearLong = (iso: string): string => fMonthYearLong.format(fromIsoDate(iso));
/** "Q4 2026". */
export const quarterLabel = (iso: string): string => `Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1} ${iso.slice(0, 4)}`;
/** "2026". */
export const yearLabel = (iso: string): string => iso.slice(0, 4);
export const dateTime = (ts: string): string => fTime.format(new Date(ts));

/** "Heute", "Gestern", else "Montag, 10. November" (with the year when it is not this year). */
export function dayLabel(iso: string, today = todayIso()): string {
    if (iso === today) return "Heute";
    if (iso === addDaysIso(today, -1)) return "Gestern";
    const d = fromIsoDate(iso);
    return iso.slice(0, 4) === today.slice(0, 4) ? fDay.format(d) : fDayYear.format(d);
}

const fWeekday = new Intl.DateTimeFormat("de-DE", { weekday: "short" });
const fMonthShort = new Intl.DateTimeFormat("de-DE", { month: "short" });
/** Day in the margin of a list: ["18", "Mi"], in another month than `today` ["28", "Okt"]. Below the head of a month `today` is the day itself. */
export function marginDay(iso: string, today = todayIso()): [string, string] {
    const d = fromIsoDate(iso);
    return [String(d.getDate()), (iso.slice(0, 7) === today.slice(0, 7) ? fWeekday : fMonthShort).format(d).replace(".", "")];
}

/** Cents as "1.234 €" (whole euros, for chart axes), in one piece. Halves round away from zero, and what rounds to
 *  nothing has no sign: −0,50 € is "−1 €", −0,40 € is "0 €" (as MBMCore, scripts/parity). */
export function shortEuro(cents: number): string {
    const euros = Math.round(Math.abs(cents) / 100);
    return (cents < 0 && euros > 0 ? "−" : "") + new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(euros) + "\u00a0€";
}

/** An estimate: "870 €", rounded to ten euros, small ones to one. */
export function roughly(cents: number): string {
    const step = Math.abs(cents) < 10_000 ? 100 : 1000;
    return shortEuro(Math.round(cents / step) * step + 0);
}

/** Big amount with smaller decimals: ["4.812", ",37 €"]. */
export function splitAmount(cents: number): [string, string] {
    const s = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(cents) / 100);
    const at = s.lastIndexOf(",");
    return [(cents < 0 ? "−" : "") + s.slice(0, at), `${s.slice(at)} €`];
}

/** A size of files: "12,3 MB", small ones "840 KB". */
export function fileSize(bytes: number): string {
    const n = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
    return bytes < 1024 * 1024 ? `${n.format(Math.max(1, Math.round(bytes / 1024)))}\u00a0KB` : `${n.format(bytes / (1024 * 1024))}\u00a0MB`;
}

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A list cut short by the server: it shows the newest `shown` of `count` (`what` in the dative plural). */
export const truncatedText = (shown: number, count: number, what = "Umsätzen"): string => {
    const n = new Intl.NumberFormat("de-DE");
    return `Gezeigt werden die neuesten ${n.format(shown)} von ${n.format(count)} ${what}.`;
};

/**
 * Who a booking is with, as lists and titles show it: the ultimate party (e.g. the shop of a card
 * payment whose counterparty is the processing bank), else the counterparty.
 */
export const partyName = (tx: { counterpartyName: string; ultimateParty: string }): string => tx.ultimateParty || tx.counterpartyName;

type WithEdits = { counterpartyName: string; ultimateParty: string; remittance: string; edits: Transaction["edits"] };

/** The counterparty to show: the adjusted text, else the bank's. Transfers always use the bank's. */
export const shownParty = (tx: WithEdits): string => tx.edits.counterparty?.value ?? partyName(tx);

/** The purpose to show: the adjusted text, else the bank's. */
export const shownPurpose = (tx: WithEdits): string => tx.edits.remittance?.value ?? tx.remittance;
