import type { CounterLinkPair } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { carryChoice, choosePair, chosenCount, deviationsOf, isChosen, linkCounts, matchesFilter, shownState, toggleShown } from "./linkRun";

const side = (transactionId: number, amount: number) => ({ transactionId, accountId: 1, bookingDate: "2026-11-01", amount, counterparty: "x", remittance: "" });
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
