// The one test against the real VW Bank (plans/vwbank-konnektor.md, Schritt 2a): signs in with the
// connector's own code, waits for the approval in the app, reads the account list and the bookings,
// signs out. Shows only the form of the answers (fields, kinds, lengths; values only for codes such
// as Category or PaymentNotes[].Type) and whether the connector can read them. Of the sign-in and of
// every refused answer it shows header names, cookie names with their scope and the form of the body
// (diagnose.ts). Per account it also asks for periods into the future and shows how far ahead the
// bank's bookings lie and which balance holds them (plans/vwbank-kuenftige-buchungen.md, Schritt 0).
// Writes nothing to disk; user name and password are asked for and held in memory only.
//
//   npm run vwbank-probe
//
// Optional: MBM_VWBANK_DAYS (period of the first fetch, default 365; the bank refuses 730 at DateFrom).

import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fetchCashflow } from "../bank.js";
import { berlinDay } from "../berlin.js";
import { createHttp, VwBankError, type AllowedCall, type BankHttp } from "../http.js";
import { checkPassword, completeLogin, logout, requestApproval, waitForApproval } from "../login.js";
import { connectorAccount, connectorBalance, connectorTransactions, decimalToCents } from "../mapping.js";
import { AccountListAnswer, parseAnswer, type CashflowAnswer as Cashflow, type VwAccount } from "../schemas.js";
import { describeAnswer } from "./diagnose.js";
import { Shape } from "./shape.js";

const ACCOUNT_VALUES = new Set(["Accounts[].Category", "Accounts[].Ownership", "Accounts[].Currency", "Accounts[].Bic"]);
const CASHFLOW_VALUES = new Set(["CashflowList[].TransactionTypeDescription", "CashflowList[].PaymentMethod", "CashflowList[].PaymentNotes[].Type", "CashflowList[].Currency"]);

/** Asks for user name and password on one prompt; the password is not shown while typed. */
async function credentials(): Promise<{ userName: string; password: string }> {
    let muted = false;
    // Echo goes through this stream, which drops it while the password is typed.
    const output = new Writable({
        write(chunk: Buffer, _encoding, done) {
            if (!muted) process.stdout.write(chunk);
            done();
        },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY === true });
    // Line by line, so that no line is lost between the two questions.
    const lines = rl[Symbol.asyncIterator]();
    const line = async () => {
        const next = await lines.next();
        return next.done ? "" : String(next.value);
    };
    try {
        process.stdout.write("User name or account number: ");
        const userName = (await line()).trim();
        process.stdout.write("Password (not shown): ");
        muted = true;
        const password = await line();
        muted = false;
        process.stdout.write("\n");
        return { userName, password };
    } finally {
        rl.close();
    }
}

const today = () => berlinDay(new Date().toISOString())!;
const daysBack = (n: number) => berlinDay(new Date(Date.now() - n * 86_400_000).toISOString())!;
const daysAgo = (day: string) => Math.round((Date.parse(today()) - Date.parse(day)) / 86_400_000);

function describe(e: unknown): string {
    if (e instanceof VwBankError) return `${e.code}: ${e.message}`;
    return e instanceof Error ? `${e.name}: ${e.message}` : "unknown error";
}

function printShape(title: string, shape: Shape): void {
    console.log(`\n${title}:`);
    for (const l of shape.lines()) console.log(l);
}

/** The time of day of the dates sent, e.g. "T23:00:00Z 12": tells whether they are midnight in Berlin. */
function timesOfDay(values: (string | null | undefined)[]): string {
    const m = new Map<string, number>();
    for (const v of values) {
        const t = typeof v === "string" ? (/T.*$/.exec(v)?.[0] ?? "no time") : "absent";
        m.set(t, (m.get(t) ?? 0) + 1);
    }
    return [...m].map(([k, n]) => `${k} ${n}`).join(", ");
}

