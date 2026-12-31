import { describe, expect, it } from "vitest";
import { compileRules, compileTopics, evaluateRule, evaluateTopics, ruleIssues, type CompiledRule, type RuleBooking, type RuleDefinition, type RuleResult } from "./ruleEngine.js";
import type { RuleEdit, RuleExtract } from "./schemas/banking.js";
import { matchTxQuery, parseTxQuery, toTxQueryTarget } from "./txquery.js";

const booking = (over: Partial<Omit<RuleBooking, "target">> = {}): RuleBooking => {
    const b = { accountId: 1, counterpartyName: "PayPal Europe", ultimateParty: "", remittance: "Ihr Einkauf bei SPOTIFY", bookingText: "Lastschrift", reference: "", mandateId: "", creditorId: "", ...over };
    return {
        ...b,
        target: toTxQueryTarget({ counterparty: b.counterpartyName, ultimateParty: b.ultimateParty, remittance: b.remittance, iban: null, amount: -999, category: "", categoryPath: [], uncategorized: true, accountPath: ["Giro"], accountNumber: null, bookingDate: "2026-11-01" }),
    };
};
/** One list of rules, of which the first that hits wins: what the rules did before there were topics. */
function evaluateRules<R extends RuleDefinition>(rules: readonly CompiledRule<R>[], b: RuleBooking): RuleResult<R> | null {
    for (const c of rules) {
        const r = evaluateRule(c, b);
        if (r) return r;
    }
    return null;
}
let nextId = 1;
const rule = (query: string, over: Partial<RuleDefinition> = {}): RuleDefinition => ({ id: nextId++, query, categoryId: 7, accountIds: null, extracts: [], edits: [], ...over });
const pattern = (p: string, id = "s1"): RuleExtract => ({ id, input: { field: "remittance" }, type: "pattern", pattern: p });
const setParty = (value: string): RuleEdit => ({ op: "set", field: "counterparty", value });
const first = (rules: RuleDefinition[], b = booking()) => evaluateRules(compileRules(rules), b);

describe("evaluateRules", () => {
    it("stops at the first rule that hits", () => {
        const a = rule("gegenseite:paypal");
        expect(first([a, rule("zweck:spotify", { categoryId: 9 })])).toMatchObject({ rule: a, categoryId: 7 });
    });

    it("goes on when a value the actions need is missing", () => {
        const miss = rule("gegenseite:paypal", { extracts: [pattern("Rechnung {nr:zahl}")], edits: [{ op: "set", field: "remittance", value: "Rechnung {nr}" }] });
        const next = rule("zweck:spotify", { categoryId: 9 });
        expect(first([miss, next])).toMatchObject({ rule: next, categoryId: 9 });
    });

    it("runs a rule's actions in order from the bank's value", () => {
        const r = first([
            rule("zweck:einkauf", {
                extracts: [pattern("Einkauf bei {h}")],
                edits: [setParty("{h:titel}"), { op: "remove", field: "remittance", text: "ihr " }, { op: "replace", field: "remittance", text: "einkauf", with: "Kauf" }],
            }),
        ]);
        expect(r).toMatchObject({ counterparty: "Spotify", remittance: "Kauf bei SPOTIFY", values: { h: "SPOTIFY" } });
    });

    it("skips a step that would leave nothing and stores no result equal to the bank's", () => {
        expect(first([rule("zweck:einkauf", { edits: [{ op: "remove", field: "remittance", text: "Ihr Einkauf bei SPOTIFY" }] })])?.remittance).toBeNull();
        expect(first([rule("gegenseite:paypal", { edits: [setParty("PayPal Europe")] })])?.counterparty).toBeNull();
    });

    it("respects the chosen accounts", () => {
        const only = rule("gegenseite:paypal", { accountIds: [2] });
        expect(first([only])).toBeNull();
        expect(first([only], booking({ accountId: 2 }))).not.toBeNull();
        expect(first([rule("gegenseite:paypal", { accountIds: [] })])).toBeNull();
    });

    it("reads the shop as the counterparty and treats foreign text as text", () => {
        expect(first([rule("gegenseite:rewe", { edits: [setParty("{gegenseite:klein}")] })], booking({ ultimateParty: "REWE", counterpartyName: "Bank" }))?.counterparty).toBe("rewe");
        const evil = booking({ remittance: "Ihr Einkauf bei {zweck}" });
        expect(first([rule("zweck:einkauf", { extracts: [pattern("bei {h}")], edits: [setParty("{h}")] })], evil)?.counterparty).toBe("{zweck}");
    });

    it("splits by separators and keywords like the import", () => {
        const sep: RuleExtract = { id: "s", input: { field: "remittance" }, type: "separator", separator: "//", parts: ["a", "b"] };
        expect(first([rule("zweck:x", { extracts: [sep], edits: [setParty("{b}")] })], booking({ remittance: "x // y" }))?.counterparty).toBe("y");
        expect(first([rule("zweck:x", { extracts: [sep], edits: [setParty("{b}")] })], booking({ remittance: "x" }))).toBeNull();
        const words: RuleExtract = { id: "k", input: { field: "remittance" }, type: "keywords", prefix: "", suffix: ":", keywords: [{ text: "Ref", part: "ref" }] };
        expect(first([rule("zweck:ref", { extracts: [words], edits: [setParty("{ref}")] })], booking({ remittance: "Kauf Ref: 42" }))?.counterparty).toBe("42");
    });

    it("reads a later step from the rest of an earlier one", () => {
        const steps: RuleExtract[] = [pattern("Ihr {a:wort}"), { id: "s2", input: { step: "s1", part: "rest" }, type: "pattern", pattern: "bei {b}" }];
        expect(first([rule("zweck:einkauf", { extracts: steps, edits: [setParty("{b}")] })])?.counterparty).toBe("SPOTIFY");
    });
});

