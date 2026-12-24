// The own passkeys in the profile: list, add (password and code, then the
// device asks twice: create and the sign-in that brings the PRF output), rename, remove.

import { useState } from "react";
import { FingerprintPattern, Pencil, Plus, Trash2 } from "lucide-react";
import { routes, type Passkey } from "@mbm/shared";
import { call, errorText } from "../../lib/api";
import { showSecretError } from "../../lib/accessForm";
import { codeProblem, fieldProps, focusFirstError, type FieldErrors } from "../../lib/fields";
import { dateTime } from "../../lib/format";
import { createPasskey, passkeyErrorText, passkeysSupported } from "../../lib/passkey";
import { invalidate, useAction, useConnection, usePasskeys } from "../../lib/queries";
import { ui } from "../../lib/ui";
import { Button, Modal, ModalFooter } from "../../components/common";
import { CodeInput, Field } from "../../components/form";
import { Loaded } from "../../components/Loaded";
import { Ic } from "../../components/icons";

export function PasskeysPanel() {
    const passkeys = usePasskeys();
    const restricted = useConnection().data?.restricted;
    const action = useAction();
    const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "rename"; passkey: Passkey } | null>(null);
    const supported = passkeysSupported();
    const list = passkeys.data ?? [];
    const lastPasskeyText = restricted
        ? "Das ist dein letzter Passkey. Außerhalb des Heimnetzes kannst du dich danach nicht mehr anmelden."
        : "Das ist dein letzter Passkey. Danach meldest du dich wieder mit Passwort und Code an.";
    const remove = (p: Passkey) =>
        ui.confirm({
            title: `Passkey „${p.name}“ entfernen?`,
            text: `Mit diesem Passkey kommst du danach nicht mehr in MBM. Im Gerät selbst bleibt er, bis du ihn dort löschst.${list.length === 1 ? ` ${lastPasskeyText}` : ""}`,
            confirm: "Entfernen",
            danger: true,
            onConfirm: () => action.succeeds(() => call(routes.deletePasskey, { params: { id: p.id } }), { topics: ["passkeys", "activity"], ok: "Passkey entfernt" }),
        });
    return (
        <section className="panel">
            <div className="panel-head">
                <h3>Passkeys</h3>
                <span className="muted small">Ein Fingertipp statt Passwort und Code</span>
            </div>
            <Loaded of={[passkeys]} what="Passkeys" rows={1} plain compact />
            {list.length > 0 && (
                <div className="row-list">
                    {list.map((p) => (
                        <div className="row-item" key={p.id}>
                            <span>
                                <b>{p.name}</b>
                                <small>
                                    angelegt {dateTime(p.createdAt)} · {p.lastUsedAt ? `zuletzt ${dateTime(p.lastUsedAt)}` : "noch nicht benutzt"}
                                    {!p.userKey && " · öffnet die Bankzugänge erst nach einer Anmeldung mit Passwort"}
                                </small>
                            </span>
                            <span className="row-actions">
                                <button className="btn btn-sm btn-ghost" aria-label={`${p.name} umbenennen`} onClick={() => setDialog({ kind: "rename", passkey: p })}>
                                    <Ic icon={Pencil} size={14} />
                                </button>
                                <button className="btn btn-sm btn-ghost btn-danger" aria-label={`${p.name} entfernen`} disabled={action.pending} onClick={() => remove(p)}>
                                    <Ic icon={Trash2} size={14} />
                                </button>
                            </span>
                        </div>
                    ))}
                </div>
            )}
            {passkeys.isSuccess && list.length === 0 && (
                <p className="muted small">
                    Ein Passkey öffnet MBM wie dein Passwort, ohne Code. Lege am besten zwei an, etwa auf Telefon und Rechner: Geht einer verloren, kommst du mit dem anderen hinein.
                </p>
            )}
            <div className="mt-[12px]">
                <Button className="btn-sm" icon={Plus} iconSize={14} disabled={!supported} onClick={() => setDialog({ kind: "add" })}>
                    Passkey hinzufügen
                </Button>
                {!supported && <p className="muted small mt-[6px]">Dieser Browser kann hier keine Passkeys: Sie brauchen HTTPS (oder localhost).</p>}
            </div>
            {dialog?.kind === "add" && <AddPasskeyDialog onClose={() => setDialog(null)} />}
            {dialog?.kind === "rename" && <RenamePasskeyDialog passkey={dialog.passkey} onClose={() => setDialog(null)} />}
        </section>
    );
}

