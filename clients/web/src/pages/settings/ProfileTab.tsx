import { useState } from "react";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { CLIENT_LABELS, ClientKind, MAX_WIDTHS, pairUri, routes, SETTINGS, Theme, type MaxWidth, type Me, type PasskeyAssertion } from "@mbm/shared";
import { call } from "../../lib/api";
import { showSecretError } from "../../lib/accessForm";
import { isUnencrypted } from "../../lib/connection";
import { codeProblem, fieldProps, focusFirstError, type FieldErrors } from "../../lib/fields";
import { saveSetting, useAction, useClientSettings, useDevices, useMe } from "../../lib/queries";
import { THEME_LABELS } from "../../lib/theme";
import { Button, Hint, Switch } from "../../components/common";
import { CodeInput, Field } from "../../components/form";
import { SkeletonRows } from "../../components/Skeleton";
import { Ic } from "../../components/icons";
import { ChangePasswordDialog, ChangeTotpDialog } from "./AccessDialogs";
import { DeviceRows } from "./DeviceRows";
import { PasskeysPanel } from "./PasskeysPanel";
import { PasskeyConfirmButton } from "../../components/PasskeyConfirm";
import { QrCode } from "../../components/QrCode";

/** Everything that concerns only the signed-in user. */
export function ProfileTab() {
    return (
        <>
            <SignInPanel />
            <PasskeysPanel />
            <MyDevicesPanel />
            <AppearancePanels />
        </>
    );
}

function SignInPanel() {
    const [dialog, setDialog] = useState<"password" | "totp" | null>(null);
    return (
        <section className="panel">
            <div className="panel-head"><h3>Anmeldung</h3></div>
            <div className="row-list">
                <div className="row-item">
                    <span>
                        <b>Passwort</b>
                        <small>Deine Bankzugänge bleiben beim Ändern erhalten.</small>
                    </span>
                    <span className="row-actions">
                        <button className="btn btn-sm" onClick={() => setDialog("password")}>
                            <Ic icon={KeyRound} size={14} />
                            Ändern
                        </button>
                    </span>
                </div>
                <div className="row-item">
                    <span>
                        <b>Authenticator</b>
                        <small>Der bisherige gilt, bis du den neuen bestätigt hast.</small>
                    </span>
                    <span className="row-actions">
                        <button className="btn btn-sm" onClick={() => setDialog("totp")}>
                            <Ic icon={Smartphone} size={14} />
                            Wechseln
                        </button>
                    </span>
                </div>
            </div>
            {dialog === "password" && <ChangePasswordDialog onClose={() => setDialog(null)} />}
            {dialog === "totp" && <ChangeTotpDialog onClose={() => setDialog(null)} />}
        </section>
    );
}

function MyDevicesPanel() {
    const devicesQuery = useDevices();
    const me = useMe(true).data as Me | undefined;
    const devices = (devicesQuery.data ?? []).filter((d) => d.userId === me?.id);
    const idleMinutes = me?.sessionIdleMinutes ?? 0;
    const action = useAction();
    const [token, setToken] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const createToken = async (proof: { code: string } | { passkey: PasskeyAssertion }) => {
        const r = await action.run(() => call(routes.createDevice, { body: { name: name.trim(), ...proof } }), {
            topics: ["devices"],
            onError: (err) => showSecretError(err, setErrors, { code: { id: "dev-code", clear: () => setCode("") } }),
        });
        if (r) {
            setToken(r.token);
            setName("");
            setCode("");
        }
    };
    const nameProblem = () => (name.trim() ? undefined : "Bitte einen Namen für das Gerät eingeben.");
    return (
        <section className="panel">
            <div className="panel-head">
                <h3>Meine Geräte</h3>
                <span className="muted small">
                    {idleMinutes > 0 ? `Browser und Apps sperren sich nach ${idleMinutes} Minuten ohne Eingabe` : "Browser und Apps sperren sich nicht bei Inaktivität"}
                </span>
            </div>
            {devicesQuery.isPending && <SkeletonRows rows={2} plain />}
            <DeviceRows devices={devices} />
            <div className="panel-head mt-[18px]">
                <h3>Geräte-Token für die Apps (iOS, macOS)</h3>
            </div>
            {isUnencrypted(window.location) && (
                <Hint tone="bad">
                    Diese Seite ist über http:// geöffnet. Ein hier gekoppeltes Gerät verbindet sich ebenso unverschlüsselt: Wer im
                    selben Netz mitliest, sieht Zugang und Bankdaten. Öffne MBM zum Koppeln über https://.
                </Hint>
            )}
            {token ? (
                <div className="form-grid">
                    <QrCode uri={pairUri(window.location.origin, token)} label="QR-Code zum Koppeln der iOS-App" />
                    <div className="recovery">{token}</div>
                    <p className="hint">
                        <Ic icon={ShieldCheck} size={14} />
                        Nur jetzt sichtbar und wie ein Passwort zu behandeln. Scanne den Code mit der iOS-App oder trage das Token im
                        macOS-Client ein; dort liegt es im Schlüsselbund.
                    </p>
                    <button className="btn btn-sm justify-self-start" onClick={() => setToken(null)}>Fertig</button>
                </div>
            ) : (
                <form
                    className="form-grid"
                    noValidate
                    onSubmit={async (e) => {
                        e.preventDefault();
                        const next: FieldErrors = { "dev-name": nameProblem(), "dev-code": codeProblem(code) };
                        setErrors(next);
                        if (focusFirstError(next)) return;
                        await createToken({ code });
                    }}
                >
                    <Field id="dev-name" label="Gerätename" error={errors["dev-name"]}>
                        <input className="inp inp-sm" placeholder="z. B. iPhone" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("dev-name", errors["dev-name"])} />
                    </Field>
                    <CodeInput id="dev-code" label="Dein Code aus der Authenticator-App" value={code} onChange={setCode} error={errors["dev-code"]} autoFocus={false} />
                    <span className="row-actions justify-self-start">
                        <Button className="btn-sm" type="submit" busy={action.pending}>Token erzeugen</Button>
                        <PasskeyConfirmButton
                            busy={action.pending}
                            label="Mit Passkey erzeugen"
                            onError={(m) => setErrors({ "dev-code": m })}
                            onProof={async (proof) => {
                                const next: FieldErrors = { "dev-name": nameProblem() };
                                setErrors(next);
                                if (focusFirstError(next)) return;
                                await createToken(proof);
                            }}
                        />
                    </span>
                </form>
            )}
        </section>
    );
}

