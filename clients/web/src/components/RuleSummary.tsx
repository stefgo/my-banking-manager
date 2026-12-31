import { ArrowLeftRight, ChevronRight, Link2 } from "lucide-react";
import { extractPieces, type Rule, type RuleEdit } from "@mbm/shared";
import { useAccounts, useCategoryIndex } from "../lib/queries";
import { ruleAccountsText } from "../lib/ruleAccounts";
import type { QueryMode } from "../lib/queryMode";
import { storedAccountNames } from "../lib/storedQuery";
import { categoryPath } from "../lib/tree";
import { CatTile, Ic } from "./icons";

const FIELD_NAME: Record<RuleEdit["field"], string> = { counterparty: "Gegenseite", remittance: "Zweck" };

const editText = (e: RuleEdit): string => {
    if (e.op === "set") return `${FIELD_NAME[e.field]}: ${e.value}`;
    if (e.op === "remove") return `${FIELD_NAME[e.field]}: „${e.text}“ entfernen`;
    return `${FIELD_NAME[e.field]}: „${e.text}“ → „${e.with}“`;
};

/** What a rule does: its name, accounts, condition and actions, as the form lists them. */
export function RuleSummary({ rule }: { rule: Rule }) {
    const { index: cats } = useCategoryIndex();
    const accounts = useAccounts().data ?? [];
    const accountText = ruleAccountsText(rule.accountIds, accounts);
    // konto: holds digits; beside them the account they mean
    const meant = (query: string, mode: QueryMode) => {
        const names = storedAccountNames(query, mode, accounts);
        return names.length > 0 && <span className="muted">({names.join(", ")})</span>;
    };
    const pieces = rule.extracts.flatMap(extractPieces);
    return (
        <span className="r-txt">
            {rule.name && <b className="r-name">{rule.name}</b>}
            {accountText && <span className={`pill ${rule.accountIds?.length === 0 ? "warn" : ""}`}>{accountText}</span>}
            Wenn <code>{rule.query}</code>
            {meant(rule.query, "rule")}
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
                    {meant(rule.link.query, "counter")}
                    {rule.link.several === "nearest" && <span className="muted">· nächster Tag</span>}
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
