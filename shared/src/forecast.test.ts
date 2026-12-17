import { describe, expect, it } from "vitest";
import { addDaysIso } from "./dates.js";
import { forecast, plainName, seriesKey, type ForecastAccount, type ForecastBooking, type ForecastInput, type ForecastKnown } from "./forecast.js";
import { toBankingDay } from "./orders.js";
import { HOUSEHOLD_DAYS, household, householdDay, knownOn, PLAIN, random } from "./testing/households.js";

const TODAY = "2026-11-17"; // Tuesday
let nextId = 1;
const booking = (date: string, amount: number, name: string, over: Partial<ForecastBooking> = {}): ForecastBooking => {
    const b = { id: nextId++, accountId: 1, date, amount, iban: null, name, ownAccountId: null, ...over };
    return { ...b, key: over.key ?? seriesKey({ creditorId: "", mandateId: "", iban: b.iban, name }) };
};
const account = (over: Partial<ForecastAccount> = {}): ForecastAccount => ({ id: 1, balance: 100000, asOf: TODAY, first: "2026-10-20", ...over });
const run = (bookings: ForecastBooking[], over: Partial<ForecastInput> = {}) => forecast({ today: TODAY, accounts: [account()], bookings, known: [], ...over });
const monthly = (day: number, months: string[], amount: number, name: string, over: Partial<ForecastBooking> = {}, direction: 1 | -1 = 1) =>
    months.map((m) => booking(toBankingDay(`${m}-${String(Math.min(day, 30)).padStart(2, "0")}`, direction), amount, name, over));
const AUG_NOV = ["2026-08", "2026-09", "2026-10", "2026-11"];
const brief = (f: ReturnType<typeof run>) => f.items.map((i) => `${i.date} ${i.amount} ${i.name}`);

describe("seriesKey", () => {
    it("takes the mandate, then the IBAN, then the plain name", () => {
        expect(seriesKey({ creditorId: "DE1", mandateId: "M1", iban: "DE2", name: "X" })).toBe("m:de1|m1");
        expect(seriesKey({ creditorId: "DE1", mandateId: "", iban: "DE2", name: "X" })).toBe("i:de2");
        expect(seriesKey({ creditorId: "", mandateId: "", iban: null, name: "REWE SAGT DANKE. 4711" })).toBe(seriesKey({ creditorId: "", mandateId: "", iban: null, name: "Rewe sagt Danke 0815" }));
        expect(seriesKey({ creditorId: "", mandateId: "", iban: null, name: " 123 " })).toBe("");
        expect(plainName("Müller & Söhne")).toBe("müller söhne");
    });
});

