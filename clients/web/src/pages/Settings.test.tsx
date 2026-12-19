// The settings page: one flat title for the page, and each tab with a head of its own that names
// the tab, says what it holds and carries its action (plans/einstellungen-bereichskoepfe.md).

import { screen, within } from "@testing-library/react";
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
        fakeApi({ listRules: [] });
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
});
