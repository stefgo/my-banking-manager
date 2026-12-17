import { useState } from "react";
import { Unlink } from "lucide-react";
import { routes } from "@mbm/shared";
import { call } from "../lib/api";
import { useAccounts, useAction } from "../lib/queries";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { plural } from "../lib/format";
import { Button, Modal, ModalFooter } from "../components/common";
import { ChoiceItem, ChoiceList } from "../components/Choice";

/** Detaches a bank account from its bank access: keep it as an offline account, or delete it. */
export function DetachAccountDialog({ accountId }: { accountId: number }) {
    const accounts = useAccounts();
    const account = (accounts.data ?? []).find((a) => a.id === accountId);
    useCloseDialogWhenGone(accounts.isSuccess && !account, GONE.account);
    const [mode, setMode] = useState<"keep" | "delete">("keep");
    const action = useAction();
    if (!account) return null;
    const n = account.transactionCount;
    const bookings = plural(n, "Buchung", "Buchungen");
    const choices = [
        { value: "keep" as const, title: "Als Offline-Konto behalten", text: `${n ? `Die ${bookings} und der letzte Kontostand bleiben` : "Der letzte Kontostand bleibt"}. Neue Buchungen erfasst du selbst.` },
        { value: "delete" as const, title: "Mit Buchungen löschen", text: `Das Konto${n ? ` und ${n === 1 ? "seine" : "die"} ${bookings}` : ""} ${n ? "werden" : "wird"} gelöscht. Das lässt sich nicht rückgängig machen.` },
    ];
    const submit = async () => {
        const ok = await action.succeeds(() => call(routes.detachAccount, { params: { id: accountId }, body: { mode } }), {
            topics: ["accounts", "connections", "transactions", "categories"],
            ok: mode === "keep" ? "Konto vom Bankzugang gelöst" : "Konto gelöscht",
        });
        if (ok) ui.close();
    };
    return (
        <Modal title={`„${account.name}“ vom Bankzugang lösen`} onClose={() => ui.close()} narrow>
            <div className="form-grid wide roomy">
                <p className="muted">
                    MBM ruft das Konto danach nicht mehr ab. Die Bank meldet es weiter; unter „Konten verwalten“ kannst du es später wieder übernehmen, dann als neues
                    Konto.
                </p>
                <ChoiceList label="Was mit dem Konto geschieht" value={mode} onChange={setMode}>
                    {choices.map((c) => (
                        <ChoiceItem key={c.value} value={c.value} title={c.title} text={c.text} />
                    ))}
                </ChoiceList>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className={mode === "delete" ? "btn-danger" : "btn-primary"} icon={Unlink} busy={action.pending} onClick={() => void submit()}>
                        {mode === "keep" ? "Lösen" : "Lösen und löschen"}
                    </Button>
                </ModalFooter>
            </div>
        </Modal>
    );
}
