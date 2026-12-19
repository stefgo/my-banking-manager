// Setting up the VW Bank (web access, read only): offered only with its connector; user name and
// password, then the account list with the approval in the app. Made-up data only.

import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { BankConnection, BankLogin } from "@mbm/shared";
import { ui } from "../lib/ui";
import { fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";

const STATUS = { embedded: true, reachable: true, version: "0.12.0", productConfigured: true };

const webLogin = (status: BankLogin["status"]): Extract<BankLogin, { kind: "web" }> => ({ id: 1, kind: "web", loginHint: "••••piel", status, lastSyncAt: null, lastError: null, inFetchAll: true });

const access = (myLogin: Extract<BankLogin, { kind: "web" }> | null): BankConnection => ({
    id: 7,
    kind: "web",
    web: { site: "vwbank" },
    name: "VW Bank",
    bankName: "Volkswagen Bank",
    icon: "landmark",
    color: "blue",
    myLogin,
    otherLogins: [],
    accountCount: 0,
});

describe("adding the VW Bank", () => {
    it("is offered only where the installation has its connector", async () => {
        fakeApi({ connectorStatus: [{ name: "fints", ...STATUS }] });
        await renderApp("/");
        act(() => ui.open({ kind: "addAccount" }));
        expect(await screen.findByText("Bank (FinTS)")).toBeTruthy();
        expect(screen.queryByText("VW Bank (nur Umsätze)")).toBeNull();
    });

    it("adds the access, stores user name and password and goes on to the account list", async () => {
        const api = fakeApi({
            connectorStatus: [{ name: "vwbank", ...STATUS }],
            createWebConnection: access(null),
            setWebLogin: webLogin("setup"),
            offeredAccounts: { status: "approval", operationId: "6f1c2b9e-0d3a-4f5e-9a7b-1c2d3e4f5a6b", challenge: { decoupled: true, text: "Bitte die Anmeldung in der App der VW Bank freigeben.", methodName: "Freigabe in der App", medium: "", validUntil: "2026-12-16T10:05:00.000Z" } },
        });
        await renderApp("/");
        act(() => ui.open({ kind: "addAccount" }));
        const user = userEvent.setup();
        await user.click(await screen.findByText("VW Bank (nur Umsätze)"));
        expect(await screen.findByText(/nur lesend: Überweisen und Aufträge gehen über diesen Zugang nicht/)).toBeTruthy();
        const next = screen.getByRole("button", { name: "Weiter" });
        expect(next).toHaveProperty("disabled", true);
        await user.type(screen.getByLabelText("Benutzername"), "alex.beispiel");
        await user.type(screen.getByLabelText("Passwort"), "geheim-123");
        await user.click(next);
        await waitFor(() => expect(api.callsOf("setWebLogin")).toHaveLength(1));
        expect(api.callsOf("createWebConnection")[0]!.body).toEqual({ site: "vwbank" });
        expect(api.callsOf("setWebLogin")[0]).toMatchObject({ params: { id: "7" }, body: { userName: "alex.beispiel", password: "geheim-123" } });
        // The account list asks for the approval in the app
        expect(await screen.findByText(/Bitte in der App freigeben/)).toBeTruthy();
        expect(screen.getByText("Bitte die Anmeldung in der App der VW Bank freigeben.")).toBeTruthy();
        expect(api.problems).toEqual([]);
    });

    it("changes user name and password of a login that already reaches its accounts", async () => {
        const api = fakeApi({ connectorStatus: [{ name: "vwbank", ...STATUS }], listConnections: [access(webLogin("pin_wrong"))], setWebLogin: webLogin("ready") });
        await renderApp("/");
        act(() => ui.open({ kind: "webSetup", connectionId: 7 }));
        expect(await screen.findByRole("heading", { name: "Zugangsdaten ändern" })).toBeTruthy();
        const user = userEvent.setup();
        await user.type(screen.getByLabelText("Benutzername"), "alex.beispiel");
        await user.type(screen.getByLabelText("Passwort"), "neu-456");
        await user.click(screen.getByRole("button", { name: "Speichern" }));
        expect(await screen.findByText("Zugangsdaten geändert")).toBeTruthy();
        expect(api.callsOf("createWebConnection")).toEqual([]);
        expect(api.callsOf("offeredAccounts")).toEqual([]);
    });
});