function maxWidthLabel(w: MaxWidth): string {
    if (w === null) return "Volle Breite";
    return w === SETTINGS.maxWidth.default ? `Standard (${w} px)` : `${w} px`;
}

function AppearancePanels() {
    const [client, setClient] = useState<ClientKind>("web");
    const s = useClientSettings(client);
    const label = CLIENT_LABELS[client];
    return (
        <>
            <section className="panel">
                <div className="panel-head">
                    <h3>Geräteklasse</h3>
                    <span className="muted small">Darstellung und Start gelten getrennt</span>
                </div>
                <div className="seg" role="group" aria-label="Geräteklasse">
                    {ClientKind.options.map((c) => (
                        <button key={c} aria-pressed={client === c} onClick={() => setClient(c)}>
                            {CLIENT_LABELS[c]}
                            {c === "web" ? " · dieses Gerät" : ""}
                        </button>
                    ))}
                </div>
            </section>
            <section className="panel">
                <div className="panel-head">
                    <h3>Nur für {label}</h3>
                    <span className="muted small">
                        {client === "web" ? "gilt in jedem Browser, in dem du dich anmeldest" : `gilt in der App für ${label}, nicht in diesem Browser`}
                    </span>
                </div>
                {s ? (
                    <div className="form-grid wide" style={{ gap: 18 }}>
                        <div className="switch-row">
                            <span>
                                <b>Darstellung</b>
                            </span>
                            <div className="seg" role="group" aria-label={`Darstellung ${label}`}>
                                {Theme.options.map((t) => (
                                    <button key={t} aria-pressed={s.theme === t} onClick={() => void saveSetting("theme", t, client)}>
                                        {THEME_LABELS[t]}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="switch-row">
                            <span>
                                <b>Beträge beim Start ausblenden</b>
                                <small>Mit H jederzeit ein- und ausblenden</small>
                            </span>
                            <Switch
                                checked={s.hideAmountsOnStart}
                                label={`Beträge beim Start ausblenden (${label})`}
                                onChange={(v) => void saveSetting("hideAmountsOnStart", v, client)}
                            />
                        </div>
                        <div className="switch-row">
                            <span>
                                <b>Technische Werte zeigen</b>
                                <small>In den Umsatzdetails alles, was MBM zu einer Buchung gespeichert hat, mit den Namen der Datenbank</small>
                            </span>
                            <Switch
                                checked={s.showTechnical}
                                label={`Technische Werte zeigen (${label})`}
                                onChange={(v) => void saveSetting("showTechnical", v, client)}
                            />
                        </div>
                        {client === "ios" && (
                            <div className="switch-row">
                                <span>
                                    <b>Aufgelöste Konten zeigen</b>
                                    <small>Auch Kontogruppen, in denen alle Konten aufgelöst sind</small>
                                </span>
                                <Switch
                                    checked={s.showClosedAccounts}
                                    label={`Aufgelöste Konten zeigen (${label})`}
                                    onChange={(v) => void saveSetting("showClosedAccounts", v, client)}
                                />
                            </div>
                        )}
                        {client !== "ios" && (
                            <div className="switch-row">
                                <span>
                                    <b>Maximale Breite</b>
                                    <small>Wie breit die Seite auf einem breiten Bildschirm höchstens wird</small>
                                </span>
                                <div className="seg" role="group" aria-label={`Maximale Breite ${label}`}>
                                    {MAX_WIDTHS.map((w) => (
                                        <button key={String(w)} aria-pressed={s.maxWidth === w} onClick={() => void saveSetting("maxWidth", w, client)}>
                                            {maxWidthLabel(w)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div aria-busy="true" className="min-h-20" />
                )}
            </section>
        </>
    );
}
