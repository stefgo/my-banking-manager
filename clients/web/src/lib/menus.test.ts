import { describe, expect, it } from "vitest";
import type { Account, AccountGroup } from "@mbm/shared";
import { accountMenu, deletedTxEntries, groupMenu, txMoreEntries } from "./menus";

const account = (patch: Partial<Account> = {}): Account => ({
    id: 1, ident: "1000000001", kind: "other", connectionId: null, name: "Bar", accountName: "Bar", bankId: null, icon: "wallet", color: "green", groupId: null, position: 0, hidden: false, access: "manage", closedOn: null, iban: null, cardNumber: null, owner: null,
    currency: "EUR", openingBalance: 0, balance: 0, bookedBalance: 0, pendingSum: 0, pendingCount: 0, transactionCount: 0, createdAt: "", info: { attributes: [], notes: "", dates: [] }, acceptsCounters: true, unproven: 0, fundingActive: false, fetchedAt: null, bankBalance: null, ...patch,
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

describe("groupMenu", () => {
    it("marks as read only where an account of the group has new bookings", () => {
        const group: AccountGroup = { id: 1, parentId: null, name: "Haushalt", icon: "folder", color: "blue", position: 0, info: { attributes: [], notes: "", dates: [] } };
        const entry = (unread: [number, number][]) => groupMenu(group, {} as Parameters<typeof groupMenu>[1], () => undefined, [1, 2], new Map(unread)).find((e) => e.label === "Alle als gelesen markieren");
        expect(entry([])?.disabled).toBe(true);
        expect(entry([[3, 4]])?.disabled).toBe(true);
        expect(entry([[2, 1]])?.disabled).toBe(false);
    });
});

describe("txMoreEntries", () => {
    const none = () => undefined;
    const base = { unread: false, toggleUnread: none, copy: none, remove: none };

    it("offers only the actions passed, and deleting last, apart and red", () => {
        const items = txMoreEntries(base);
        expect(items.flatMap((e) => e.label ?? [])).toEqual(["Als neu markieren", "Kopieren", "Löschen"]);
        expect(items.at(-2)?.separator).toBe(true);
        expect(items.at(-1)?.danger).toBe(true);
    });

    it("keeps the order of the plan (Z11)", () => {
        const items = txMoreEntries({ ...base, unread: true, rule: none, transfer: none, counter: none, link: none, source: none });
        expect(items.flatMap((e) => e.label ?? [])).toEqual([
            "Daraus eine Regel machen",
            "Überweisen an …",
            "Gegenbuchung anlegen …",
            "Mit Umsatz verknüpfen …",
            "Herkunft festlegen …",
            "Als gelesen markieren",
            "Kopieren",
            "Löschen",
        ]);
    });

    it("lets a deleted booking be deleted for good only where allowed", () => {
        expect(deletedTxEntries({ copy: none }).flatMap((e) => e.label ?? [])).toEqual(["Kopieren"]);
        expect(deletedTxEntries({ copy: none, purge: none }).at(-1)).toMatchObject({ label: "Endgültig löschen", danger: true });
    });
});
