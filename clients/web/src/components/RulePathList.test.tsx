import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RulePath, RulePathCounter } from "@mbm/shared";
import { RulePathList } from "./RulePathList";

vi.mock("../lib/queries", () => ({
    useRules: () => ({ data: [{ id: 1, name: "Einkauf", query: "rewe" }, { id: 2, name: "", query: "zweck:markt" }] }),
    useRuleTopics: () => ({ data: [{ id: 7, name: "Kategorien" }, { id: 8, name: "Umbuchungen" }] }),
    useAccounts: () => ({ data: [{ id: 5, name: "Bargeld" }] }),
    useCategoryIndex: () => ({ index: new Map() }),
}));
afterEach(cleanup);

const step = (over: Partial<RulePath["steps"][number]>) => ({ topicId: 7, ruleId: 1, skippedBy: null, category: null, counterparty: null, remittance: null, counter: null, ...over });
const counter = (over: Partial<RulePathCounter>): RulePathCounter => ({ kind: "link", state: "nothing", matches: 0, other: null, accountId: null, skip: null, takenBy: null, ...over });

describe("RulePathList", () => {
    it("groups by topic and says what a rule gives and what another one took", () => {
        const path: RulePath = {
            steps: [step({ remittance: "Markt" }), step({ ruleId: 2, skippedBy: 0 }), step({ topicId: 8, ruleId: null, counter: counter({ kind: "create", state: "taken", takenBy: 1 }) })],
            foundBy: null,
        };
        render(<RulePathList path={path} />);
        expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Kategorien", "Umbuchungen"]);
        expect(screen.getByText("Zweck: Markt")).toBeTruthy();
        expect(screen.getByText("Wirkt nicht: In diesem Thema war „Einkauf“ schneller")).toBeTruthy();
        expect(screen.getByText("Diese Regel")).toBeTruthy();
        expect(screen.getByText("Gegenbuchung: entscheidet schon „zweck:markt“")).toBeTruthy();
    });

    it("opens a rule and tells why none makes a counter booking", () => {
        const onRule = vi.fn();
        render(<RulePathList path={{ steps: [step({ counter: counter({ kind: "create", state: "impossible", accountId: 5, skip: "zero" }) })], foundBy: null }} onRule={onRule} />);
        expect(screen.getByText("Keine Gegenbuchung: Betrag 0")).toBeTruthy();
        screen.getByRole("button", { name: "Einkauf" }).click();
        expect(onRule).toHaveBeenCalledWith(1);
    });

    it("says so when no rule hits", () => {
        render(<RulePathList path={{ steps: [], foundBy: null }} />);
        expect(screen.getByText("Auf diesen Umsatz passt keine Regel.")).toBeTruthy();
    });
});
