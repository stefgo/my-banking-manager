// Runs the pure functions of the web client that MBMCore repeats in Swift on invented inputs and writes
// what they return to clients/apple/Tests/MBMCoreTests/Fixtures/parity/<topic>.json. ParityTests.swift
// gives MBMCore the same inputs and expects the same results. With --check it only compares and fails
// when a file is out of date (CI), so a change on the web side shows up in the Swift tests.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addDaysIso, groupIban, type Account, type AccountGroup, type ForecastResponse } from "@mbm/shared";
import { dateText, fmt, fmtSigned, monthYearShort, shortDate, shortEuro } from "../../clients/web/src/lib/format";
import { comingDates } from "../../clients/web/src/lib/info";
import { chipDate } from "../../clients/web/src/lib/orders";
import { groupSeries, periodOf } from "../../clients/web/src/lib/seriesGroups";
import { accountsInScope, groupRows, groupSubtree, hasBalance, scopeName, sumBalance, type GroupCardConfig } from "../../clients/web/src/lib/tree";
import { forecastFlags } from "../../clients/web/src/pages/overview/forecast";
import { periodBounds, type Period } from "../../clients/web/src/pages/overview/period";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const target = path.join(root, "clients/apple/Tests/MBMCoreTests/Fixtures/parity");

// ---------- Amounts ----------

const CENTS = [0, 1, 5, 99, 100, -1, -5, -100, 250, -12_345, 123_456, -123_456, 100_000_000, -987_654_321];
/** Around the rounding to whole euros: halves, and small amounts that round to nothing. */
const SHORT_CENTS = [...CENTS, 49, 50, 51, -40, -49, -50, -51, 149, 150, -149, -150, -250, 25_000_000];

const money = {
    format: CENTS.map((cents) => ({ cents, plain: fmt(cents), signed: fmtSigned(cents) })),
    short: SHORT_CENTS.map((cents) => ({ cents, text: shortEuro(cents) })),
    iban: ["DE00123456780000000000", "de00 1234 5678 0000 0000 00", "AT001234500000000000", "DE0012"].map((iban) => ({ iban, text: groupIban(iban) })),
};

// ---------- Days ----------

/** One day per month, month ends, leap days and turns of the year. */
const DAYS = [
    "2026-01-01", "2026-02-14", "2026-03-31", "2026-04-05", "2026-05-01", "2026-06-15", "2026-07-04", "2026-08-31",
    "2026-09-09", "2026-10-25", "2026-11-30", "2026-12-31", "2028-02-29", "2027-03-14", "2025-12-01",
];
const SHIFTS = [-400, -366, -365, -31, -1, 0, 1, 28, 29, 31, 365];

const days = {
    days: DAYS.map((day) => ({
        day,
        short: dateText(day),
        axis: shortDate(day),
        monthAxis: monthYearShort(periodOf(day, "month").start),
        chip: chipDate(day),
        monthStart: periodOf(day, "month").start,
        monthEnd: periodOf(day, "month").end,
    })),
    shifts: DAYS.flatMap((day) => SHIFTS.map((by) => ({ day, by, result: addDaysIso(day, by) }))),
};

// ---------- Balance chart by month ----------

/** Daily balances from `from` to `to`, each from the day before by `step`. */
function run(from: string, to: string, start: number, step: (i: number) => number): { date: string; balance: number }[] {
    const out: { date: string; balance: number }[] = [];
    let balance = start;
    for (let d = from, i = 0; d <= to; d = addDaysIso(d, 1), i++) {
        out.push({ date: d, balance });
        balance += step(i);
    }
    return out;
}

const SERIES: Record<string, { date: string; balance: number }[]> = {
    empty: [],
    oneDay: [{ date: "2026-05-17", balance: -1 }],
    cutAtBothEnds: run("2026-01-30", "2026-03-02", 100, (i) => (i % 2 === 0 ? 101 : -100)),
    wholeMonths: run("2026-04-01", "2026-06-30", 0, () => 0).map((p, i) => ({ ...p, balance: (i % 7) * 333 - 1000 })),
    leapFebruary: run("2028-01-15", "2028-03-15", -50_000, (i) => (i % 3 === 0 ? 1 : 0)),
    halves: [
        { date: "2026-07-01", balance: 1 },
        { date: "2026-07-02", balance: 2 },
        { date: "2026-08-01", balance: -1 },
        { date: "2026-08-02", balance: -2 },
        { date: "2026-09-30", balance: -3 },
        { date: "2026-09-30", balance: 0 },
    ],
    yearTurn: run("2026-11-20", "2027-02-10", 123_456, (i) => -((i * 37) % 501)),
};

