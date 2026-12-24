// Role and accounts of the users: what the dialogs send, and what a member does not get to see.

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Me } from "@mbm/shared";
import { fakeApi } from "../../testing/fakeApi";
import { account, startData } from "../../testing/fixtures";
import { renderApp } from "../../testing/renderApp";

const NOW = "2026-11-20T08:00:00.000Z";
const user = (id: number, name: string, role: "admin" | "member") => ({ id, name, role, totpActive: true, createdAt: NOW, lastLoginAt: null });

describe("the settings of the users", () => {
    it("show role and accounts, and send the changed ones with the code", async () => {
        const sent: unknown[] = [];
        fakeApi({
            listUsers: [user(1, "Testperson", "admin"), user(2, "Ben", "member")],
            listAccess: [{ userId: 2, accountId: 1, level: "read" }],
            listDevices: [],
            listAccounts: [account({ id: 1, name: "Haushalt" }), account({ id: 2, name: "Urlaub" })],
            setUserAccess: (req) => {
                sent.push(req.body);
                return { ok: true };
            },
        });
        await renderApp("/settings?tab=users");
        expect(await screen.findByText(/Mitglied, 1 Konto/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Rechte …" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("combobox", { name: "Zugriff auf „Haushalt“" }).textContent).toContain("Ansehen");
        expect(within(dialog).getByRole("combobox", { name: "Zugriff auf „Urlaub“" }).textContent).toContain("Kein Zugriff");
        fireEvent.click(within(dialog).getByRole("button", { name: "Verwalter" }));
        expect(within(dialog).queryByRole("combobox")).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "Mitglied" }));
        fireEvent.change(within(dialog).getByLabelText("Dein Code aus der Authenticator-App"), { target: { value: "123456" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Speichern" }));
        await waitFor(() => expect(sent).toEqual([{ role: "member", accounts: [{ accountId: 1, level: "read" }], code: "123456" }]));
    });

    it("are not there for a member: a link leads to the first tab", async () => {
        fakeApi({ bankDirectory: { banks: 1, generated: "2026-12-01", origin: "image", autoUpdate: false, checkedAt: null, lastError: null }, me: { ...(startData().me as Me), role: "member" } });
        await renderApp("/settings?tab=users");
        expect(await screen.findByRole("heading", { level: 2, name: "Konten" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Benutzer" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Regeln" })).toBeNull();
    });
});
