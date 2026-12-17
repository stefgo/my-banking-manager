import { useState } from "react";
import { Trash2, Unlink } from "lucide-react";
import { routes } from "@mbm/shared";
import { call } from "../lib/api";
import { useAccounts, useAction, useTxLookup } from "../lib/queries";
import { counterDeleteText, counterToDelete } from "../lib/counter";
import { dateText, fmtSigned, shownParty, shownPurpose } from "../lib/format";
import { getUi, ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Button, Modal, ModalFooter } from "../components/common";
import { ChoiceItem, ChoiceList } from "../components/Choice";

/** Takes a booking and its counter booking apart; the user decides whether one of them is deleted. */
export function UnlinkCounterDialog({ txId }: { txId: number }) {
    const own = useTxLookup(txId);
    const tx = own.tx;
    const other = useTxLookup(tx?.counter?.transactionId);
    const partner = other.tx;
    useCloseDialogWhenGone(own.gone, GONE.tx);
    // The booking is there, but no longer linked (or its other side was deleted for good)
    useCloseDialogWhenGone(!!tx && (!tx.counter || other.gone), GONE.link);
    const accounts = useAccounts().data ?? [];
    // Nothing is chosen beforehand
    const [mode, setMode] = useState<"keep" | "delete" | null>(null);
    const action = useAction();
    if (!tx || !partner) return null;

    const gone = counterToDelete(tx, partner);
    const stays = gone === tx ? partner : tx;
    const goneText = [accounts.find((a) => a.id === gone.accountId)?.name, dateText(gone.bookingDate), shownParty(gone) || shownPurpose(gone), fmtSigned(gone.amount)].filter(Boolean).join(" · ");
    const choices = [
        { value: "keep" as const, title: "Nur die Verbindung trennen", text: "Beide Umsätze bleiben mit Betrag, Datum und Kategorie." },
        { value: "delete" as const, title: "Gegenbuchung löschen", text: counterDeleteText(gone, stays) },
    ];
    const submit = async () => {
        if (!mode) return;
        const ok = await action.succeeds(() => call(routes.deleteCounterBooking, { params: { id: tx.id }, query: { mode } }), {
            topics: ["accounts", "transactions", "categories", "unread"],
            ok: mode === "keep" ? "Verbindung getrennt" : "Gegenbuchung gelöscht",
        });
        if (!ok) return;
        if (mode === "delete" && getUi().drawerTx === gone.id) ui.openTx(null);
        ui.close();
    };

    return (
        <Modal title="Gegenbuchung lösen" onClose={() => ui.close()} narrow>
            <div className="form-grid wide roomy">
                <ChoiceList label="Was mit der Gegenbuchung geschieht" value={mode} onChange={setMode}>
                    {choices.map((c) => (
                        <ChoiceItem key={c.value} value={c.value} title={c.title}>
                            {c.value === "delete" && <small className="amt block">{goneText}</small>}
                            <small>{c.text}</small>
                        </ChoiceItem>
                    ))}
                </ChoiceList>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className={mode === "delete" ? "btn-danger" : "btn-primary"} icon={mode === "delete" ? Trash2 : Unlink} busy={action.pending} disabled={!mode} onClick={() => void submit()}>
                        {mode === "delete" ? "Gegenbuchung löschen" : mode === "keep" ? "Verbindung trennen" : "Lösen"}
                    </Button>
                </ModalFooter>
            </div>
        </Modal>
    );
}