/** A name for the passkey from the browser's system, as a start. */
function guessName(): string {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return "iPhone";
    if (/iPad/.test(ua)) return "iPad";
    if (/Android/.test(ua)) return "Android";
    if (/Mac OS X/.test(ua)) return "Mac";
    if (/Windows/.test(ua)) return "Windows";
    return "Passkey";
}

function AddPasskeyDialog({ onClose }: { onClose: () => void }) {
    const [name, setName] = useState(guessName);
    const [password, setPassword] = useState("");
    const [code, setCode] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        const next: FieldErrors = {
            "pk-name": name.trim() ? undefined : "Bitte einen Namen eingeben.",
            "pk-pw": password ? undefined : "Bitte dein Passwort eingeben.",
            "pk-code": codeProblem(code),
        };
        setErrors(next);
        if (focusFirstError(next)) return;
        setBusy(true);
        try {
            let options;
            try {
                options = await call(routes.passkeyRegisterOptions, { body: { password, code } });
            } catch (err) {
                if (
                    !showSecretError(err, setErrors, {
                        password: { id: "pk-pw", clear: () => setPassword("") },
                        code: { id: "pk-code", clear: () => setCode("") },
                    })
                ) {
                    setError(errorText(err));
                }
                return;
            }
            setPassword("");
            setCode("");
            const created = await createPasskey(options);
            await call(routes.addPasskey, { body: { name: name.trim(), ...created } });
            invalidate("passkeys", "activity");
            ui.toast("Passkey hinzugefügt");
            onClose();
        } catch (err) {
            setError(passkeyErrorText(err) ?? errorText(err));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal title="Passkey hinzufügen" onClose={onClose} narrow>
            <form className="form-grid" onSubmit={submit} noValidate>
                <p className="muted">
                    Ein Passkey öffnet MBM wie dein Passwort. Bestätige deshalb zuerst mit Passwort und Code. Danach fragt dein Gerät zweimal nach, etwa mit Face ID oder Touch ID: zum Anlegen und zum Prüfen.
                </p>
                <Field id="pk-name" label="Name" error={errors["pk-name"]}>
                    <input className="inp" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("pk-name", errors["pk-name"])} />
                </Field>
                <Field id="pk-pw" label="Dein Passwort" error={errors["pk-pw"]}>
                    <input className="inp" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} {...fieldProps("pk-pw", errors["pk-pw"])} />
                </Field>
                <CodeInput id="pk-code" label="Dein Code aus der Authenticator-App" value={code} onChange={setCode} error={errors["pk-code"]} autoFocus={false} />
                {error && <p className="hint bad" role="alert">{error}</p>}
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={busy} icon={FingerprintPattern} iconSize={14}>Passkey anlegen</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}

function RenamePasskeyDialog({ passkey, onClose }: { passkey: Passkey; onClose: () => void }) {
    const [name, setName] = useState(passkey.name);
    const [error, setError] = useState<string | undefined>();
    const action = useAction();
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return setError("Bitte einen Namen eingeben.");
        const r = await action.run(() => call(routes.renamePasskey, { params: { id: passkey.id }, body: { name: name.trim() } }), { topics: ["passkeys", "activity"] });
        if (r) onClose();
    };
    return (
        <Modal title="Passkey umbenennen" onClose={onClose} narrow>
            <form className="form-grid" onSubmit={submit} noValidate>
                <Field id="pk-rename" label="Name" error={error}>
                    <input className="inp" autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("pk-rename", error)} />
                </Field>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending}>Umbenennen</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
