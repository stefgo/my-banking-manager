import { matchTxQueryAny, type Account, type AccountGroup, type Category, type CounterLinkPair, type CounterLinkSide } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { carryChoice, choosePair, chosenCount, daysBetween, deviationsOf, gapText, isChosen, linkCounts, matchesFilter, pairTargets, rivalsByKey, shownState, toggleShown } from "./linkRun";
import { parseQueryFor } from "./queryMode";
import { indexCategories } from "./tree";

const side = (transactionId: number, amount: number): CounterLinkSide => ({ transactionId, accountId: 1, bookingDate: "2026-11-01", amount, counterparty: "x", remittance: "", iban: null, bookingText: "", categoryId: null });
const pair = (out: number, into: number, sure = false): CounterLinkPair => ({ key: `${out}-${into}`, out: side(out, -1), in: side(into, 1), feature: "iban", sure });
const none = new Map<string, boolean>();

describe("the choice of pairs to link", () => {
    const sure = pair(1, 2, true);
    const [a, b, c] = [pair(3, 5), pair(4, 5), pair(4, 6)];
    const all = [sure, a, b, c];

    it("starts with the sure pairs and sends only what differs", () => {
        expect(all.map((p) => isChosen(p, none))).toEqual([true, false, false, false]);
        expect(deviationsOf(all, none)).toEqual([]);
        const on = choosePair(all, a, true, choosePair(all, sure, false, none).choice).choice;
        expect(deviationsOf(all, on)).toEqual([{ key: "1-2", selected: false }, { key: "3-5", selected: true }]);
        expect(chosenCount(all, on)).toBe(1);
    });

    it("clears chosen pairs that share a booking and names them", () => {
        const first = choosePair(all, a, true, none);
        expect(first.dropped).toEqual([]);
        const second = choosePair(all, b, true, first.choice);
        expect(second.dropped).toEqual([a]);
        expect(all.filter((p) => isChosen(p, second.choice))).toEqual([sure, b]);
        // a and c share nothing with each other
        const both = choosePair(all, c, true, first.choice);
        expect(both.dropped).toEqual([]);
        expect(choosePair(all, b, true, both.choice).dropped).toEqual([a, c]);
        expect(choosePair(all, a, false, first.choice)).toEqual({ choice: none, dropped: [] });
    });

    it("selects and clears the shown pairs that share no booking with another shown one", () => {
        expect(shownState(all, none)).toEqual({ all: true, some: false, chosen: 1, selectable: true, blocked: 3 });
        expect(toggleShown(all, all, none).choice).toEqual(new Map([["1-2", false]]));
        // a and c share nothing with each other, b shares a booking with both
        const shown = [sure, a, c];
        expect(shownState(shown, none)).toEqual({ all: false, some: true, chosen: 1, selectable: true, blocked: 0 });
        const on = toggleShown(all, shown, none);
        expect(all.map((p) => isChosen(p, on.choice))).toEqual([true, true, false, true]);
        expect(on.dropped).toEqual([]);
        const off = toggleShown(all, shown, on.choice);
        expect(all.map((p) => isChosen(p, off.choice))).toEqual([false, false, false, false]);
        expect(shownState([a, b], none)).toMatchObject({ selectable: false, all: false, blocked: 2 });
        expect(toggleShown(all, [a, b], none)).toEqual({ choice: none, dropped: [] });
    });

    it("takes an ambiguous pair the search narrowed down and clears what it overlaps elsewhere", () => {
        const chosenB = choosePair(all, b, true, none).choice;
        const narrowed = toggleShown(all, [a], chosenB);
        expect(narrowed.dropped).toEqual([b]);
        expect(all.filter((p) => isChosen(p, narrowed.choice))).toEqual([sure, a]);
        expect(toggleShown(all, [sure, c], none)).toMatchObject({ dropped: [] });
        expect(all.filter((p) => isChosen(p, toggleShown(all, [sure, c], none).choice))).toEqual([sure, c]);
    });

    it("counts and filters by kind", () => {
        expect(linkCounts(all)).toEqual({ all: 4, sure: 1, open: 3 });
        expect(all.filter((p) => matchesFilter(p, "sure"))).toEqual([sure]);
        expect(all.filter((p) => matchesFilter(p, "open"))).toEqual([a, b, c]);
    });

    it("keeps the choice of pairs still there after a new check, without overlaps", () => {
        const choice = choosePair(all, a, true, choosePair(all, sure, false, none).choice).choice;
        expect(deviationsOf(all, carryChoice(all, choice))).toEqual(deviationsOf(all, choice));
        expect(carryChoice([b, c], choice)).toEqual(none);
        // The chosen pair shares a booking with one that is sure by now
        const now = pair(3, 9, true);
        expect([now, a].map((p) => isChosen(p, carryChoice([now, a], choice)))).toEqual([true, false]);
    });
});

