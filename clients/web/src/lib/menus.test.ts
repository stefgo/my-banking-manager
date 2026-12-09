import { describe, expect, it } from "vitest";
import type { Account } from "@mbm/shared";
import { accountMenu } from "./menus";

const account = (patch: Partial<Account> = {}): Account => ({
    id: 1, kind: "other", connectionId: null, name: "Bar", icon: "wallet", color: "green", groupId: null, position: 0, hidden: false, closedOn: null, iban: null, cardNumber: null,
    currency: "EUR", openingBalance: 0, balance: 0, pendingSum: 0, pendingCount: 0, transactionCount: 0, createdAt: "", info: { attributes: [], notes: "", dates: [] }, acceptsCounters: true, unproven: 0, fundingActive: false, fetchedAt: null, bankBalance: null, ...patch,
});
const labels = (a: Account) => accountMenu(a, {} as Parameters<typeof accountMenu>[1], () => undefined).flatMap((e) => e.label ?? []);

describe("accountMenu", () => {
    it("closes open accounts, with and without a bank", () => {
        expect(labels(account())).toContain("Konto auflösen …");
        expect(labels(account())).toContain("Saldo abgleichen");
        expect(labels(account({ connectionId: 1 }))).toContain("Konto auflösen …");
    });

    it("offers the reconciliation with the bank's balance at open bank accounts", () => {
        expect(labels(account({ connectionId: 1 }))).toContain("Abgleich mit dem Saldo der Bank …");
        expect(labels(account())).not.toContain("Abgleich mit dem Saldo der Bank …");
        expect(labels(account({ connectionId: 1, closedOn: "2026-11-01" }))).not.toContain("Abgleich mit dem Saldo der Bank …");
    });

    it("opens closed ones again and offers no balance to check", () => {
        const closed = labels(account({ closedOn: "2026-11-01" }));
        expect(closed).toContain("Konto wieder öffnen");
        expect(closed).not.toContain("Konto auflösen …");
        expect(closed).not.toContain("Saldo abgleichen");
        expect(closed).toContain("Importieren …");
        expect(labels(account({ connectionId: 1, closedOn: "2026-11-01" }))).toContain("Konto wieder öffnen");
    });

    it("offers the origin of payments where the matcher decided something", () => {
        const menu = (funding: boolean) => accountMenu(account({ connectionId: 1 }), {} as Parameters<typeof accountMenu>[1], () => undefined, undefined, 0, undefined, funding).flatMap((e) => e.label ?? []);
        expect(menu(false)).not.toContain("Herkunft von Zahlungen …");
        expect(menu(true)).toContain("Herkunft von Zahlungen …");
    });
});
