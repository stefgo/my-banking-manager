// Windows whose subject is gone close with a note instead of staying open unseen, which kept the
// keyboard shortcuts off (plans/fehler-saldo-monat-und-tastenkuerzel.md, Teil 2). Made-up data only.

import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { overlayOpen } from "../shell/shortcuts";
import { account, transaction } from "../testing/fixtures";
import { failure, fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";
import { getUi, ui } from "./ui";
import { GONE, useCloseDialogWhenGone } from "./useCloseWhenGone";

/** What the details of a booking load besides the booking. */
const DRAWER = { listRules: [], transferAccounts: [] };

const notes = () => getUi().toasts.map((t) => [t.text, t.tone]);

describe("a dialog whose subject is gone", () => {
    it("stays open while its subject may still come", () => {
        ui.open({ kind: "help" });
        renderHook(() => useCloseDialogWhenGone(false, "Weg."));
        expect(getUi().dialog?.kind).toBe("help");
        expect(notes()).toEqual([]);
    });

    it("closes and says why once the subject is gone", () => {
        ui.open({ kind: "help" });
        const { rerender } = renderHook(({ gone }) => useCloseDialogWhenGone(gone, "Weg."), { initialProps: { gone: false } });
        rerender({ gone: true });
        expect(getUi().dialog).toBeNull();
        expect(notes()).toEqual([["Weg.", "info"]]);
    });

    it("leaves a dialog alone that took its place", () => {
        ui.open({ kind: "help" });
        const { rerender } = renderHook(({ gone }) => useCloseDialogWhenGone(gone, "Weg."), { initialProps: { gone: false } });
        ui.open({ kind: "palette" });
        rerender({ gone: true });
        expect(getUi().dialog?.kind).toBe("palette");
        expect(notes()).toEqual([]);
    });
});

describe("in the app", () => {
    it("closes a dialog of an account that no longer exists, and the shortcuts work again", async () => {
        fakeApi({ listAccounts: [account({ id: 1, name: "Girokonto" })] });
        await renderApp("/");
        act(() => ui.open({ kind: "closeAccount", accountId: 99 }));
        await waitFor(() => expect(getUi().dialog).toBeNull());
        expect(notes()).toEqual([[GONE.account, "info"]]);
        expect(overlayOpen()).toBe(false);
    });

    it("keeps a dialog of an account that exists", async () => {
        fakeApi({ listAccounts: [account({ id: 1, name: "Girokonto" })] });
        await renderApp("/");
        act(() => ui.open({ kind: "closeAccount", accountId: 1 }));
        await waitFor(() => expect(document.querySelector(".modal-wrap")).not.toBeNull());
        expect(getUi().dialog?.kind).toBe("closeAccount");
    });

    it("closes a dialog of a booking the server no longer knows", async () => {
        fakeApi({ getTransaction: failure(404, "not_found", "Umsatz nicht gefunden") });
        await renderApp("/");
        act(() => ui.open({ kind: "counterBooking", txId: 42 }));
        await waitFor(() => expect(getUi().dialog).toBeNull());
        expect(notes()).toEqual([[GONE.tx, "info"]]);
    });

    it("closes the details of a booking the server no longer knows", async () => {
        fakeApi({ ...DRAWER, getTransaction: failure(404, "not_found", "Umsatz nicht gefunden") });
        await renderApp("/");
        act(() => ui.openTx(42));
        await waitFor(() => expect(getUi().drawerTx).toBeNull());
        expect(notes()).toEqual([[GONE.tx, "info"]]);
    });

    it("keeps the details of a deleted booking the server still knows", async () => {
        const tx = transaction({ id: 42, accountId: 1, amount: -1250, deletedAt: "2026-12-01T10:00:00.000Z" });
        fakeApi({ ...DRAWER, listAccounts: [account({ id: 1, name: "Girokonto" })], getTransaction: tx });
        await renderApp("/");
        act(() => ui.openTx(42));
        await waitFor(() => expect(document.querySelector(".drawer")).not.toBeNull());
        expect(getUi().drawerTx).toBe(42);
    });
});
