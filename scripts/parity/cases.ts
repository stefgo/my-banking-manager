// Runs the pure functions of the web client that MBMCore repeats in Swift on invented inputs and writes
// what they return to clients/apple/Packages/MBMKit/Tests/MBMCoreTests/Fixtures/parity/<topic>.json. ParityTests.swift
// gives MBMCore the same inputs and expects the same results. With --check it only compares and fails
// when a file is out of date (CI), so a change on the web side shows up in the Swift tests.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    addDaysIso, centsToInput, completeAmountInput, groupIban, ibanProblem, isBankingDay, joinRemittance, needsBic, orderDateRange, parseAmount, recurrenceLabel, sepaCharsMessage,
    splitRemittance, standingOrderDates, toBankingDay, wrapRemittance, type Account, type AccountGroup, type ConnectorRecurrence, type ForecastResponse,
} from "@mbm/shared";
import { dateText, fmt, fmtSigned, monthYearShort, shortDate, shortEuro } from "../../clients/web/src/lib/format";
import { comingDates } from "../../clients/web/src/lib/info";
import { chipDate, orderRhythm, orderWrites } from "../../clients/web/src/lib/orders";
import { groupSeries, periodOf } from "../../clients/web/src/lib/seriesGroups";
import {
    checkTransfer, dateWithBankingDay, dayOptions, earliestFirstRun, emptyForm, EXECUTION_LABEL, executedTitle, executionChoicesOf, executionText, ibanAsTyped, kindLabel, nextRuns, rhythmOptions,
    rhythmText, STATUS_LABEL, VOP_VIEW, needsSecondConfirm, type TransferForm,
} from "../../clients/web/src/lib/transfer";
import { changeableOf, changedFields, defaultRhythm, formOf } from "../../clients/web/src/lib/transferForm";
import { accountsInScope, groupRows, groupSubtree, hasBalance, scopeName, sumBooked, type GroupCardConfig } from "../../clients/web/src/lib/tree";
import { forecastFlags } from "../../clients/web/src/pages/overview/forecast";
import { periodBounds, type Period } from "../../clients/web/src/pages/overview/period";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const target = path.join(root, "clients/apple/Packages/MBMKit/Tests/MBMCoreTests/Fixtures/parity");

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
const accounts = ACCOUNTS.map((a) => ({ ...a, bookedBalance: a.balance, position: 0, closedOn: a.closed ? "2026-01-01" : null, info: { dates: a.dates } })) as unknown as Account[];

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
        return { scope, accountIds: accs.map((a) => a.id), sum: sumBooked(accs), hasBalance: hasBalance(accs), name: scopeName(scope, groups, accounts) };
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

// ---------- Transfers ----------

