import { describe, expect, it } from "vitest";
import type { Account, AccountGroup, Rule, RuleTopic, Transaction } from "@mbm/shared";
import { accountPathOf, rememberCategory } from "./querytarget";

const groups = [{ id: 1, parentId: null, name: "Alltag" }, { id: 2, parentId: 1, name: "Karten" }] as AccountGroup[];
const accounts = [{ id: 7, ident: "4830175926", groupId: 2, name: "Meine Karte", accountName: "Visa", iban: null, bankId: "4111000000000001" }, { id: 8, ident: "5830175926", groupId: null, name: "Bargeld", accountName: "Bargeld", iban: null }] as Account[];
const tx = (accountId: number) =>
    ({ accountId, counterpartyName: "REWE", ultimateParty: "", remittance: "", bookingText: "", reference: "", mandateId: "", creditorId: "", counterpartyIban: null, amount: -100, bookingDate: "2026-11-01" }) as unknown as Transaction;
const rule = (accountIds: number[] | null) => ({ id: 1, name: "", query: "gegenseite:rewe", categoryId: 3, accountIds, extracts: [], edits: [], link: null, create: null, supplied: null, topicId: 1, position: 0, active: true, hits: 0, wins: 0, given: { categories: 0, linked: 0, created: 0 } }) as Rule;

const topic = (id: number, over: Partial<RuleTopic> = {}): RuleTopic => ({ id, name: `T${id}`, mode: "first", active: true, position: id, ...over });
/** Whether the rules give the booking a category. */
const decided = (rules: Rule[], t: Transaction) => rememberCategory(rules, [topic(1)], t, accounts) === null;

describe("rememberCategory", () => {
    it("respects the chosen accounts and knows no groups", () => {
        expect(decided([rule([7])], tx(7))).toBe(true);
        expect(decided([rule([7])], tx(8))).toBe(false);
    });

    it("finds an account by its ident and number, never by a name", () => {
        const named = (text: string) => ({ ...rule(null), query: `konto:"${text}"` }) as Rule;
        expect(decided([named("4830175926")], tx(7))).toBe(true);
        expect(decided([named("4830175926")], tx(8))).toBe(false);
        expect(decided([named("Visa")], tx(7))).toBe(false);
        expect(decided([named("Alltag")], tx(7))).toBe(false);
        expect(decided([named("4111")], tx(7))).toBe(true);
        expect(decided([named("Meine Karte")], tx(7))).toBe(false);
        // A search in a list knows both names
        expect(accountPathOf(7, accounts, groups).path).toEqual(["Visa", "Meine Karte", "Karten", "Alltag"]);
    });

    it("names the topic of the new rule, or the rule that ends it", () => {
        const text = { ...rule(null), id: 2, categoryId: null, edits: [{ op: "set", field: "counterparty", value: "X" }] } as Rule;
        const elsewhere = { ...rule(null), id: 3, topicId: 2, query: "gegenseite:edeka" } as Rule;
        const ask = (rules: Rule[], topics: RuleTopic[]) => rememberCategory(rules, topics, tx(7), accounts);
        // Categories live in the second topic; the text rule of the first is no obstacle
        expect(ask([text, elsewhere], [topic(1), topic(2)])).toEqual({ topicId: 2 });
        expect(ask([text, elsewhere], [topic(1), topic(2, { active: false })])).toEqual({ blockedBy: text });
        expect(ask([text], [topic(1)])).toEqual({ blockedBy: text });
        expect(ask([text], [topic(1, { mode: "all" })])).toEqual({ topicId: 1 });
    });
});
