// The expected balance of the coming days: the balance today, what is known or comes every month on
// its day, and for everything else an amount per day from the past year and the mean of twelve
// months. Of the past year only what the year before had on the same days as well. Pure: everything comes in as a parameter, "today" included, so that the same bookings
// always give the same line.

import { dayNumber as toDay, isoOfDay as toIso } from "./dates.js";
import { isBankingDay, toBankingDay } from "./orders.js";

export const FORECAST_DAYS = 30;
/** Days of bookings that are read at most: three years, for series and for the year before the last. */
export const FORECAST_HISTORY_DAYS = 1125;

const YEAR = 365;
/** An account needs so many days of bookings before the rest is worked out (13 weeks). */
const MIN_HISTORY = 91;
/** How much of the rest comes from the same days of the past year; the mean gives the other part. */
const PAST_YEAR_SHARE = 0.5;
const LARGE_MONTHS = 1;
const GROWTH = { min: 0.8, max: 1.25 };
/** The rest of days not fetched yet is made up for, for at most so many days. */
const MAX_GAP_DAYS = 14;
/** A payment may be late by so many banking days before its date is given up. */
const MAX_LATE = 5;
const SAME = { days: 5, amount: 0.2 };

export interface ForecastBooking {
    id: number;
    accountId: number;
    date: string;
    amount: number;
    /** Not in the balances of the accounts yet: it counts on its day, or on the first day of the forecast if that has passed. */
    pending?: boolean;
    /** What tells the payments of one contract from others, see `seriesKey`; "" if nothing does. */
    key: string;
    iban: string | null;
    name: string;
    /** The own account the money came from or went to, by its IBAN or a linked booking. */
    ownAccountId: number | null;
}

export interface ForecastAccount {
    id: number;
    /** At the end of the day the forecast starts: with the bookings up to `start`, without those dated later and without pending ones. */
    balance: number;
    /** Up to which day the bookings are known. */
    asOf: string;
    /** Day of the first booking; null without any. */
    first: string | null;
}

export type KnownSource = "booking" | "pending" | "scheduled" | "standing" | "transfer";

/** A payment that is certain: its date already on a banking day, the amount with its sign. */
export interface ForecastKnown {
    accountId: number;
    date: string;
    amount: number;
    iban: string | null;
    name: string;
    /** The own account on the other side; between two accounts of the forecast nothing changes. */
    ownAccountId: number | null;
    source: KnownSource;
}

export interface ForecastInput {
    today: string;
    /**
     * The day the forecast starts, when the newest booking is dated after today: the bank books a transfer of today
     * often for tomorrow, and its balance holds it already. The booked bookings up to it are in the balances of the accounts.
     */
    start?: string;
    accounts: readonly ForecastAccount[];
    /**
     * Bookings of these accounts, without deleted ones, returns with what they gave back and balance adjustments.
     * Those dated after today count as known and must not be in `known` as well.
     */
    bookings: readonly ForecastBooking[];
    /** Orders and sent transfers; may reach back before today, what has been booked is left out. */
    known: readonly ForecastKnown[];
}

export interface ForecastItem {
    accountId: number;
    date: string;
    amount: number;
    name: string;
    source: KnownSource | "series";
}

export interface ForecastPoint {
    date: string;
    balance: number;
}

/** The rest in cents per day, over the accounts that have enough bookings for it. */
export interface ForecastRest {
    perDay: number;
    mean: number;
    /** With the growth of a year; null while no account reaches back far enough. */
    pastYear: number | null;
    /** The same without the growth. */
    pastYearPlain: number | null;
    /**
     * What of the past year was left out, with the growth: a turn of those days that the year before did not have
     * on the same days, such as a short trip. Null while no account reaches back two years.
     */
    pastYearOneOff: number | null;
    /** What it changes over all days, with those not fetched yet. */
    total: number;
    /** Accounts too young to say. */
    missing: number[];
}

