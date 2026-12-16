import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { routes, type BankConnection } from "@mbm/shared";
import { call, errorText } from "../lib/api";
import { refreshBank, useConnections } from "../lib/bank";
import { ui } from "../lib/ui";
import { Button, Hint, Modal, ModalFooter } from "../components/common";
import { Field } from "../components/form";
import { Ic } from "../components/icons";

/**
 * Sets up the own login at the VW Bank (web access, read only): user name and password of its
 * online banking. Without `connectionId` it adds the access first. Then the account list follows in
 * the bank setup, with the approval in the bank's app. The password stays in this dialog's state
 * only until it is stored sealed on the server.
 */
export function WebSetupDialog({ connectionId }: { connectionId?: number }) {
    const connection = (useConnections().data ?? []).find((c) => c.id === connectionId);
    const [userName, setUserName] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => () => setPassword(""), []);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            const id = connectionId ?? (await call(routes.createWebConnection, { body: { site: "vwbank" } })).id;
            const existing: BankConnection | undefined = connection;
            const login = await call(routes.setWebLogin, { params: { id }, body: { userName: userName.trim(), password } });
            setPassword("");
            refreshBank();
            // A login that already reaches its accounts needs no new account list
            if (login.status === "ready") {
                ui.toast(existing?.myLogin ? "Zugangsdaten geändert" : "Zugangsdaten gespeichert");
                ui.close();
            } else {
                ui.open({ kind: "bankSetup", connectionId: id, start: "accounts" });
            }
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal title={connection?.myLogin ? "Zugangsdaten ändern" : "VW Bank hinzufügen"} onClose={() => ui.close()}>
            <form className="form-grid wide roomy" onSubmit={(e) => void submit(e)} noValidate>
                {error && <Hint tone="bad">{error}</Hint>}
                <Hint>
                    MBM liest Salden und Umsätze über das Online-Banking der Volkswagen Bank, nur lesend: Überweisen und Aufträge gehen über diesen Zugang nicht. Jeder Abruf braucht eine Freigabe in der App der VW Bank.
                </Hint>
                <Field id="ws-user" label="Benutzername" hint="Wie beim Anmelden im Online-Banking der VW Bank">
                    <input id="ws-user" className="inp" autoFocus autoComplete="off" spellCheck={false} value={userName} onChange={(e) => setUserName(e.target.value)} />
                </Field>
                <Field id="ws-pass" label="Passwort">
                    <input id="ws-pass" className="inp" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <p className="hint lead">
                    <Ic icon={Info} size={14} />
                    Verschlüsselt gespeichert, nur mit deiner Anmeldung an MBM lesbar. Geprüft werden sie beim Abruf der Konten.
                </p>
                <ModalFooter>
                    {!connectionId && (
                        <button type="button" className="btn btn-ghost" onClick={() => ui.open({ kind: "addAccount" })}>
                            Zurück
                        </button>
                    )}
                    <Button className="btn-primary" type="submit" busy={busy} disabled={!userName.trim() || !password}>
                        {connection?.myLogin ? "Speichern" : "Weiter"}
                    </Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