describe("the rivals of ambiguous pairs", () => {
    const at = (p: CounterLinkPair, out: string, into: string): CounterLinkPair => ({ ...p, out: { ...p.out, bookingDate: out }, in: { ...p.in, bookingDate: into } });
    // 3 and 4 both fit 5; 4 fits 6 as well
    const a = at(pair(3, 5), "2026-11-02", "2026-11-03");
    const b = at(pair(4, 5), "2026-10-31", "2026-11-03");
    const c = at(pair(4, 6), "2026-10-31", "2026-11-01");
    const sure = pair(1, 2, true);

    it("names the pairs that share a booking, nearest first and the earlier on a tie, and leaves out pairs without any", () => {
        const rivals = rivalsByKey([sure, a, b, c]);
        expect(rivals.has(sure.key)).toBe(false);
        expect(rivals.get(a.key)).toEqual([{ pair: b, shared: "in", other: b.out, days: -3 }]);
        expect(rivals.get(b.key)).toEqual([
            { pair: a, shared: "in", other: a.out, days: -1 },
            { pair: c, shared: "out", other: c.in, days: 1 },
        ]);
        expect(rivals.get(c.key)).toEqual([{ pair: b, shared: "out", other: b.in, days: 3 }]);
    });

    it("counts days across a change of daylight saving time and says how far", () => {
        expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
        expect(daysBetween("2026-03-30", "2026-03-28")).toBe(-2);
        expect([0, 1, -1, 4].map(gapText)).toEqual(["am selben Tag", "1 Tag danach", "1 Tag davor", "4 Tage danach"]);
    });
});

describe("search among the pairs", () => {
    const NO_INFO = { attributes: [], notes: "" };
    const accounts = [
        { id: 1, name: "Girokonto", iban: "DE02120300000000202051", groupId: 10 },
        { id: 2, name: "PayPal", iban: null, groupId: null },
        { id: 3, name: "Tagesgeld", iban: null, groupId: 10 },
    ] as Account[];
    const groups: AccountGroup[] = [{ id: 10, parentId: null, name: "Bank", icon: "folder", color: "neutral", position: 0, info: NO_INFO }];
    const index = indexCategories([{ id: 5, parentId: null, name: "Umbuchung", icon: "tag", color: null, position: 0, excludedFromStats: false, count: 0, info: NO_INFO } as Category]);
    const ctx = { index, accounts, groups };
    const of = (key: string, out: Partial<CounterLinkSide>, into: Partial<CounterLinkSide>): CounterLinkPair => ({ key, out: { ...side(1, -2500), ...out }, in: { ...side(2, 2500), ...into }, feature: "iban", sure: true });
    const pairs = [
        of("giro-paypal", { counterparty: "PayPal Europe", remittance: "PP.1234 Aufladung", bookingText: "Lastschrift", iban: "LU89751000135104200E" }, { accountId: 2, counterparty: "Bankkonto", bookingDate: "2026-11-03" }),
        of("giro-tagesgeld", { counterparty: "Tagesgeld", remittance: "Rücklage", categoryId: 5, amount: -10000 }, { accountId: 3, counterparty: "Girokonto", amount: 10000 }),
    ];
    const targets = pairTargets(pairs, ctx);
    const keys = (text: string) => {
        const q = parseQueryFor("pairs", text);
        if (!q.ok) throw new Error(`${text}: ${q.error}`);
        return pairs.filter((p) => matchTxQueryAny(q.query, targets.get(p.key)!)).map((p) => p.key);
    };

    it("takes each term from either side", () => {
        expect(keys("konto:giro konto:paypal")).toEqual(["giro-paypal"]);
        expect(keys("konto:bank")).toEqual(["giro-paypal", "giro-tagesgeld"]);
        expect(keys("konto:bank konto:paypal")).toEqual(["giro-paypal"]);
        expect(keys("rucklage")).toEqual(["giro-tagesgeld"]);
    });

    it("leaves out every pair with a word of NICHT on either side", () => {
        expect(keys("-paypal")).toEqual(["giro-tagesgeld"]);
        expect(keys("NICHT konto:tagesgeld")).toEqual(["giro-paypal"]);
    });

    it("finds IBAN, kind of booking, category, amount and date", () => {
        expect(keys("iban:LU89*")).toEqual(["giro-paypal"]);
        expect(keys("umsatzart:lastschrift")).toEqual(["giro-paypal"]);
        expect(keys("kat:umbuchung")).toEqual(["giro-tagesgeld"]);
        expect(keys("kat:- -kat:umbuchung")).toEqual(["giro-paypal"]);
        expect(keys(">=100")).toEqual(["giro-tagesgeld"]);
        expect(keys("25,00")).toEqual(["giro-paypal"]);
        expect(keys("datum:3.11.2026")).toEqual(["giro-paypal"]);
        expect(keys('konto:"DE02 1203"')).toEqual(["giro-paypal", "giro-tagesgeld"]);
    });

    it("refuses ist: and names why", () => {
        expect(parseQueryFor("pairs", "ist:verknüpft")).toMatchObject({ ok: false, error: expect.stringContaining("ist: geht beim Verknüpfen nicht") });
    });
});