describe("ruleIssues", () => {
    it("names what is wrong", () => {
        const issues = (extracts: RuleExtract[], edits: RuleEdit[], categoryId: number | null = 1) => ruleIssues({ categoryId, extracts, edits });
        expect(issues([], [], null)).toEqual(["Die Regel braucht mindestens eine Aktion."]);
        expect(issues([pattern("a {x}")], [], null)[0]).toContain("Ausschnitte allein");
        expect(issues([pattern("a {x}")], [setParty("{fehlt}")])[0]).toMatch(/^Aktion 2:/);
        expect(issues([pattern("a {zweck}")], [])[0]).toContain("reserviert");
        expect(issues([pattern("a {x}"), pattern("b {x}", "s2")], [])[0]).toContain("gibt es schon");
        expect(issues([], [setParty("{fehlt}")])[0]).toContain("gibt es nicht");
        expect(issues([pattern("a {x}")], [setParty("{rest}")])[0]).toContain("Rest");
        expect(issues([pattern("a {x}")], [setParty("{x:titel} {zweck}")])).toEqual([]);
    });
});

describe("the link action", () => {
    it("counts as an action, carries the values its search reads, and is numbered last", () => {
        const link = { query: "betrag:gegen zweck:{h} {gegenseite}" };
        expect(ruleIssues({ categoryId: null, extracts: [pattern("bei {h}")], edits: [], link })).toEqual([]);
        expect(ruleIssues({ categoryId: 1, extracts: [], edits: [setParty("x")], link: { query: "zweck:{fehlt}" } })).toEqual(["Aktion 3: Den Ausschnitt „fehlt“ gibt es nicht."]);
        expect(ruleIssues({ categoryId: null, extracts: [], edits: [], link: { query: "zweck:{fehlt}" } }, true)[0]).toMatch(/^Aktion 2:/);
        expect(ruleIssues({ categoryId: null, extracts: [], edits: [], link: { query: "abstand:x" } })[0]).toMatch(/^Aktion 1: „x“ ist kein gültiger Abstand/);
        const r = first([rule("zweck:einkauf", { categoryId: null, extracts: [pattern("bei {h}")], link })]);
        expect(r?.link?.values).toEqual({ h: "SPOTIFY", gegenseite: "PayPal Europe" });
    });

    it("lets the rule miss when a value its search needs is missing", () => {
        const miss = rule("gegenseite:paypal", { categoryId: null, extracts: [pattern("Rechnung {nr}")], link: { query: "zweck:{nr}" } });
        const next = rule("zweck:spotify", { categoryId: 9 });
        expect(first([miss, next])).toMatchObject({ rule: next, link: null });
    });
});