/** The invented bank account of the standard's own example, and what can be wrong with an IBAN. */
const IBANS = [
    "DE89370400440532013000", "de89 3704 0044 0532 0130 00", "DE88370400440532013000", "DE8937040044053201300", "DE893704004405320130001", "", "D", "12", "XX12", "DE", "DEAB",
    "CH9300762011623852957", "GB29NWBK60161331926819", "AT611904300234573201", "FR1420041010050500013M02606", "FR142004101", "NO9386011117947", "ch93-0076.2011",
];
const TEXTS = [
    "", "Miete Dezember", "Größe & Söhne, Straße 5 (50%)", "Zeile mit Tab\tund „Anführung“", "Euro € und €", "Rechnung 4711/2026: Dachrinne, Regenrohr und Schneefanggitter am Haupthaus erneuert",
    "Donaudampfschifffahrtsgesellschaftskapitänspatent verlängert", "a b  c\nd\r\n\n e", "x".repeat(150), "Wort ".repeat(40), "é ñ",
];
const LINES = [["", "", "", ""], ["Miete", "", " Dezember ", ""], ["x".repeat(35), "y".repeat(35), "z".repeat(35), "w".repeat(35)], ["x".repeat(36), "", "", ""], ["a", "", "", "€"]];
const AMOUNTS = [
    "", "1", "1,1", "1,10", "1.234", "1.234,56", "1,234.56", "12.3", "12.30", "12.345", "1.234.567", "1.3.2026", "12.34,5", "1.234'567,00", "1234.567,00", "-5", "−5 €", "5-", "(12,00)", "+3", "abc", "1,234", "1,2,3", "0", "0,00", ",5", ".5", "5,", ",", "1'000,00",
    " 42 EUR ", "12,345", "999999999,99", "1000000000,00", "99999999999999999", "--5", "1 000,5", "()",
];
const RULES = {
    standing: { minDays: 2, maxDays: 400, months: [1, 2, 3, 6, 12], monthDays: [...Array.from({ length: 30 }, (_, i) => i + 1), 97, 99], weeks: [1, 2], weekDays: [1, 5] },
    monthsOnly: { minDays: 0, maxDays: 9999, months: [3], monthDays: [15], weeks: [], weekDays: [] },
};
const ORDER_TODAYS = ["2026-01-30", "2026-04-01", "2026-12-22", "2028-02-28"];
const rhythm = (unit: "month" | "week", every: number, executionDay: number, firstDate: string, lastDate: string | null = null): ConnectorRecurrence => ({ unit, every, executionDay, firstDate, lastDate });
const RHYTHMS = [
    rhythm("month", 1, 1, "2026-01-01"),
    rhythm("month", 1, 30, "2025-11-30"),
    rhythm("month", 1, 99, "2026-01-31"),
    rhythm("month", 2, 98, "2026-01-15"),
    rhythm("month", 3, 97, "2025-10-01", "2026-12-31"),
    rhythm("month", 12, 29, "2024-02-29"),
    rhythm("month", 5, 15, "2027-01-15"),
    rhythm("week", 1, 5, "2026-01-02"),
    rhythm("week", 2, 1, "2026-03-25", "2026-06-01"),
    rhythm("week", 3, 7, "2025-12-31"),
];
/** Every day of two turns of the year, the days around Easter 2026 to 2028, and May Day. */
const BANKING = [
    ...Array.from({ length: 14 }, (_, i) => addDaysIso("2026-12-22", i)), ...Array.from({ length: 7 }, (_, i) => addDaysIso("2026-04-02", i)),
    ...Array.from({ length: 7 }, (_, i) => addDaysIso("2027-03-25", i)), ...Array.from({ length: 6 }, (_, i) => addDaysIso("2028-04-13", i)), "2026-05-01", "2028-02-29",
];

