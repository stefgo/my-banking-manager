import { useState } from "react";
import { DatabaseBackup, Lock, ShieldCheck } from "lucide-react";
import { routes, type PasskeyAssertion } from "@mbm/shared";
import { call } from "../../lib/api";
import { dateTime, fileSize } from "../../lib/format";
import { showSecretError } from "../../lib/accessForm";
import { codeProblem, fieldProps, focusFirstError, type FieldErrors } from "../../lib/fields";
import { queryClient, useAction, useBackups, useConnection } from "../../lib/queries";
import { Button } from "../../components/common";
import { CodeInput, Field } from "../../components/form";
import { Ic } from "../../components/icons";
import { Loaded } from "../../components/Loaded";
import { PasskeyConfirmButton } from "../../components/PasskeyConfirm";
import { lockServer } from "../../shell/session";

/** What concerns everybody who uses this installation. */
export function SystemTab() {
    const action = useAction();
    const [password, setPassword] = useState("");
    const [code, setCode] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const [recovery, setRecovery] = useState<string | null>(null);
    const newKey = async (proof: { password: string; code: string } | { passkey: PasskeyAssertion }) => {
        const r = await action.run(() => call(routes.newRecoveryKey, { body: proof }), {
            onError: (err) =>
                showSecretError(err, setErrors, {
                    password: { id: "rk-pw", clear: () => setPassword("") },
                    code: { id: "rk-code", clear: () => setCode("") },
                }),
        });
        if (r) {
            setRecovery(r.recoveryKey);
            setPassword("");
            setCode("");
        }
    };
    return (
        <>
            <section className="panel">
                <div className="panel-head">
                    <h3>Wiederherstellungsschlüssel</h3>
                    <span className="muted small">gilt für alle Benutzer</span>
                </div>
                {recovery ? (
                    <div className="form-grid">
                        <div className="recovery">{recovery}</div>
                        <p className="hint"><Ic icon={ShieldCheck} size={14} />Der alte Schlüssel gilt nicht mehr. Bewahre den neuen getrennt vom Server auf und gib ihn allen, die ihn brauchen.</p>
                        <button className="btn btn-sm justify-self-start" onClick={() => setRecovery(null)}>Aufbewahrt</button>
                    </div>
                ) : (
                    <form
                        className="form-grid"
                        noValidate
                        onSubmit={async (e) => {
                            e.preventDefault();
                            const problems: FieldErrors = { "rk-pw": password ? undefined : "Bitte dein Passwort eingeben.", "rk-code": codeProblem(code) };
                            setErrors(problems);
                            if (focusFirstError(problems)) return;
                            await newKey({ password, code });
                        }}
                    >
                        <p className="muted small">Er öffnet die Datenbank und hilft jedem Benutzer zurück, dem Passwort oder Telefon fehlen. Gespeicherte Bank-PINs öffnet er nicht. Ein neuer Schlüssel macht den bisherigen für alle ungültig.</p>
                        <Field id="rk-pw" label="Dein Passwort" error={errors["rk-pw"]}>
                            <input className="inp inp-sm" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} {...fieldProps("rk-pw", errors["rk-pw"])} />
                        </Field>
                        <CodeInput id="rk-code" label="Dein Code aus der Authenticator-App" value={code} onChange={setCode} error={errors["rk-code"]} autoFocus={false} />
                        <span className="row-actions leading justify-self-start">
                            <Button className="btn-sm" type="submit" busy={action.pending}>Neuen Schlüssel erzeugen</Button>
                            <PasskeyConfirmButton busy={action.pending} onProof={newKey} onError={(m) => setErrors({ "rk-pw": m })} label="Mit Passkey erzeugen" />
                        </span>
                    </form>
                )}
            </section>
            <BackupPanel />
            <ConnectionPanel />
            <section className="panel">
                <div className="panel-head"><h3>MBM für alle sperren</h3></div>
                <p className="muted small" style={{ marginBottom: 12 }}>Schließt die Datenbank und sperrt alle angemeldeten Benutzer und Geräte, bis sich jemand mit seinem Passwort anmeldet. Nur dieses Gerät beenden: „Abmelden“ im Benutzermenü.</p>
                <button className="btn btn-sm" onClick={() => lockServer()}>
                    <Ic icon={Lock} size={14} />
                    Jetzt für alle sperren
                </button>
            </section>
        </>
    );
}

/**
 * Backups of database and key store below <dataDir>/backups/, by hand and every backupHours hours.
 * Nothing of them comes to the browser.
 */
function BackupPanel() {
    const action = useAction();
    const backups = useBackups();
    if (!backups.data) {
        return (
            <section className="panel">
                <div className="panel-head">
                    <h3>Sicherung</h3>
                </div>
                <Loaded of={[backups]} what="Sicherung" rows={2} plain compact />
            </section>
        );
    }
    const { hours, keep, backups: list } = backups.data;
    const backUp = async () => {
        const r = await action.run(() => call(routes.createBackup), { topics: ["activity"], ok: "Gesichert" });
        if (r) queryClient.setQueryData(["backups"], r);
    };
    return (
        <section className="panel">
            <div className="panel-head">
                <h3>Sicherung</h3>
                <span className="muted small">{hours === 0 ? "nur von Hand" : hours === 1 ? "automatisch jede Stunde" : `automatisch alle ${hours} Stunden`}</span>
            </div>
            <p className="muted small" style={{ marginBottom: 12 }}>
                Kopiert Datenbank und Schlüsselspeicher verschlüsselt ins Datenverzeichnis unter backups/, ohne MBM anzuhalten. Die letzten {keep} bleiben. Eine Sicherung öffnen die
                Passwörter, Passkeys und der Wiederherstellungsschlüssel, die beim Sichern galten. Kopiere sie auch auf ein anderes Gerät: Auf derselben Platte hilft sie nicht, wenn
                die ausfällt.
            </p>
            {list.length > 0 && (
                <div className="row-list" style={{ marginBottom: 12 }}>
                    {list.map((b) => (
                        <div className="row-item" key={b.name}>
                            <span>
                                <b>{dateTime(b.at)}</b>
                                <small className="mono">backups/{b.name} · {fileSize(b.bytes)}</small>
                            </span>
                        </div>
                    ))}
                </div>
            )}
            <Button className="btn-sm" icon={DatabaseBackup} iconSize={14} busy={action.pending} onClick={backUp}>
                Jetzt sichern
            </Button>
        </section>
    );
}

/**
 * How the server sees this connection: to check once over the mobile network and once at home that
 * proxy and passwordNetworks are right. The address is not stored.
 */
function ConnectionPanel() {
    const conn = useConnection();
    if (!conn.data) {
        return (
            <section className="panel">
                <div className="panel-head">
                    <h3>Diese Verbindung</h3>
                </div>
                <Loaded of={[conn]} what="Verbindung" rows={2} plain compact />
            </section>
        );
    }
    const { restricted, internal, address } = conn.data;
    return (
        <section className="panel">
            <div className="panel-head">
                <h3>Diese Verbindung</h3>
                <span className="muted small mono">{address}</span>
            </div>
            <p className="muted small">
                {!restricted
                    ? "Passwort und Code gehen von überall. Wer nur im Heimnetz mit Passwort anmelden lassen will, trägt die Netze in passwordNetworks ein."
                    : internal
                      ? "Intern: Von hier gehen Passwort, Code und Wiederherstellungsschlüssel."
                      : "Extern: Von hier geht die Anmeldung nur mit Passkey. Steht hier die Adresse des Proxys statt deiner eigenen, stimmt trustProxy nicht."}
            </p>
        </section>
    );
}