const series = Object.entries(SERIES).map(([name, points]) => ({
    name,
    points,
    months: groupSeries(points, "month").map(({ date, balance, partial }) => ({ date, balance, partial })),
}));

// ---------- Periods of the overview cards ----------

const PERIODS: Period[] = ["month", "lastMonth", "30", "90", "365"];
const TODAYS = ["2026-01-01", "2026-01-31", "2026-03-01", "2026-03-31", "2026-12-22", "2028-02-29", "2028-03-01"];

const periods = TODAYS.flatMap((today) => PERIODS.map((period) => ({ today, period, ...periodBounds(period, today) })));

// ---------- Forecast ----------

const forecastOf = (start: string, asOf: string | null) => ({ start: { date: start, balance: 0 }, asOf, rest: { missing: [], mean: 0, perDay: 0 } }) as unknown as ForecastResponse;

const forecast = [
    ["2026-12-22", null],
    ["2026-12-22", "2026-12-22"],
    ["2026-12-22", "2026-12-19"],
    ["2026-12-22", "2026-12-18"],
    ["2026-03-02", "2026-02-27"],
    ["2026-03-02", "2026-02-26"],
    ["2027-01-02", "2026-12-29"],
].map(([start, asOf]) => ({ start: start!, asOf: asOf ?? null, stale: forecastFlags(forecastOf(start!, asOf ?? null)).stale }));

// ---------- Groups and accounts ----------

type Dates = { key: string; date: string; amount: number | null; balance: boolean }[];
const date = (key: string, d: string, amount: number | null = null, balance = false) => ({ key, date: d, amount, balance });

/** An invented tree: a main group with two subgroups, one of them holding only a closed account, and groups without any. */
const GROUPS: { id: number; parentId: number | null; position: number; name: string; dates: Dates }[] = [
    { id: 1, parentId: null, position: 1, name: "Privat", dates: [date("Steuer", "2026-12-28", -50_000), date("Stand", "2026-12-31", null, true)] },
    { id: 2, parentId: 1, position: 2, name: "Giro", dates: [] },
    { id: 3, parentId: 1, position: 1, name: "Sparen", dates: [date("Prämie", "2026-12-24", 1_000)] },
    { id: 4, parentId: null, position: 0, name: "Firma", dates: [date("Abschluss", "2026-12-23", null, true)] },
    { id: 5, parentId: 4, position: 0, name: "Alt", dates: [] },
    { id: 6, parentId: null, position: 2, name: "Leer", dates: [date("Leer", "2026-12-25")] },
    { id: 7, parentId: 6, position: 0, name: "Leer unten", dates: [] },
    { id: 8, parentId: 3, position: 0, name: "Tagesgeld", dates: [] },
];
const ACCOUNTS: { id: number; groupId: number | null; name: string; balance: number; closed: boolean; dates: Dates }[] = [
    { id: 11, groupId: 2, name: "Girokonto", balance: 123_456, closed: false, dates: [date("Miete", "2026-12-30", -90_000), date("Stand", "2026-12-23", null, true)] },
    { id: 12, groupId: 2, name: "Gemeinschaft", balance: -5_000, closed: false, dates: [] },
    { id: 13, groupId: 8, name: "Tagesgeld", balance: 1_000_000, closed: false, dates: [date("Zins", "2027-01-31", 250)] },
    { id: 14, groupId: 5, name: "Altes Konto", balance: 777, closed: true, dates: [date("Nie", "2026-12-23", 1)] },
    { id: 15, groupId: 4, name: "Firmenkonto", balance: 45_600, closed: false, dates: [date("Stand", "2026-12-23", null, true)] },
    { id: 16, groupId: null, name: "Ohne Gruppe", balance: 999, closed: false, dates: [date("Frei", "2026-12-22", 5)] },
];