export interface Forecast {
    start: { date: string; balance: number };
    /** Empty without accounts. */
    points: ForecastPoint[];
    items: ForecastItem[];
    rest: ForecastRest;
    lowest: { date: string; balance: number };
}

/** For tests and simulations; the app uses the defaults. */
export interface ForecastOptions {
    pastYearShare?: number;
    /** A single booking above so many average months of the rest is left out of it. */
    largeMonths?: number;
}

// ---------- Days ----------

const DAY = 86_400_000;

/** The day `dayOfMonth` (at most its last) of the month `month`, counted in months since year 0. */
function dayIn(month: number, dayOfMonth: number): number {
    const year = Math.floor(month / 12);
    const month0 = month - year * 12;
    const last = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
    return Date.UTC(year, month0, Math.min(dayOfMonth, last)) / DAY;
}
const monthOf = (day: number): number => {
    const d = new Date(day * DAY);
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
};
const dayOfMonth = (day: number): number => new Date(day * DAY).getUTCDate();

/** Banking days after `from` up to `to`. */
function bankingDays(from: number, to: number): number {
    let n = 0;
    for (let d = from + 1; d <= to; d++) if (isBankingDay(toIso(d))) n++;
    return n;
}

// ---------- Values ----------

const sum = (values: readonly number[]): number => values.reduce((s, v) => s + v, 0);
function median(values: readonly number[]): number {
    const s = [...values].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}
const close = (a: number, b: number, part: number): boolean => Math.sign(a) === Math.sign(b) && Math.abs(a - b) <= part * Math.max(Math.abs(a), Math.abs(b));

/** Lower case, letters only: "REWE SAGT DANKE. 4711" and "Rewe sagt Danke 0815" are the same. */
export const plainName = (name: string): string => name.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();

/** What the payments of a contract have in common: the mandate, else the IBAN, else the name. */
export function seriesKey(b: { creditorId: string; mandateId: string; iban: string | null; name: string }): string {
    if (b.creditorId && b.mandateId) return `m:${b.creditorId}|${b.mandateId}`.toLowerCase();
    if (b.iban) return `i:${b.iban}`.toLowerCase();
    const name = plainName(b.name);
    return name ? `n:${name}` : "";
}

// ---------- Payments of every month ----------

interface Hit {
    booking: ForecastBooking;
    day: number;
}
interface Series {
    accountId: number;
    key: string;
    hits: Hit[];
    /** Bookings of the group that belong to no series; one may stand for a date that was paid in another amount. */
    others: Hit[];
}

/** Between two payments of a month; weekends and holidays move both. */
const MONTH_GAP = { min: 24, max: 38 };

/** Whether `hits`, one a month, are the same payment: their days within `days`, the amounts within `part` of their median. */
function regular(hits: readonly Hit[], days: number, part: number | null): boolean {
    for (let i = 1; i < hits.length; i++) {
        const gap = hits[i]!.day - hits[i - 1]!.day;
        if (gap < MONTH_GAP.min || gap > MONTH_GAP.max) return false;
    }
    const first = hits[0]!.day;
    const off = hits.map((h, i) => h.day - dayIn(monthOf(first) + i, dayOfMonth(first)));
    if (Math.max(...off) - Math.min(...off) > 2 * days) return false;
    if (part === null) return true;
    const mid = median(hits.map((h) => h.booking.amount));
    return hits.every((h) => Math.abs(h.booking.amount - mid) <= part * Math.abs(mid));
}

/** The hits of `list` that belong to a payment of every month, at any time. */
function fixedIn(list: readonly Hit[]): Hit[] {
    const fixed = new Set<Hit>();
    const mark = (n: number, days: number, part: number | null) => {
        for (let i = 0; i + n <= list.length; i++) {
            const window = list.slice(i, i + n);
            if (regular(window, days, part)) for (const h of window) fixed.add(h);
        }
    };
    mark(3, 5, 0.2);
    mark(6, 3, null);
    return list.filter((h) => fixed.has(h));
}

