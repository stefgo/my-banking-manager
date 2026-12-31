import { Fragment } from "react";
import type { RulePath, RulePathCounter } from "@mbm/shared";
import { fmtSigned, plural, shortDay } from "../lib/format";
import { useAccounts, useCategoryIndex, useRules, useRuleTopics } from "../lib/queries";
import { SKIP_TEXT } from "../lib/ruleTopics";
import { categoryPath } from "../lib/tree";

/**
 * The way of a booking through the topics: per rule that hits, what it gives and what a rule further up
 * decided before. `onRule` makes the names links.
 */
export function RulePathList({ path, onRule }: { path: RulePath; onRule?: (id: number) => void }) {
    const rules = useRules().data ?? [];
    const topics = useRuleTopics().data ?? [];
    const accounts = useAccounts().data ?? [];
    const { index } = useCategoryIndex();
    const plain = (id: number | null) => {
        if (id === null) return "Diese Regel";
        const r = rules.find((x) => x.id === id);
        return r ? r.name || r.query : "Regel";
    };
    const name = (id: number | null) =>
        id !== null && onRule ? (
            <button type="button" className="link" onClick={() => onRule(id)}>
                {plain(id)}
            </button>
        ) : (
            <b>{plain(id)}</b>
        );
    const account = (id: number | null) => accounts.find((a) => a.id === id)?.name ?? "Konto";
    /** The rule at this place of the way, as the one that was first. */
    const by = (at: number | null) => (at === null ? "steht schon fest" : `entscheidet schon „${plain(path.steps[at]!.ruleId)}“`);
    const side = (o: NonNullable<RulePathCounter["other"]>) => `${account(o.accountId)}, ${shortDay(o.bookingDate)}, ${fmtSigned(o.amount)}`;
    const counter = (c: RulePathCounter): { text: string; off?: boolean } => {
        switch (c.state) {
            case "linked":
                return { text: `Gegenbuchung: ${side(c.other!)}` };
            case "made":
                return { text: `Legt eine Gegenbuchung in ${account(c.accountId)} an` };
            case "nothing":
                return { text: "Findet keine Gegenbuchung", off: true };
            case "open":
                return { text: c.matches > 1 ? `Findet ${plural(c.matches, "Umsatz", "Umsätze")}, verknüpft keinen` : "Mehrere Umsätze kommen infrage, verknüpft keinen", off: true };
            case "taken":
                return { text: `Gegenbuchung: ${by(c.takenBy)}`, off: true };
            case "stands":
                return { text: c.kind === "create" ? "Hat die Gegenbuchung angelegt" : "Hat die Gegenbuchung verknüpft" };
            case "has_counter":
                return { text: "Gegenbuchung: hat dieser Umsatz schon", off: true };
            case "impossible":
                return { text: `Keine Gegenbuchung: ${c.skip ? SKIP_TEXT[c.skip] : "Der Umsatz lässt sich nicht verknüpfen"}`, off: true };
        }
    };
    if (!path.steps.length && !path.foundBy) return <p className="muted small">Auf diesen Umsatz passt keine Regel.</p>;
    return (
        <div className="rpath">
            {path.steps.map((s, i) => {
                const lines: { text: string; off?: boolean }[] = s.skippedBy !== null ? [{ text: `Wirkt nicht: In diesem Thema war „${plain(path.steps[s.skippedBy]!.ruleId)}“ schneller`, off: true }] : [];
                if (s.category) lines.push(s.category.takenBy === null ? { text: `Kategorie: ${categoryPath(index, s.category.id)}` } : { text: `Kategorie ${categoryPath(index, s.category.id)}: ${by(s.category.takenBy)}`, off: true });
                if (s.counterparty !== null) lines.push({ text: `Gegenseite: ${s.counterparty}` });
                if (s.remittance !== null) lines.push({ text: `Zweck: ${s.remittance}` });
                if (s.counter) lines.push(counter(s.counter));
                if (!lines.length) lines.push({ text: "Passt, ändert aber nichts", off: true });
                return (
                    <Fragment key={i}>
                        {path.steps[i - 1]?.topicId !== s.topicId && <h4>{topics.find((t) => t.id === s.topicId)?.name ?? "Thema"}</h4>}
                        <div className="rpath-step">
                            {name(s.ruleId)}
                            {lines.map((l, n) => (
                                <span key={n} className={l.off ? "off" : ""}>
                                    {l.text}
                                </span>
                            ))}
                        </div>
                    </Fragment>
                );
            })}
            {path.foundBy && (
                <>
                    <h4>Von der Gegenseite</h4>
                    <div className="rpath-step">
                        {name(path.foundBy.ruleId)}
                        <span>Gegenbuchung: {side(path.foundBy.other)}</span>
                    </div>
                </>
            )}
        </div>
    );
}
