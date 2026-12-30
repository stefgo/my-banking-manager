import { describe, expect, it } from "vitest";
import type { Account, AccountGroup, Rule, Transaction } from "@mbm/shared";
import { accountPathOf, firstRuleFor } from "./querytarget";

const groups = [{ id: 1, parentId: null, name: "Alltag" }, { id: 2, parentId: 1, name: "Karten" }] as AccountGroup[];
const accounts = [{ id: 7, ident: "4830175926", groupId: 2, name: "Meine Karte", accountName: "Visa", iban: null, bankId: "4111000000000001" }, { id: 8, ident: "5830175926", groupId: null, name: "Bargeld", accountName: "Bargeld", iban: null }] as Account[];
const tx = (accountId: number) =>
    ({ accountId, counterpartyName: "REWE", ultimateParty: "", remittance: "", bookingText: "", reference: "", mandateId: "", creditorId: "", counterpartyIban: null, amount: -100, bookingDate: "2026-11-01" }) as unknown as Transaction;
const rule = (accountIds: number[] | null) => ({ id: 1, name: "", query: "gegenseite:rewe", categoryId: 3, accountIds, extracts: [], edits: [], link: null, create: null, position: 0, active: true, hits: 0, wins: 0 }) as Rule;

describe("firstRuleFor", () => {
    it("respects the chosen accounts and knows no groups", () => {
        expect(firstRuleFor([rule([7])], tx(7), accounts)).not.toBeNull();
        expect(firstRuleFor([rule([7])], tx(8), accounts)).toBeNull();
    });

    it("finds an account by its ident and number, never by a name", () => {
        const named = (text: string) => ({ ...rule(null), query: `konto:"${text}"` }) as Rule;
        expect(firstRuleFor([named("4830175926")], tx(7), accounts)).not.toBeNull();
        expect(firstRuleFor([named("4830175926")], tx(8), accounts)).toBeNull();
        expect(firstRuleFor([named("Visa")], tx(7), accounts)).toBeNull();
        expect(firstRuleFor([named("Alltag")], tx(7), accounts)).toBeNull();
        expect(firstRuleFor([named("4111")], tx(7), accounts)).not.toBeNull();
        expect(firstRuleFor([named("Meine Karte")], tx(7), accounts)).toBeNull();
        // A search in a list knows both names
        expect(accountPathOf(7, accounts, groups).path).toEqual(["Visa", "Meine Karte", "Karten", "Alltag"]);
    });
});