/** Splits into lists of the same amount, for several contracts with one counterparty. */
function byAmount(list: readonly Hit[]): Hit[][] {
    const out = new Map<number, Hit[]>();
    for (const h of list) {
        const same = out.get(h.booking.amount);
        if (same) same.push(h);
        else out.set(h.booking.amount, [h]);
    }
    return [...out.values()];
}

function seriesOf(bookings: readonly ForecastBooking[]): Series[] {
    const groups = new Map<string, Hit[]>();
    for (const booking of bookings) {
        if (!booking.key || booking.amount === 0) continue;
        const id = `${booking.accountId}|${booking.amount > 0 ? "+" : "-"}|${booking.key}`;
        const list = groups.get(id);
        const hit = { booking, day: toDay(booking.date) };
        if (list) list.push(hit);
        else groups.set(id, [hit]);
    }
    const out: Series[] = [];
    for (const group of groups.values()) {
        if (group.length < 3) continue;
        group.sort((a, b) => a.day - b.day);
        const found: Hit[][] = [];
        const take = (list: readonly Hit[]): Hit[] => {
            const hits = fixedIn(list);
            if (hits.length) found.push(hits);
            return hits;
        };
        let rest: Hit[] = group;
        // Several in a month: first the contracts, each with its own amount, which must not vary:
        // of the many amounts of a supermarket some are alike every month by chance
        if (group.some((h, i) => i > 0 && h.day - group[i - 1]!.day < MONTH_GAP.min)) {
            const taken = new Set(byAmount(group).flatMap(take));
            rest = group.filter((h) => !taken.has(h));
        }
        take(rest);
        const inSeries = new Set(found.flat());
        const others = group.filter((h) => !inSeries.has(h));
        for (const hits of found) out.push({ accountId: group[0]!.booking.accountId, key: group[0]!.booking.key, hits, others });
    }
    return out;
}

interface Rhythm {
    day: number;
    direction: 1 | -1;
}

/** Banking days next to a day, kept: the search for a rhythm asks for the same few days again and again. */
const moved = { forward: new Map<number, number>(), back: new Map<number, number>() };
function bankingDayFrom(day: number, direction: 1 | -1): number {
    const known = direction === 1 ? moved.forward : moved.back;
    let found = known.get(day);
    if (found === undefined) known.set(day, (found = toDay(toBankingDay(toIso(day), direction))));
    return found;
}
const planned = (r: Rhythm, month: number): number => bankingDayFrom(dayIn(month, r.day), r.direction);

/** The month whose date is closest to `day`. */
function termOf(r: Rhythm, day: number): { month: number; off: number } {
    const m = monthOf(day);
    let best = { month: m, off: Infinity };
    for (const month of [m, m - 1, m + 1]) {
        const off = Math.abs(planned(r, month) - day);
        if (off < best.off) best = { month, off };
    }
    return best;
}

/** The day of the month, and where it moves on a weekend, that fits the last payments best. */
function rhythmOf(hits: readonly Hit[]): Rhythm {
    const last = hits.slice(-6);
    // Salaries come before a weekend rather than after it, debits after it
    const directions: (1 | -1)[] = last[0]!.booking.amount > 0 ? [-1, 1] : [1, -1];
    let best: Rhythm = { day: 1, direction: directions[0]! };
    let least = Infinity;
    for (const direction of directions) {
        for (const day of new Set(last.flatMap((h) => [-3, -2, -1, 0, 1, 2, 3].map((o) => dayOfMonth(h.day + o))))) {
            const r = { day, direction };
            const off = sum(last.map((h) => termOf(r, h.day).off));
            if (off < least || (off === least && direction === best.direction && day > 28 && day > best.day)) {
                least = off;
                best = r;
            }
        }
    }
    return best;
}

/** Unchanged lately: the last amount, so that a new price counts at once; else the middle of the last six. */
function amountOf(hits: readonly Hit[]): number {
    const last = hits.slice(-6).map((h) => h.booking.amount);
    const [a, b] = [last.at(-1)!, last.at(-2) ?? last.at(-1)!];
    return close(a, b, 0.05) ? a : Math.round(median(last));
}

