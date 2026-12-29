// The notice for a fetch that waits for the approval in the bank's app: it stays, and cancels.

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncRun } from "@mbm/shared";
import { setSyncRuns } from "../lib/bank";
import { queryClient } from "../lib/queries";
import { currentDialog, getUi, ui } from "../lib/ui";
import { failure, fakeApi } from "../testing/fakeApi";
import { ApprovalNotices } from "./ApprovalNotice";
import { Modal, Toasts } from "./common";

const waiting: SyncRun = {
    id: "6f1c2b9e-0d3a-4f5e-9a7b-1c2d3e4f5a6b",
    connectionId: 1,
    connectionName: "Testbank",
    status: "approval",
    challenge: { decoupled: true, text: "Bitte die Anmeldung freigeben.", medium: "", validUntil: "", methodName: "App" },
    accountIds: [1],
    newTransactions: 0,
    newAccounts: [],
    missingAccounts: [],
    consentEndedAccounts: [],
    ordersOnly: false,
    ordersMessage: null,
    foreignCurrency: 0,
    unreadable: 0,
    incompleteAccounts: [],
    foreignAccounts: [],
    noBalanceAccounts: [],
    error: null,
    message: null,
    startedAt: "2026-01-01T00:00:00.000Z",
    finishedAt: null,
};
const TITLE = "Testbank: Bitte in der App freigeben";

const show = (dialog?: React.ReactNode) =>
    render(
        <QueryClientProvider client={queryClient}>
            {dialog}
            <Toasts><ApprovalNotices /></Toasts>
        </QueryClientProvider>,
    );

beforeEach(() => {
    ui.close();
    for (const t of getUi().toasts) ui.dismissToast(t.id);
    setSyncRuns([waiting]);
});

describe("ApprovalNotices", () => {
    it("stays as long as the fetch waits, but not beside the open fetch panel", async () => {
        fakeApi();
        show();
        expect(screen.getByText(TITLE)).toBeTruthy();
        act(() => ui.open({ kind: "sync" }));
        expect(screen.queryByText(TITLE)).toBeNull();
        act(() => ui.close());
        expect(screen.getByText(TITLE)).toBeTruthy();
        act(() => setSyncRuns([{ ...waiting, status: "running", challenge: null }]));
        await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
    });

    it("cancels the fetch and leaves an open dialog as it is", async () => {
        const api = fakeApi({ cancelSync: { ok: true } });
        const onClose = vi.fn();
        show(<Modal title="Buchung" onClose={onClose}><input aria-label="Betrag" /></Modal>);
        // Radix listens for clicks outside only after its first tick
        await act(() => new Promise((r) => setTimeout(r, 10)));
        await userEvent.setup({ pointerEventsCheck: 0 }).click(screen.getByRole("button", { name: "Abbrechen" }));
        expect(await screen.findByText("Wird abgebrochen …")).toBeTruthy();
        await waitFor(() => expect(getUi().toasts.map((t) => t.tone)).toEqual(["info"]));
        expect(api.callsOf("cancelSync").map((c) => c.params.id)).toEqual([waiting.id]);
        expect(onClose).not.toHaveBeenCalled();
        expect(currentDialog()).toBeNull();
    });

    it("can be cancelled again when that failed", async () => {
        fakeApi({ cancelSync: failure(500, "internal", "Fehler.") });
        show();
        await userEvent.setup().click(screen.getByRole("button", { name: "Abbrechen" }));
        await waitFor(() => expect(getUi().toasts.map((t) => t.tone)).toEqual(["error"]));
        expect((screen.getByRole("button", { name: "Abbrechen" }) as HTMLButtonElement).disabled).toBe(false);
    });
});
