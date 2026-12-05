import { useState } from "react";
import { Scale, Tag } from "lucide-react";
import { routes, type Topic } from "@mbm/shared";
import { call } from "../lib/api";
import { useAction, useCategoryIndex, useTxById } from "../lib/queries";
import { categoryPath, neutralCategory } from "../lib/tree";
import { dateText, fmtSigned, plural } from "../lib/format";
import { fieldProps } from "../lib/fields";
import { ui } from "../lib/ui";
import { Button, Hint, Modal } from "../components/common";
import { CatTile, Ic } from "../components/icons";
import { Picker, PickerButton } from "../components/pickers";
import { Field } from "../components/form";
import { useCategoryItems } from "../components/pickItems";

/**
 * Settles bookings without evidence: each gets a booking "Unbekannt" over the opposite amount in its
 * own account, linked to it. `sum` and `skipped` describe a choice of several (from the selection).
 */
export function SettleDialog({ txIds, sum, skipped = 0 }: { txIds: number[]; sum?: number; skipped?: number }) {
    const one = useTxById(txIds.length === 1 ? txIds[0] : null);
    const { index } = useCategoryIndex();
    const catItems = useCategoryItems({ none: true });
    const action = useAction();
    const neutral = neutralCategory(index);
    // Until the user picks one, the first category left out of figures
    const [picked, setPicked] = useState<number | null | undefined>(undefined);
    const cat = picked === undefined ? neutral : picked;
    if (txIds.length === 1 && !one) return null;

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const topics: Topic[] = ["accounts", "transactions", "categories"];
        const ok = one
            ? await action.succeeds(() => call(routes.settleTransaction, { params: { id: one.id }, body: { categoryId: cat } }), { topics, ok: "Mit unbekannter Buchung ausgeglichen" })
            : await action.succeeds(() => call(routes.settleTransactions, { body: { ids: txIds, categoryId: cat } }), {
                  topics,
                  ok: (r) => `${plural(r.settled, "Umsatz", "Umsätze")} ausgeglichen${r.skipped.length ? `, ${r.skipped.length} übersprungen` : ""}`,
              });
        if (ok) ui.close();
    };

    const catHint = cat === null ? "Ohne Kategorie zählt der Ausgleich in Auswertungen als Einnahme oder Ausgabe." : index.byId.get(cat)?.excludedFromStats ? "Der Ausgleich zählt nicht in Auswertungen." : "Der Ausgleich zählt in Auswertungen mit.";

    return (
        <Modal title="Mit unbekannter Buchung ausgleichen" onClose={() => ui.close()} narrow>
            <form className="form-grid" style={{ gap: 16 }} onSubmit={submit} noValidate>
                {one ? (
                    <p className="muted">
                        Das Geld für diesen Umsatz kam aus einer Quelle, die MBM nicht kennt, oder ging an ein unbekanntes Ziel. MBM bucht dazu <b className="amt">{fmtSigned(-one.amount)}</b> von „Unbekannt“
                        am {dateText(one.bookingDate)} im selben Konto und verknüpft beide. Der Saldo bleibt der der Bank, der Umsatz behält seine Kategorie.
                    </p>
                ) : (
                    <p className="muted">
                        {plural(txIds.length, "Umsatz bekommt", "Umsätze bekommen")} je einen Ausgleich von „Unbekannt“ über den entgegengesetzten Betrag, zusammen <b className="amt">{fmtSigned(-(sum ?? 0))}</b>. Der Saldo
                        jedes Kontos bleibt der der Bank, die Umsätze behalten ihre Kategorie.
                        {skipped > 0 && <> {plural(skipped, "ausgewählter Umsatz wird", "ausgewählte Umsätze werden")} übersprungen: schon verknüpft, vorgemerkt oder in einem Offline-Konto.</>}
                    </p>
                )}
                <Field id="st-cat" label="Kategorie für den Ausgleich" hint={catHint}>
                    <Picker
                        items={catItems}
                        value={cat === null ? "none" : String(cat)}
                        onPick={(v) => setPicked(v === "none" ? null : Number(v))}
                        placeholder="Kategorie suchen …"
                        trigger={
                            <PickerButton {...fieldProps("st-cat", undefined, true)} set={cat !== null} icon={cat !== null ? <CatTile idx={index} id={cat} size={12} className="ti-s" /> : <Ic icon={Tag} size={14} />}>
                                {cat !== null ? categoryPath(index, cat) : "Ohne Kategorie"}
                            </PickerButton>
                        }
                    />
                </Field>
                {neutral === null && <Hint>Es gibt keine Kategorie, die nicht in Auswertungen zählt. Lege eine an, etwa „Umbuchung“, damit der Ausgleich nicht als Einnahme zählt.</Hint>}
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Scale}>
                        Ausgleichen
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
