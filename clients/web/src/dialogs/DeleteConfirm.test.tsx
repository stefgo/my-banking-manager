// Deleting an offline account and removing a bank access: both ask for the own password first.

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { Account, BankConnection } from "@mbm/shared";
import { confirmDeleteAccount } from "../lib/menus";
import { failure, fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";

/** Confirms the open dialog with a wrong password, then with the right one. */
async function confirmWith(button: string) {
    const dialog = await screen.findByRole("dialog");
    for (const password of ["falsch", "geheim"]) {
        await userEvent.type(within(dialog).getByLabelText("Dein Passwort"), password);
        await userEvent.click(within(dialog).getByRole("button", { name: button }));
        if (password === "falsch") expect(await within(dialog).findByText("Das Passwort stimmt nicht.")).toBeTruthy();
    }
}
const checked = (req: { body: unknown }) => ((req.body as { password: string }).password === "geheim" ? { ok: true as const } : failure(401, "wrong_password", "Das Passwort stimmt nicht."));

it("deletes an account with the own password and stays open after a wrong one", async () => {
    const api = fakeApi({ activity: [], deleteAccount: checked });
    await renderApp("/settings?tab=activity");
    act(() => confirmDeleteAccount({ id: 7, name: "Bar", transactionCount: 2 } as Account));
    await confirmWith("Konto löschen");
    expect(await screen.findByText("Konto gelöscht")).toBeTruthy();
    expect(api.callsOf("deleteAccount").map((c) => [c.params.id, c.body])).toEqual([["7", { password: "falsch" }], ["7", { password: "geheim" }]]);
});

it("removes a bank access with the own password and keeps its accounts", async () => {
    const access: BankConnection = {
        id: 3, name: "Testbank", bankName: "Testbank", icon: "landmark", color: "blue", otherLogins: [], accountCount: 0,
        kind: "fints", fints: { blz: "37050299", fintsUrl: "https://bank.example.invalid/", bic: null }, myLogin: null,
    };
    const api = fakeApi({ listConnections: [access], bankDirectory: { banks: 1, generated: "2026-12-01", origin: "image", autoUpdate: false, checkedAt: null, lastError: null }, deleteConnection: checked });
    await renderApp("/settings?tab=accounts");
    await userEvent.click(await screen.findByRole("button", { name: "Aktionen für „Testbank“" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Bankzugang entfernen" }));
    await confirmWith("Entfernen");
    await waitFor(() => expect(api.callsOf("deleteConnection")).toHaveLength(2));
    expect(await screen.findByText("Bankzugang entfernt")).toBeTruthy();
    expect(api.callsOf("deleteConnection")[1]).toMatchObject({ params: { id: "3" }, body: { password: "geheim" } });
    expect(api.callsOf("deleteConnection")[1]!.query.get("accounts")).toBe("keep");
});
