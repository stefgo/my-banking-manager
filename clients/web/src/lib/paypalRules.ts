// "Zahlung suchen ergänzen" for rules made from the PayPal drafts before they carried the search
// (plans/herkunft-schritt-4b-5-6.md, B and F5 a): MBM changes no rule by itself; it fills in the form,
// the user checks the sample and saves.

import { extractPieces, type Account, type PaypalTemplate, type Rule, type RuleCreate, type RuleExtract } from "@mbm/shared";

/** What the form gets on top of the stored rule. */
export interface PaidSearchPatch {
    extracts: RuleExtract[];
    create: RuleCreate;
}

/** The draft a rule comes from: the card's where it only applies to credit cards, else the debits'. */
export function templateFor(rule: Pick<Rule, "accountIds">, templates: readonly PaypalTemplate[], accounts: readonly Pick<Account, "id" | "kind">[]): PaypalTemplate | undefined {
    const ids = rule.accountIds ?? [];
    const cards = ids.length > 0 && ids.every((id) => accounts.find((a) => a.id === id)?.kind === "credit_card");
    return templates.find((t) => t.key === (cards ? "card" : "debits"));
}

/**
 * The rule with the draft's pieces and payment search added; null where it books no counter booking
 * or searches already, or the draft has no search. Pieces of the rule's own with the same names stay
 * and serve the search; a step id the rule uses already is not taken twice.
 */
export function paidSearchPatch(rule: Pick<Rule, "extracts" | "create">, template: PaypalTemplate | undefined): PaidSearchPatch | null {
    if (!rule.create || rule.create.matchQuery || !template?.create?.matchQuery) return null;
    const own = new Set(rule.extracts.flatMap(extractPieces));
    const ids = new Set(rule.extracts.map((e) => e.id));
    const added: RuleExtract[] = [];
    for (const e of template.extracts) {
        if (extractPieces(e).every((p) => own.has(p))) continue;
        let n = 1;
        while (ids.has(`p${n}`)) n++;
        ids.add(`p${n}`);
        added.push({ ...e, id: `p${n}` });
    }
    return { extracts: [...rule.extracts, ...added], create: { ...rule.create, matchQuery: template.create.matchQuery } };
}
