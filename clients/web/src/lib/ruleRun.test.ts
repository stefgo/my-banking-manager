import type { RuleFieldChange, RuleRunItem } from "@mbm/shared";
import { describe, expect, it } from "vitest";
import { carryChoice, deviationsOf, inRunFilter, itemKind, rowCheck, runCounts, runOutcome, setChosen, toggleRow, toggleShown } from "./ruleRun";

const change = (field: RuleFieldChange["field"], kind: RuleFieldChange["kind"], selected = kind !== "replace"): RuleFieldChange => ({ field, kind, before: "a", after: "b", selected, ruleId: 1 });
const item = (key: string, ...changes: RuleFieldChange[]): RuleRunItem => ({ key, transactionId: 1, accountId: 1, bookingDate: "2026-01-01", amount: -1, counterparty: "x", remittance: "y", manual: false, split: false, changes, counter: null });

describe("the choice of a rule run", () => {
    const mixed = item("t:1", change("counterparty", "fill"), change("category", "replace"));

    it("counts a row under its weightiest change", () => {
        expect(itemKind(mixed)).toBe("replace");
        expect(runCounts([mixed, item("t:2", change("remittance", "reset"))])).toEqual({ all: 2, fill: 0, change: 0, replace: 1, reset: 1, create: 0, ambiguous: 0 });
    });

    it("starts with the preview's choice and sends only what differs", () => {
        expect(rowCheck(mixed, new Map())).toBe("partial");
        expect(deviationsOf([mixed], new Map())).toEqual([]);
        const all = toggleRow(mixed, new Map());
        expect(rowCheck(mixed, all)).toBe("on");
        expect(deviationsOf([mixed], all)).toEqual([{ key: "t:1", field: "category", selected: true }]);
    });

    it("selects and clears everything shown", () => {
        const rows = [mixed, item("t:2", change("remittance", "fill"))];
        const on = toggleShown(rows, new Map());
        expect(rows.map((r) => rowCheck(r, on))).toEqual(["on", "on"]);
        const off = toggleShown(rows, on);
        expect(rows.map((r) => rowCheck(r, off))).toEqual(["off", "off"]);
        expect(runOutcome(rows, off)).toMatchObject({ chosen: 0, left: 2 });
    });

    it("sums up the chosen replacements", () => {
        const on = setChosen([mixed], true, new Map(), "category");
        expect(runOutcome([mixed], on)).toEqual({ chosen: 1, left: 0, replaces: 1, byKind: { fill: 0, change: 0, replace: 1, reset: 0, create: 0, ambiguous: 0 } });
    });

    it("never chooses a booking whose rule finds more than one other side", () => {
        const open = { ...change("counter", "ambiguous", false), before: null, after: null };
        const several = { ...item("t:3", change("category", "fill"), open), counter: { matches: 2, other: null } };
        // The row counts under its category and under "Mehrere Treffer"
        expect(itemKind(several)).toBe("fill");
        expect(runCounts([several])).toMatchObject({ fill: 1, ambiguous: 1 });
        expect(inRunFilter(several, "ambiguous")).toBe(true);
        expect(inRunFilter(mixed, "ambiguous")).toBe(false);
        // Only the category counts for the check box; the link never becomes chosen
        expect(rowCheck(several, new Map())).toBe("on");
        expect(runOutcome([several], new Map())).toMatchObject({ chosen: 1, byKind: { fill: 1, ambiguous: 0 } });
        const off = toggleRow(several, new Map());
        expect(rowCheck(several, off)).toBe("off");
        expect(deviationsOf([several], off)).toEqual([{ key: "t:3", field: "category", selected: false }]);
        expect(deviationsOf([several], setChosen([several], true, new Map(), "counter"))).toEqual([]);
    });

    it("keeps the choice of unchanged rows after a new check", () => {
        const other = item("t:2", change("category", "replace"));
        const choice = setChosen([mixed, other], true, new Map(), "category");
        const moved = item("t:2", { ...change("category", "replace"), after: "c" });
        const next = carryChoice([mixed, other], [mixed, moved], choice);
        expect(rowCheck(mixed, next)).toBe("on");
        expect(rowCheck(moved, next)).toBe("off");
    });

    it("counts a counter booking to make under its own kind and as chosen", () => {
        const make = item("t:9", { field: "counter", kind: "create", before: null, after: "5", selected: true, ruleId: 1 });
        expect(itemKind(make)).toBe("create");
        expect(runCounts([make, mixed])).toMatchObject({ create: 1, replace: 1 });
        expect(inRunFilter(make, "create")).toBe(true);
        expect(runOutcome([make], new Map())).toMatchObject({ chosen: 1, byKind: { create: 1 } });
        expect(deviationsOf([make], setChosen([make], false, new Map()))).toEqual([{ key: "t:9", field: "counter", selected: false }]);
    });
});
