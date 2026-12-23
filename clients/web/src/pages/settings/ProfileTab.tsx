import { useState } from "react";
import { KeyRound, Smartphone } from "lucide-react";
import { CLIENT_LABELS, ClientKind, MAX_WIDTHS, SETTINGS, Theme, type MaxWidth, type Me } from "@mbm/shared";
import { saveSetting, useClientSettings, useDevices, useMe } from "../../lib/queries";
import { THEME_LABELS } from "../../lib/theme";
import { Switch } from "../../components/common";
import { SkeletonRows } from "../../components/Skeleton";
import { Ic } from "../../components/icons";
import { ChangePasswordDialog, ChangeTotpDialog } from "./AccessDialogs";
import { DeviceRows } from "./DeviceRows";
import { PairingPanel } from "./PairingPanel";
import { PasskeysPanel } from "./PasskeysPanel";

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
            <PairingPanel devices={devices} />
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