describe("the create action", () => {
    it("counts as an action on its own, never together with a link, and carries its account", () => {
        const create = { accountId: 7 };
        expect(ruleIssues({ categoryId: null, extracts: [], edits: [], create })).toEqual([]);
        expect(ruleIssues({ categoryId: null, extracts: [], edits: [], create: null })).toEqual(["Die Regel braucht mindestens eine Aktion."]);
        for (const matchQuery of ["iban:gegen", "betrag:gegen referenz:gegen"])
            expect(ruleIssues({ categoryId: null, extracts: [], edits: [], create: { ...create, matchQuery } })).toEqual([expect.stringContaining("gehen nur beim Verknüpfen")]);
        expect(ruleIssues({ categoryId: null, extracts: [], edits: [], create, link: { query: "betrag:gegen" } })).toEqual(["Eine Regel legt die Gegenbuchung entweder an oder verknüpft sie, nicht beides."]);
        expect(first([rule("zweck:einkauf", { categoryId: 3, create })])).toMatchObject({ categoryId: 3, create, link: null });
        expect(first([rule("zweck:einkauf", { categoryId: 3 })])?.create).toBeNull();
    });
});

describe("wildcards without regular expressions", () => {
    const old = (pattern: string, s: string) => new RegExp(pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, "."), "s").test(s);
    const target = (remittance: string) => toTxQueryTarget({ counterparty: "x", remittance, iban: null, amount: 1, category: "", categoryPath: [], uncategorized: true, accountPath: [], accountNumber: null, bookingDate: "2026-01-01" });

    it("finds the same as before", () => {
        const texts = ["", "a", "ab", "aab", "abcabc", "a.b", "xaybz", "aaaa", "b a"];
        const patterns = ["a*b", "*a", "a*", "a?b", "?", "??", "a*?c", "*", "a.b", "a*b*c", "b?a", "?*?", "x*y*z"];
        for (const p of patterns) {
            const parsed = parseTxQuery(`zweck:"${p}"`, { mode: "rule" });
            if (!parsed.ok) throw new Error(parsed.error);
            for (const t of texts) expect(matchTxQuery(parsed.query, target(t)), `${p} / ${t}`).toBe(old(p, t));
        }
    });

    it("stays fast on patterns a regular expression stalls on", () => {
        const parsed = parseTxQuery(`zweck:"${"*a".repeat(20)}*b"`, { mode: "rule" });
        if (!parsed.ok) throw new Error(parsed.error);
        const start = performance.now();
        expect(matchTxQuery(parsed.query, target("a".repeat(20_000)))).toBe(false);
        expect(performance.now() - start).toBeLessThan(200);
    });
});

