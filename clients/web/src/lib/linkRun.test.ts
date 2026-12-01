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

    it("selects and clears only the sure pairs among those shown", () => {
        expect(shownState(all, none)).toEqual({ all: true, some: false, chosen: 1, selectable: true });
        const off = toggleShown(all, none);
        expect(all.map((p) => isChosen(p, off))).toEqual([false, false, false, false]);
        expect(toggleShown(all, off)).toEqual(none);
        expect(shownState([a, b], none)).toMatchObject({ selectable: false, all: false });
        expect(toggleShown([a, b], none)).toEqual(none);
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
