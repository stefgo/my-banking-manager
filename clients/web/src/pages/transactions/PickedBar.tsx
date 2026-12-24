// The bar of the picked bookings of the transaction list: their sum and what to do with all of them.

import { Check, CheckCheck, CircleDot, Link2, Route, Tag, X } from "lucide-react";
import { routes, type Transaction } from "@mbm/shared";
import { can } from "../../lib/rights";
import { call } from "../../lib/api";
import { canLinkPair, sourceChoice } from "../../lib/counter";
import { fmtSigned, plural } from "../../lib/format";
import { useAccounts, useAction, useCategoryIndex } from "../../lib/queries";
import { categoryPath } from "../../lib/tree";
import { ui, useUi } from "../../lib/ui";
import { markTxs } from "../../lib/unread";
import { Kbd } from "../../components/common";
import { Ic } from "../../components/icons";
import { Picker } from "../../components/pickers";
import { useCategoryItems } from "../../components/pickItems";

/**
 * Shown while bookings are picked (`txs`, in list order). `all`: every booking of the list, for
 * "Alle". `selecting`: picking by touch, which "Fertig" ends. The category picker is open with
 * `categoryOpen` (also by the key C).
 */
export function PickedBar({
    txs,
    all,
    selecting,
    categoryOpen,
    onCategoryOpen,
}: {
    txs: Transaction[];
    all: readonly Transaction[];
    selecting: boolean;
    categoryOpen: boolean;
    onCategoryOpen: (open: boolean) => void;
}) {
    const picked = useUi((s) => s.picked);
    const { index } = useCategoryIndex();
    const catItems = useCategoryItems({ none: true });
    const action = useAction();
    const editable = useEditable(txs);
    if (picked.size === 0) return null;

    // Several bookings at once: ask first, and say how many lose a category they already have
    const assign = (v: string) => {
        const ids = [...picked];
        const categoryId = v === "none" ? null : Number(v);
        const target = categoryId === null ? "Ohne Kategorie" : categoryPath(index, categoryId);
        const byId = new Map(txs.map((t) => [t.id, t]));
        const replaced = ids.filter((id) => {
            const t = byId.get(id);
            return !!t && t.categoryId !== null && t.categoryId !== categoryId;
        }).length;
        const one = ids.length === 1;
        const what = categoryId === null ? (one ? "verliert seine Kategorie" : "verlieren ihre Kategorie") : `${one ? "bekommt" : "bekommen"} die Kategorie „${target}“`;
        ui.confirm({
            title: `${plural(ids.length, "Umsatz", "Umsätze")} → „${target}“ zuordnen?`,
            text:
                `${one ? "Der ausgewählte Umsatz" : `Die ${ids.length} ausgewählten Umsätze`} ${what}.` +
                (replaced && categoryId !== null ? ` ${replaced === 1 ? "Einer hat" : `${replaced} haben`} schon eine andere Kategorie, sie wird ersetzt.` : ""),
            confirm: "Zuordnen",
            onConfirm: async () => {
                const ok = await action.succeeds(() => call(routes.assignCategory, { body: { ids, categoryId } }), {
                    topics: ["transactions", "categories"],
                    ok: (r) => `${plural(r.changed, "Umsatz", "Umsätze")} zugeordnet`,
                });
                if (ok) ui.clearPick();
                return ok;
            },
        });
    };

    return (
        <div className="bulk" role="toolbar" aria-label="Auswahl">
            <span>
                {picked.size} ausgewählt · <span className="amt" title="Summe der ausgewählten Beträge">{fmtSigned(txs.reduce((s, t) => s + t.amount, 0))}</span>
            </span>
            {editable && <Picker
                open={categoryOpen}
                onOpenChange={onCategoryOpen}
                items={catItems}
                onPick={assign}
                placeholder="Kategorie suchen …"
                trigger={
                    <button>
                        <Ic icon={Tag} size={15} />
                        Kategorie
                        <Kbd>C</Kbd>
                    </button>
                }
            />}
            {editable && <LinkPicked txs={txs} />}
            <SourcePicked txs={txs} />
            <ReadToggle txs={txs} />
            <button onClick={() => ui.pick(all.map((t) => t.id))}>Alle</button>
            {selecting ? (
                <button onClick={() => ui.clearPick()}>
                    <Ic icon={Check} size={15} />
                    Fertig
                </button>
            ) : (
                <button onClick={() => ui.clearPick()}>
                    <Ic icon={X} size={15} />
                    Aufheben
                </button>
            )}
        </div>
    );
}

/** Whether all of them lie in accounts the user may edit: an action is refused for all if one does not. */
function useEditable(txs: readonly Transaction[]): boolean {
    const accounts = useAccounts().data ?? [];
    return txs.every((t) => can(accounts.find((a) => a.id === t.accountId), "edit"));
}

/** Links the picked bookings, offered when exactly two that fit are picked. */
function LinkPicked({ txs }: { txs: Transaction[] }) {
    const [a, b] = txs;
    if (txs.length !== 2 || !a || !b || !canLinkPair(a, b)) return null;
    return (
        <button onClick={() => ui.open({ kind: "linkCounter", txId: a.id, otherId: b.id })}>
            <Ic icon={Link2} size={15} />
            Verknüpfen
        </button>
    );
}

/** Sets the origin of the picked payments, offered when at least one of them can have one. */
function SourcePicked({ txs }: { txs: Transaction[] }) {
    const accounts = useAccounts().data ?? [];
    const { ok, skipped } = sourceChoice(txs, accounts);
    if (!ok.length) return null;
    return (
        <button onClick={() => ui.open({ kind: "fundingSource", txIds: ok.map((t) => t.id), skipped })}>
            <Ic icon={Route} size={15} />
            Herkunft …
        </button>
    );
}

/** Marks the picked bookings as read, or as new again when all of them are read. */
function ReadToggle({ txs }: { txs: Transaction[] }) {
    const anyNew = txs.some((t) => t.unread);
    return (
        <button onClick={() => void markTxs(txs, !anyNew)}>
            <Ic icon={anyNew ? CheckCheck : CircleDot} size={15} />
            {anyNew ? "Gelesen" : "Als neu"}
        </button>
    );
}
