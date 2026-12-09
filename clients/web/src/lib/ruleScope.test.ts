import { describe, expect, it } from "vitest";
import type { Account, AccountGroup } from "@mbm/shared";
import { addToScope, ALL_ACCOUNTS, coveredValues, fromAccountScope, scopeText, scopeValues, toAccountScope, toggleAccountScope, toggleScope, type RuleScope } from "./ruleScope";

const group = (id: number, parentId: number | null, name: string) => ({ id, parentId, name }) as AccountGroup;
const account = (id: number, groupId: number | null, name: string) => ({ id, groupId, name }) as Account;

// Alltag (1) holds Giro and the subgroup Karten (2) with Visa; Bargeld lies outside
const groups = [group(1, null, "Alltag"), group(2, 1, "Karten"), group(3, null, "Leer")];
const accounts = [account(1, 1, "Giro"), account(2, 2, "Visa"), account(3, null, "Bargeld")];
const toggle = (s: RuleScope, ...values: string[]) => values.reduce((now, v) => toggleScope(now, v, groups, accounts), s);

describe("toggleScope", () => {
    it("mixes groups and accounts and goes back to all accounts when nothing is left", () => {
        const s = toggle(ALL_ACCOUNTS, "group:2", "account:3");
        expect(s).toEqual({ accountIds: [3], groupIds: [2] });
        expect(scopeValues(s)).toEqual(["group:2", "account:3"]);
        expect(toggle(s, "account:3")).toEqual({ accountIds: [], groupIds: [2] });
        expect(toggle(s, "account:3", "group:2")).toEqual(ALL_ACCOUNTS);
        expect(toggle(s, "all")).toEqual(ALL_ACCOUNTS);
    });

    it("drops what a chosen group holds, also in its subgroups", () => {
        expect(toggle(ALL_ACCOUNTS, "account:1", "account:2", "account:3", "group:2", "group:1")).toEqual({ accountIds: [3], groupIds: [1] });
    });

    it("does nothing for what lies in a chosen group", () => {
        const s = toggle(ALL_ACCOUNTS, "group:1");
        expect(toggle(s, "account:2", "group:2")).toEqual(s);
    });

    it("still takes out an account that was moved into a chosen group later", () => {
        expect(toggle({ accountIds: [2], groupIds: [1] }, "account:2")).toEqual({ accountIds: [], groupIds: [1] });
    });
});

describe("scope in words", () => {
    it("names groups before accounts and tells when everything chosen is gone", () => {
        expect(scopeText(ALL_ACCOUNTS, groups, accounts)).toBe("");
        expect(scopeText({ accountIds: [3], groupIds: [2] }, groups, accounts)).toBe("Karten, Bargeld");
        expect(scopeText({ accountIds: [], groupIds: [] }, groups, accounts)).toBe("Konto oder Gruppe fehlt");
    });

    it("covers the accounts and groups below a chosen group, not the group itself", () => {
        expect([...coveredValues({ accountIds: [], groupIds: [1] }, groups, accounts)].sort()).toEqual(["account:1", "account:2", "group:2"]);
    });
});

describe("scope as text", () => {
    it("goes to the rule's form and back, in one way of writing", () => {
        expect(fromAccountScope("all")).toEqual(ALL_ACCOUNTS);
        expect(fromAccountScope("group:2,account:3")).toEqual({ accountIds: [3], groupIds: [2] });
        expect(toAccountScope({ accountIds: [3, 1], groupIds: [2] })).toBe("group:2,account:1,account:3");
        expect(toAccountScope({ accountIds: [], groupIds: [] })).toBe("all");
    });

    it("toggles like the rule's picker", () => {
        expect(toggleAccountScope("all", "account:3", groups, accounts)).toBe("account:3");
        expect(toggleAccountScope("account:3", "group:2", groups, accounts)).toBe("group:2,account:3");
        expect(toggleAccountScope("group:2,account:3", "group:1", groups, accounts)).toBe("group:1,account:3");
        expect(toggleAccountScope("account:3", "account:3", groups, accounts)).toBe("all");
    });

    it("adds to the scope of the sidebar; from all accounts it starts over", () => {
        expect(addToScope("all", "account:3", groups, accounts)).toBe("account:3");
        expect(addToScope("account:1", "account:3", groups, accounts)).toBe("account:1,account:3");
        expect(addToScope("account:1,account:3", "account:1", groups, accounts)).toBe("account:3");
        expect(addToScope("group:1", "account:2", groups, accounts)).toBe("group:1");
    });
});
