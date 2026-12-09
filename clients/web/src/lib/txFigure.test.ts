import { describe, expect, it } from "vitest";
import { dateBounds, parseTxQuery, type TxRange } from "@mbm/shared";
import { DEFAULT_TX_SEARCH, type TxSearch } from "./search";
import { showsDayBalances, txFigure, txSelection } from "./txFigure";

const TODAY = "2026-11-29";

function select(q: string, search: Partial<TxSearch> = {}, range: TxRange = "all") {
    const r = parseTxQuery(q, { today: TODAY });
    if (!r.ok) throw new Error(r.error);
    return txSelection({
        search: { ...DEFAULT_TX_SEARCH, ...search },
        query: r.query,
        dateInSearch: r.hasDate,
        span: r.hasDate ? dateBounds(r.query) : undefined,
        range,
        today: TODAY,
    });
}

describe("txSelection", () => {
    it("finds nothing without search and filters, whatever the account", () => {
        expect(select("", { scope: "account:1" })).toEqual({ period: undefined, narrowed: false });
    });

    it("ends a range now, the last month and the last year with their last day", () => {
        expect(select("", {}, "month")).toEqual({ period: { end: TODAY, open: true }, narrowed: false });
        expect(select("", {}, "365")).toEqual({ period: { end: TODAY, open: true }, narrowed: false });
        expect(select("", {}, "year")).toEqual({ period: { end: TODAY, open: true }, narrowed: false });
        expect(select("", {}, "last")).toEqual({ period: { end: "2026-10-31" }, narrowed: false });
        expect(select("", {}, "lastYear")).toEqual({ period: { end: "2025-12-31" }, narrowed: false });
    });

    it("takes a period from a search of dates alone, until today at most", () => {
        expect(select("datum:3.2026")).toEqual({ period: { from: "2026-03-01", end: "2026-03-31" }, narrowed: false });
        expect(select("datum>=1.3.2026")).toEqual({ period: { from: "2026-03-01", end: TODAY, open: true }, narrowed: false });
        expect(select("datum:monat")).toEqual({ period: { from: "2026-11-01", end: TODAY, open: true }, narrowed: false });
        // Up to today and no further: without the bookings the bank dated later
        expect(select("datum<=29.11.2026")).toEqual({ period: { end: TODAY }, narrowed: false });
        // It replaces the range of the filter
        expect(select("datum:3.2026", {}, "last").period?.end).toBe("2026-03-31");
    });

    it("narrows with a search, a category, a direction or statistics, also together with a period", () => {
        expect(select("rewe")).toEqual({ period: undefined, narrowed: true });
        expect(select("", { cat: "3,4" }).narrowed).toBe(true);
        expect(select("", { dir: "in" }).narrowed).toBe(true);
        expect(select("", { stats: "reportable" }, "month")).toEqual({ period: { end: TODAY, open: true }, narrowed: true });
        expect(select("", { cat: "3", ctx: "cat" }).narrowed).toBe(true);
        expect(select("rewe", {}, "last")).toEqual({ period: { end: "2026-10-31" }, narrowed: true });
        expect(select("rewe datum:3.2026")).toEqual({ period: { from: "2026-03-01", end: "2026-03-31" }, narrowed: true });
    });

    it("counts dates without bounds as a search, which still replace the range", () => {
        for (const q of ["NICHT datum:2026", "rewe ODER datum:2026", "datum<2020 ODER datum>2021"]) expect(select(q, {}, "last")).toEqual({ period: undefined, narrowed: true });
    });
});

describe("txFigure", () => {
    const list = { total: -1234, count: 3 };
    const points = [
        { date: "2026-10-30", balance: 100 },
        { date: "2026-10-31", balance: 250 },
    ];
    const october = { end: "2026-10-31" };

    it("shows today's balance without search and filters", () => {
        expect(txFigure({ selection: { narrowed: false }, list, points, hasAccounts: true })).toEqual({ kind: "balance" });
    });

    it("shows the balance at the end of a period alone", () => {
        expect(txFigure({ selection: { narrowed: false, period: october }, list, points, hasAccounts: true })).toEqual({ kind: "balanceOn", date: "2026-10-31", cents: 250 });
    });

    it("has no balance while it loads, after closed accounts and in the future", () => {
        expect(txFigure({ selection: { narrowed: false, period: october }, list, hasAccounts: true })).toEqual({ kind: "balanceOn", date: "2026-10-31", cents: undefined });
        expect(txFigure({ selection: { narrowed: false, period: { end: TODAY } }, list, points, hasAccounts: true })).toEqual({ kind: "balanceOn", date: TODAY, cents: undefined });
        expect(txFigure({ selection: { narrowed: false, period: { from: "2026-12-01", end: TODAY } }, list, points: [], hasAccounts: true })).toEqual({ kind: "none" });
    });

    it("shows the balance now at the end of a period that ends now", () => {
        const now = { end: TODAY, open: true as const };
        expect(txFigure({ selection: { narrowed: false, period: now }, list, points, hasAccounts: true })).toEqual({ kind: "balance" });
        expect(txFigure({ selection: { narrowed: false, period: { from: "2026-12-01", ...now } }, list, points: [], hasAccounts: true })).toEqual({ kind: "none" });
        // Beside the sum: the series may run past today, to a booking the bank dated later
        const later = [...points, { date: TODAY, balance: 300 }, { date: "2026-11-30", balance: 280 }];
        expect(txFigure({ selection: { narrowed: true, period: now }, list, points: later, hasAccounts: true })).toEqual({ kind: "sum", cents: -1234, count: 3, balance: { date: TODAY, cents: 280, open: true } });
        // A series that ends before today belongs to closed accounts
        expect(txFigure({ selection: { narrowed: true, period: now }, list, points, hasAccounts: true })).toEqual({ kind: "sum", cents: -1234, count: 3, balance: { date: TODAY, cents: undefined, open: true } });
    });

    it("shows the sum of the bookings found, with the balance of a period beside it", () => {
        expect(txFigure({ selection: { narrowed: true }, list, points, hasAccounts: true })).toEqual({ kind: "sum", cents: -1234, count: 3, balance: undefined });
        expect(txFigure({ selection: { narrowed: true, period: october }, list, points, hasAccounts: true })).toEqual({ kind: "sum", cents: -1234, count: 3, balance: { date: "2026-10-31", cents: 250 } });
        expect(txFigure({ selection: { narrowed: true, period: october }, list, points, hasAccounts: false })).toEqual({ kind: "sum", cents: -1234, count: 3, balance: undefined });
        expect(txFigure({ selection: { narrowed: true }, points, hasAccounts: true })).toEqual({ kind: "none" });
    });
});

describe("showsDayBalances", () => {
    const shown = (...args: Parameters<typeof select>) =>
        showsDayBalances(txFigure({ selection: select(...args), list: { total: -1234, count: 3 }, points: [], hasAccounts: true }));

    it("shows them without search and filters and with a period alone", () => {
        expect(shown("")).toBe(true);
        for (const r of ["month", "last", "30", "90", "365"] as const) expect(shown("", {}, r)).toBe(true);
        expect(shown("datum:3.2026")).toBe(true);
    });

    it("hides them with any other search or filter, also together with a period", () => {
        expect(shown("rewe")).toBe(false);
        expect(shown("", { cat: "3" })).toBe(false);
        expect(shown("", { dir: "out" })).toBe(false);
        expect(shown("", { cat: "3", ctx: "cat" })).toBe(false);
        expect(shown("", { dir: "in" }, "month")).toBe(false);
        expect(shown("rewe datum:3.2026")).toBe(false);
    });
});
