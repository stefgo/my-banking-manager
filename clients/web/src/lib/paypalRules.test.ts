import { describe, expect, it } from "vitest";
import type { PaypalTemplate, RuleExtract } from "@mbm/shared";
import { paidSearchPatch, templateFor } from "./paypalRules";

const SEARCH = "konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1";
const template = (key: "debits" | "card", field: "remittance" | "party", pattern: string): PaypalTemplate => ({
    key,
    name: key,
    query: "",
    categoryId: null,
    accountIds: null,
    extracts: [{ id: "a", input: { field }, type: "pattern", pattern }],
    link: null,
    create: { accountId: 9, matchQuery: SEARCH },
    gap: null,
});
const DEBITS = template("debits", "remittance", "Ihr Einkauf bei {haendler:wort}");
const CARD = template("card", "party", "PAYPAL \\*{haendler:wort}");
const accounts = [
    { id: 1, kind: "giro" as const },
    { id: 2, kind: "credit_card" as const },
];

describe("templateFor", () => {
    it("takes the card's draft for a rule only on credit cards, else the debits'", () => {
        expect(templateFor({ accountIds: [2] }, [DEBITS, CARD], accounts)?.key).toBe("card");
        expect(templateFor({ accountIds: null }, [DEBITS, CARD], accounts)?.key).toBe("debits");
        expect(templateFor({ accountIds: [1, 2] }, [DEBITS, CARD], accounts)?.key).toBe("debits");
    });
});

describe("paidSearchPatch", () => {
    it("adds the draft's piece and search to a rule that books a counter booking", () => {
        const own: RuleExtract = { id: "p1", input: { field: "reference" }, type: "pattern", pattern: "Nr {nr:zahl}" };
        expect(paidSearchPatch({ extracts: [own], create: { accountId: 9, matchQuery: null } }, DEBITS)).toEqual({
            extracts: [own, { id: "p2", input: { field: "remittance" }, type: "pattern", pattern: "Ihr Einkauf bei {haendler:wort}" }],
            create: { accountId: 9, matchQuery: SEARCH },
        });
    });

    it("keeps a piece of the same name the rule has already", () => {
        const own: RuleExtract = { id: "x", input: { field: "remittance" }, type: "pattern", pattern: "bei {haendler}" };
        expect(paidSearchPatch({ extracts: [own], create: { accountId: 9, matchQuery: null } }, CARD)?.extracts).toEqual([own]);
    });

    it("leaves rules that search already or book no counter booking", () => {
        expect(paidSearchPatch({ extracts: [], create: { accountId: 9, matchQuery: "betrag:gegen" } }, DEBITS)).toBeNull();
        expect(paidSearchPatch({ extracts: [], create: null }, DEBITS)).toBeNull();
        expect(paidSearchPatch({ extracts: [], create: { accountId: 9, matchQuery: null } }, undefined)).toBeNull();
    });
});
