// The activity log shows what an entry changed at each booking, links to it, and keeps its entries
// as long as set.

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ActivityEntry, ActivityRef } from "@mbm/shared";
import { router } from "../../router";
import { getUi } from "../../lib/ui";
import { fakeApi } from "../../testing/fakeApi";
import { account, transaction } from "../../testing/fixtures";
import { renderApp } from "../../testing/renderApp";

const ref = (id: number, over: Partial<ActivityRef> = {}): ActivityRef => ({
    kind: "transaction",
    id,
    accountId: 3,
    state: "live",
    snapshot: { account: { ident: "1000000003", name: "Bargeld" }, bookingDate: "2026-10-02", amount: -1500, counterparty: "Bäckerei" },
    changes: [],
    ...over,
});

const entry = (id: number, over: Partial<ActivityEntry> = {}): ActivityEntry => ({
    id,
    createdAt: "2026-12-19T10:00:00.000Z",
    userId: 1,
    userName: "Testperson",
    action: "transaction_changed",
    target: "Bargeld",
    targetIdent: "1000000003",
    details: "02.10.2026, −15,00 €",
    refCount: 0,
    refs: [],
    ...over,
});

describe("the activity log", () => {
    it("shows each changed field before and after, and opens the booking", async () => {
        const changed = ref(41, {
            changes: [
                { field: "amount", before: -1250, after: -1500 },
                { field: "category", before: null, after: "Essen" },
            ],
        });
        const tx = transaction({ id: 41, accountId: 3, amount: -1500, bookingDate: "2026-10-02", counterpartyName: "Bäckerei" });
        fakeApi({
            listAccounts: [account({ id: 3, name: "Bargeld", kind: "other" })],
            activity: [entry(9, { refCount: 1, refs: [changed] })],
            // The list the link opens, and the details of the booking
            listTransactions: { items: [tx], total: tx.amount, count: 1, truncated: false },
            getTransaction: tx,
            series: { points: [] },
            payees: [],
            listRules: [],
            listRuleTopics: [],
            transferAccounts: [],
            fundingSummary: [],
        });
        await renderApp("/settings?tab=activity");
        const link = await screen.findByRole("button", { name: /Bargeld \(1000000003\) · 02\.10\.2026/ });
        const changes = link.closest(".act-ref")!;
        expect(within(changes as HTMLElement).getByText("Betrag").nextElementSibling!.textContent).toMatch(/−12,50\s€→−15,00\s€/);
        expect(within(changes as HTMLElement).getByText("Kategorie").nextElementSibling!.textContent).toBe("–→Essen");

        await userEvent.click(link);
        await waitFor(() => expect(router.state.location.pathname).toBe("/transactions"));
        expect(router.state.location.search).toMatchObject({ scope: "account:3" });
        await waitFor(() => expect(getUi().drawerTx).toBe(41));
    });

    it("names a booking deleted for good without a link, and loads all records on request", async () => {
        const gone = ref(5, { state: "gone", accountId: null, changes: [{ field: "purged", before: false, after: true }] });
        const many = [1, 2, 3, 4, 5, 6, 7].map((id) => ref(100 + id, { changes: [{ field: "category", before: null, after: "Essen" }] }));
        const api = fakeApi({
            activity: [entry(9, { action: "transaction_deleted", refCount: 1, refs: [gone] }), entry(8, { action: "category_assigned", refCount: 7, refs: many.slice(0, 5) })],
            activityRefs: many,
        });
        await renderApp("/settings?tab=activity");
        const goneRow = (await screen.findAllByText("endgültig gelöscht"))[0]!.closest(".act-ref")!;
        expect(within(goneRow as HTMLElement).queryByRole("button")).toBeNull();

        expect(screen.getAllByRole("button", { name: /Bargeld \(1000000003\) · 02\.10\.2026/ })).toHaveLength(5);
        await userEvent.click(screen.getByRole("button", { name: "Alle 7 Datensätze zeigen" }));
        await waitFor(() => expect(screen.getAllByRole("button", { name: /Bargeld \(1000000003\) · 02\.10\.2026/ })).toHaveLength(7));
        expect(api.callsOf("activityRefs")[0]!.params).toEqual({ id: "8" });
    });

    it("changes how long the log keeps its entries after the password", async () => {
        const api = fakeApi({
            activity: [],
            activityRetentionPreview: { removed: 3 },
            setActivitySettings: { retention: 12 },
        });
        await renderApp("/settings?tab=activity");
        const field = await screen.findByRole("combobox", { name: "Einträge aufbewahren" });
        await waitFor(() => expect((field as HTMLButtonElement).disabled).toBe(false));
        expect(field.textContent).toBe("Unbegrenzt");
        await userEvent.click(field);
        await userEvent.click(screen.getByRole("option", { name: "1 Jahr" }));

        const dialog = await screen.findByRole("dialog");
        expect(dialog.textContent).toContain("3 ältere Einträge werden sofort gelöscht");
        expect(api.callsOf("activityRetentionPreview")[0]!.query.get("months")).toBe("12");
        await userEvent.type(within(dialog).getByLabelText("Dein Passwort"), "geheim");
        await userEvent.click(within(dialog).getByRole("button", { name: "Ändern und löschen" }));
        await waitFor(() => expect(api.callsOf("setActivitySettings")).toHaveLength(1));
        expect(api.callsOf("setActivitySettings")[0]!.body).toEqual({ retention: 12, password: "geheim" });
    });
});