/** One period of bookings; null if the bank refused it (the reason is shown). */
async function cashflow(http: BankHttp, account: string, from: string, to: string): Promise<Cashflow | null> {
    try {
        return await fetchCashflow(http, account, from, to);
    } catch (e) {
        console.log(`  bookings failed: ${describe(e)}`);
        return null;
    }
}

function analyse(answer: Cashflow, currency: string, from: string): void {
    const list = answer.CashflowList;
    const shape = new Shape(CASHFLOW_VALUES);
    shape.add(answer);
    printShape("Form of the answer", shape);
    console.log(`\n  PostingDate times: ${timesOfDay(list.map((t) => t.PostingDate)) || "–"}`);
    console.log(`  ValueDate times:   ${timesOfDay(list.map((t) => t.ValueDate)) || "–"}`);
    const sides = new Map<string, number>();
    for (const t of list) {
        const c = decimalToCents(t.CreditAmount ?? null) ?? 0;
        const d = decimalToCents(t.DebitAmount ?? null) ?? 0;
        const k = c && d ? "both" : c ? "credit" : d ? "debit" : "none";
        sides.set(k, (sides.get(k) ?? 0) + 1);
    }
    console.log(`  Amount sides: ${[...sides].map(([k, n]) => `${k} ${n}`).join(", ") || "–"}`);
    const noteKeys = new Map<string, number>();
    const standardPerEntry = new Map<number, number>();
    for (const t of list) {
        const standard = (t.PaymentNotes ?? []).filter((n) => n.Type === "Standard").length;
        standardPerEntry.set(standard, (standardPerEntry.get(standard) ?? 0) + 1);
        for (const n of t.PaymentNotes ?? []) for (const k of Object.keys(n)) noteKeys.set(k, (noteKeys.get(k) ?? 0) + 1);
    }
    console.log(`  PaymentNotes keys: ${[...noteKeys].map(([k, n]) => `${k} ${n}`).join(", ") || "–"}`);
    console.log(`  Standard notes per booking: ${[...standardPerEntry].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${k}: ${n}`).join(", ") || "–"}`);
    const start = decimalToCents(answer.StartBalance ?? null);
    const end = decimalToCents(answer.EndBalance ?? null);
    if (start !== null && end !== null) {
        const sum = list.reduce((s, t) => s + (decimalToCents(t.CreditAmount ?? null) ?? 0) - (decimalToCents(t.DebitAmount ?? null) ?? 0), 0);
        console.log(`  StartBalance + bookings = EndBalance: ${start + sum === end ? "yes" : "no"}`);
    } else console.log("  StartBalance/EndBalance: not both readable as amounts");
    const days = list.map((t) => berlinDay(t.PostingDate)).filter((d): d is string => d !== null).sort();
    if (days.length) console.log(`  Bookings from ${daysAgo(days[0]!)} to ${daysAgo(days.at(-1)!)} days ago`);
    try {
        const mapped = connectorTransactions(list, currency, from);
        const keys = new Map<string, number>();
        for (const t of mapped) {
            const k = [t.bookingDate, t.amount, t.counterpartyIban, t.remittance, t.endToEndId].join("|");
            keys.set(k, (keys.get(k) ?? 0) + 1);
        }
        console.log(`  Connector reads ${mapped.length} of ${list.length} bookings; ${[...keys.values()].filter((n) => n > 1).length} groups look alike`);
    } catch (e) {
        console.log(`  Connector cannot read the bookings: ${describe(e)}`);
    }
}

/** Days from today on, in Berlin: 0 today, 1 tomorrow, -1 yesterday. */
const fromToday = (day: string) => -daysAgo(day);
const daysAhead = (n: number) => berlinDay(new Date(Date.now() + n * 86_400_000).toISOString())!;

/** A day the bank sent, relative to today ("+2", "0", "-1"), with its time of day; never the date itself. */
function relativeDay(value: unknown): string {
    if (value === undefined) return "absent";
    if (typeof value !== "string") return typeof value;
    const day = berlinDay(value);
    if (!day) return value === "" ? "empty" : "not a date";
    const n = fromToday(day);
    return `${n > 0 ? "+" : ""}${n} (${/T.*$/.exec(value)?.[0] ?? "no time"})`;
}

const flagOf = (v: unknown): string => (typeof v === "boolean" ? String(v) : v === undefined ? "absent" : typeof v);
const yesNo = (a: number | null, b: number | null): string => (a === null || b === null ? "not readable" : a === b ? "yes" : "no");
const centsOf = (t: { CreditAmount?: unknown; DebitAmount?: unknown }) => (decimalToCents((t.CreditAmount ?? null) as string | null) ?? 0) - (decimalToCents((t.DebitAmount ?? null) as string | null) ?? 0);

function counted(values: string[]): string {
    const m = new Map<string, number>();
    for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
    return [...m].map(([k, n]) => `${k} ×${n}`).join(", ") || "–";
}

/**
 * What the bank holds after today (plans/vwbank-kuenftige-buchungen.md, Schritt 0): whether it takes
 * a period into the future, how far ahead its bookings lie, and which of its balances holds them.
 * Only flags, counts, days relative to today and yes/no; no amount, no name, no date.
 */
async function future(http: BankHttp, a: VwAccount, upToToday: Cashflow): Promise<void> {
    console.log("\n  Future bookings");
    console.log(`  Up to today: HasFuturePostingItems ${flagOf(upToToday.HasFuturePostingItems)}, DateToday ${relativeDay(upToToday.DateToday)}`);
    const todayList = upToToday.CashflowList.filter((t) => berlinDay(t.PostingDate) === today());
    console.log(`  Up to today: bookings dated today ${todayList.length}, dated after today ${upToToday.CashflowList.filter((t) => (berlinDay(t.PostingDate) ?? "") > today()).length}`);
    const balance = decimalToCents(a.Balance ?? null);
    const endToday = decimalToCents(upToToday.EndBalance ?? null);
    console.log(`  Balance (account list) = EndBalance up to today: ${yesNo(balance, endToday)}`);
    for (const ahead of [7, 30, 365]) {
        console.log(`\n  From today to today +${ahead}`);
        const answer = await cashflow(http, a.AccountNumber, today(), daysAhead(ahead));
        if (!answer) continue;
        const list = answer.CashflowList;
        const later = list.filter((t) => (berlinDay(t.PostingDate) ?? "") > today());
        const sumLater = later.reduce((s, t) => s + centsOf(t), 0);
        const start = decimalToCents(answer.StartBalance ?? null);
        const end = decimalToCents(answer.EndBalance ?? null);
        console.log(`    taken: ${list.length} bookings, ${list.length - later.length} dated today, ${later.length} dated after today`);
        console.log(`    HasFuturePostingItems ${flagOf(answer.HasFuturePostingItems)}, DateToday ${relativeDay(answer.DateToday)}`);
        if (later.length) {
            console.log(`    PostingDate of those after today: ${counted(later.map((t) => relativeDay(t.PostingDate)))}`);
            console.log(`    ValueDate of those after today:   ${counted(later.map((t) => relativeDay(t.ValueDate)))}`);
            console.log(`    Side: ${counted(later.map((t) => (centsOf(t) > 0 ? "credit" : centsOf(t) < 0 ? "debit" : "none")))}`);
            console.log(`    Kind: ${counted(later.map((t) => (typeof t.TransactionTypeDescription === "string" && t.TransactionTypeDescription.length <= 40 ? t.TransactionTypeDescription : "(long or absent)")))}`);
        }
        console.log(`    StartBalance + bookings = EndBalance: ${start === null || end === null ? "not readable" : yesNo(start + list.reduce((s, t) => s + centsOf(t), 0), end)}`);
        console.log(`    Balance = EndBalance of this period: ${yesNo(balance, end)}`);
        console.log(`    Balance = EndBalance up to today + bookings after today: ${endToday === null ? "not readable" : yesNo(balance, endToday + sumLater)}`);
        console.log(`    EndBalance up to today = EndBalance of this period − bookings after today: ${end === null ? "not readable" : yesNo(endToday, end - sumLater)}`);
        try {
            connectorTransactions(list, connectorAccount(a).currency, today());
            console.log("    Connector reads them: yes");
        } catch (e) {
            console.log(`    Connector cannot read them: ${describe(e)}`);
        }
    }
}

async function probe(): Promise<void> {
    console.log("VW Bank probe: shows only the form of the answers. Check the output before passing it on.\n");
    const { userName, password } = await credentials();
    if (!userName || !password) throw new Error("User name and password are needed.");

    // The form of every sign-in answer and of every refused one; of the look at the approval only the first.
    let checkstateShown = false;
    const http = createHttp({
        onResponse: (call: AllowedCall, status: number, answer: { headers: Headers; json: unknown }) => {
            console.log(`  ${call} → HTTP ${status}`);
            const signIn = /Authentication|Authorization/.test(call) && !call.endsWith("/logout") && !call.endsWith("/refreshsession");
            const first = !call.endsWith("/checkstate") || !checkstateShown;
            if (call.endsWith("/checkstate")) checkstateShown = true;
            if (status >= 300 || (signIn && first)) for (const l of describeAnswer(answer.headers, answer.json)) console.log(l);
        },
    });
    let open = false;
    try {
        console.log("\nSigning in");
        const checked = await checkPassword(http, { userName, password });
        console.log(`  session token received: ${http.hasToken ? "yes" : "no"}`);
        if (checked.state === "approval") {
            await requestApproval(http, checked);
            console.log("\nPlease approve the login in the VW Bank app (up to 5 minutes).");
            let polls = 0;
            await waitForApproval(http, checked, { intervalMs: 3_000, timeoutMs: 300_000, onPoll: () => polls++ });
            console.log(`Approval given after ${polls} look(s).`);
            await completeLogin(http, checked);
        } else console.log("The bank opened the session without approval.");
        open = true;
        console.log(`Session open, token held: ${http.hasToken ? "yes" : "no"}, ${http.cookieCount} cookie(s) held.`);

        console.log("\nAccounts");
        const res = await http.request("GET /AccountListService/accountlist");
        const shape = new Shape(ACCOUNT_VALUES);
        shape.add(res.json);
        printShape("Form of the account list", shape);
        let accounts: VwAccount[];
        try {
            accounts = parseAnswer(AccountListAnswer, res.json, "GET /AccountListService/accountlist").Accounts;
        } catch (e) {
            console.log(`\nConnector cannot read the account list: ${describe(e)}`);
            return;
        }
        for (const [i, a] of accounts.entries()) {
            const c = connectorAccount(a);
            const b = connectorBalance(a, today());
            console.log(`  Account ${i + 1}: ${a.Category}, ${a.Ownership ?? "–"}, IBAN ${c.iban ? "yes" : "no"}, owner ${c.owner ? "read" : "not read"}, balance ${b ? `read, dated ${daysAgo(b.date ?? today())} days ago` : "not read"}`);
        }

        const windowDays = Number(process.env.MBM_VWBANK_DAYS ?? "365") || 365;
        for (const [i, a] of accounts.entries()) {
            console.log(`\n=== Account ${i + 1} of ${accounts.length} (${a.Category}) ===`);
            const currency = connectorAccount(a).currency;
            const from = daysBack(windowDays);
            const answer = await cashflow(http, a.AccountNumber, from, today());
            if (!answer) continue;
            console.log(`  ${windowDays} days: ${answer.CashflowList.length} bookings`);
            analyse(answer, currency, from);
            await future(http, a, answer);
        }
    } finally {
        if (open) console.log(`\nSigned out: ${(await logout(http)) ? "yes" : "no (the session ends at the bank on its own)"}`);
        else http.clear();
    }
}

try {
    await probe();
} catch (e) {
    console.error(`\nFailed: ${describe(e)}`);
    process.exitCode = 1;
}
