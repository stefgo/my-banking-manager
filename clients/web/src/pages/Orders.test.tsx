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

function server(over: Parameters<typeof fakeApi>[0] = {}) {
    return fakeApi({
        listGroups: [group({ id: 1, name: "Privat" }), group({ id: 2, name: "Anlagen" })],
        listAccounts: [
            account({ id: 1, name: "Girokonto", connectionId: 1, groupId: 1, iban: "DE02120300000000202051" }),
            account({ id: 2, name: "Tagesgeld", connectionId: 1, groupId: 1 }),
            account({ id: 3, name: "Depot", connectionId: 1, groupId: 2 }),
        ],
        transferAccounts: [
            transferAccount({ id: 1, name: "Girokonto", standing: true, scheduled: true, orderRules: RULES }),
            transferAccount({ id: 2, name: "Tagesgeld", scheduled: true, orderRules: RULES }),
        ],
        listOrders,
        fetchOrders: [],
        listPayees: { payees: [], suggestions: [] },
        searchBanks: [],
        ...over,
    });
}

const tree = () => screen.findByRole("tree", { name: "Konten" });
const payees = () => within(screen.getByRole("region", { name: "Aufträge" })).queryAllByRole("button").map((b) => b.textContent ?? "");

describe("the orders page", () => {
    it("shows only the accounts with orders at the bank and the groups above them", async () => {
        server();
        await renderApp("/orders");
        expect(await screen.findByRole("heading", { level: 1, name: "Aufträge" })).toBeTruthy();
        expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
        const rows = within(await tree()).getAllByRole("treeitem");
        await waitFor(() => expect(within(rows[0]!.parentElement!).getAllByRole("treeitem").map((r) => r.textContent)).toEqual([expect.stringContaining("Privat"), expect.stringContaining("Girokonto"), expect.stringContaining("Tagesgeld")]));
    });

    it("asks for an account or group while none is picked", async () => {
        server();
        await renderApp("/orders");
        expect(await screen.findByText("Keine Ansicht gewählt")).toBeTruthy();
        expect(payees()).toEqual([]);
        // The head stays: fetching and a new order need no pick
        expect(screen.getByRole("button", { name: "Abrufen" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Neuer Auftrag" })).toBeTruthy();
    });

    it("heads the orders with the account or group picked, its bank details and the last fetch", async () => {
        server();
        await renderApp("/orders");
        const user = userEvent.setup();
        await user.click(await within(await tree()).findByRole("treeitem", { name: /Girokonto/ }));
        const head = (await screen.findByRole("heading", { level: 1, name: "Girokonto" })).closest("section")!;
        expect(within(head).getByText("Konto")).toBeTruthy();
        expect(within(head).getByText("DE02 1203 0000 0000 2020 51")).toBeTruthy();
        expect(within(head).getByText(/^zuletzt abgerufen 01\.12\.2026/)).toBeTruthy();
        expect(within(head).getByText("1")).toBeTruthy();
        expect(within(head).getByRole("button", { name: "Abrufen" })).toBeTruthy();
        expect(within(head).getByRole("button", { name: "Neuer Auftrag" })).toBeTruthy();
        // Without a pick there is no name to head the page with
        expect(screen.queryByRole("heading", { level: 1, name: "Aufträge" })).toBeNull();

        await user.click(within(await tree()).getByRole("treeitem", { name: /Privat/ }));
        const groupHead = (await screen.findByRole("heading", { level: 1, name: "Privat" })).closest("section")!;
        expect(within(groupHead).getByText("Kontogruppe")).toBeTruthy();
        expect(within(groupHead).getByText("2 Konten")).toBeTruthy();
        expect(within(groupHead).getByText("2")).toBeTruthy();
    });

    it("names the own account a transfer between own accounts goes to", async () => {
        server({ listOrders: (req: FakeRequest) => ({ ...listOrders(req), orders: [{ ...scheduled(2, 1, "Sparplan"), payeeAccountId: 2, remittance: "Sparrate" }] }) });
        await renderApp("/orders");
        const user = userEvent.setup();
        await user.click(await within(await tree()).findByRole("treeitem", { name: /Girokonto/ }));
        await waitFor(() => expect(payees()).toEqual([expect.stringContaining("Tagesgeld · einmalig am 20.12.2026 · Sparrate")]));
        expect(screen.getByLabelText("Umbuchung auf")).toBeTruthy();
    });

    it("filters the orders by the account or group clicked", async () => {
        const api = server();
        await renderApp("/orders");
        const user = userEvent.setup();
        await user.click(await within(await tree()).findByRole("treeitem", { name: /Tagesgeld/ }));
        await waitFor(() => expect(payees()).toEqual([expect.stringContaining("Sparplan")]));
        expect(within(await tree()).getByRole("treeitem", { name: /Tagesgeld/ }).getAttribute("aria-selected")).toBe("true");
        expect(api.callsOf("listOrders").map((c) => c.query.get("scope"))).toContain("account:2");

        await user.click(within(await tree()).getByRole("treeitem", { name: /Privat/ }));
        await waitFor(() => expect(payees()).toHaveLength(2));
        // Clicking the account picked again picks nothing
        await user.click(await within(await tree()).findByRole("treeitem", { name: /Tagesgeld/ }));
        await waitFor(() => expect(payees()).toHaveLength(1));
        await user.click(within(await tree()).getByRole("treeitem", { name: /Tagesgeld/ }));
        expect(await screen.findByText("Keine Ansicht gewählt")).toBeTruthy();
        expect(within(await tree()).getAllByRole("treeitem").filter((r) => r.getAttribute("aria-selected") === "true")).toEqual([]);
    });

    it("fetches the orders of what is picked, all of them with nothing picked", async () => {
        const api = server();
        await renderApp("/orders");
        const user = userEvent.setup();
        const fetched = () => api.callsOf("fetchOrders").at(-1)?.body;
        await user.click(await screen.findByRole("button", { name: "Abrufen" }));
        await waitFor(() => expect(fetched()).toEqual({}));

        await user.click(await within(await tree()).findByRole("treeitem", { name: /Tagesgeld/ }));
        await waitFor(() => expect(payees()).toHaveLength(1));
        await user.click(screen.getByRole("button", { name: "Abrufen" }));
        await waitFor(() => expect(fetched()).toEqual({ accountId: 2 }));

        await user.click(within(await tree()).getByRole("treeitem", { name: /Privat/ }));
        await waitFor(() => expect(payees()).toHaveLength(2));
        await user.click(screen.getByRole("button", { name: "Abrufen" }));
        await waitFor(() => expect(fetched()).toEqual({ groupId: 1 }));
    });

    it("starts a new order from the one account picked, else from the first, and offers the others; the check offers the execution", async () => {
        server();
        await renderApp("/orders");
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "Neuer Auftrag" }));
        let form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).getByRole("radiogroup", { name: "Von Konto" })).toBeTruthy();
        await user.click(within(form).getByRole("button", { name: "Abbrechen" }));

        await user.click(await within(await tree()).findByRole("treeitem", { name: /Girokonto/ }));
        await waitFor(() => expect(payees()).toHaveLength(1));
        await user.click(screen.getByRole("button", { name: "Neuer Auftrag" }));
        form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        const from = within(form).getByRole("radiogroup", { name: "Von Konto" });
        expect(within(from).getByRole("radio", { name: /Girokonto/ }).getAttribute("aria-checked")).toBe("true");
        expect(within(form).queryByRole("button", { name: "Regelmäßig" })).toBeNull();
        await user.type(within(form).getByLabelText("Empfänger"), "Erika Beispiel");
        await user.type(within(form).getByLabelText("IBAN"), "DE89370400440532013000");
        await user.type(within(form).getByLabelText("Betrag"), "25");
        await user.click(within(form).getByRole("button", { name: "Weiter zur Prüfung" }));
        const review = await screen.findByRole("region", { name: "Überweisung prüfen" });
        expect(within(review).getByRole("button", { name: "Regelmäßig" }).getAttribute("aria-pressed")).toBe("true");
    });
});
