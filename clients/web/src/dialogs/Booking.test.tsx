// Booking by hand and changing a booking (plans/web-uneinheitlichkeiten.md, Punkt 6): errors at the
// fields, what goes to the server, and what was typed survives a refetch. Made-up data only.

import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { todayIso } from "@mbm/shared";
import { queryClient } from "../lib/queries";
import { getUi, ui } from "../lib/ui";
import { account, transaction } from "../testing/fixtures";
import { failure, fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";

const CASH = account({ id: 1, name: "Bargeld" });
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe("booking by hand", () => {
    it("shows the errors at the fields and focuses the first", async () => {
        const api = fakeApi({ listAccounts: [CASH], payees: [] });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", accountId: 1 }));
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "Buchung erfassen" }));
        expect(await screen.findByText("Bitte einen Betrag größer als 0 eingeben.")).toBeTruthy();
        expect(screen.getByText("Bitte eine Gegenseite angeben.")).toBeTruthy();
        await waitFor(() => expect(document.activeElement).toBe(field("Betrag")));
        expect(api.callsOf("createTransaction")).toHaveLength(0);
        // From then on the messages follow what is typed
        await user.type(field("Gegenseite"), "Wochenmarkt");
        expect(screen.queryByText("Bitte eine Gegenseite angeben.")).toBeNull();
    });

    it("sends the booking to the account picked", async () => {
        const api = fakeApi({ listAccounts: [CASH], payees: [], createTransaction: transaction({ id: 7, accountId: 1, amount: -1250 }) });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", accountId: 1 }));
        const user = userEvent.setup();
        await user.type(await screen.findByLabelText("Betrag"), "12,5");
        await user.type(field("Gegenseite"), " Wochenmarkt ");
        await user.type(field("Verwendungszweck"), "Gemüse");
        await user.click(screen.getByRole("button", { name: "Buchung erfassen" }));
        await waitFor(() => expect(api.callsOf("createTransaction")).toHaveLength(1));
        expect(api.callsOf("createTransaction")[0]).toMatchObject({
            params: { id: "1" },
            body: { bookingDate: todayIso(), amount: -1250, counterpartyName: "Wochenmarkt", remittance: "Gemüse", status: "booked" },
        });
        await waitFor(() => expect(document.querySelector(".modal-wrap")).toBeNull());
    });
});

describe("changing a booking made by hand", () => {
    const own = transaction({ id: 5, accountId: 1, amount: -1250, counterpartyName: "Wochenmarkt" });

    it("allows an amount of 0 and keeps the booking's own counterparty", async () => {
        const api = fakeApi({ listAccounts: [CASH], payees: [], getTransaction: own, updateTransaction: { ...own, amount: 0 } });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", txId: 5 }));
        const user = userEvent.setup();
        await waitFor(() => expect(field("Gegenseite").value).toBe("Wochenmarkt"));
        await user.clear(field("Betrag"));
        await user.type(field("Betrag"), "0");
        await user.click(screen.getByRole("button", { name: "Speichern" }));
        await waitFor(() => expect(api.callsOf("updateTransaction")).toHaveLength(1));
        expect(api.callsOf("updateTransaction")[0]!.body).toMatchObject({ amount: 0, counterpartyName: "Wochenmarkt" });
        expect(api.callsOf("setTransactionEdit")).toHaveLength(0);
    });

    it("keeps what was typed when the booking is fetched again", async () => {
        const api = fakeApi({ listAccounts: [CASH], payees: [], getTransaction: own });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", txId: 5 }));
        const user = userEvent.setup();
        await waitFor(() => expect(field("Gegenseite").value).toBe("Wochenmarkt"));
        await user.type(field("Verwendungszweck"), "Obst");
        await act(() => queryClient.invalidateQueries({ queryKey: ["transactions"] }));
        await waitFor(() => expect(api.callsOf("getTransaction").length).toBeGreaterThan(1));
        expect(field("Verwendungszweck").value).toBe("Obst");
    });
});

describe("opening a booking to change", () => {
    it("shows no form until the booking has arrived, then the one that fits it", async () => {
        const fromBank = transaction({ id: 9, accountId: 1, amount: -4990, source: "bank", counterpartyName: "Stadtwerke" });
        let arrive = (): void => undefined;
        const arrived = new Promise<void>((resolve) => (arrive = resolve));
        fakeApi({ listAccounts: [CASH], payees: [], getTransaction: async () => (await arrived, fromBank) });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", txId: 9 }));
        await waitFor(() => expect(getUi().dialog?.kind).toBe("booking"));
        expect(document.querySelector(".modal-wrap")).toBeNull();
        act(() => arrive());
        expect(await screen.findByText("Umsatz ändern")).toBeTruthy();
        expect(screen.queryByText("Buchung ändern")).toBeNull();
    });

    it("closes when the server no longer knows the booking", async () => {
        fakeApi({ listAccounts: [CASH], payees: [], getTransaction: failure(404, "not_found", "Umsatz nicht gefunden") });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", txId: 9 }));
        await waitFor(() => expect(getUi().dialog).toBeNull());
        expect(document.querySelector(".modal-wrap")).toBeNull();
    });
});

describe("changing a booking from the bank", () => {
    const fromBank = transaction({ id: 9, accountId: 1, amount: -4990, source: "bank", counterpartyName: "Stadtwerke" });

    it("sends an own text and leaves amount and date alone", async () => {
        const api = fakeApi({ listAccounts: [CASH], payees: [], getTransaction: fromBank, setTransactionEdit: { ...fromBank, edits: { counterparty: { value: "Strom", source: "manual" }, remittance: null } } });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", txId: 9 }));
        const user = userEvent.setup();
        expect(await screen.findByText("Umsatz ändern")).toBeTruthy();
        await user.clear(field("Gegenseite"));
        await user.type(field("Gegenseite"), "Strom");
        await user.click(screen.getByRole("button", { name: "Speichern" }));
        await waitFor(() => expect(api.callsOf("setTransactionEdit")).toHaveLength(1));
        expect(api.callsOf("setTransactionEdit")[0]).toMatchObject({ params: { id: "9", field: "counterparty" }, body: { value: "Strom" } });
        expect(api.callsOf("updateTransaction")).toHaveLength(0);
    });

    it("needs an amount", async () => {
        const api = fakeApi({ listAccounts: [CASH], payees: [], getTransaction: fromBank });
        await renderApp("/");
        act(() => ui.open({ kind: "booking", txId: 9 }));
        const user = userEvent.setup();
        expect(await screen.findByText("Umsatz ändern")).toBeTruthy();
        await user.clear(field("Betrag"));
        await user.click(screen.getByRole("button", { name: "Speichern" }));
        expect(await screen.findByText("Bitte einen Betrag eingeben.")).toBeTruthy();
        expect(api.calls.filter((c) => c.route === "updateTransaction" || c.route === "setTransactionEdit")).toHaveLength(0);
    });
});
