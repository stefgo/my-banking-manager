import type { Rule, RuleCounts } from "@mbm/shared";

type Api = <T>(method: "GET", url: string) => Promise<{ body: T }>;

export type CountedRule = Rule & Omit<RuleCounts, "ruleId">;

/** The rules in their order, each with what it hits, from the two routes the rules page reads. */
export async function countedRules(api: Api): Promise<CountedRule[]> {
    const counts = new Map((await api<RuleCounts[]>("GET", "/api/rules/counts")).body.map(({ ruleId, ...c }) => [ruleId, c]));
    return (await api<Rule[]>("GET", "/api/rules")).body.map((r) => ({ ...r, ...counts.get(r.id)! }));
}
