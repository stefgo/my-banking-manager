// Made-up households to measure the forecast on: several years of bookings from a seed.

import { seriesKey, type ForecastBooking, type ForecastInput } from "../forecast.js";
import { toBankingDay } from "../orders.js";

export interface HouseholdKind {
    /** How much more is spent around Christmas and in summer, less at the start of the year; 0 for none. */
    season: number;
    /** Rise of prices and income per year. */
    growth: number;
    /** Single large expenses per month. */
    large: number;
    /** A new employer in the third year, a second salary, contracts that end and start. */
    changes: boolean;
    /** Groceries and shops at the same few merchants, as bank bookings are. */
    merchants: number;
    /** One purchase of 15,000 € in the third year. */
    car?: boolean;
    /** One to three short trips a year at any time: a few bookings within days, each below a month of everyday spending. */
    trips?: boolean;
    /** Such a trip every year in the same weeks of summer. */
    summer?: boolean;
}
export const PLAIN: HouseholdKind = { season: 0.3, growth: 0.03, large: 0.3, changes: true, merchants: 12 };

export interface Household {
    bookings: ForecastBooking[];
    /** Ids of the bookings that came every month by contract. */
    contracts: Set<number>;
    first: string;
    last: string;
}

const DAY = 86_400_000;
const START = Date.UTC(2022, 0, 1);
export const HOUSEHOLD_DAYS = 365 * 4 + 120;
const iso = (i: number): string => new Date(START + i * DAY).toISOString().slice(0, 10);
export const householdDay = iso;