describe("payments of every month", () => {
    it("expects a debit on its day, after a weekend", () => {
        // 5 December 2026 is a Saturday
        expect(brief(run(monthly(5, AUG_NOV, -5000, "Strom")))).toEqual(["2026-12-07 -5000 Strom"]);
    });

    it("expects a salary before a weekend", () => {
        // 28 November 2026 is a Saturday
        expect(brief(run(monthly(28, ["2026-07", "2026-08", "2026-09", "2026-10"], 250000, "Firma", {}, -1)))).toEqual(["2026-11-27 250000 Firma"]);
    });

    it("keeps the end of the month", () => {
        const ends = ["2026-06-30", "2026-07-31", "2026-08-31", "2026-09-30", "2026-10-30"].map((d) => booking(d, 250000, "Firma"));
        expect(brief(run(ends))).toEqual(["2026-11-30 250000 Firma"]);
    });

    it("needs three months", () => {
        expect(run(monthly(5, ["2026-10", "2026-11"], -5000, "Strom")).items).toEqual([]);
    });

    it("takes a new price at once when it came twice, else the middle", () => {
        const raised = [...monthly(5, ["2026-07", "2026-08", "2026-09"], -1000, "Abo"), ...monthly(5, ["2026-10", "2026-11"], -1100, "Abo")];
        expect(run(raised).items[0]!.amount).toBe(-1100);
        const varying = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m, i) => monthly(5, [m], [-1000, -1150, -1020, -1100, -1010][i]!, "Telefon")[0]!);
        expect(run(varying).items[0]!.amount).toBe(-1020);
    });

    it("expects a card settlement of varying amounts after six months", () => {
        const amounts = [-31000, -82000, -45000, -12000, -60000, -54000];
        const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
        const all = months.map((m, i) => monthly(10, [m], amounts[i]!, "Karte", { key: "m:k|1" })[0]!);
        expect(brief(run(all))).toEqual(["2026-12-10 -49500 Karte"]);
        expect(run(all.slice(1)).items).toEqual([]);
    });

    it("tells two contracts with one counterparty apart", () => {
        const both = [...monthly(1, AUG_NOV, -8000, "Versicherung", { iban: "DE7" }), ...monthly(1, AUG_NOV, -2000, "Versicherung", { iban: "DE7" })];
        expect(run(both).items.map((i) => i.amount)).toEqual([-8000, -2000]);
    });

    it("leaves irregular merchants in the rest", () => {
        const rnd = random(5);
        const shop = Array.from({ length: 120 }, (_, i) => booking(addDaysIso(TODAY, -3 * i), -Math.round(2000 + 6000 * rnd()), "Markt"));
        const f = run(shop, { accounts: [account({ first: shop.at(-1)!.date })] });
        expect(f.items).toEqual([]);
        expect(f.rest.perDay).toBeLessThan(0);
    });

    it("goes on after one missing month and ends after two", () => {
        const skipped = monthly(5, ["2026-06", "2026-07", "2026-08", "2026-09"], -5000, "Strom");
        expect(run([...skipped, ...monthly(5, ["2026-10"], -5000, "Strom")]).items).toHaveLength(1); // November is missing
        expect(run(skipped).items).toEqual([]); // October and November are
    });

    it("expects a late payment tomorrow, until five banking days have passed", () => {
        // Due on 16 November
        const due = monthly(16, ["2026-08", "2026-09", "2026-10"], -5000, "Strom");
        expect(brief(run(due))).toEqual(["2026-11-18 -5000 Strom", "2026-12-16 -5000 Strom"]);
        expect(brief(run(due, { today: "2026-11-24", accounts: [account({ asOf: "2026-11-24" })] }))).toEqual(["2026-12-16 -5000 Strom"]);
        // Not fetched since: it may have come
        expect(brief(run(due, { today: "2026-11-24", accounts: [account({ asOf: "2026-11-16" })] }))).toEqual(["2026-11-25 -5000 Strom", "2026-12-16 -5000 Strom"]);
    });

    it("lets a payment in another amount stand for its date", () => {
        const paid = [...monthly(16, ["2026-07", "2026-08", "2026-09", "2026-10"], -5000, "Strom"), booking("2026-11-16", -6300, "Strom")];
        expect(brief(run(paid))).toEqual(["2026-12-16 -5000 Strom"]);
    });

    it("does not expect an old price beside the new one", () => {
        const months = (from: number, n: number) => Array.from({ length: n }, (_, i) => `2026-${String(from + i).padStart(2, "0")}`);
        const other = monthly(1, months(1, 11), -900, "Anbieter", { iban: "DE7" });
        const all = [...other, ...monthly(1, months(1, 6), -3000, "Anbieter", { iban: "DE7" }), ...monthly(1, months(7, 5), -3600, "Anbieter", { iban: "DE7" })];
        expect(run(all).items.map((i) => i.amount)).toEqual([-3600, -900]);
    });
});

