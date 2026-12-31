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
        expect(labels({ access: "read" })).toEqual(expect.arrayContaining(["Alle als gelesen markieren", "Anzeigename ändern", "Symbol und Farbe …"]));
        expect(labels({ access: "read" })).toEqual(expect.arrayContaining(["Nach oben", "Nach unten", "Verschieben nach …"]));
        expect(labels({ access: "read" })).toHaveLength(6);
        expect(labels({ access: "edit" })).toEqual(expect.arrayContaining(["Buchung erfassen", "Importieren …"]));
        expect(labels({ access: "edit" })).not.toContain("Infos bearbeiten …");
        const manage = labels({ access: "manage" });
        expect(manage).toEqual(expect.arrayContaining(["Infos bearbeiten …", "Konto auflösen …", "Konto löschen"]));
        expect(manage).not.toContain("Zugriff …");
    });

    it("to everybody: their groups; to administrators only: the access of an account", () => {
        const group = { id: 1, parentId: null, name: "Haushalt", icon: "folder", color: "blue", position: 0, info: { attributes: [], notes: "", dates: [] } } as Parameters<typeof groupMenu>[0];
        signIn("member");
        expect(groupMenu(group, action, () => undefined, [], new Map(), order).map((e) => e.label)).toEqual(expect.arrayContaining(["Umbenennen", "Verschieben nach …", "Gruppe auflösen"]));
        signIn("admin");
        expect(labels({ access: "manage" })).toEqual(expect.arrayContaining(["Zugriff …"]));
    });

    it("offers the name the account started with only where the user has one of their own", () => {
        signIn("member");
        expect(labels({ access: "read" })).not.toContain("Ursprünglichen Namen anzeigen");
        expect(labels({ access: "read", accountName: "Kasse" })).toContain("Ursprünglichen Namen anzeigen");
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
