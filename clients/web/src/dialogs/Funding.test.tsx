// "Herkunft von Zahlungen": what the matcher assigned waits in "Zu bestätigen" until someone confirms
// it (plans/herkunft-bestaetigen.md); who made and who confirmed a decision shows at the case.

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { FundingCaseView, FundingOverview } from "@mbm/shared";
import { ui } from "../lib/ui";
import { fakeApi } from "../testing/fakeApi";
import { account, transaction } from "../testing/fixtures";
import { renderApp } from "../testing/renderApp";

const PAYPAL = account({ id: 1, name: "PayPal", balance: 0 });
const BOOKINGS = [
    transaction({ id: 21, accountId: 1, amount: -8000, bookingDate: "2026-11-02", counterpartyName: "Gartenwelt" }),
    transaction({ id: 22, accountId: 1, amount: -4500, bookingDate: "2026-11-03", counterpartyName: "Baumarkt" }),
    transaction({ id: 23, accountId: 1, amount: -1200, bookingDate: "2026-11-04", counterpartyName: "Buchladen" }),
    transaction({ id: 24, accountId: 1, amount: -900, bookingDate: "2026-11-05", counterpartyName: "Kiosk" }),
];

const kase = (over: Partial<FundingCaseView> & Pick<FundingCaseView, "decisionId" | "paymentId">): FundingCaseView => ({
    refundIds: [],
    repaymentId: null,
    source: "balance",
    madeBy: "auto",
    level: "sure",
    probability: 0.97,
    open: false,
    stale: false,
    priorOnly: false,
    fresh: null,
    madeByName: null,
    confirmation: null,
    createdAt: "2026-11-06T10:00:00.000Z",
    points: [],
    repaymentPoints: [],
    alternatives: [],
    neverCredit: false,
    paidBy: null,
    paidAmount: null,
    overdue: false,
    ...over,
});

const CASES = [
    kase({ decisionId: 1, paymentId: 21, fresh: "new" }),
    kase({ decisionId: 2, paymentId: 22, fresh: "changed" }),
    kase({ decisionId: 3, paymentId: 23, confirmation: { by: "Ben", at: "2026-12-11T09:00:00.000Z" } }),
    kase({ decisionId: 4, paymentId: 24, madeBy: "user", madeByName: "Testperson", probability: 1 }),
];

function server(cases: FundingCaseView[] = CASES) {
    const overview = (): FundingOverview => ({ enabled: true, cases, unpaired: [], bookings: BOOKINGS });
    return fakeApi({
        listAccounts: [PAYPAL],
        listTransactions: { items: [], total: 0, count: 0, truncated: false },
        series: { points: [] },
        payees: [],
        listRules: [],
        transferAccounts: [],
        fundingSummary: [{ accountId: 1, fresh: 1, changed: 1, open: 0, stale: 0, overdue: 0 }],
        funding: overview,
        confirmFunding: (req) => ({ confirmed: (req.body as { ids: number[] }).ids.length }),
    });
}

async function openDialog() {
    await renderApp("/transactions?scope=account:1");
    act(() => ui.open({ kind: "funding", accountId: 1 }));
    return screen.findByRole("dialog");
}

const rowOf = (name: string): HTMLElement => screen.getByText(name).closest<HTMLElement>(".fd-row")!;

describe("confirming the origin of payments", () => {
    it("opens at what waits for a confirmation and confirms nothing by looking", async () => {
        const api = server();
        const dialog = await openDialog();
        expect(within(dialog).getByRole("button", { name: /Zu bestätigen/ }).getAttribute("aria-pressed")).toBe("true");
        await within(dialog).findByText("Gartenwelt");
        expect(within(rowOf("Gartenwelt")).getByText("neu")).toBeTruthy();
        expect(within(rowOf("Baumarkt")).getByText("geändert")).toBeTruthy();
        expect(within(dialog).queryByText("Buchladen")).toBeNull();
        expect(api.callsOf("confirmFunding")).toEqual([]);
    });

    it("confirms one case, or every case of the tab", async () => {
        const api = server();
        const dialog = await openDialog();
        await within(dialog).findByText("Gartenwelt");
        await userEvent.click(within(rowOf("Gartenwelt")).getByRole("button", { name: "Bestätigen" }));
        await waitFor(() => expect(api.callsOf("confirmFunding").map((c) => c.body)).toEqual([{ ids: [1] }]));
        await userEvent.click(within(dialog).getByRole("button", { name: "Alle bestätigen" }));
        await waitFor(() => expect(api.callsOf("confirmFunding").map((c) => c.body)).toEqual([{ ids: [1] }, { ids: [1, 2] }]));
    });

    it("names who confirmed a decision of the matcher and who made one by hand", async () => {
        server();
        const dialog = await openDialog();
        await userEvent.click(await within(dialog).findByRole("button", { name: /Zugeordnet/ }));
        expect(within(rowOf("Buchladen")).getByText("bestätigt von Ben am 11.12.2026")).toBeTruthy();
        expect(within(rowOf("Buchladen")).queryByRole("button", { name: "Bestätigen" })).toBeNull();
        expect(within(rowOf("Kiosk")).getByText("von dir")).toBeTruthy();
    });

    it("leaves the tab out when nothing waits", async () => {
        server(CASES.slice(2));
        const dialog = await openDialog();
        await within(dialog).findByText("Buchladen");
        expect(within(dialog).queryByRole("button", { name: /Zu bestätigen/ })).toBeNull();
    });
});