describe("what is known", () => {
    const order = (date: string, amount: number, over: Partial<ForecastKnown> = {}): ForecastKnown => ({ accountId: 1, date, amount, iban: "DE5", name: "Vermieter", ownAccountId: null, source: "standing", ...over });

    it("takes bookings dated later, and nothing after 30 days", () => {
        const f = run([booking("2026-11-20", -700, "A"), booking("2026-12-18", -800, "B")]);
        expect(brief(f)).toEqual(["2026-11-20 -700 A"]);
        expect(f.points).toHaveLength(30);
        expect(f.points.at(-1)).toEqual({ date: "2026-12-17", balance: 99300 });
        expect(f.lowest).toEqual({ date: "2026-11-20", balance: 99300 });
    });

    it("starts after the bookings up to the start, which are in the balance", () => {
        // A transfer of today the bank books tomorrow: the balance holds it, the forecast starts after it
        const rent = monthly(1, AUG_NOV, -80000, "Vermieter", { iban: "DE5" });
        const f = run([...rent, booking("2026-11-18", -700, "A"), booking("2026-11-20", -900, "B")], {
            start: "2026-11-18",
            accounts: [account({ balance: 99300 })],
            known: [order(TODAY, -5000, { iban: "DE6", name: "Verein" })],
        });
        expect(f.start).toEqual({ date: "2026-11-18", balance: 99300 });
        // An order not booked yet comes the day after the start
        expect(brief(f)).toEqual(["2026-11-19 -5000 Verein", "2026-11-20 -900 B", "2026-12-01 -80000 Vermieter"]);
        expect(f.points[0]!.date).toBe("2026-11-19");
        expect(f.points.at(-1)).toEqual({ date: "2026-12-17", balance: 99300 - 5000 - 900 - 80000 });
        expect(f.points).toHaveLength(29);
        // A start before today is today
        expect(run([], { start: "2026-11-10" }).start.date).toBe(TODAY);
    });

    it("runs an order once: instead of the series, and not beside a later booking", () => {
        const rent = monthly(1, AUG_NOV, -80000, "Vermieter", { iban: "DE5" });
        expect(brief(run(rent, { known: [order("2026-12-01", -80000)] }))).toEqual(["2026-12-01 -80000 Vermieter"]);
        expect(run([...rent, booking("2026-12-01", -80000, "Vermieter", { iban: "DE5" })], { known: [order("2026-12-01", -80000)] }).items.map((i) => i.source)).toEqual(["booking"]);
    });

    it("expects an order of today until it is booked", () => {
        expect(brief(run([], { known: [order(TODAY, -80000)] }))).toEqual(["2026-11-18 -80000 Vermieter"]);
        expect(run([booking(TODAY, -80000, "Vermieter", { iban: "DE5" })], { known: [order(TODAY, -80000)] }).items).toEqual([]);
    });

    it("takes an order due since the last fetch, but none before it", () => {
        const stale = { accounts: [account({ asOf: "2026-11-10" })] };
        expect(brief(run([], { ...stale, known: [order("2026-11-12", -80000)] }))).toEqual(["2026-11-18 -80000 Vermieter"]);
        expect(run([], { ...stale, known: [order("2026-11-09", -80000)] }).items).toEqual([]);
    });

    it("leaves an order between two of the accounts out", () => {
        const known = [order("2026-12-01", -500, { ownAccountId: 2 }), order("2026-12-01", 500, { accountId: 2, ownAccountId: 1 })];
        expect(run([], { known }).items.map((i) => i.amount)).toEqual([-500]);
        expect(run([], { known, accounts: [account(), account({ id: 2 })] }).items).toEqual([]);
    });

    it("one booking does not stand for two orders", () => {
        const two = [order("2026-11-17", -5000, { source: "transfer" }), order("2026-11-17", -5000, { source: "transfer" })];
        expect(run([booking(TODAY, -5000, "Vermieter", { iban: "DE5" })], { known: two }).items).toHaveLength(1);
    });

    it("leaves other accounts out", () => {
        expect(run([booking("2026-11-20", -700, "A", { accountId: 2 })], { known: [order("2026-12-01", -1, { accountId: 2 })] }).items).toEqual([]);
    });
});

