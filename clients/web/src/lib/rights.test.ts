import { afterEach, describe, expect, it } from "vitest";
import type { Account, Me } from "@mbm/shared";
import { account } from "../testing/fixtures";
import { accountMenu, groupMenu, tidyMenu, txMoreEntries } from "./menus";
import { queryClient } from "./queries";
import { can } from "./rights";
import { settingsGroups } from "./settingsTabs";

const signIn = (role: Me["role"]) => queryClient.setQueryData<Me>(["me"], { id: 1, name: "Testperson", role, deviceId: 1, sessionLocked: false, sessionIdleMinutes: 0 });
const action = {} as Parameters<typeof accountMenu>[1];
const order = { moveTo: () => undefined };
const menu = (over: Partial<Account>) => accountMenu(account({ id: 1, name: "Bar", ...over }), action, () => undefined, order);
const labels = (over: Partial<Account>) => menu(over).flatMap((e) => e.label ?? []);

afterEach(() => queryClient.clear());

describe("what a user is offered", () => {
    it("follows the level on the account, and an unknown account allows nothing", () => {
        expect([can({ access: "read" }, "edit"), can({ access: "edit" }, "edit"), can({ access: "manage" }, "edit"), can(undefined, "read")]).toEqual([false, true, true, false]);
    });

    it("in the menu of an account is what the level allows, without separators left over", () => {
        signIn("member");
        expect(labels({ access: "read" })).toEqual(["Alle als gelesen markieren"]);
        expect(menu({ access: "read" })).toHaveLength(1);
        expect(labels({ access: "edit" })).toEqual(["Alle als gelesen markieren", "Buchung erfassen", "Importieren …"]);
        const manage = labels({ access: "manage" });
        expect(manage).toEqual(expect.arrayContaining(["Umbenennen", "Konto auflösen …", "Konto löschen"]));
        expect(manage).not.toContain("Zugriff …");
        expect(manage).not.toContain("Verschieben nach …");
    });

    it("to administrators only: groups, the order of the tree and the access to accounts", () => {
        const group = { id: 1, parentId: null, name: "Haushalt", icon: "folder", color: "blue", position: 0, info: { attributes: [], notes: "", dates: [] } } as Parameters<typeof groupMenu>[0];
        signIn("member");
        expect(groupMenu(group, action, () => undefined, order)).toEqual([]);
        signIn("admin");
        expect(groupMenu(group, action, () => undefined, order).length).toBeGreaterThan(3);
        expect(labels({ access: "manage" })).toEqual(expect.arrayContaining(["Zugriff …", "Verschieben nach …"]));
    });

    it("are the settings without rules, links, users and system for a member", () => {
        const ids = (admin: boolean) => settingsGroups(admin).flatMap((g) => g.tabs.map((x) => x.id));
        expect(ids(true)).toHaveLength(10);
        expect(ids(false)).toEqual(["accounts", "imports", "deleted", "profile", "activity", "versions"]);
    });

    it("leaves deleting out of a booking that may only be looked at", () => {
        const entries = txMoreEntries({ unread: false, toggleUnread: () => undefined, copy: () => undefined });
        expect(entries.map((e) => e.label)).toEqual(["Als neu markieren", "Kopieren"]);
    });

    it("drops separators at the ends and doubled ones", () => {
        const s = { separator: true };
        expect(tidyMenu([s, { label: "a" }, s, s, { label: "b" }, s])).toEqual([{ label: "a" }, s, { label: "b" }]);
    });
});
