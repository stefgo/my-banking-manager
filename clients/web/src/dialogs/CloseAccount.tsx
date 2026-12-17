import { useState } from "react";
import { Archive } from "lucide-react";
import { isOffline, isValidIsoDate, routes, todayIso } from "@mbm/shared";
import { call } from "../lib/api";
import { fieldProps, focusFirstError } from "../lib/fields";
import { useAccounts, useAction } from "../lib/queries";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Amt, Button, Modal, ModalFooter } from "../components/common";
import { Field } from "../components/form";

/** Closes an account from a day on: the bookings stay, fetches and the balance end. */
export function CloseAccountDialog({ accountId }: { accountId: number }) {
    const accounts = useAccounts();
    const account = (accounts.data ?? []).find((a) => a.id === accountId);
    useCloseDialogWhenGone(accounts.isSuccess && !account, GONE.account);
    const [date, setDate] = useState(todayIso());
    const [error, setError] = useState<string | undefined>();
    const action = useAction();
    if (!account) return null;
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const problem = !isValidIsoDate(date) ? "Bitte ein Datum wählen." : date > todayIso() ? "Das Datum liegt in der Zukunft." : undefined;
        setError(problem);
        if (problem) return void focusFirstError({ "ca-date": problem });
        const ok = await action.succeeds(() => call(routes.closeAccount, { params: { id: accountId }, body: { date } }), {
            topics: ["accounts", "transactions", "orders", "connections"],
            ok: "Konto aufgelöst",
        });
        if (ok) ui.close();
    };
    return (
        <Modal title={`„${account.name}“ auflösen`} onClose={() => ui.close()} narrow>
            <form className="form-grid wide roomy" onSubmit={submit} noValidate>
                <p className="muted">
                    Das Konto bleibt mit allen Umsätzen in MBM, hat aber keinen Saldo mehr und zählt in keiner Summe mit.
                    {!isOffline(account) && " MBM ruft es nicht mehr ab, und Überweisungen gehen von ihm nicht mehr. Seine Dauer- und Terminaufträge verschwinden aus MBM; bei der Bank ändert sich nichts."}
                    {" Du kannst es jederzeit wieder öffnen."}
                </p>
                {account.balance !== 0 && (
                    <p className="muted">
                        Der Kontostand ist noch <Amt cents={account.balance} as="b" />. Ab dem Datum der Auflösung fehlt dieser Betrag in allen Summen.
                    </p>
                )}
                <Field id="ca-date" label="Aufgelöst am" error={error}>
                    <input className="inp" type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} {...fieldProps("ca-date", error)} />
                </Field>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending} icon={Archive}>
                        Auflösen
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
