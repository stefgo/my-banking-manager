import { describe, expect, it } from "vitest";
import type { Account, AccountGroup, Rule, Transaction } from "@mbm/shared";
import { firstRuleFor, ruleBooking } from "./querytarget";

const groups = [{ id: 1, parentId: null, name: "Alltag" }, { id: 2, parentId: 1, name: "Karten" }] as AccountGroup[];
const accounts = [{ id: 7, groupId: 2, name: "Visa", iban: null }, { id: 8, groupId: null, name: "Bargeld", iban: null }] as Account[];
const tx = (accountId: number) =>
    ({ accountId, counterpartyName: "REWE", ultimateParty: "", remittance: "", bookingText: "", reference: "", mandateId: "", creditorId: "", counterpartyIban: null, amount: -100, bookingDate: "2026-11-01" }) as unknown as Transaction;
const rule = (groupIds: number[]) => ({ id: 1, name: "", query: "gegenseite:rewe", categoryId: 3, accountIds: [], groupIds, extracts: [], edits: [], link: null, create: null, position: 0, active: true, hits: 0, wins: 0 }) as Rule;

describe("firstRuleFor", () => {
    it("knows the groups of the account, also those above", () => {
        expect(ruleBooking(tx(7), accounts, groups).groupIds).toEqual([2, 1]);
        expect(ruleBooking(tx(8), accounts, groups).groupIds).toEqual([]);
        expect(firstRuleFor([rule([1])], tx(7), accounts, groups)).not.toBeNull();
        expect(firstRuleFor([rule([1])], tx(8), accounts, groups)).toBeNull();
    });
});
