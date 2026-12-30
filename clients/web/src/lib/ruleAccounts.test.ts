import { describe, expect, it } from "vitest";
import type { Account, AccountGroup } from "@mbm/shared";
import { groupsWithAccounts, ruleAccountsText, ruleAccountValues, toggleRuleAccounts, type RuleAccounts } from "./ruleAccounts";
import { storedAccountHint, storedAccountNames, storedAccountText } from "./storedQuery";

// Alltag (1) holds Giro and the subgroup Karten (2) with Visa; Bargeld lies outside, Leer (3) is empty
const groups = [{ id: 1, parentId: null, name: "Alltag" }, { id: 2, parentId: 1, name: "Karten" }, { id: 3, parentId: null, name: "Leer" }] as AccountGroup[];
const account = (id: number, groupId: number | null, accountName: string, name = accountName, bankId: string | null = null) => ({ id, ident: String(1_000_000_000 + id), groupId, name, accountName, iban: null, bankId }) as Account;
const accounts = [account(1, 1, "Giro", "Haushalt"), account(2, 2, "Visa", "Visa", "4111000000000001"), account(3, null, "Bargeld")];
const toggle = (chosen: RuleAccounts, ...values: string[]) => values.reduce((now, v) => toggleRuleAccounts(now, v, groups, accounts), chosen);

describe("the accounts of a rule", () => {
    it("takes a group as a short way to its accounts, also those below", () => {
        expect(toggle(null, "group:1")).toEqual([1, 2]);
        expect(toggle([2, 3], "group:1")).toEqual([2, 3, 1]);
        // All of them chosen: the same click takes them out
        expect(toggle([1, 2, 3], "group:1")).toEqual([3]);
        expect(toggle(null, "group:1", "account:2")).toEqual([1]);
    });

    it("goes back to all accounts when nothing is left", () => {
        expect(toggle([3], "account:3")).toBeNull();
        expect(toggle([1, 2], "group:1")).toBeNull();
        expect(toggle([1], "all")).toBeNull();
    });

    it("shows a group as chosen once all its accounts are, and offers none without accounts", () => {
        expect(ruleAccountValues(null, groups, accounts)).toEqual(["all"]);
        expect(ruleAccountValues([2], groups, accounts)).toEqual(["group:2", "account:2"]);
        expect(ruleAccountValues([1, 2], groups, accounts)).toEqual(["group:1", "group:2", "account:1", "account:2"]);
        expect([...groupsWithAccounts(groups, accounts)]).toEqual([1, 2]);
    });

    it("names accounts by the name all share", () => {
        expect(ruleAccountsText(null, accounts)).toBe("");
        expect(ruleAccountsText([1, 3], accounts)).toBe("Haushalt, Bargeld");
        expect(ruleAccountsText([], accounts)).toBe("Konto fehlt");
    });
});

describe("a stored search with a name", () => {
    const hint = (q: string) => storedAccountHint(q, "rule", accounts, groups);

    it("names the account to write instead", () => {
        for (const q of ["rewe konto:haushalt", "konto:giro"]) expect(hint(q), q).toContain("konto:1000000001 für „Haushalt“");
        expect(hint("konto:alltag")).toContain("Kontogruppe");
    });

    it("stays quiet where the search finds an account, or nothing at all fits", () => {
        for (const q of ["konto:1000000001", "konto:4111", "konto:unbekannt", "haushalt", "konto:"]) expect(hint(q), q).toBeNull();
    });

    it("says which accounts are meant", () => {
        expect(storedAccountText("konto:1000000001 ODER -konto:4111 rewe konto:unbekannt", "rule", accounts)).toBe("konto:1000000001 ist „Haushalt“ · konto:4111 ist „Visa“");
        expect(storedAccountNames("konto:anders konto:1000000003", "counter", accounts)).toEqual(["Bargeld"]);
        expect(storedAccountText("rewe", "rule", accounts)).toBe("");
        expect(storedAccountText("konto:{ziel} -konto:{ziel} konto:4111 gegenseite:{laden}", "counter", accounts)).toBe("konto:4111 ist „Visa“ · konto:{ziel} findet Ident, IBAN oder Kontonummer, keinen Namen");
    });
});