const FORM: TransferForm = { ...emptyForm("1"), payeeName: "Erika Mustermann", payeeIban: "DE89 3704 0044 0532 0130 00", amount: "12,50" };
const FORMS: Partial<TransferForm>[] = [
    {},
    { accountId: "", payeeName: " ", payeeIban: "", amount: "" },
    { payeeName: "x".repeat(71) }, { payeeName: "Müller „Bau“" }, { payeeIban: "DE88370400440532013000" },
    { payeeIban: "CH93 0076 2011 6238 5295 7", payeeBic: "ubswchzh80a" }, { payeeIban: "CH93 0076 2011 6238 5295 7", payeeBic: "1234" }, { payeeBic: "1234" },
    { amount: "0" }, { amount: "-5" }, { amount: "1000000000,00" }, { amount: "999999999,99" },
    ...LINES.map((remittance) => ({ remittance })), { remittance: ["x".repeat(35), "y".repeat(35), "z".repeat(35), "w".repeat(33)] },
    { kind: "rebook", toAccountId: "2" }, { kind: "rebook", toAccountId: "2", payeeIban: "DE88370400440532013000", payeeName: "" },
    { execution: "date", date: "" }, { execution: "date", date: "2026-12-22" }, { execution: "date", date: "2026-12-23" }, { execution: "date", date: "2026-12-24" }, { execution: "date", date: "2028-12-24" },
    { execution: "standing" }, { execution: "standing", firstDate: "2027-01-01" }, { execution: "standing", firstDate: "2027-01-02" }, { execution: "standing", firstDate: "2026-12-01" },
    { execution: "standing", firstDate: "2027-01-01", every: 5 }, { execution: "standing", firstDate: "2027-01-31", executionDay: 31 }, { execution: "standing", firstDate: "2027-01-01", lastDate: "2026-12-30" },
    { execution: "standing", firstDate: "2027-01-01", lastDate: "2027-01-01" }, { execution: "standing", unit: "week", every: 2, executionDay: 5, firstDate: "2027-01-01" },
    { execution: "standing", unit: "week", every: 2, executionDay: 5, firstDate: "2027-01-02" },
];
const formRules = { scheduled: { minDays: 2, maxDays: 360 }, scheduledChange: null, standing: RULES.standing, standingChange: null };
/** Changing an order: its own rules, the first run it keeps, and what differs. */
const ALL_PARTS = { payeeAccount: true, payeeName: true, amount: true, remittance: true, firstDate: true, unit: false, every: true, executionDay: true, lastDate: true };
const changeRules = { ...formRules, scheduledChange: { minDays: 5, maxDays: 90 }, standingChange: { ...RULES.standing, minDays: 4, changeable: { ...ALL_PARTS, payeeAccount: false } } };
const PAYMENT = { bankOrderId: "S-1", payeeName: "Erika Mustermann", payeeIban: "DE89370400440532013000", payeeBic: null, amount: 1_250, remittance: "Miete Haus" };
const ORDERS_BEFORE = {
    standing: { ...PAYMENT, executionDate: null, recurrence: rhythm("month", 1, 1, "2024-01-01") },
    ultimo: { ...PAYMENT, executionDate: null, recurrence: rhythm("month", 4, 98, "2024-01-30", "2027-12-30") },
    scheduled: { ...PAYMENT, executionDate: "2027-01-15", recurrence: null },
};
const CHANGED: { order: keyof typeof ORDERS_BEFORE; over: Partial<TransferForm> }[] = [
    ...(["standing", "ultimo", "scheduled"] as const).map((order) => ({ order, over: {} })),
    { order: "standing", over: { amount: "13", payeeName: "Erika Musterfrau", remittance: ["Miete", "Garage", "", ""] } }, { order: "standing", over: { payeeIban: "CH93 0076 2011 6238 5295 7", amount: "" } },
    { order: "standing", over: { executionDay: 15 } }, { order: "standing", over: { firstDate: "2026-12-24" } }, { order: "standing", over: { firstDate: "2027-01-01" } }, { order: "standing", over: { firstDate: "2027-01-02" } },
    { order: "standing", over: { lastDate: "2026-12-22" } }, { order: "standing", over: { every: 3, lastDate: "2027-12-01", remittance: ["", "", "", ""] } }, { order: "ultimo", over: { every: 1, executionDay: 99 } },
    { order: "scheduled", over: { date: "2026-12-25" } }, { order: "scheduled", over: { date: "2026-12-28" } }, { order: "scheduled", over: { date: "2027-04-01" } }, { order: "scheduled", over: { date: "" } },
];
/** What the bank says of an order, and what the login may do. */
const WRITES = [{}, { bankOrderId: null }, { bankOrderId: "" }, { nextDate: null }, { canChange: false }, { canDelete: false }, { canChange: null, canDelete: null }].flatMap((over) =>
    (["standing", "scheduled"] as const).flatMap((kind) =>
        [null, { changeScheduled: true, deleteScheduled: false, changeStanding: false, deleteStanding: true }, { changeScheduled: true, deleteScheduled: true, changeStanding: true, deleteStanding: true }].map((account) => ({
            kind, account, bankOrderId: "S-1" as string | null, nextDate: "2027-01-01" as string | null, canChange: true as boolean | null, canDelete: true as boolean | null, ...over,
        })),
    ),
);
const ACCOUNTS_ALLOW = [
    { transfer: true, instant: true, scheduled: true, standing: true, orderRules: formRules },
    { transfer: true, instant: false, scheduled: true, standing: true, orderRules: null },
    { transfer: false, instant: true, scheduled: false, standing: true, orderRules: formRules },
    { transfer: false, instant: false, scheduled: false, standing: false, orderRules: formRules },
    { transfer: true, instant: false, scheduled: true, standing: true, orderRules: { ...formRules, standing: null } },
];
const EXECUTIONS = (["now", "date", "standing"] as const).flatMap((execution) => (execution === "now" ? [false, true] : [false]).map((instant) => ({ execution, instant })));