describe("the rest", () => {
    /** The same amount every second day, at many merchants. */
    const daily = (days: number, amount: (i: number) => number): ForecastBooking[] =>
        Array.from({ length: Math.ceil(days / 2) }, (_, i) => booking(addDaysIso(TODAY, -2 * i), amount(2 * i), "Markt"));
    const since = (days: number) => ({ accounts: [account({ first: addDaysIso(TODAY, -(days - 1)) })] });

    it("has none with less than 13 weeks", () => {
        const f = run(daily(90, () => -1000), since(90));
        expect(f.rest).toEqual({ perDay: 0, mean: 0, pastYear: null, pastYearPlain: null, pastYearOneOff: null, total: 0, missing: [1] });
        expect(f.points.every((p) => p.balance === 100000)).toBe(true);
    });

    it("takes the mean up to a year", () => {
        const f = run(daily(200, () => -1000), since(200));
        expect(f.rest.perDay).toBeCloseTo(-500, 0);
        expect(f.rest.pastYear).toBeNull();
        expect(f.points.at(-1)!.balance).toBeCloseTo(100000 - 30 * 500, -2);
    });

    it("adds the same days of the past year, by half", () => {
        // Twice as much in the 30 days that are now to come
        const f = run(daily(500, (i) => (i <= 364 && i >= 335 ? -2000 : -1000)), since(500));
        expect(f.rest.pastYear).toBeCloseTo(-1000, 0);
        expect(f.rest.mean).toBeCloseTo(-540, -1);
        expect(f.rest.perDay).toBeCloseTo((f.rest.mean + f.rest.pastYear!) / 2, 5);
        // Not two years: nothing to check it against
        expect(f.rest.pastYearOneOff).toBeNull();
    });

    describe("checked against the year before", () => {
        /** Days ago of the same days as the next ones, `years` ago. */
        const inWindow = (daysAgo: number, years: number) => daysAgo >= 365 * years - 30 && daysAgo < 365 * years;
        const twoYears = (amount: (daysAgo: number) => number) => run(daily(800, amount), since(800)).rest;
        /** The past year as it would be without the check: what was left out added back, without the growth. */
        const unchecked = (r: ReturnType<typeof twoYears>) => (r.pastYear! + r.pastYearOneOff!) / (r.pastYear! / r.pastYearPlain!);

        it("leaves out what only the past year had, such as a short trip", () => {
            const r = twoYears((d) => (inWindow(d, 1) ? -2000 : -1000));
            expect(unchecked(r)).toBeCloseTo(-1000, 0);
            expect(r.pastYearPlain!).toBeCloseTo(r.mean, -1);
            expect(r.pastYearOneOff!).toBeLessThan(-400);
        });

        it("keeps what both years had, such as Christmas", () => {
            const r = twoYears((d) => (inWindow(d, 1) || inWindow(d, 2) ? -2000 : -1000));
            expect(r.pastYearPlain!).toBeCloseTo(-1000, 0);
            expect(r.pastYearOneOff!).toBeCloseTo(0, 0);
        });

        it("keeps the smaller of the two turns", () => {
            const r = twoYears((d) => (inWindow(d, 1) ? -2000 : inWindow(d, 2) ? -1500 : -1000));
            const before = -(182 * 1000 + 15 * 500) / 365;
            expect(r.pastYearPlain! - r.mean).toBeCloseTo(-750 - before, 0);
        });

        it("keeps nothing of turns the other way", () => {
            const r = twoYears((d) => (inWindow(d, 1) ? -2000 : inWindow(d, 2) ? -200 : -1000));
            expect(r.pastYearPlain!).toBeCloseTo(r.mean, 5);
        });

        it("does the same for money coming in", () => {
            const r = twoYears((d) => (inWindow(d, 1) ? 2000 : 1000));
            expect(r.pastYearPlain!).toBeCloseTo(r.mean, -1);
            expect(r.pastYearOneOff!).toBeGreaterThan(400);
        });
    });

    it("raises the past year by the growth of a year, within limits", () => {
        const growing = (factor: number) => {
            const r = run(daily(760, (i) => (i < 365 ? -1000 * factor : -1000)), since(760)).rest;
            // The days of the past year belong to the dearer twelve months themselves
            expect(r.pastYearPlain!).toBeCloseTo(-500 * factor, -1);
            return r.pastYear! / r.pastYearPlain!;
        };
        expect(growing(1.1)).toBeCloseTo(1.1, 1);
        expect(growing(3)).toBeCloseTo(1.25, 5);
        expect(growing(0.3)).toBeCloseTo(0.8, 5);
        // Not two years: no growth
        expect(run(daily(600, (i) => (i < 365 ? -1100 : -1000)), since(600)).rest.pastYear).toBeCloseTo(-550, 0);
    });

    it("does not bring back an old salary over the past year", () => {
        const old = ["2025-09", "2025-10", "2025-11", "2025-12", "2026-01"].flatMap((m) => monthly(28, [m], 200000, "Firma alt", {}, -1));
        const f = run([...daily(420, () => -1000), ...old], since(420));
        expect(f.rest.perDay).toBeCloseTo(-500, -1);
        expect(f.items).toEqual([]);
    });

    it("leaves a single very large booking out", () => {
        const f = run([...daily(400, () => -1000), booking("2026-05-05", -1500000, "Autohaus")], since(400));
        expect(f.rest.perDay).toBeCloseTo(-500, -1);
    });

    it("makes up for days that are not fetched yet, two weeks at most", () => {
        const at = (gap: number) => run(daily(200, () => -1000).filter((b) => b.date <= addDaysIso(TODAY, -gap)), { accounts: [account({ first: addDaysIso(TODAY, -199), asOf: addDaysIso(TODAY, -gap) })] }).points[0]!.balance;
        expect(at(0) - at(4)).toBeCloseTo(4 * 500, -2);
        expect(at(0) - at(60)).toBeCloseTo(14 * 500, -2);
    });

    it("says what it changes in all", () => {
        const f = run(daily(200, () => -1000), since(200));
        expect(f.points.at(-1)!.balance).toBe(Math.round(f.start.balance + f.rest.total));
    });

    it("does not count transfers between the accounts, unless one side is missing", () => {
        const first = addDaysIso(TODAY, -199);
        const accounts = [account({ first }), account({ id: 2, first })];
        const save = Array.from({ length: 10 }, (_, i) => addDaysIso(TODAY, -5 - 19 * i));
        const out = save.map((d, i) => booking(d, -20000 - i, "Ich", { ownAccountId: 2 }));
        const into = save.map((d, i) => booking(addDaysIso(d, 1), 20000 + i, "Ich", { accountId: 2 }));
        expect(run([...out, ...into], { accounts }).rest.perDay).toBe(0);
        expect(run(out, { accounts }).rest.perDay).toBeLessThan(0);
        // Of one account alone it is spending like any other
        expect(run([...out, ...into], { accounts: [accounts[0]!] }).rest.perDay).toBeLessThan(0);
    });
});

