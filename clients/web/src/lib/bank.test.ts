import { beforeEach, describe, expect, it } from "vitest";
import type { SyncRun } from "@mbm/shared";
import { receiveSyncRuns, syncingAccountIds } from "./bank";
import { queryClient } from "./queries";
import { currentDialog, getUi, ui } from "./ui";

const run = (patch: Partial<SyncRun>): SyncRun => ({
    id: "00000000-0000-4000-8000-000000000000",
    connectionId: 1,
    connectionName: "Testbank",
    status: "running",
    challenge: null,
    accountIds: [1, 2],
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
    ...patch,
});

describe("syncingAccountIds", () => {
    it("covers the accounts of running runs and of runs waiting for an approval", () => {
        expect([...syncingAccountIds([run({ accountIds: [1] }), run({ status: "approval", accountIds: [2] })])]).toEqual([1, 2]);
    });

    it("leaves out finished and failed runs", () => {
        expect(syncingAccountIds([run({ status: "done" }), run({ status: "error" })]).size).toBe(0);
    });

    it("leaves out runs for the orders alone", () => {
        expect(syncingAccountIds([run({ ordersOnly: true })]).size).toBe(0);
    });

    it("leaves out accounts the bank no longer reports", () => {
        expect([...syncingAccountIds([run({ missingAccounts: [2] })])]).toEqual([1]);
    });
});

describe("receiveSyncRuns", () => {
    const app = { decoupled: true, text: "In der App freigeben.", medium: "", validUntil: "", methodName: "App" };
    const tan = { ...app, decoupled: false, text: "TAN eingeben." };
    const toasts = () => getUi().toasts.map((t) => [t.tone, t.text]);

    beforeEach(() => {
        ui.close();
        for (const t of getUi().toasts) ui.dismissToast(t.id);
        queryClient.setQueryData(["sync"], [run({})]);
    });

    it("lets an approval in the app wait in the background, with a toast", () => {
        receiveSyncRuns([run({ status: "approval", challenge: app })]);
        expect(currentDialog()).toBeNull();
        expect(toasts()).toEqual([["info", "Testbank: Bitte in der App freigeben"]]);
    });

    it("opens the fetch panel for a TAN", () => {
        receiveSyncRuns([run({ status: "approval", challenge: tan })]);
        expect(currentDialog()).toEqual({ kind: "sync" });
        expect(toasts()).toEqual([]);
    });

    it("ends an approval that ran out in the app in a toast, not in the panel", () => {
        queryClient.setQueryData(["sync"], [run({ status: "approval", challenge: app })]);
        receiveSyncRuns([run({ status: "error", error: "bank_error", message: "Die Freigabe in der App kam nicht rechtzeitig." })]);
        expect(currentDialog()).toBeNull();
        expect(toasts()).toEqual([["error", "Testbank: Die Freigabe in der App kam nicht rechtzeitig."]]);
    });

    it("names what a fetch could not bring", () => {
        receiveSyncRuns([run({ status: "done", unreadable: 2, incompleteAccounts: [1], foreignAccounts: [2] })]);
        expect(toasts()).toEqual([
            ["error", "Testbank: 2 Umsätze nicht lesbar"],
            ["error", "Testbank: Umsätze für 1 Konto unvollständig"],
            ["error", "Testbank: 1 Konto in Fremdwährung nicht abgerufen"],
        ]);
    });

    it("opens the fetch panel for a run that fails after the approval", () => {
        queryClient.setQueryData(["sync"], [run({ status: "approval", challenge: app })]);
        receiveSyncRuns([run({})]);
        receiveSyncRuns([run({ status: "error", error: "bank_error", message: "Fehler." })]);
        expect(currentDialog()).toEqual({ kind: "sync" });
    });
});
