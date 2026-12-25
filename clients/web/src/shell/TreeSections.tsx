// The account and category trees with their heads and add buttons; in the sidebar and on the page
// "Konten" of the phone layout.

import { useState } from "react";
import { Check, Pencil, Plus } from "lucide-react";
import { useIsAdmin } from "../lib/rights";
import { useAccounts, useAction, useCategoryIndex, useGroups } from "../lib/queries";
import { accountTree } from "../lib/tree";
import type { TxSearch } from "../lib/search";
import { createCategoryAndRename, createGroupAndRename } from "../lib/treeCreate";
import { useTreeKeys } from "../lib/treeKeys";
import { ui, useUi } from "../lib/ui";
import { Ic } from "../components/icons";
import { AccountTreeRows, CategoryTreeRows } from "./Trees";
import { Loaded } from "../components/Loaded";
import { SkeletonLines } from "../components/Skeleton";
import { Tip } from "../components/Tip";

function EditToggle({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
    return (
        <Tip label={on ? "Fertig" : label}>
            <button className="mini" aria-pressed={on} onClick={onToggle} aria-label={label}>
                <Ic icon={on ? Check : Pencil} size={15} />
            </button>
        </Tip>
    );
}

export function AccountsSection({ search, title = "Konten" }: { search: TxSearch; title?: string }) {
    const editing = useUi((s) => s.editing.acc);
    const admin = useIsAdmin();
    const action = useAction();
    const groupsQuery = useGroups();
    const accountsQuery = useAccounts();
    const groups = groupsQuery.data ?? [];
    const accounts = accountsQuery.data ?? [];
    const keys = useTreeKeys("Konten");
    return (
        <div className="sb-sec">
            <div className="sb-head">
                <span className="sb-title">{title}</span>
                <EditToggle on={editing} label="Konten und Gruppen bearbeiten" onToggle={() => ui.setEditing("acc", !editing)} />
            </div>
            <div className="tree" {...keys}>
                <AccountTreeRows nodes={accountTree(groups, accounts)} depth={0} groups={groups} accounts={accounts} search={search} />
                <Loaded of={[groupsQuery, accountsQuery]} what="Konten" compact skeleton={<SkeletonLines rows={4} />}>
                    {!accounts.length && !groups.length && <p className="tree-empty">Noch keine Konten</p>}
                </Loaded>
            </div>
            {editing && (
                <>
                    <button className="btn btn-sm btn-ghost justify-self-start" onClick={() => ui.open({ kind: "addAccount" })}>
                        <Ic icon={Plus} size={14} />
                        Neues Konto
                    </button>
                    {admin && (
                        <button className="btn btn-sm btn-ghost justify-self-start" onClick={() => void createGroupAndRename(action, null)}>
                            <Ic icon={Plus} size={14} />
                            Neue Gruppe
                        </button>
                    )}
                </>
            )}
        </div>
    );
}

export function CategoriesSection({ search, title = "Kategorien" }: { search: TxSearch; title?: string }) {
    const editing = useUi((s) => s.editing.cat);
    const admin = useIsAdmin();
    const action = useAction();
    const categories = useCategoryIndex();
    const { index } = categories;
    const [, force] = useState(0);
    const keys = useTreeKeys("Kategorien");
    return (
        <div className="sb-sec">
            <div className="sb-head">
                <span className="sb-title">{title}</span>
                {admin && <EditToggle on={editing} label="Kategorien bearbeiten" onToggle={() => ui.setEditing("cat", !editing)} />}
            </div>
            <div className="tree" {...keys}>
                <Loaded of={[categories]} what="Kategorien" compact skeleton={<SkeletonLines rows={6} />}>
                    <CategoryTreeRows index={index} search={search} onChange={() => force((n) => n + 1)} />
                </Loaded>
            </div>
            {admin && editing && (
                <button className="btn btn-sm btn-ghost justify-self-start" onClick={() => void createCategoryAndRename(action, null)}>
                    <Ic icon={Plus} size={14} />
                    Neue Kategorie
                </button>
            )}
        </div>
    );
}
