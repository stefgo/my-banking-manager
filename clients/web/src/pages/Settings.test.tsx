// The settings page: one flat title for the page, and each tab with a head of its own that names
// the tab, says what it holds and carries its action.

import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";

/** The head of the tab shown, found by its heading. */
async function tabHead(name: string) {
    const heading = await screen.findByRole("heading", { level: 2, name });
    return heading.closest("header")!;
}

describe("the settings page", () => {
    it("has one title, and the head of the tab carries its action", async () => {
        fakeApi({ listRules: [], listRuleTopics: [] });
        await renderApp("/settings?tab=rules");
        const head = await tabHead("Regeln");
        expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Einstellungen"]);
        expect(within(head).getByText("Ordnen neuen Umsätzen Kategorie, Text oder Gegenbuchung zu")).toBeTruthy();
        expect(within(head).getByRole("button", { name: "Regel hinzufügen" })).toBeTruthy();
    });

    it("shows no action in the head of a tab without one", async () => {
        fakeApi({ activity: [] });
        await renderApp("/settings?tab=activity");
        const head = await tabHead("Protokoll");
        expect(within(head).getByText("Wer wann was geändert hat; die letzten 200 Einträge")).toBeTruthy();
        expect(within(head).queryByRole("button")).toBeNull();
    });

    it("groups the rules by topic, closed at first", async () => {
        const rule = (id: number, topicId: number, name: string) => ({ id, topicId, name, query: "rewe", categoryId: null, accountIds: null, extracts: [], edits: [{ op: "set" as const, field: "counterparty" as const, value: "X" }], link: null, create: null, supplied: null, position: 0, active: true, hits: 2, wins: 2, given: { categories: 0, linked: 3, created: 0 } });
        const topic = (id: number, name: string, mode: "first" | "all", active = true) => ({ id, name, mode, active, position: id });
        fakeApi({ listRules: [rule(1, 2, "Kürzen")], listRuleTopics: [topic(1, "Kategorien", "first"), topic(2, "Texte", "all")] });
        await renderApp("/settings?tab=rules");
        const texts = await screen.findByRole("region", { name: "Thema Texte" });
        const head = within(texts).getByRole("button", { name: /^Texte/ });
        expect(head.getAttribute("aria-expanded")).toBe("false");
        expect(within(texts).queryByText("Kürzen")).toBeNull();
        fireEvent.click(head);
        expect(within(texts).getByText("Kürzen")).toBeTruthy();
        expect(within(texts).getByText("3 verknüpft")).toBeTruthy();
        expect(within(texts).getByText("1 Regel · Alle passenden Regeln wirken")).toBeTruthy();
        const empty = screen.getByRole("region", { name: "Thema Kategorien" });
        expect(within(empty).queryByText("Noch keine Regeln in diesem Thema.")).toBeNull();
        fireEvent.click(within(empty).getByRole("button", { name: /^Kategorien/ }));
        expect(within(empty).getByText("Noch keine Regeln in diesem Thema.")).toBeTruthy();
        fireEvent.click(head);
        expect(within(texts).queryByText("Kürzen")).toBeNull();
    });
});
