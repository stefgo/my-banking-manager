// Checking a rule run: the bookings that stay as they are have a view of their own.

import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";

describe("checking a rule run", () => {
    it("shows the bookings that stay as they are, with nothing to choose", async () => {
        fakeApi({
            listRules: [{ id: 1, topicId: 1, name: "Markt", query: "rewe", categoryId: null, accountIds: null, extracts: [], edits: [{ op: "set", field: "counterparty", value: "X" }], link: null, create: null, supplied: null, position: 0, active: true }],
            listRuleTopics: [{ id: 1, name: "Allgemein", mode: "first", active: true, position: 0 }],
            ruleCounts: [],
            previewRules: { items: [], unchanged: 1, kept: [{ transactionId: 7, accountId: 1, bookingDate: "2026-03-04", amount: -500, counterparty: "Markt Süd", remittance: "Einkauf", categoryIds: [] }], planHash: "x" },
        });
        await renderApp("/rules/run?rule=1");
        const start = await screen.findByRole("button", { name: "Änderungen anzeigen" });
        await screen.findByText("Markt");
        fireEvent.click(start);
        fireEvent.click(await screen.findByRole("button", { name: "Unverändert 1" }));
        const list = screen.getByRole("region", { name: "Unverändert" });
        expect(within(list).getByText("1 Umsatz")).toBeTruthy();
        expect(within(list).queryByRole("checkbox")).toBeNull();
        fireEvent.change(screen.getByRole("searchbox", { name: "Änderungen durchsuchen" }), { target: { value: "nirgends" } });
        expect(await within(list).findByText("Kein Umsatz passt zur Suche.")).toBeTruthy();
    });
});
