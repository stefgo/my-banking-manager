import { useState } from "react";
import { Check, Trash2, Unlink } from "lucide-react";
import { routes } from "@mbm/shared";
import { call } from "../lib/api";
import { useAccounts, useAction, useTxById } from "../lib/queries";
import { counterDeleteText, counterToDelete } from "../lib/counter";
import { dateText, fmtSigned, shownParty, shownPurpose } from "../lib/format";
import { getUi, ui } from "../lib/ui";
import { Modal, Button } from "../components/common";
import { Ic } from "../components/icons";

/** Takes a booking and its counter booking apart; the user decides whether one of them is deleted. */
export function UnlinkCounterDialog({ txId }: { txId: number }) {
    const tx = useTxById(txId);
    const partner = useTxById(tx?.counter?.transactionId);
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
            <div className="form-grid" style={{ maxWidth: "none", gap: 16 }}>
                <div className="kind-list" role="radiogroup" aria-label="Was mit der Gegenbuchung geschieht">
                    {choices.map((c) => (
                        <button key={c.value} type="button" role="radio" aria-checked={mode === c.value} className={`bank-item ${mode === c.value ? "on" : ""}`} onClick={() => setMode(c.value)}>
                            <span className="acc-ic">{mode === c.value ? <Ic icon={Check} size={16} /> : null}</span>
                            <span>
                                <b>{c.title}</b>
                                {c.value === "delete" && <small className="amt" style={{ display: "block" }}>{goneText}</small>}
                                <small>{c.text}</small>
                            </span>
                        </button>
                    ))}
                </div>
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className={mode === "delete" ? "btn-danger" : "btn-primary"} icon={mode === "delete" ? Trash2 : Unlink} busy={action.pending} disabled={!mode} onClick={() => void submit()}>
                        {mode === "delete" ? "Gegenbuchung löschen" : mode === "keep" ? "Verbindung trennen" : "Lösen"}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
