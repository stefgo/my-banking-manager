import { Fragment, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, Trash2 } from "lucide-react";
import { routes, type AccessGrant, type AccessLevel, type Device, type Me, type PasskeyAssertion, type Role, type User } from "@mbm/shared";
import { call } from "../../lib/api";
import { PASSWORD_HINT, passwordProblem, showSecretError } from "../../lib/accessForm";
import { dateTime, plural } from "../../lib/format";
import { codeProblem, fieldProps, focusFirstError, type FieldErrors } from "../../lib/fields";
import { invalidate, useAccess, useAction, useDevices, useMe, useUsers } from "../../lib/queries";
import { ui } from "../../lib/ui";
import { Button, Modal, ModalFooter } from "../../components/common";
import { CodeInput, Field } from "../../components/form";
import { Loaded } from "../../components/Loaded";
import { Ic } from "../../components/icons";
import { ResetPasswordDialog } from "./AccessDialogs";
import { DeviceRows } from "./DeviceRows";
import { AccessDialog, AccountLevels, LevelHelp } from "../../components/AccessLevels";
import { PasskeyConfirmButton } from "../../components/PasskeyConfirm";

const ROLE_NAMES: Record<Role, string> = { admin: "Verwalter", member: "Mitglied" };

/** The users of this installation. What concerns the signed-in user is in the profile. */
export function UsersTab() {
    const usersQuery = useUsers();
    const users = usersQuery.data ?? [];
    const devices = useDevices().data ?? [];
    const me = useMe(true).data as Me | undefined;
    const navigate = useNavigate();
    const [pwFor, setPwFor] = useState<User | null>(null);
    const [rightsFor, setRightsFor] = useState<User | null>(null);
    const grants = useAccess().data;
    const countOf = (u: User) => grants?.filter((g) => g.userId === u.id).length;
    return (
        <section className="panel" aria-label="Benutzer">
            <p className="muted small" style={{ marginBottom: 8 }}>Verwalter sehen und bedienen alles. Mitglieder sehen nur die Konten, für die du ihnen Zugriff gibst. Jeder hat ein eigenes Passwort, eine eigene Authenticator-App und ein eigenes Profil.</p>
            <Loaded of={[usersQuery]} what="Benutzer" rows={2} plain />
            <div className="row-list">
                {users.map((u) =>
                    u.id === me?.id ? (
                        <div className="row-item" key={u.id}>
                            <span>
                                <b>{u.name} (du)</b>
                                <small>{ROLE_NAMES[u.role]} · {u.lastLoginAt ? `zuletzt ${dateTime(u.lastLoginAt)}` : "noch nie angemeldet"}</small>
                            </span>
                            <span className="row-actions">
                                <button className="btn btn-sm btn-ghost" onClick={() => void navigate({ to: "/settings", search: { tab: "profile" } })}>
                                    In deinem Profil verwalten
                                    <Ic icon={ArrowRight} size={14} />
                                </button>
                            </span>
                        </div>
                    ) : (
                        <OtherUserRow key={u.id} user={u} devices={devices.filter((d) => d.userId === u.id)} accounts={countOf(u)} onRights={() => setRightsFor(u)} onResetPassword={() => setPwFor(u)} />
                    ),
                )}
            </div>
            {rightsFor && grants && <UserAccessDialog user={rightsFor} grants={grants.filter((g) => g.userId === rightsFor.id)} onClose={() => setRightsFor(null)} />}
            {pwFor && <ResetPasswordDialog user={pwFor} onClose={() => setPwFor(null)} />}
        </section>
    );
}

/** Role and accounts of another user. */
function UserAccessDialog({ user, grants, onClose }: { user: User; grants: AccessGrant[]; onClose: () => void }) {
    const [role, setRole] = useState<Role>(user.role);
    const [levels, setLevels] = useState<ReadonlyMap<number, AccessLevel>>(() => new Map(grants.map((g) => [g.accountId, g.level])));
    return (
        <AccessDialog title={`Rechte von „${user.name}“`} ok="Rechte geändert" onClose={onClose} save={(proof) => call(routes.setUserAccess, { params: { id: user.id }, body: { role, accounts: levelList(role, levels), ...proof } })}>
            <RightsFields role={role} onRole={setRole} levels={levels} onLevels={setLevels} />
        </AccessDialog>
    );
}

/** An administrator has every account; levels chosen before are not sent. */
const levelList = (role: Role, levels: ReadonlyMap<number, AccessLevel>) => (role === "admin" ? [] : [...levels].map(([accountId, level]) => ({ accountId, level })));

/** The role, and for a member the accounts. */
function RightsFields({ role, onRole, levels, onLevels }: { role: Role; onRole: (role: Role) => void; levels: ReadonlyMap<number, AccessLevel>; onLevels: (levels: Map<number, AccessLevel>) => void }) {
    return (
        <>
            <div className="field">
                <span className="flabel">Rolle</span>
                <div className="seg justify-self-start" role="group" aria-label="Rolle">
                    {(["member", "admin"] as const).map((r) => (
                        <button key={r} type="button" aria-pressed={role === r} onClick={() => onRole(r)}>{ROLE_NAMES[r]}</button>
                    ))}
                </div>
                <p className="hint">{role === "admin" ? "Sieht und darf alles: alle Konten, Regeln, Kategorien, Benutzer und System." : "Sieht nur die Konten, die du hier freigibst. Kategorien und Regeln pflegt ein Verwalter."}</p>
            </div>
            {role === "member" && (
                <div className="field">
                    <span className="flabel">Konten</span>
                    <LevelHelp />
                    <AccountLevels levels={levels} onChange={onLevels} />
                </div>
            )}
        </>
    );
}