describe("evaluateTopics", () => {
    type Topic = [mode: "first" | "all", ...rules: RuleDefinition[]];
    const run = (topics: Topic[], b = booking()) =>
        evaluateTopics(
            compileTopics(
                topics.map(([mode], i) => ({ id: i + 1, mode, active: true })),
                topics.flatMap(([, ...rules], i) => rules.map((r) => ({ ...r, topicId: i + 1, active: true }))),
            ),
            b,
        );
    const ids = (rules: readonly RuleDefinition[] | undefined) => rules?.map((r) => r.id);
    const text = (value: string, field: RuleEdit["field"] = "remittance") => rule("gegenseite:paypal", { categoryId: null, edits: [{ op: "set", field, value }] });

    it("runs every topic, and in one of mode first only the first rule that hits", () => {
        const party = rule("gegenseite:paypal", { categoryId: null, edits: [setParty("PayPal")] });
        const cat = rule("zweck:spotify", { categoryId: 9 });
        const out = run([["first", party, text("nie")], ["first", rule("zweck:rewe"), cat]]);
        expect(out).toMatchObject({ category: { id: 9, rule: { id: cat.id } }, counterparty: { value: "PayPal" }, remittance: null });
        expect(ids(out?.acting)).toEqual([party.id, cat.id]);
        expect(run([["first", rule("zweck:rewe")]])).toBeNull();
    });

    it("lets every rule of a topic of mode all act", () => {
        const [a, b] = [text("Spotify", "counterparty"), text("Musik")];
        expect(ids(run([["all", a, b]])?.acting)).toEqual([a.id, b.id]);
        expect(ids(run([["first", a, b]])?.acting)).toEqual([a.id]);
    });

    it("takes the category of the uppermost rule, within a topic and between topics", () => {
        const [a, b, c] = [rule("gegenseite:paypal"), rule("zweck:spotify", { categoryId: 9 }), rule("zweck:einkauf", { categoryId: 10 })];
        const out = run([["all", a, b], ["first", c]]);
        expect(out?.category).toMatchObject({ id: 7, rule: { id: a.id } });
        // The others had nothing left to decide
        expect(ids(out?.acting)).toEqual([a.id]);
    });

    it("builds text changes on each other, while conditions keep reading the bank's values", () => {
        const drop = rule("gegenseite:paypal", { categoryId: null, edits: [{ op: "remove", field: "remittance", text: "Ihr " }] });
        const swap = rule('zweck:"ihr einkauf"', { categoryId: null, edits: [{ op: "replace", field: "remittance", text: "Einkauf bei", with: "Kauf:" }] });
        const out = run([["first", drop], ["first", swap]]);
        expect(out?.remittance?.value).toBe("Kauf: SPOTIFY");
        expect(ids(out?.remittance?.rules)).toEqual([drop.id, swap.id]);
        // Back at the bank's text there is nothing to store
        expect(run([["all", text("X"), text("{zweck}")]])?.remittance).toBeNull();
    });

    it("offers links in their order and nothing after a counter booking to make", () => {
        const link = (q: string) => rule("gegenseite:paypal", { categoryId: null, link: { query: q } });
        const create = rule("gegenseite:paypal", { categoryId: null, create: { accountId: 3 } });
        const [a, b] = [link("abstand:3"), link("abstand:9")];
        const out = run([["all", a, create], ["first", b]]);
        expect(out?.counters.map((s) => [s.kind, s.rule.id])).toEqual([["link", a.id], ["create", create.id]]);
        expect(ids(out?.acting)).toEqual([a.id, create.id]);
    });

    it("leaves out what is off and runs the topics as given", () => {
        const r = { ...rule("gegenseite:paypal"), topicId: 1, active: true };
        expect(evaluateTopics(compileTopics([{ id: 1, mode: "first", active: false }], [r]), booking())).toBeNull();
        expect(evaluateTopics(compileTopics([{ id: 1, mode: "first", active: true }], [{ ...r, active: false }]), booking())).toBeNull();
    });

    it("gives with a single topic of mode first what one list of rules gave", () => {
        // A fixed sequence, so that a failure can be repeated
        let seed = 42;
        const pick = <T>(list: readonly T[]): T => list[(seed = (seed * 48271) % 2147483647) % list.length]!;
        const words = ["rewe", "spotify", "paypal", "einkauf", "miete"];
        const edit = (): RuleEdit => {
            const field = pick(["counterparty", "remittance"] as const);
            return pick<RuleEdit>([{ op: "set", field, value: pick(["Neu", "{zweck}", "{h}", "{gegenseite:gross}"]) }, { op: "remove", field, text: pick(words) }, { op: "replace", field, text: pick(words), with: "{umsatzart}" }]);
        };
        const random = (): RuleDefinition =>
            rule(`${pick(["gegenseite", "zweck"])}:${pick(words)}`, {
                categoryId: pick([null, 1, 2, 3]),
                accountIds: pick([null, null, [1], [2]]),
                extracts: [pattern("bei {h}")],
                edits: Array.from({ length: pick([0, 1, 2]) }, edit),
                ...pick([{}, {}, { link: { query: "abstand:3" } }, { create: { accountId: 5 } }]),
            });
        let hits = 0;
        for (let n = 0; n < 400; n++) {
            const rules = Array.from({ length: 6 }, random);
            for (let k = 0; k < 5; k++) {
                const b = booking({ accountId: pick([1, 2]), counterpartyName: pick(words), remittance: `${pick(words)} bei ${pick(words)}`, bookingText: pick(["", "Lastschrift"]) });
                const old = evaluateRules(compileRules(rules), b);
                const out = run([["first", ...rules]], b);
                if (old) hits++;
                const [step] = out?.counters ?? [];
                expect(out && { rule: ids(out.acting), cat: out.category?.id ?? null, party: out.counterparty?.value ?? null, text: out.remittance?.value ?? null, link: step?.kind === "link" ? step.link : null, create: step?.kind === "create" ? step.create : null }).toEqual(
                    old && { rule: [old.rule.id], cat: old.categoryId, party: old.counterparty, text: old.remittance, link: old.link, create: old.create },
                );
            }
        }
        expect(hits).toBeGreaterThan(500);
    });
});