describe("the forecast", () => {
    it("is empty without accounts", () => {
        const f = forecast({ today: TODAY, accounts: [], bookings: [], known: [] });
        expect(f.start.balance).toBe(0);
        expect(f.points).toEqual([]);
    });

    it("gives the same for the same bookings", () => {
        const input = knownOn(household(3), householdDay(1100));
        expect(forecast(input)).toEqual(forecast(input));
    });

    // Measured on made-up households; the numbers are in plans and commit, here only what must hold.
    // About 2.5 s alone; next to all other tests it takes longer, hence its own limit.
    it("is closer to what comes than an unchanged balance and the mean of twelve months", { timeout: 20000 }, () => {
        const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
        const errors = { forecast: [[], [], []] as number[][], unchanged: [[], [], []] as number[][], mean: [[], [], []] as number[][] };
        for (let seed = 1; seed <= 6; seed++) {
            const h = household(seed, PLAIN);
            for (let t = 1000; t < HOUSEHOLD_DAYS - 31; t += 61) {
                const today = householdDay(t);
                const input = knownOn(h, today);
                const real: number[] = [];
                for (let i = 1, c = 0; i <= 30; i++) real.push((c += h.bookings.filter((b) => b.date === householdDay(t + i)).reduce((s, b) => s + b.amount, 0)));
                const add = (to: number[][], line: number[]) => {
                    to[0]!.push(Math.abs(line[29]! - real[29]!));
                    to[1]!.push(mean(line.map((x, i) => Math.abs(x - real[i]!))));
                    to[2]!.push(Math.abs(Math.min(0, ...line) - Math.min(0, ...real)));
                };
                const f = forecast(input);
                add(errors.forecast, f.points.map((p) => p.balance));
                add(errors.unchanged, real.map(() => 0));
                const perDay = input.bookings.filter((b) => b.date > householdDay(t - 365)).reduce((s, b) => s + b.amount, 0) / 365;
                add(errors.mean, real.map((_, i) => perDay * (i + 1)));
            }
        }
        for (const m of [0, 1, 2]) {
            expect(mean(errors.forecast[m]!)).toBeLessThan(mean(errors.unchanged[m]!));
            expect(mean(errors.forecast[m]!)).toBeLessThan(mean(errors.mean[m]!));
        }
    });
});