/** Small seeded generator (mulberry32). */
export function random(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function household(seed: number, kind: HouseholdKind = PLAIN): Household {
    const rnd = random(seed * 7919 + 13);
    const between = (a: number, b: number): number => a + rnd() * (b - a);
    const normal = (): number => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    const raw: { date: string; amount: number; name: string; iban: string | null; mandate: string; contract: boolean }[] = [];
    const add = (date: string, amount: number, name: string, over: { iban?: string; mandate?: string; contract?: boolean } = {}) => {
        if (date >= iso(0) && date <= iso(HOUSEHOLD_DAYS - 1)) raw.push({ date, amount: Math.round(amount * 100), name, iban: over.iban ?? null, mandate: over.mandate ?? "", contract: over.contract ?? false });
    };
    const months: { year: number; month: number; n: number }[] = [];
    for (let n = 0; n < 12 * 5; n++) months.push({ year: 2022 + Math.floor(n / 12), month: (n % 12) + 1, n });
    const date = (year: number, month: number, day: number): string => {
        const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
        return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
    };

    // Salaries
    const salary = between(2200, 4800);
    const payday = [15, 25, 27, 28, 31][Math.floor(rnd() * 5)]!;
    const change = kind.changes && rnd() < 0.5 ? Math.floor(between(20, 36)) : Infinity;
    for (const m of months) {
        const level = salary * (1 + kind.growth) ** Math.floor(m.n / 12);
        if (m.n < change) add(toBankingDay(date(m.year, m.month, payday), -1), level * (1 + (m.month === 11 && payday === 27 ? 0.5 : 0)), "Arbeitgeber Alt", { iban: "DE01", contract: true });
        else add(toBankingDay(date(m.year, m.month, 30), -1), level * 1.12, "Arbeitgeber Neu", { iban: "DE02", contract: true });
    }
    if (kind.changes && rnd() < 0.4) {
        const from = Math.floor(between(6, 30));
        for (const m of months) if (m.n >= from) add(toBankingDay(date(m.year, m.month, 28), -1), salary * 0.35, "Minijob", { iban: "DE03", contract: true });
    }

    // Contracts of every month: rent, power, insurance, subscriptions; some end, some start later
    const contracts = [
        { name: "Vermieter", amount: salary * between(0.22, 0.32), day: 1 },
        { name: "Stadtwerke", amount: between(70, 180), day: 15 },
        { name: "Telefon", amount: between(25, 60), day: Math.floor(between(3, 24)) },
        { name: "Versicherung", amount: between(40, 160), day: 1 },
        { name: "Versicherung", amount: between(15, 35), day: 1 },
        { name: "Streaming", amount: between(8, 20), day: Math.floor(between(1, 28)) },
        { name: "Fitness", amount: between(20, 60), day: Math.floor(between(1, 28)) },
        { name: "Kredit", amount: between(100, 350), day: 30 },
    ];
    contracts.forEach((c, i) => {
        const from = kind.changes && i >= 5 && rnd() < 0.3 ? Math.floor(between(4, 30)) : 0;
        const to = kind.changes && i >= 5 && rnd() < 0.3 ? Math.floor(between(from + 6, 50)) : Infinity;
        const raise = Math.floor(rnd() * 12);
        for (const m of months) {
            if (m.n < from || m.n >= to) continue;
            const level = c.amount * (1 + kind.growth) ** Math.floor((m.n + raise) / 12);
            add(toBankingDay(date(m.year, m.month, c.day)), -level, c.name, { mandate: `M${c.name}`, contract: true });
        }
    });
    // A credit card settled every month, as much as was spent
    const card = rnd() < 0.5 ? between(150, 600) : 0;
    const cardDay = Math.floor(between(2, 28));

    // Not every month
    for (let k = 0; k < 4; k++) {
        const month = 1 + Math.floor(rnd() * 12);
        const amount = between(120, 700);
        for (const m of months) if (m.month === month) add(toBankingDay(date(m.year, m.month, 10 + k)), -amount * (1 + kind.growth) ** Math.floor(m.n / 12), `Jahresbeitrag ${"abcd"[k]}`, { mandate: `J${k}` });
    }
    const tax = between(30, 90);
    for (const m of months) if (m.month % 3 === 2) add(toBankingDay(date(m.year, m.month, 15)), -tax, "Rundfunk", { mandate: "R" });
    const refund = between(200, 1200);
    for (const m of months) if (m.month === 6) add(toBankingDay(date(m.year, m.month, Math.floor(between(3, 27)))), refund * between(0.6, 1.4), "Finanzamt", { iban: "DE09" });

    // Everyday life
    const perDay = (salary * between(0.24, 0.36)) / 30 - card / 60;
    const seasonOf = (month: number): number => 1 + kind.season * (({ 12: 1, 7: 0.7, 8: 0.5, 1: -0.5, 2: -0.4 } as Record<number, number>)[month] ?? 0);
    const cardOf = new Map<number, number>();
    for (let i = 0; i < HOUSEHOLD_DAYS; i++) {
        const day = new Date(START + i * DAY);
        const month = day.getUTCMonth() + 1;
        const factor = (1 + kind.growth) ** (i / 365) * seasonOf(month);
        const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
        const key = day.getUTCFullYear() * 12 + month;
        const visits = weekend ? 0 : rnd() < 0.35 ? 2 : rnd() < 0.75 ? 1 : 0;
        for (let v = 0; v < visits; v++) {
            const merchant = Math.floor(rnd() ** 2 * kind.merchants);
            add(iso(i), -(perDay / 0.72) * factor * Math.exp(0.8 * normal() - 0.32), `Markt ${"abcdefghijklmnopqrstuvwxyz"[merchant]}`);
        }
        cardOf.set(key, (cardOf.get(key) ?? 0) + (card / 30) * factor * Math.max(0, 1 + 0.8 * normal()));
        if (rnd() < kind.large / 30) add(iso(i), -between(300, 1800), `Anschaffung ${"abcdefgh"[Math.floor(rnd() * 8)]}`);
        if (rnd() < 0.02) add(iso(i), between(15, 120), "Erstattung");
    }
    if (card) for (const m of months) add(toBankingDay(date(m.year, m.month, cardDay)), -(cardOf.get(m.year * 12 + m.month - 1) ?? card), "Kartenabrechnung", { mandate: "K", contract: true });

    if (kind.car) add(iso(730 + Math.floor(rnd() * 365)), -15000, "Autohaus");

    // Trips draw from their own generator, so that the other households stay as they were
    const travel = random(seed * 104_729 + 7);
    const trip = (start: number) => {
        const n = 3 + Math.floor(travel() * 2);
        for (let k = 0; k < n; k++) add(iso(start + Math.floor(travel() * 5)), -(150 + travel() * 750) * (1 + kind.growth) ** (start / 365), ["Fluglinie", "Hotel", "Autovermietung", "Restaurant"][k]!);
    };
    if (kind.trips) for (let year = 0; year < 5; year++) for (let k = 1 + Math.floor(travel() * 3); k > 0; k--) trip(year * 365 + Math.floor(travel() * 360));
    if (kind.summer) {
        const start = 160 + Math.floor(travel() * 60);
        for (let year = 0; year < 5; year++) trip(year * 365 + start);
    }

    raw.sort((a, b) => a.date.localeCompare(b.date));
    const ids = new Set<number>();
    const bookings = raw.map((b, i): ForecastBooking => {
        if (b.contract) ids.add(i + 1);
        return {
            id: i + 1,
            accountId: 1,
            date: b.date,
            amount: b.amount,
            iban: b.iban,
            name: b.name,
            key: seriesKey({ creditorId: b.mandate ? "DE98ZZZ" : "", mandateId: b.mandate, iban: b.iban, name: b.name }),
            ownAccountId: null,
        };
    });
    return { bookings, contracts: ids, first: iso(0), last: iso(HOUSEHOLD_DAYS - 1) };
}

/** What was known of a household at the end of `today`, `days` days of it; the balance starts at 0. */
export function knownOn(h: Household, today: string, days = Infinity): ForecastInput {
    const from = days === Infinity ? "" : new Date(Date.parse(today) - (days - 1) * DAY).toISOString().slice(0, 10);
    const bookings = h.bookings.filter((b) => b.date <= today && b.date >= from);
    return { today, accounts: [{ id: 1, balance: 0, asOf: today, first: from > h.first ? from : h.first }], bookings, known: [] };
}
