import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeApi } from "../testing/fakeApi";
import { account, group } from "../testing/fixtures";
import { renderApp } from "../testing/renderApp";

// The tree stands beside the list; the list itself is not needed here
vi.mock("../pages/Transactions", () => ({ TransactionsPage: () => <h1>Umsätze im Test</h1> }));

const row = (name: string) => screen.getAllByRole("treeitem").find((r) => r.textContent?.includes(name))!;

describe("account tree", () => {
    it("adds up the new bookings of a group and its subgroups", async () => {
        const api = fakeApi({
            listGroups: [group({ id: 1, name: "Privat" }), group({ id: 2, name: "Alltag", parentId: 1 }), group({ id: 3, name: "Leer" })],
            listAccounts: [
                account({ id: 1, name: "Sparkonto", groupId: 1 }),
                account({ id: 2, name: "Girokonto", groupId: 2 }),
                account({ id: 3, name: "Ohne Gruppe" }),
            ],
            unreadCounts: { accounts: [{ accountId: 1, count: 2 }, { accountId: 2, count: 3 }, { accountId: 3, count: 4 }], total: 9 },
        });
        await renderApp("/transactions");
        await waitFor(() => expect(row("Privat").textContent).toContain("5 neue Umsätze"));
        expect(row("Alltag").textContent).toContain("3 neue Umsätze");
        expect(row("Sparkonto").textContent).toContain("2 neue Umsätze");
        expect(row("Leer").textContent).not.toContain("neue Umsätze");
        expect(api.problems).toEqual([]);
    });
});
