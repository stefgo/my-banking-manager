// The list of bookings as it behaves today: search, filters per view, picking rows, keyboard and
// the notice of a list cut short. Phase E of plans/web-client-architektur.md must keep all of it.

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Transaction } from "@mbm/shared";
import { readLocalSetting } from "../lib/localSettings";
import { getUi } from "../lib/ui";
import { router } from "../router";
import { fakeApi, type FakeRequest } from "../testing/fakeApi";
import { account, transaction } from "../testing/fixtures";
import { renderApp } from "../testing/renderApp";

const GIRO = account({ id: 1, name: "Girokonto", balance: 191650 });
const CASH = account({ id: 2, name: "Bargeld", kind: "other", balance: 4000 });

const BOOKINGS: Transaction[] = [
    transaction({ id: 11, accountId: 1, amount: -350, bookingDate: "2026-11-05", counterpartyName: "Bäckerei Sonnenschein" }),
    transaction({ id: 12, accountId: 1, amount: 200000, bookingDate: "2026-11-03", counterpartyName: "Beispiel GmbH", remittance: "Gehalt November" }),
    transaction({ id: 13, accountId: 1, amount: -8000, bookingDate: "2026-11-01", counterpartyName: "Stromwerk Musterstadt" }),
];

/** The fake server with two accounts; the list holds `items` whatever is asked. */
function server(items: Transaction[] = BOOKINGS, extra: { truncated?: boolean; count?: number } = {}) {
    return fakeApi({
        listAccounts: [GIRO, CASH],
        listTransactions: () => ({
            items,
            total: items.reduce((s, t) => s + t.amount, 0),
            count: extra.count ?? items.length,
            truncated: extra.truncated ?? false,
        }),
        series: { points: [] },
        payees: [],
        listRules: [],
        transferAccounts: [],
        fundingSummary: [],
    });
}

const row = (id: number): HTMLElement => document.querySelector<HTMLElement>(`main .tx[data-tx="${id}"]`)!;
const searchesWith = (api: ReturnType<typeof server>, q: string) => api.callsOf("listTransactions").filter((c) => c.query.get("q") === q);
const lastQuery = (api: ReturnType<typeof server>): FakeRequest["query"] => api.callsOf("listTransactions").at(-1)!.query;

async function openList(path = "/transactions?scope=account:1") {
    await renderApp(path);
    await screen.findByText("Bäckerei Sonnenschein");
}

describe("the list of bookings", () => {
    it("shows the bookings of the view, asked for with the most the server gives", async () => {
        const api = server();
        await openList();
        expect(screen.getByText("Beispiel GmbH")).toBeTruthy();
        expect(screen.getByText("Stromwerk Musterstadt")).toBeTruthy();
        expect(lastQuery(api).get("scope")).toBe("account:1");
        expect(lastQuery(api).get("limit")).toBe("20000");
    });

    it("sends what is typed once typing pauses, and only then", async () => {
        const api = server();
        await openList();
        await userEvent.type(screen.getByLabelText("Umsätze durchsuchen"), "Strom");
        await waitFor(() => expect(searchesWith(api, "Strom")).toHaveLength(1));
        expect(api.callsOf("listTransactions").filter((c) => c.query.has("q") && c.query.get("q") !== "Strom")).toEqual([]);
    });

    it("keeps the search text out of the address", async () => {
        const api = server();
        await openList();
        await userEvent.type(screen.getByLabelText("Umsätze durchsuchen"), "Gehalt");
        await waitFor(() => expect(searchesWith(api, "Gehalt")).toHaveLength(1));
        expect(location.href).not.toContain("Gehalt");
    });

    it("does not send a search it cannot read and says why", async () => {
        const api = server();
        await openList();
        const field = screen.getByLabelText("Umsätze durchsuchen");
        await userEvent.type(field, "(Strom");
        await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
        expect(await screen.findByText(/die Liste zeigt das letzte gültige Ergebnis/)).toBeTruthy();
        await new Promise((r) => setTimeout(r, 400));
        expect(searchesWith(api, "(Strom")).toEqual([]);
    });

    it("keeps a filter for its view and brings it back on return", async () => {
        server();
        await openList();
        await userEvent.click(screen.getByRole("button", { name: "Richtung: Eingänge und Ausgaben" }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "Ausgaben" }));
        await waitFor(() => expect(router.state.location.search).toMatchObject({ scope: "account:1", dir: "out" }));
        expect(readLocalSetting("txFilters")["account:1"]).toMatchObject({ dir: "out" });

        // Another view has its own filters
        await act(() => router.navigate({ to: "/transactions", search: { scope: "account:2" } }));
        await waitFor(() => expect(router.state.location.search).toEqual({ scope: "account:2" }));
        // Back without filters in the address: the kept one returns
        await act(() => router.navigate({ to: "/transactions", search: { scope: "account:1" } }));
        await waitFor(() => expect(router.state.location.search).toMatchObject({ scope: "account:1", dir: "out" }));
    });

    it("picks single rows with Ctrl+click and a range with Shift+click", async () => {
        server();
        await openList();
        const user = userEvent.setup();
        await user.keyboard("{Control>}");
        await user.click(row(11));
        await user.keyboard("{/Control}");
        expect([...getUi().picked]).toEqual([11]);
        await user.keyboard("{Shift>}");
        await user.click(row(13));
        await user.keyboard("{/Shift}");
        expect([...getUi().picked].sort()).toEqual([11, 12, 13]);
        // Nothing opened on the way
        expect(getUi().drawerTx).toBeNull();
    });

    it("moves with J and K, picks with X and lets go with Esc", async () => {
        server();
        await openList();
        const user = userEvent.setup();
        await user.keyboard("j");
        expect(row(11).classList.contains("focus")).toBe(true);
        await user.keyboard("j");
        expect(row(12).classList.contains("focus")).toBe(true);
        await user.keyboard("k");
        expect(row(11).classList.contains("focus")).toBe(true);
        await user.keyboard("x");
        expect([...getUi().picked]).toEqual([11]);
        await user.keyboard("{Escape}");
        expect(getUi().picked.size).toBe(0);
    });

    it("says when the server cut the list short", async () => {
        server(BOOKINGS, { truncated: true, count: 23412 });
        await openList();
        const panel = screen.getByText(/Gezeigt werden die neuesten/);
        expect(panel.textContent).toBe(
            "Gezeigt werden die neuesten 3 von 23.412 Umsätzen. Grenze Zeitraum, Filter oder Suche ein, um ältere zu sehen. Summe und Saldo im Kopf zählen alle.",
        );
    });

    it("says nothing of the kind for a whole list", async () => {
        server();
        await openList();
        expect(screen.queryByText(/Gezeigt werden die neuesten/)).toBeNull();
        expect(within(screen.getByRole("region", { name: "Umsatzliste" })).getByText("Bäckerei Sonnenschein")).toBeTruthy();
    });
});