/** The dates of a series from today on; one that is late comes on the day after the start (`next`). */
function upcoming(s: Series, today: number, next: number, asOf: number, end: number): ForecastItem[] {
    const past = s.hits.filter((h) => h.day <= today);
    // Ended long ago: two payments in other amounts may stand for it, but no more
    if (past.length === 0 || past.at(-1)!.day < asOf - 5 * 31) return [];
    const r = rhythmOf(past);
    const amount = amountOf(past);
    const last = past.at(-1)!;
    const later = s.others.filter((h) => h.day > last.day);
    const paid = (term: number): boolean => later.some((h) => Math.abs(h.day - term) <= 10 && close(h.booking.amount, amount, 0.35));
    const out: ForecastItem[] = [];
    let missed = 0;
    for (let month = termOf(r, last.day).month + 1; ; month++) {
        const term = planned(r, month);
        if (term > end) break;
        if (paid(term)) {
            missed = 0;
            continue;
        }
        if (term <= asOf && bankingDays(term, asOf) > MAX_LATE) {
            if (++missed >= 2) return [];
            continue;
        }
        out.push({ accountId: s.accountId, date: toIso(Math.max(term, next)), amount, name: last.booking.name, source: "series" });
    }
    return out;
}

// ---------- Transfers between the accounts ----------

/** Both sides of transfers between the accounts, which change nothing in their sum. */
function ownTransfers(bookings: readonly ForecastBooking[], ids: ReadonlySet<number>): Set<number> {
    const bySide = new Map<string, ForecastBooking[]>();
    for (const b of bookings) {
        const side = `${b.accountId}|${b.amount}`;
        const list = bySide.get(side);
        if (list) list.push(b);
        else bySide.set(side, [b]);
    }
    const out = new Set<number>();
    for (const b of bookings) {
        if (out.has(b.id) || b.ownAccountId === null || b.ownAccountId === b.accountId || !ids.has(b.ownAccountId)) continue;
        const day = toDay(b.date);
        const other = bySide
            .get(`${b.ownAccountId}|${-b.amount}`)
            ?.find((o) => !out.has(o.id) && (o.ownAccountId === null || o.ownAccountId === b.accountId) && Math.abs(toDay(o.date) - day) <= 4);
        // Without the other side the money did leave the accounts
        if (!other) continue;
        out.add(b.id);
        out.add(other.id);
    }
    return out;
}

// ---------- The rest ----------

interface RestBooking {
    accountId: number;
    day: number;
    amount: number;
    large: boolean;
}

/** Marks what is larger than an average month of its account and direction, such as a car. */
function markLarge(rest: RestBooking[], accounts: readonly ForecastAccount[], months: number): void {
    for (const a of accounts) {
        if (a.first === null) continue;
        const end = toDay(a.asOf);
        const days = Math.min(2 * YEAR, end - toDay(a.first) + 1);
        for (const sign of [1, -1]) {
            const own = rest.filter((b) => b.accountId === a.id && Math.sign(b.amount) === sign);
            const month = (sum(own.filter((b) => b.day > end - days).map((b) => Math.abs(b.amount))) / Math.max(days, 1)) * 30;
            for (const b of own) b.large = Math.abs(b.amount) > months * month;
        }
    }
}

