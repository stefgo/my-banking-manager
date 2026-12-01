import { useState } from "react";
import { Check, Link2, Tag } from "lucide-react";
import { routes, type Transaction } from "@mbm/shared";
import { call, errorText } from "../lib/api";
import { useAccounts, useAction, useCategoryIndex, useCounterCandidates, useTxById } from "../lib/queries";
import { linkPreset } from "../lib/counter";
import { categoryPath } from "../lib/tree";
import { dateText, fmtSigned, shownParty, shownPurpose } from "../lib/format";
import { ui } from "../lib/ui";
import { Modal, Button, Hint } from "../components/common";
import { CatTile, Ic } from "../components/icons";
import { Picker, PickerButton } from "../components/pickers";
import { Field } from "../components/form";
import { SkeletonRows } from "../components/Skeleton";
import { useCategoryItems } from "../components/pickItems";

/** Links a booking to an existing one of another account. `otherId`: both were picked in the list. */
export function LinkCounterDialog({ txId, otherId }: { txId: number; otherId?: number }) {
    const tx = useTxById(txId);
    const given = useTxById(otherId);
    const candidates = useCounterCandidates(txId, otherId === undefined);
    const accounts = useAccounts().data ?? [];
    const { index } = useCategoryIndex();
    const catItems = useCategoryItems();
    const action = useAction();
    const [chosenId, setChosenId] = useState<number | null>(null);
    // Undefined until the user picks: then the preset applies
    const [picked, setPicked] = useState<number | null | undefined>(undefined);
    if (!tx) return null;

    const list = otherId === undefined ? (candidates.data ?? []) : given ? [given] : [];
    const chosen = list.find((t) => t.id === chosenId) ?? (list.length === 1 ? list[0] : undefined);
    const cat = picked === undefined ? linkPreset(tx, chosen, index.byId) : picked;
    const accountName = (t: Transaction) => accounts.find((a) => a.id === t.accountId)?.name ?? "Konto";
    const name = (t: Transaction) => shownParty(t) || shownPurpose(t) || "Umsatz";

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!chosen) return;
        const r = await action.run(() => call(routes.linkCounterBooking, { params: { id: tx.id }, body: { transactionId: chosen.id, categoryId: cat } }), {
            topics: ["accounts", "transactions", "categories"],
            ok: `Umsätze verknüpft${cat !== null ? `, beide als „${categoryPath(index, cat)}“` : ""}`,
        });
        if (!r) return;
        if (otherId !== undefined) ui.clearPick();
        ui.close();
    };

    return (
        <Modal title="Mit Umsatz verknüpfen" onClose={() => ui.close()}>
            <form className="form-grid" style={{ maxWidth: "none", gap: 16 }} onSubmit={submit} noValidate>
                <p className="muted">
                    {name(tx)} · {accountName(tx)} · {dateText(tx.bookingDate)} · <b className="amt">{fmtSigned(tx.amount)}</b>
                </p>
                {otherId === undefined && candidates.isPending ? (
                    <SkeletonRows rows={3} />
                ) : candidates.isError ? (
                    <Hint tone="bad">{errorText(candidates.error)}</Hint>
                ) : list.length === 0 ? (
                    <p className="muted">
                        Kein passender Umsatz gefunden. Gesucht wird auf deinen anderen Konten ein gebuchter Umsatz über genau <b className="amt">{fmtSigned(-tx.amount)}</b>, der noch
                        keine Gegenbuchung hat und zu keiner Rückbuchung gehört.
                    </p>
                ) : (
                    <>
                        <div className="kind-list bank-results" role="radiogroup" aria-label="Umsatz, mit dem verknüpft wird">
                            {list.map((t) => (
                                <button key={t.id} type="button" role="radio" aria-checked={t.id === chosen?.id} className={`bank-item ${t.id === chosen?.id ? "on" : ""}`} onClick={() => setChosenId(t.id)}>
                                    <span className="acc-ic">{t.id === chosen?.id ? <Ic icon={Check} size={16} /> : null}</span>
                                    <span>
                                        <b>{name(t)}</b>
                                        <small>{[accountName(t), dateText(t.bookingDate), shownParty(t) && shownPurpose(t)].filter(Boolean).join(" · ")}</small>
                                    </span>
                                    <span className="amt">{fmtSigned(t.amount)}</span>
                                </button>
                            ))}
                        </div>
                        <Field
                            id="lc-cat"
                            label="Kategorie für beide Umsätze"
                            hint={cat === null ? "Beide behalten ihre Kategorie." : "Beide bekommen diese Kategorie."}
                        >
                            <Picker
                                items={[{ value: "keep", label: "Unverändert", top: true }, ...catItems]}
                                value={cat === null ? "keep" : String(cat)}
                                onPick={(v) => setPicked(v === "keep" ? null : Number(v))}
                                placeholder="Kategorie suchen …"
                                trigger={
                                    <PickerButton set={cat !== null} icon={cat !== null ? <CatTile idx={index} id={cat} size={12} className="ti-s" /> : <Ic icon={Tag} size={14} />}>
                                        {cat !== null ? categoryPath(index, cat) : "Unverändert"}
                                    </PickerButton>
                                }
                            />
                        </Field>
                    </>
                )}
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} disabled={!chosen} icon={Link2}>
                        Verknüpfen
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
