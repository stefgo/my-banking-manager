// The orders page: the account tree on the left filters the orders on the right.

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { scopeParts, type ConnectorOrderRules, type OrderAccount, type ScheduledTransfer } from "@mbm/shared";
import { fakeApi, type FakeRequest } from "../testing/fakeApi";
import { account, group, transferAccount } from "../testing/fixtures";
import { renderApp } from "../testing/renderApp";

const RULES: ConnectorOrderRules = {
    scheduled: { minDays: 1, maxDays: 90 },
    scheduledChange: null,
    standing: { minDays: 1, maxDays: 365, months: [1, 3], monthDays: [1, 15], weeks: [], weekDays: [] },
    standingChange: null,
};

function orderAccount(over: Partial<OrderAccount> & Pick<OrderAccount, "accountId">): OrderAccount {
    return {
        standingOrders: true,
        scheduledTransfers: true,
        needsApproval: false,
        fetchedAt: "2026-12-01T10:00:00Z",
        createScheduled: false,
        changeScheduled: false,
        deleteScheduled: false,
        createStanding: false,
        changeStanding: false,
        deleteStanding: false,
        ...over,
    };
}

function scheduled(id: number, accountId: number, payeeName: string): ScheduledTransfer {
    return {
        kind: "scheduled",
        id,
        accountId,
        payeeName,
        payeeIban: "DE02120300000000202051",
        payeeBic: null,
        amount: 5000,
        remittance: "",
        payeeAccountId: null,
        nextDate: "2026-12-20",
        executionDate: "2026-12-20",
        bankOrderId: null,
        canChange: null,
        canDelete: null,
        fetchedAt: "2026-12-01T10:00:00Z",
    };
}

// Girokonto and Tagesgeld in "Privat" have orders at the bank; the Depot in "Anlagen" has none
const ORDER_ACCOUNTS = [orderAccount({ accountId: 1, createStanding: true, createScheduled: true }), orderAccount({ accountId: 2, createScheduled: true })];
const ORDERS = [scheduled(1, 1, "Hausverwaltung"), scheduled(2, 2, "Sparplan")];

/** The orders of a scope, as the server picks them (groups here hold only the accounts of "Privat"). */
function listOrders(req: FakeRequest) {
    const parts = scopeParts(req.query.get("scope") ?? "all");
    const ids = parts.length === 0 ? [1, 2] : parts.flatMap((p) => (p.kind === "group" ? (p.id === 1 ? [1, 2] : []) : [p.id]));
    return { orders: ORDERS.filter((o) => ids.includes(o.accountId)), accounts: ORDER_ACCOUNTS.filter((a) => ids.includes(a.accountId)) };
}

function server() {
    return fakeApi({
        listGroups: [group({ id: 1, name: "Privat" }), group({ id: 2, name: "Anlagen" })],
        listAccounts: [
            account({ id: 1, name: "Girokonto", connectionId: 1, groupId: 1 }),
            account({ id: 2, name: "Tagesgeld", connectionId: 1, groupId: 1 }),
            account({ id: 3, name: "Depot", connectionId: 1, groupId: 2 }),
        ],
        transferAccounts: [
            transferAccount({ id: 1, name: "Girokonto", standing: true, scheduled: true, orderRules: RULES }),
            transferAccount({ id: 2, name: "Tagesgeld", scheduled: true, orderRules: RULES }),
        ],
        listOrders,
        listPayees: { payees: [], suggestions: [] },
        searchBanks: [],
    });
}

const tree = () => screen.findByRole("tree", { name: "Konten" });
const payees = () => within(screen.getByRole("region", { name: "Aufträge" })).queryAllByRole("button").map((b) => b.textContent ?? "");

describe("the orders page", () => {
    it("shows only the accounts with orders at the bank and the groups above them", async () => {
        server();
        await renderApp("/orders");
        expect(await screen.findByRole("heading", { level: 1, name: "Aufträge" })).toBeTruthy();
        expect(screen.getByRole("heading", { level: 2, name: "Daueraufträge und Terminüberweisungen" })).toBeTruthy();
        const rows = within(await tree()).getAllByRole("treeitem");
        await waitFor(() => expect(within(rows[0]!.parentElement!).getAllByRole("treeitem").map((r) => r.textContent)).toEqual([expect.stringContaining("Privat"), expect.stringContaining("Girokonto"), expect.stringContaining("Tagesgeld")]));
    });

    it("filters the orders by the account or group clicked", async () => {
        const api = server();
        await renderApp("/orders");
        const user = userEvent.setup();
        await waitFor(() => expect(payees()).toHaveLength(2));
        await user.click(await within(await tree()).findByRole("treeitem", { name: /Tagesgeld/ }));
        await waitFor(() => expect(payees()).toEqual([expect.stringContaining("Sparplan")]));
        expect(within(await tree()).getByRole("treeitem", { name: /Tagesgeld/ }).getAttribute("aria-selected")).toBe("true");
        expect(api.callsOf("listOrders").map((c) => c.query.get("scope"))).toContain("account:2");

        await user.click(within(await tree()).getByRole("treeitem", { name: /Privat/ }));
        await waitFor(() => expect(payees()).toHaveLength(2));
        // Clicking the account picked again shows all accounts
        await user.click(await within(await tree()).findByRole("treeitem", { name: /Tagesgeld/ }));
        await waitFor(() => expect(payees()).toHaveLength(1));
        await user.click(within(await tree()).getByRole("treeitem", { name: /Tagesgeld/ }));
        await waitFor(() => expect(payees()).toHaveLength(2));
        expect(within(await tree()).getAllByRole("treeitem").filter((r) => r.getAttribute("aria-selected") === "true")).toEqual([]);
    });

    it("starts a new order from the one account picked, else lets the form choose", async () => {
        server();
        await renderApp("/orders");
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "Neuer Auftrag" }));
        let form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).getByRole("radiogroup")).toBeTruthy();
        await user.click(within(form).getByRole("button", { name: "Abbrechen" }));

        await user.click(await within(await tree()).findByRole("treeitem", { name: /Girokonto/ }));
        await waitFor(() => expect(payees()).toHaveLength(1));
        await user.click(screen.getByRole("button", { name: "Neuer Auftrag" }));
        form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).queryByRole("radiogroup")).toBeNull();
        expect(within(form).getByText("Girokonto")).toBeTruthy();
        expect(within(form).getByRole("button", { name: "Regelmäßig" }).getAttribute("aria-pressed")).toBe("true");
    });
});