function OtherUserRow({ user, devices, accounts, onRights, onResetPassword }: { user: User; devices: Device[]; accounts?: number; onRights: () => void; onResetPassword: () => void }) {
    const [showDevices, setShowDevices] = useState(false);
    const open = showDevices && devices.length > 0;
    return (
        <Fragment>
            <div className="row-item">
                <span>
                    <b>{user.name}</b>
                    <small>
                        {ROLE_NAMES[user.role]}{user.role === "member" && accounts !== undefined ? `, ${accounts ? plural(accounts, "Konto", "Konten") : "noch ohne Konten"}` : ""} · {user.totpActive ? "Authenticator eingerichtet" : "Authenticator wird bei der nächsten Anmeldung eingerichtet"} · {user.lastLoginAt ? `zuletzt ${dateTime(user.lastLoginAt)}` : "noch nie angemeldet"}
                    </small>
                </span>
                <span className="row-actions">
                    <button className="btn btn-sm btn-ghost" aria-expanded={open} disabled={devices.length === 0} onClick={() => setShowDevices(!showDevices)}>
                        {plural(devices.length, "Gerät", "Geräte")}
                        {devices.length > 0 && <Ic icon={ChevronDown} size={14} />}
                    </button>
                    <button className="btn btn-sm btn-ghost" onClick={onRights}>Rechte …</button>
                    <button className="btn btn-sm btn-ghost" onClick={onResetPassword}>Passwort zurücksetzen</button>
                    <button
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                            ui.confirmSecret({
                                secret: "password",
                                title: `Authenticator von „${user.name}“ zurücksetzen?`,
                                text: "Bei der nächsten Anmeldung wird die Authenticator-App neu eingerichtet. Laufende Sitzungen werden beendet, die Passkeys entfernt, die Bankzugänge bleiben. Bitte bestätige mit deinem Passwort.",
                                confirm: "Zurücksetzen",
                                run: (proof) => call(routes.resetUserTotp, { params: { id: user.id }, body: proof }),
                                onDone: () => {
                                    invalidate("users", "devices");
                                    ui.toast("Authenticator zurückgesetzt");
                                },
                            })
                        }
                    >
                        Authenticator zurücksetzen
                    </button>
                    <button
                        className="btn btn-sm btn-ghost btn-danger"
                        aria-label={`${user.name} entfernen`}
                        onClick={() =>
                            ui.confirmSecret({
                                secret: "code",
                                title: `„${user.name}“ entfernen?`,
                                text: "Der Benutzer und sein Profil werden gelöscht, seine Geräte abgemeldet. Konten und Umsätze bleiben. Das lässt sich nicht rückgängig machen.",
                                confirm: "Entfernen",
                                danger: true,
                                run: (proof) => call(routes.deleteUser, { params: { id: user.id }, body: proof }),
                                onDone: () => {
                                    invalidate("users", "devices");
                                    ui.toast("Benutzer entfernt");
                                },
                            })
                        }
                    >
                        <Ic icon={Trash2} size={14} />
                    </button>
                </span>
            </div>
            {open && (
                <div className="row-sub">
                    <DeviceRows devices={devices} />
                </div>
            )}
        </Fragment>
    );
}

export function NewUserDialog({ onClose }: { onClose: () => void }) {
    const [name, setName] = useState("");
    const [pw, setPw] = useState("");
    const [role, setRole] = useState<Role>("member");
    const [levels, setLevels] = useState<ReadonlyMap<number, AccessLevel>>(new Map());
    const [code, setCode] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const action = useAction();
    const fieldsProblems = (): FieldErrors => ({ "nu-name": name.trim() ? undefined : "Bitte einen Namen eingeben.", "nu-pw": passwordProblem(pw) });
    const create = async (proof: { code: string } | { passkey: PasskeyAssertion }) => {
        const r = await action.run(() => call(routes.createUser, { body: { name: name.trim(), password: pw, role, accounts: levelList(role, levels), ...proof } }), {
            topics: ["users"],
            ok: (u) => `${u.name} angelegt`,
            onError: (err) => showSecretError(err, setErrors, { code: { id: "nu-code", clear: () => setCode("") } }),
        });
        if (r) onClose();
    };
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const next: FieldErrors = { ...fieldsProblems(), "nu-code": codeProblem(code) };
        setErrors(next);
        if (focusFirstError(next)) return;
        await create({ code });
    };
    const withPasskey = async (proof: { passkey: PasskeyAssertion }) => {
        const next = fieldsProblems();
        setErrors(next);
        if (focusFirstError(next)) return;
        await create(proof);
    };
    return (
        <Modal title="Benutzer hinzufügen" onClose={onClose}>
            <form className="form-grid wide roomy" onSubmit={submit} noValidate>
                <Field id="nu-name" label="Name" error={errors["nu-name"]}>
                    <input className="inp" autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("nu-name", errors["nu-name"])} />
                </Field>
                <Field id="nu-pw" label="Erstes Passwort" error={errors["nu-pw"]} hint={PASSWORD_HINT}>
                    <input className="inp" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} {...fieldProps("nu-pw", errors["nu-pw"], true)} />
                </Field>
                <RightsFields role={role} onRole={setRole} levels={levels} onLevels={setLevels} />
                <p className="hint">Die Authenticator-App richtet der neue Benutzer bei seiner ersten Anmeldung ein.</p>
                <CodeInput id="nu-code" label="Dein Code aus der Authenticator-App" value={code} onChange={setCode} error={errors["nu-code"]} autoFocus={false} />
                <PasskeyConfirmButton busy={action.pending} onProof={withPasskey} onError={(m) => setErrors({ "nu-code": m })} label="Mit Passkey statt Code bestätigen" />
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending}>Anlegen</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
