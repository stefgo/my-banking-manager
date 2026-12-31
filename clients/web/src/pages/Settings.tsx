import { Children, useState, type ReactNode } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { Copy, Eye, FileUp, Link2, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { isClosed, isOffline, routes } from "@mbm/shared";
import { OWN_ACTIVITY, settingsGroups, SETTINGS_TABS, type SettingsTab } from "../lib/settingsTabs";
import { can, useCanEditAny, useIsAdmin } from "../lib/rights";
import { call } from "../lib/api";
import { useAccounts, useAction, useGroups, useImportFormats, useImports } from "../lib/queries";
import { useVersions, versionsText } from "../lib/versions";
import { copyText } from "../lib/clipboard";
import { dateTime, plural } from "../lib/format";
import { copyName } from "../lib/importFormat";
import { openImport } from "../lib/importNav";
import { accountsInTreeOrder } from "../lib/tree";
import { ui } from "../lib/ui";
import { Amt, Empty } from "../components/common";
import { AccountRow } from "../components/AccountRow";
import { BankAccessCards, BankDirectoryRow, BankStatusRows } from "../components/BankAccess";
import { Loaded } from "../components/Loaded";
import { Ic, Sym } from "../components/icons";
import { RulesTab } from "./Rules";
import { ActivityTab } from "./settings/ActivityTab";
import { DeletedTab } from "./settings/DeletedTab";
import { ProfileTab } from "./settings/ProfileTab";
import { SystemTab } from "./settings/SystemTab";
import { LinksTab } from "./settings/LinksTab";
import { VersionsTab } from "./settings/VersionsTab";
import { NewUserDialog, UsersTab } from "./settings/UsersTab";
import { Select } from "../components/Select";

const route = getRouteApi("/settings");

export function SettingsPage() {
    const { tab: asked = "accounts" } = route.useSearch();
    const admin = useIsAdmin();
    const canImport = useCanEditAny();
    const groups = settingsGroups(admin);
    // A link to a tab that is not for this user leads to the first one
    const current = groups.flatMap((g) => g.tabs).find((t) => t.id === asked) ?? SETTINGS_TABS[0];
    const tab = current.id;
    const navigate = useNavigate();
    const [addingUser, setAddingUser] = useState(false);
    const go = (id: SettingsTab) => void navigate({ to: "/settings", search: id === "accounts" ? {} : { tab: id } });
    return (
        <>
            {/*
              * Wide: the title over the list of tabs on the left, the head of the tab beside it; narrow:
              * title, the same groups in a field, then the head of the tab (CSS picks one of list and field)
              */}
            <div className="settings-wrap">
                <div className="settings-layout">
                    <h1 className="settings-title">Einstellungen</h1>
                    <nav className="settings-side" aria-label="Bereiche">
                        {groups.map((g) => (
                            <div key={g.id} className="settings-group" role="group" aria-label={g.label}>
                                <span className="settings-group-h" aria-hidden>{g.label}</span>
                                {g.tabs.map((t) => (
                                    <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
                                        {t.label}
                                    </button>
                                ))}
                            </div>
                        ))}
                    </nav>
                    <div className="settings-pick">
                        <Select ariaLabel="Bereich" value={tab} options={groups.map((g) => ({ group: g.label, options: g.tabs.map((t) => ({ value: t.id, label: t.label })) }))} onChange={go} />
                    </div>
                    <div className="settings-body">
                        <SettingsHead title={current.label} description={tab === "activity" && !admin ? OWN_ACTIVITY : current.description}>
                            {tab === "accounts" && (
                                <button className="btn btn-sm btn-primary" onClick={() => ui.open({ kind: "addAccount" })}>
                                    <Ic icon={Plus} size={14} />
                                    Konto hinzufügen
                                </button>
                            )}
                            {tab === "rules" && (
                                <button className="btn btn-sm" onClick={() => ui.open({ kind: "ruleTopic" })}>
                                    <Ic icon={Plus} size={14} />
                                    Thema hinzufügen
                                </button>
                            )}
                            {tab === "rules" && (
                                <button className="btn btn-sm btn-primary" onClick={() => void navigate({ to: "/settings", search: { tab: "rules", new: true } })}>
                                    <Ic icon={Plus} size={14} />
                                    Regel hinzufügen
                                </button>
                            )}
                            {tab === "users" && (
                                <button className="btn btn-sm btn-primary" onClick={() => setAddingUser(true)}>
                                    <Ic icon={Plus} size={14} />
                                    Benutzer hinzufügen
                                </button>
                            )}
                            {tab === "versions" && <CopyVersionsButton />}
                            {tab === "links" && (
                                <button className="btn btn-sm btn-primary" onClick={() => void navigate({ to: "/links/run" })}>
                                    <Ic icon={Link2} size={14} />
                                    Umsätze verknüpfen
                                </button>
                            )}
                            {tab === "imports" && canImport && (
                                <button className="btn btn-sm btn-primary" onClick={() => openImport()}>
                                    <Ic icon={FileUp} size={14} />
                                    CSV importieren
                                </button>
                            )}
                        </SettingsHead>
                        {tab === "accounts" && <AccountsTab />}
                        {tab === "rules" && <RulesTab />}
                        {tab === "imports" && <ImportsTab />}
                        {tab === "links" && <LinksTab />}
                        {tab === "deleted" && <DeletedTab />}
                        {tab === "profile" && <ProfileTab />}
                        {tab === "users" && <UsersTab />}
                        {tab === "system" && <SystemTab />}
                        {tab === "activity" && <ActivityTab />}
                        {tab === "versions" && <VersionsTab />}
                    </div>
                </div>
            </div>
            {addingUser && <NewUserDialog onClose={() => setAddingUser(false)} />}
        </>
    );
}

/** The head of a tab: its name, a line on what it holds and its actions on the right. */
function SettingsHead({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
    return (
        <header className="settings-head">
            <div className="settings-head-text">
                <h2>{title}</h2>
                <p>{description}</p>
            </div>
            {Children.toArray(children).length > 0 && <div className="settings-head-actions">{children}</div>}
        </header>
    );
}

/** „Versionen kopieren“ in the head of the tab, e.g. for an error report. */
function CopyVersionsButton() {
    const versions = useVersions().data;
    return (
        <button className="btn btn-sm" disabled={!versions} onClick={() => versions && copyText(versionsText(versions))}>
            <Ic icon={Copy} size={14} />
            Versionen kopieren
        </button>
    );
}

// ---------- Accounts ----------

function AccountsTab() {
    const accounts = accountsInTreeOrder(useGroups().data ?? [], useAccounts().data ?? []);
    const offline = accounts.filter((a) => isOffline(a));
    return (
        <>
            <section className="panel" aria-label="Status der Kontoabfrage">
                <div className="panel-head">
                    <h3>Status der Kontoabfrage</h3>
                </div>
                <div className="fs-list fs-status">
                    <BankStatusRows />
                    {offline.length > 0 && (
                        <div className="fs-row">
                            <span className="dot off" />
                            <span className="fs-main">
                                <b>Offline-Konten</b>
                                <small>{offline.map((a) => a.name).join(", ")}</small>
                            </span>
                            <span className="fs-state">Ohne Abruf</span>
                            <span />
                        </div>
                    )}
                    <BankDirectoryRow />
                </div>
            </section>
            <BankAccessCards />
            {offline.length > 0 && (
                <>
                    <h2 className="set-h">Offline-Konten</h2>
                    <section className="panel conn-card">
                        <div className="cc-head">
                            <span className="acc-ic"><Sym name="banknote" size={20} /></span>
                            <div className="min-w-0">
                                <h3>Offline-Konten</h3>
                                <p className="muted small">Ohne Bankzugang · Buchungen erfasst du selbst oder importierst sie</p>
                            </div>
                            <span />
                        </div>
                        <div className="cc-accs">
                            {offline.map((a) => (
                                <AccountRow
                                    key={a.id}
                                    account={a}
                                    detail={
                                        <small>
                                            {!isClosed(a) && <>Anfangssaldo <Amt cents={a.openingBalance ?? 0} /> · </>}
                                            {plural(a.transactionCount, "Buchung", "Buchungen")}
                                        </small>
                                    }
                                />
                            ))}
                        </div>
                    </section>
                </>
            )}
        </>
    );
}

// ---------- Imports and activity ----------

function ImportsTab() {
    const importsQuery = useImports();
    const imports = importsQuery.data ?? [];
    const accounts = useAccounts().data ?? [];
    const editable = (id: number | null) => can(accounts.find((a) => a.id === id), "edit");
    const action = useAction();
    const admin = useIsAdmin();
    return (
        <>
        {admin && <ImportFormatsPanel />}
        <section className="panel">
            <div className="panel-head"><h3>CSV-Importe</h3></div>
            <Loaded of={[importsQuery]} what="Importe" rows={3} plain compact />
            {importsQuery.isSuccess && imports.length === 0 && <Empty icon={FileUp} title="Noch nichts importiert" text="CSV-Dateien importierst du hier über „CSV importieren“, über das Menü eines Offline-Kontos oder die Befehlspalette (⌘K)." />}
            <div className="row-list">
                {imports.map((i) => (
                    <div className="row-item" key={i.id}>
                        <span>
                            <b>{i.fileName}</b>
                            <small>
                                {accounts.find((a) => a.id === i.accountId)?.name ?? "gelöschtes Konto"} · {dateTime(i.importedAt)}
                                {i.createdByName ? ` · ${i.createdByName}` : ""} · {i.imported} neu, {i.skipped} übersprungen
                                {i.remaining !== i.imported ? ` · ${i.remaining} noch vorhanden` : ""}
                            </small>
                        </span>
                        <span className="row-actions">
                            {editable(i.accountId) && i.remaining > 0 && (
                                <button
                                    className="btn btn-sm btn-ghost btn-danger"
                                    onClick={() =>
                                        ui.confirm({
                                            title: `Import „${i.fileName}“ rückgängig machen?`,
                                            text: `${plural(i.remaining, "Buchung", "Buchungen")} aus dieser Datei ${i.remaining === 1 ? "wird" : "werden"} gelöscht.${i.deleted > 0 ? ` ${deletedGoText(i.deleted)}` : ""} Das lässt sich nicht rückgängig machen.`,
                                            confirm: i.remaining === 1 ? "Buchung löschen" : "Buchungen löschen",
                                            danger: true,
                                            onConfirm: () => action.succeeds(() => call(routes.undoImport, { params: { id: i.id } }), { topics: ["imports", "accounts", "transactions", "categories"], ok: "Import rückgängig gemacht" }),
                                        })
                                    }
                                >
                                    <Ic icon={Undo2} size={14} />
                                    Rückgängig
                                </button>
                            )}
                            {editable(i.accountId) && i.remaining === 0 && (
                                <button
                                    className="btn btn-sm btn-ghost btn-danger"
                                    onClick={() => {
                                        const remove = () => action.succeeds(() => call(routes.undoImport, { params: { id: i.id } }), { topics: ["imports", "accounts", "transactions", "categories"], ok: "Import aus der Liste entfernt" });
                                        // Deleted bookings keep a new import of the file from bringing them back; removing them is asked first
                                        if (i.deleted === 0) void remove();
                                        else ui.confirm({ title: `Import „${i.fileName}“ entfernen?`, text: deletedGoText(i.deleted), confirm: "Entfernen", danger: true, onConfirm: remove });
                                    }}
                                >
                                    <Ic icon={Trash2} size={14} />
                                    Entfernen
                                </button>
                            )}
                        </span>
                    </div>
                ))}
            </div>
        </section>
        </>
    );
}

/** What removing an import does to its deleted bookings. */
function deletedGoText(n: number): string {
    return n === 1
        ? "Die gelöschte Buchung aus dieser Datei wird endgültig gelöscht. Importierst du die Datei noch einmal, kommt sie wieder."
        : `Die ${n} gelöschten Buchungen aus dieser Datei werden endgültig gelöscht. Importierst du die Datei noch einmal, kommen sie wieder.`;
}

/** Formats of the app and own ones; editing happens on a page of its own, with or without a file. */
function ImportFormatsPanel() {
    const formatsQuery = useImportFormats();
    const formats = formatsQuery.data ?? [];
    const action = useAction();
    const navigate = useNavigate();
    const open = (key: string) => void navigate({ to: "/import-format", search: { key } });
    return (
        <section className="panel">
            <div className="panel-head">
                <h3>Importformate</h3>
                <button className="btn btn-sm" onClick={() => open("new")}>
                    <Ic icon={Plus} size={14} />
                    Neues Format
                </button>
            </div>
            <Loaded of={[formatsQuery]} what="Importformate" rows={2} plain compact />
            <div className="row-list">
                {formats.map((f) => (
                    <div className="row-item" key={f.key}>
                        <span>
                            <b>{f.name}</b>
                            <small>
                                {f.builtin ? "Standardformat" : "Eigenes Format"} · {f.definition.steps.length ? plural(f.definition.steps.length, "Stufe", "Stufen") : "ohne Zerlegung"}
                            </small>
                        </span>
                        <span className="row-actions">
                            <button className="btn btn-sm btn-ghost" onClick={() => open(f.key)}>
                                <Ic icon={f.builtin ? Eye : Pencil} size={14} />
                                {f.builtin ? "Ansehen" : "Bearbeiten"}
                            </button>
                            <button
                                className="btn btn-sm btn-ghost"
                                disabled={action.pending}
                                onClick={async () => {
                                    const copy = await action.run(() => call(routes.createImportFormat, { body: { name: copyName(f.name, formats.map((x) => x.name)), definition: f.definition } }), {
                                        topics: ["importFormats"],
                                        ok: "Format kopiert",
                                    });
                                    if (copy) open(copy.key);
                                }}
                            >
                                <Ic icon={Copy} size={14} />
                                Kopieren
                            </button>
                            {f.id !== null && (
                                <button
                                    className="btn btn-sm btn-ghost btn-danger"
                                    onClick={() =>
                                        ui.confirm({
                                            title: `Format „${f.name}“ löschen?`,
                                            text: "Bisherige Importe bleiben erhalten.",
                                            confirm: "Format löschen",
                                            danger: true,
                                            onConfirm: () => action.succeeds(() => call(routes.deleteImportFormat, { params: { id: f.id! } }), { topics: ["importFormats"], ok: "Format gelöscht" }),
                                        })
                                    }
                                >
                                    <Ic icon={Trash2} size={14} />
                                    Löschen
                                </button>
                            )}
                        </span>
                    </div>
                ))}
            </div>
        </section>
    );
}