/** Amount per day of one account and direction; null without enough bookings. */
function restOf(
    own: readonly RestBooking[],
    a: ForecastAccount,
    today: number,
    share: number,
): { perDay: number; mean: number; pastYear: number | null; plain: number | null; oneOff: number | null } | null {
    if (a.first === null) return null;
    const end = toDay(a.asOf);
    const history = end - toDay(a.first) + 1;
    if (history < MIN_HISTORY) return null;
    /** Sum of the days after `from` up to `to`. */
    const between = (from: number, to: number): number => sum(own.filter((b) => b.day > from && b.day <= to).map((b) => b.amount));
    const days = Math.min(YEAR, history);
    const year = between(end - days, end);
    const mean = year / days;
    if (history < YEAR) return { perDay: mean, mean, pastYear: null, plain: null, oneOff: null };
    const twoYears = history >= 2 * YEAR;
    const before = twoYears ? between(end - 2 * YEAR, end - YEAR) : 0;
    const growth = before === 0 ? 1 : Math.min(GROWTH.max, Math.max(GROWTH.min, year / before));
    /** The same days as the next ones, `years` ago, per day. */
    const window = (years: number): number => between(today - years * YEAR, today - years * YEAR + FORECAST_DAYS) / FORECAST_DAYS;
    let plain = window(1);
    let oneOff: number | null = null;
    if (twoYears) {
        // Of the turn of those days above or below the mean only what the year before had as well: Christmas
        // comes again, a short trip not
        const last = plain - mean;
        const earlier = window(2) - before / YEAR;
        const kept = Math.sign(last) === Math.sign(earlier) ? Math.sign(last) * Math.min(Math.abs(last), Math.abs(earlier)) : 0;
        oneOff = (last - kept) * growth;
        plain = mean + kept;
    }
    const pastYear = plain * growth;
    return { perDay: (1 - share) * mean + share * pastYear, mean, pastYear, plain, oneOff };
}

// ---------- The forecast ----------

const samePayee = (a: { iban: string | null; name: string }, b: { iban: string | null; name: string }): boolean =>
    a.iban && b.iban ? a.iban === b.iban : plainName(a.name) !== "" && plainName(a.name) === plainName(b.name);