const groups = GROUPS.map((g) => ({ ...g, info: { dates: g.dates } })) as unknown as AccountGroup[];
const accounts = ACCOUNTS.map((a) => ({ ...a, position: 0, closedOn: a.closed ? "2026-01-01" : null, info: { dates: a.dates } })) as unknown as Account[];

const SCOPES = ["all", "group:1", "group:2", "group:3", "group:4", "group:5", "group:6", "account:11", "account:14", "group:3,account:15", "group:5,account:16,group:2", "group:99", "account:99"];
const CONFIGS: GroupCardConfig[] = [
    { groupIds: null, rootGroupId: null, depth: 3, empty: "show", closed: "show" },
    { groupIds: null, rootGroupId: null, depth: 1, empty: "show", closed: "show" },
    { groupIds: null, rootGroupId: null, depth: 3, empty: "hide", closed: "hide" },
    { groupIds: null, rootGroupId: null, depth: 3, empty: "only", closed: "show" },
    { groupIds: null, rootGroupId: null, depth: 3, empty: "show", closed: "only" },
    { groupIds: null, rootGroupId: null, depth: 3, empty: "hide", closed: "show" },
    { groupIds: null, rootGroupId: 1, depth: 2, empty: "show", closed: "show" },
    { groupIds: null, rootGroupId: 1, depth: 1, empty: "show", closed: "show" },
    { groupIds: [8, 4], rootGroupId: 1, depth: 1, empty: "hide", closed: "hide" },
    { groupIds: [], rootGroupId: null, depth: 3, empty: "show", closed: "show" },
];
const COMING: { scope: string; from: string; days: number; count: number }[] = [
    { scope: "all", from: "2026-12-22", days: 30, count: 20 },
    { scope: "all", from: "2026-12-22", days: 30, count: 3 },
    { scope: "all", from: "2026-12-23", days: 1, count: 20 },
    { scope: "all", from: "2026-12-22", days: 60, count: 0 },
    { scope: "group:1", from: "2026-12-22", days: 60, count: 20 },
    { scope: "group:4", from: "2026-12-22", days: 30, count: 20 },
    { scope: "account:11,group:6", from: "2026-12-22", days: 30, count: 20 },
    { scope: "account:14", from: "2026-12-22", days: 30, count: 20 },
];

const tree = {
    groups: GROUPS,
    accounts: ACCOUNTS,
    subtrees: GROUPS.map((g) => ({ id: g.id, ids: groupSubtree(groups, g.id) })),
    scopes: SCOPES.map((scope) => {
        const accs = accountsInScope(scope, groups, accounts);
        return { scope, accountIds: accs.map((a) => a.id), sum: sumBalance(accs), hasBalance: hasBalance(accs), name: scopeName(scope, groups, accounts) };
    }),
    groupRows: CONFIGS.map((config) => ({
        config,
        rows: groupRows(groups, accounts, config).map((r) => ({ groupId: r.group.id, accountIds: r.accounts.map((a) => a.id), depth: r.depth })),
    })),
    coming: COMING.map((c) => ({
        ...c,
        dates: comingDates(c.scope, groups, accounts, c.from, c.days, c.count).map((d) => ({
            key: d.key,
            date: d.date,
            owner: d.owner.name,
            scope: `${d.owner.kind}:${d.owner.id}`,
            value: d.value,
        })),
    })),
};

// ---------- Write or check ----------

const files: Record<string, unknown> = { money, days, series, periods, forecast, tree };
const check = process.argv.includes("--check");
const stale: string[] = [];
if (!check) mkdirSync(target, { recursive: true });
for (const [topic, content] of Object.entries(files)) {
    const file = path.join(target, `${topic}.json`);
    const text = `${JSON.stringify(content, null, 4)}\n`;
    if (check) {
        if (!existsSync(file) || readFileSync(file, "utf8") !== text) stale.push(path.relative(root, file));
    } else {
        writeFileSync(file, text);
    }
}
if (stale.length > 0) {
    console.error(`Out of date, run npm run parity:\n  ${stale.join("\n  ")}`);
    process.exit(1);
}
if (!check) console.log(`Wrote ${Object.keys(files).length} files to ${path.relative(root, target)}`);
