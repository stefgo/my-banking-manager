import { ArrowLeftRight, ChevronRight, Link2 } from "lucide-react";
import { extractPieces, type Rule, type RuleEdit } from "@mbm/shared";
import { useAccounts, useCategoryIndex, useGroups } from "../lib/queries";
import { scopeMissing, scopeText } from "../lib/ruleScope";
import { categoryPath } from "../lib/tree";
import { CatTile, Ic } from "./icons";

const FIELD_NAME: Record<RuleEdit["field"], string> = { counterparty: "Gegenseite", remittance: "Zweck" };

const editText = (e: RuleEdit): string => {
    if (e.op === "set") return `${FIELD_NAME[e.field]}: ${e.value}`;
    if (e.op === "remove") return `${FIELD_NAME[e.field]}: „${e.text}“ entfernen`;
    return `${FIELD_NAME[e.field]}: „${e.text}“ → „${e.with}“`;
};

/** What a rule does: its name, accounts and groups, condition and actions, as the form lists them. */
export function RuleSummary({ rule }: { rule: Rule }) {
    const { index: cats } = useCategoryIndex();
    const accounts = useAccounts().data ?? [];
    const groups = useGroups().data ?? [];
    const accountText = scopeText(rule, groups, accounts);
    const pieces = rule.extracts.flatMap(extractPieces);
    return (
        <span className="r-txt">
            {rule.name && <b className="r-name">{rule.name}</b>}
            {accountText && <span className={`pill ${scopeMissing(rule) ? "warn" : ""}`}>{accountText}</span>}
            Wenn <code>{rule.query}</code>
            <Ic icon={ChevronRight} size={14} />
            {pieces.length > 0 && <span className="r-edit">Ausschnitte: {pieces.join(", ")}</span>}
            {rule.edits.map((e, i) => <span key={i} className="r-edit">{editText(e)}</span>)}
            {rule.categoryId !== null && (
                <span className="cchip">
                    <CatTile idx={cats} id={rule.categoryId} size={11} className="ti-s" />
                    {categoryPath(cats, rule.categoryId)}
                </span>
            )}
            {rule.link && (
                <span className="r-edit r-link" title="Mit Gegenbuchung verknüpfen">
                    <Ic icon={Link2} size={12} />
                    <span>{rule.link.query}</span>
                </span>
            )}
            {rule.create && (
                <span className="r-edit r-link" title="Gegenbuchung anlegen">
                    <Ic icon={ArrowLeftRight} size={12} />
                    <span>Gegenbuchung in {accounts.find((a) => a.id === rule.create!.accountId)?.name ?? "Konto"}</span>
                </span>
            )}
        </span>
    );
}