export function forecast(input: ForecastInput, options: ForecastOptions = {}): Forecast {
    const { pastYearShare = PAST_YEAR_SHARE, largeMonths = LARGE_MONTHS } = options;
    const today = toDay(input.today);
    const end = today + FORECAST_DAYS;
    // The first day of the forecast comes after the start; bookings up to the start are in the balances
    const first = Math.max(today, input.start ? toDay(input.start) : today);
    const next = first + 1;
    const accounts = new Map(input.accounts.map((a) => [a.id, a]));
    const ids = new Set(accounts.keys());
    const inner = ownTransfers(input.bookings, ids);
    const bookings = input.bookings.filter((b) => ids.has(b.accountId) && !inner.has(b.id));
    const series = seriesOf(bookings);

    // Certain first: what is booked for later, then orders that have not been booked yet
    const items: ForecastItem[] = [];
    const taken: { accountId: number; day: number; amount: number; iban: string | null; name: string }[] = [];
    const same = (a: { accountId: number; amount: number; iban: string | null; name: string }, aDay: number, b: typeof a, bDay: number): boolean =>
        a.accountId === b.accountId && Math.abs(aDay - bDay) <= SAME.days && close(a.amount, b.amount, SAME.amount) && samePayee(a, b);
    for (const b of bookings) {
        const day = toDay(b.date);
        if (day <= today) continue;
        taken.push({ ...b, day });
        if (!b.pending && day > first && day <= end) items.push({ accountId: b.accountId, date: b.date, amount: b.amount, name: b.name, source: "booking" });
    }
    // Every pending one, transfers between the accounts as well: the other side may be booked and in a balance already
    for (const b of input.bookings) {
        const day = Math.max(toDay(b.date), next);
        if (b.pending && ids.has(b.accountId) && day <= end) items.push({ accountId: b.accountId, date: toIso(day), amount: b.amount, name: b.name, source: "pending" });
    }
    const recent = bookings.filter((b) => toDay(b.date) >= today - 30).map((b) => ({ b, day: toDay(b.date) }));
    const used = new Set<number>();
    for (const source of ["transfer", "scheduled", "standing"] as const) {
        for (const k of input.known) {
            if (k.source !== source || !ids.has(k.accountId) || (k.ownAccountId !== null && ids.has(k.ownAccountId))) continue;
            const day = toDay(k.date);
            // An order due before the last fetch has run, or the bank would have kept it
            if (day > end || (source !== "transfer" && day < toDay(accounts.get(k.accountId)!.asOf))) continue;
            const booked = recent.find(({ b, day: d }) => !used.has(b.id) && same(b, d, k, day));
            if (booked) {
                used.add(booked.b.id);
                continue;
            }
            taken.push({ ...k, day });
            items.push({ accountId: k.accountId, date: toIso(Math.max(day, next)), amount: k.amount, name: k.name, source });
        }
    }

    const orders = input.known.filter((k) => k.source === "standing");
    const ordered = (b: { accountId: number; amount: number; iban: string | null; name: string }): boolean =>
        orders.some((k) => k.accountId === b.accountId && close(k.amount, b.amount, SAME.amount) && samePayee(k, b));
    for (const s of series) {
        const { booking } = s.hits.at(-1)!;
        // The order says when it runs next, or that it has ended
        if (ordered(booking)) continue;
        for (const item of upcoming(s, today, next, toDay(accounts.get(s.accountId)!.asOf), end)) {
            const day = toDay(item.date);
            const match = taken.findIndex((t) => same({ ...item, iban: booking.iban }, day, t, t.day));
            if (match >= 0) taken.splice(match, 1);
            else items.push(item);
        }
    }
    items.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);

    const fixed = new Set(series.flatMap((s) => s.hits.map((h) => h.booking.id)));
    const rest: RestBooking[] = [];
    for (const b of bookings) {
        const day = toDay(b.date);
        if (day <= today && !fixed.has(b.id) && !ordered(b)) rest.push({ accountId: b.accountId, day, amount: b.amount, large: false });
    }
    markLarge(rest, input.accounts, largeMonths);
    const counted = rest.filter((b) => !b.large);

    const perDay = new Map<number, number>();
    const total: ForecastRest = { perDay: 0, mean: 0, pastYear: null, pastYearPlain: null, pastYearOneOff: null, total: 0, missing: [] };
    for (const a of input.accounts) {
        for (const sign of [1, -1]) {
            const r = restOf(counted.filter((b) => b.accountId === a.id && Math.sign(b.amount) === sign), a, today, pastYearShare);
            if (!r) {
                if (sign === 1) total.missing.push(a.id);
                continue;
            }
            perDay.set(a.id, (perDay.get(a.id) ?? 0) + r.perDay);
            total.perDay += r.perDay;
            total.mean += r.mean;
            if (r.pastYear !== null) total.pastYear = (total.pastYear ?? 0) + r.pastYear;
            if (r.plain !== null) total.pastYearPlain = (total.pastYearPlain ?? 0) + r.plain;
            if (r.oneOff !== null) total.pastYearOneOff = (total.pastYearOneOff ?? 0) + r.oneOff;
        }
    }

    const ready = input.accounts.filter((a) => perDay.has(a.id));

    const onDay = new Map<number, number>();
    for (const i of items) onDay.set(toDay(i.date), (onDay.get(toDay(i.date)) ?? 0) + i.amount);
    const start = { date: toIso(first), balance: sum(input.accounts.map((a) => a.balance)) };
    let balance = start.balance;
    // Days that have passed but are not fetched yet
    for (const a of ready) total.total += perDay.get(a.id)! * Math.min(MAX_GAP_DAYS, Math.max(0, today - toDay(a.asOf)));
    balance += total.total;
    total.total += total.perDay * Math.max(0, end - first);
    const points: ForecastPoint[] = [];
    let lowest = start;
    for (let day = next; day <= end && input.accounts.length > 0; day++) {
        balance += total.perDay + (onDay.get(day) ?? 0);
        const point = { date: toIso(day), balance: Math.round(balance) };
        points.push(point);
        if (point.balance < lowest.balance) lowest = { date: point.date, balance: point.balance };
    }
    return { start, points, items, rest: total, lowest };
}
