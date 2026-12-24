// Adding a FinTS bank that MBM has already: a further access with its own name, or joining one
// without an own login. Made-up data only.

import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { BankConnection, BankLogin } from "@mbm/shared";
import { ui } from "../lib/ui";
import { fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";

const BANK = { blz: "12030000", name: "Beispielbank", place: "Berlin", bic: "BYLADEM1001" };
const URL_ = "https://fints.example.invalid/";
const login: Extract<BankLogin, { kind: "fints" }> = {
    id: 1, kind: "fints", loginHint: "••••vat", status: "pin_wrong", lastSyncAt: null, lastError: null, inFetchAll: true, fints: { savePin: true, tanMethod: null, tanMedium: null },
};
const access = (id: number, name: string, myLogin: typeof login | null): BankConnection => ({
    id, kind: "fints", fints: { blz: BANK.blz, fintsUrl: URL_, bic: BANK.bic }, name, bankName: BANK.name, icon: "landmark", color: "red",
    myLogin, otherLogins: myLogin ? [] : [{ userName: "Ben", status: "ready" }], accountCount: 1,
});

async function pickBank() {
    await renderApp("/");
    act(() => ui.open({ kind: "bankSetup" }));
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Bank"), "Beispiel");
    await user.click(await screen.findByText("Beispielbank"));
    return user;
}

describe("adding a bank that is there already", () => {
    it("adds a further access with a name of its own and leaves the first login alone", async () => {
        const api = fakeApi({ searchBanks: [BANK], listConnections: [access(3, "Privat", login)], createConnection: access(4, "Geschäftlich", null) });
        const user = await pickBank();
        expect(screen.getByText(/schon über „Privat“ angemeldet/)).toBeTruthy();
        const next = screen.getByRole("button", { name: "Bank prüfen" });
        expect(next).toHaveProperty("disabled", true);
        await user.type(screen.getByLabelText("Name des Zugangs"), "privat");
        expect(screen.getByText("So heißt schon ein Bankzugang.")).toBeTruthy();
        expect(next).toHaveProperty("disabled", true);
        await user.clear(screen.getByLabelText("Name des Zugangs"));
        await user.type(screen.getByLabelText("Name des Zugangs"), "Geschäftlich");
        await user.click(next);
        await waitFor(() => expect(api.callsOf("createConnection")).toHaveLength(1));
        expect(api.callsOf("createConnection")[0]!.body).toEqual({ blz: BANK.blz, fintsUrl: URL_, additional: true, name: "Geschäftlich" });
        expect(await screen.findByLabelText("Anmeldename")).toBeTruthy();
    });

    it("joins an access without an own login, creating none", async () => {
        const api = fakeApi({ searchBanks: [BANK], listConnections: [access(3, "Bens Bank", null)], setLogin: { login: { ...login, status: "setup" }, tanMethods: [] } });
        const user = await pickBank();
        await user.click(screen.getByRole("radio", { name: /„Bens Bank“ mitnutzen/ }));
        await user.click(screen.getByRole("button", { name: "Weiter" }));
        await user.type(await screen.findByLabelText("Anmeldename"), "anna");
        await user.type(screen.getByLabelText("PIN"), "geheim");
        await user.click(screen.getByRole("button", { name: "Anmelden" }));
        await waitFor(() => expect(api.callsOf("setLogin")).toHaveLength(1));
        expect(api.callsOf("setLogin")[0]!.params).toEqual({ id: "3" });
        expect(api.callsOf("createConnection")).toEqual([]);
    });
});

describe("renaming a bank access", () => {
    it("sends the new name", async () => {
        const api = fakeApi({ listConnections: [access(3, "Privat", login)], renameConnection: access(3, "Haushalt", login) });
        await renderApp("/");
        await waitFor(() => expect(api.callsOf("listConnections").length).toBeGreaterThan(0));
        act(() => ui.open({ kind: "renameAccess", connectionId: 3 }));
        const user = userEvent.setup();
        const field = await screen.findByLabelText("Name");
        await user.clear(field);
        await user.type(field, "Haushalt");
        await user.click(screen.getByRole("button", { name: "Umbenennen" }));
        await waitFor(() => expect(api.callsOf("renameConnection")[0]).toMatchObject({ params: { id: "3" }, body: { name: "Haushalt" } }));
    });
});