const transfer = {
    ibans: IBANS.map((iban) => ({ iban, problem: ibanProblem(iban), typed: ibanAsTyped(iban, iban.length).value, needsBic: needsBic(iban) })),
    texts: TEXTS.map((text) => ({ text, message: sepaCharsMessage(text), wrap: wrapRemittance(text), split: splitRemittance(text) })),
    lines: LINES.map((lines) => ({ lines, joined: joinRemittance(lines) })),
    amounts: AMOUNTS.map((text) => ({ text, cents: parseAmount(text), completed: completeAmountInput(text) })),
    inputs: CENTS.map((cents) => ({ cents, text: centsToInput(cents) })),
    bankingDays: BANKING.map((day) => ({ day, banking: isBankingDay(day), next: toBankingDay(day), text: dateWithBankingDay(day) })),
    rhythms: RHYTHMS.map((r) => ({
        recurrence: r,
        label: recurrenceLabel(r),
        text: rhythmText(r),
        runs: ORDER_TODAYS.map((today) => ({ today, year: standingOrderDates(r, today, addDaysIso(today, 366)), next: nextRuns(r, 3, today) })),
    })),
    rules: Object.values(RULES).map((rules) => ({
        rules,
        rhythms: rhythmOptions(rules),
        monthDays: dayOptions("month", rules),
        weekDays: dayOptions("week", rules),
        starts: ORDER_TODAYS.map((today) => ({
            today,
            ...orderDateRange(rules, today),
            first: earliestFirstRun(rules, { unit: "month", executionDay: 15 }, today),
            ultimo: earliestFirstRun(rules, { unit: "month", executionDay: 99 }, today),
            friday: earliestFirstRun(rules, { unit: "week", executionDay: 5 }, today),
            fresh: defaultRhythm({ orderRules: { ...formRules, standing: rules } } as unknown as Parameters<typeof defaultRhythm>[0], today),
        })),
    })),
    today: "2026-12-22",
    formRules,
    forms: FORMS.flatMap((over) => [false, true].map((pinRequired) => ({ over, pinRequired }))).map(({ over, pinRequired }) => {
        const form = { ...FORM, ...over };
        const problems = checkTransfer(form, pinRequired, formRules, "2026-12-22");
        return { form, pinRequired, problems: Object.fromEntries(Object.entries(problems).filter(([, v]) => v !== undefined)) };
    }),
    changeRules,
    changes: CHANGED.map(({ order, over }) => {
        const previous = ORDERS_BEFORE[order];
        const kind = previous.recurrence ? ("standing" as const) : ("scheduled" as const);
        const change = { kind, orderId: 1, previous, nextDate: null };
        const account = { id: 1, orderRules: changeRules } as unknown as Parameters<typeof changeableOf>[1];
        const form = { ...formOf({ accountId: 1, change }, [account!], "2026-12-22"), ...over };
        const problems = checkTransfer(form, false, changeRules, "2026-12-22", { change: true, firstDateFixed: !!previous.recurrence && form.firstDate === previous.recurrence.firstDate });
        return {
            kind, previous, form,
            what: kindLabel({ execution: form.execution, action: "change", instant: false }),
            changeable: changeableOf(change, account),
            problems: Object.fromEntries(Object.entries(problems).filter(([, v]) => v !== undefined)),
            changed: changedFields(form, previous),
            rhythms: rhythmOptions(changeRules.standingChange, { unit: form.unit, every: form.every }),
            days: dayOptions(form.unit, changeRules.standingChange, form.executionDay),
        };
    }),
    writes: WRITES.map((c) => ({ ...c, may: orderWrites(c as unknown as Parameters<typeof orderWrites>[0], (c.account ?? undefined) as Parameters<typeof orderWrites>[1]) })),
    orderRhythms: [
        ...RHYTHMS.map((recurrence) => ({ recurrence, executionDate: null, text: orderRhythm({ kind: "standing", ...recurrence } as Parameters<typeof orderRhythm>[0]) })),
        { recurrence: null, executionDate: "2027-01-15", text: orderRhythm({ kind: "scheduled", executionDate: "2027-01-15" } as Parameters<typeof orderRhythm>[0]) },
    ],
    choices: ACCOUNTS_ALLOW.map((account) => ({ account, choices: executionChoicesOf(account) })),
    choiceLabels: EXECUTION_LABEL,
    statusLabels: STATUS_LABEL,
    vop: Object.entries(VOP_VIEW).map(([result, view]) => ({ result, title: view?.title ?? null, second: needsSecondConfirm(result as keyof typeof VOP_VIEW) })),
    names: EXECUTIONS.flatMap((e) =>
        (["create", "change", "delete"] as const).flatMap((action) =>
            [false, true].map((unconfirmed) => ({
                ...e, action, unconfirmed,
                kind: kindLabel({ ...e, action }),
                executed: executedTitle({ ...e, action, unconfirmed }),
                when: executionText({ ...e, executionDate: "2026-12-26", recurrence: RHYTHMS[0]! }),
            })),
        ),
    ),
};

// ---------- Write or check ----------

const files: Record<string, unknown> = { money, days, series, periods, forecast, tree, transfer };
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
