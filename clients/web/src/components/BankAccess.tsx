import { useState, type ReactNode } from "react";
import { EyeOff, KeyRound, Pencil, Plus, RefreshCw, RotateCcw, ShieldCheck, Trash2, Unlink, Wand2 } from "lucide-react";
import { groupCardNumber, groupIban, isClosed, isEuro, routes, type Account, type BankConnection, type BankLogin, type OfferedAccount } from "@mbm/shared";
import { can, useIsAdmin } from "../lib/rights";
import { call, errorText } from "../lib/api";
import { canFetch, isActive, refreshBank, startSync, useBankDirectory, useConnections, useOfferedAccounts, useSyncRuns } from "../lib/bank";
import { consentText, hasSeveralConsents, isPaypalAccess, isPsd2, loginConsentText, psd2Approvals } from "../lib/psd2";
import { useBankOperation } from "../lib/bankOperation";
import { invalidate, useAccounts, useAction, useGroups } from "../lib/queries";
import { accountsInTreeOrder, hasBalance } from "../lib/tree";
import { tidyMenu, type MenuEntry } from "../lib/menus";
import { ui } from "../lib/ui";
import { dateText, dateTime as formatDateTime, plural } from "../lib/format";
import { Button, Hint, Switch } from "./common";
import { AccountRow } from "./AccountRow";
import { MenuButton } from "./menu";
import { Approval } from "./Approval";
import { Ic, Sym, Tile } from "./icons";
import { Loaded } from "./Loaded";
import { Tip } from "./Tip";
import { Status } from "./Status";

const STATUS_TEXT: Record<BankLogin["status"], string> = {
    setup: "Einrichtung nicht abgeschlossen",
    ready: "Bereit",
    credentials_lost: "Anmeldename und PIN bitte neu eingeben",
    pin_wrong: "PIN abgelehnt",
    error: "Letzter Abruf fehlgeschlagen",
    consent_needed: "Freigabe bei der Bank nötig",
};
/** PSD2 logins have an application, web logins user name and password instead of login name and PIN. */
const KIND_STATUS_TEXT: Partial<Record<BankConnection["kind"], Partial<Record<BankLogin["status"], string>>>> = {
    psd2: {
        credentials_lost: "Application-ID und Schlüssel bitte neu eingeben",
        pin_wrong: "Application-ID oder Schlüssel abgelehnt",
    },
    web: {
        credentials_lost: "Benutzername und Passwort bitte neu eingeben",
        pin_wrong: "Benutzername oder Passwort abgelehnt",
    },
};
const statusText = (s: BankLogin["status"], kind: BankConnection["kind"]): string => KIND_STATUS_TEXT[kind]?.[s] ?? STATUS_TEXT[s];

const dotClass = (s: BankLogin["status"] | null) => (s === "ready" ? "dot" : s === null ? "dot off" : "dot attn");

/** The approval to point out at an access; none to renew when all its accounts are closed. */
function accessConsent(c: BankConnection, accounts: Account[]): ReturnType<typeof loginConsentText> {
    const approvals = psd2Approvals(c);
    if (!approvals || allClosed(c.id, accounts)) return null;
    return loginConsentText(approvals, new Map(accounts.map((a) => [a.id, a.name])));
}

/** Whether an access has accounts in MBM, all of them closed. */
function allClosed(connectionId: number, accounts: Account[]): boolean {
    const own = accounts.filter((a) => a.connectionId === connectionId);
    return own.length > 0 && !hasBalance(own);
}

/** One row per bank access in „Status der Kontoabfrage“. */
export function BankStatusRows() {
    const query = useConnections();
    const connections = query.data ?? [];
    const runs = useSyncRuns().data ?? [];
    const accounts = useAccounts().data ?? [];
    if (!query.data) return <Loaded of={[query]} what="Bankzugänge" rows={3} plain compact />;
    if (connections.length === 0) {
        return (
            <div className="fs-row">
                <span className="dot off" />
                <span className="fs-main">
                    <b>Bankzugänge</b>
                    <small>Noch keiner eingerichtet. „Konto hinzufügen → Bank (FinTS)“, „Bank über PSD2“ oder „VW Bank“ richtet einen ein.</small>
                </span>
                <span className="fs-state">–</span>
                <span />
            </div>
        );
    }
    return (
        <>
            {connections.map((c) => (
                <div className="fs-row" key={c.id}>
                    <span className={dotClass(c.myLogin?.status ?? null)} />
                    <span className="fs-main">
                        <b>{c.name}</b>
                        <small>{c.myLogin ? [statusText(c.myLogin.status, c.kind), accessConsent(c, accounts)?.attn ? accessConsent(c, accounts)!.text : null, c.myLogin.lastSyncAt ? `zuletzt abgerufen ${formatDateTime(c.myLogin.lastSyncAt)}` : null].filter(Boolean).join(" · ") : "Keine eigene Anmeldung"}</small>
                    </span>
                    <span className="fs-state">{plural(c.accountCount, "Konto", "Konten")}</span>
                    <ConnectionSyncButton c={c} syncing={runs.some((r) => r.connectionId === c.id && isActive(r))} />
                </div>
            ))}
        </>
    );
}

/** The bank directory of the Bundesbank in „Status der Kontoabfrage“: state, last check, check now. */
export function BankDirectoryRow() {
    const dir = useBankDirectory().data;
    const action = useAction();
    if (!dir) return null;
    const check = async () => {
        const r = await action.run(() => call(routes.checkBankDirectory), { topics: ["bankDirectory"] });
        if (!r) return;
        if (r.lastError) ui.toast(r.lastError, "error");
        else ui.toast(r.generated !== dir.generated || r.banks !== dir.banks ? "BLZ-Verzeichnis aktualisiert" : "BLZ-Verzeichnis ist aktuell");
    };
    const details = [
        plural(dir.banks, "Bank", "Banken"),
        `Stand ${dateText(dir.generated)}${dir.origin === "image" ? " (mitgeliefert)" : ""}`,
        !dir.autoUpdate ? "Abruf von bundesbank.de abgeschaltet" : dir.checkedAt ? `geprüft ${formatDateTime(dir.checkedAt)}` : null,
        dir.lastError,
    ];
    return (
        <div className="fs-row">
            <span className={!dir.autoUpdate ? "dot off" : dir.lastError ? "dot attn" : "dot"} />
            <span className="fs-main">
                <b>BLZ-Verzeichnis der Bundesbank</b>
                <small>{details.filter(Boolean).join(" · ")}</small>
            </span>
            <span className={dir.lastError ? "fs-state attn" : "fs-state"}>{!dir.autoUpdate ? "Ohne Abruf" : dir.lastError ? "Prüfung fehlgeschlagen" : "Täglich geprüft"}</span>
            {dir.autoUpdate ? (
                <Tip label="Jetzt prüfen">
                    <button type="button" className="mini" aria-label="BLZ-Verzeichnis jetzt prüfen" disabled={action.pending} onClick={() => void check()}>
                        <Ic icon={RefreshCw} size={15} className={action.pending ? "spin" : undefined} />
                    </button>
                </Tip>
            ) : (
                <span />
            )}
        </div>
    );
}

/**
 * The bank access cards of the settings: own login, other users' logins, accounts. „Bankzugänge“
 * with heading; hidden without a bank access. The state of the connectors is under „Versionen“.
 */
export function BankAccessCards() {
    const connections = useConnections().data ?? [];
    if (connections.length === 0) return null;
    return (
        <>
            <h2 className="set-h">Bankzugänge</h2>
            {connections.map((c) => <BankCard key={c.id} c={c} />)}
        </>
    );
}

function BankCard({ c }: { c: BankConnection }) {
    const allAccounts = useAccounts().data ?? [];
    const accounts = accountsInTreeOrder(useGroups().data ?? [], allAccounts).filter((a) => a.connectionId === c.id);
    const runs = useSyncRuns().data ?? [];
    const active = runs.filter((r) => r.connectionId === c.id && isActive(r));
    const action = useAction();
    const admin = useIsAdmin();
    const [pinOpen, setPinOpen] = useState(false);
    const login = c.myLogin;
    const psd2 = isPsd2(c);
    const paypal = isPaypalAccess(c);
    const canSync = canFetch(c);
    const approvals = psd2Approvals(c);
    const fintsLogin = login?.kind === "fints" ? login.fints : null;
    const consent = accessConsent(c, allAccounts);
    // Several approvals (PayPal: one per account): each account shows when its own ends, the head none
    const severalConsents = hasSeveralConsents(approvals);
    const ownConsent = (accountId: number) => (approvals && severalConsents ? consentText(approvals.accountConsents.find((e) => e.accountId === accountId)?.until ?? null) : null);
    const atBank = useAccountsAtBank(c.id, canSync, fintsLogin?.savePin ?? true);
    const closedIds = new Set(accounts.filter((a) => isClosed(a)).map((a) => a.id));
    // Accounts in MBM the own login does not reach yet (known from the last account list): account id → bank id
    const unlinked = new Map((atBank.list?.accounts ?? []).filter((x) => x.accountId !== null && !x.noAccess && x.supported && !x.linked && !closedIds.has(x.accountId)).map((x) => [x.accountId!, x.externalId]));
    const link = (accountId: number, name: string) =>
        void action.succeeds(() => call(routes.importAccounts, { params: { id: c.id }, body: { accounts: [{ externalId: unlinked.get(accountId)! }], ignore: [] } }), {
            topics: ["accounts", "connections"],
            ok: `„${name}“ verknüpft`,
        });

    const removeAccess = () =>
        ui.confirmSecret({
            secret: "password",
            title: `Bankzugang „${c.name}“ entfernen?`,
            text: "Alle Anmeldungen bei dieser Bank werden entfernt. Die Konten bleiben als Offline-Konten mit ihren Buchungen erhalten.",
            confirm: "Entfernen",
            danger: true,
            run: (proof) => call(routes.deleteConnection, { params: { id: c.id }, query: { accounts: "keep" }, body: proof }),
            onDone: () => {
                invalidate("connections", "accounts");
                ui.toast("Bankzugang entfernt");
            },
        });
    const removeLogin = () =>
        ui.confirm({
            title: "Eigene Anmeldung entfernen?",
            text: "Deine Anmeldung bei dieser Bank wird entfernt. Konten und Buchungen bleiben; abrufen kannst du dann nicht mehr.",
            confirm: "Entfernen",
            danger: true,
            onConfirm: () => action.succeeds(() => call(routes.deleteLogin, { params: { id: c.id } }), { topics: ["connections"], ok: "Anmeldung entfernt" }),
        });
    // Every kind of fetching is a visible icon next to what it fetches (the access in the head, each account, the
    // account list), in one column; the rarer actions sit in the "…" menu of the head (own login and the access)
    // and of each account, in the column after it. A button shows only where something is to do.
    const own = psd2 ? psd2LoginActions(c, !!consent?.attn) : c.kind === "web" ? webLoginActions(c) : fintsLoginActions(c, () => setPinOpen(!pinOpen));
    // "Alle abrufen" in the sidebar can leave the own login out, e.g. one that wants an approval in the app every time
    const toggleFetchAll = (inFetchAll: boolean) =>
        void action.succeeds(() => call(routes.setLoginFetchAll, { params: { id: c.id }, body: { inFetchAll } }), {
            topics: ["connections"],
            ok: inFetchAll ? `„${c.name}“ wieder bei „Alle abrufen“` : `„${c.name}“ nicht mehr bei „Alle abrufen“`,
        });
    if (login) own.menu.push(...(own.menu.length ? [{ separator: true }] : []), { label: "Bei „Alle abrufen“ mitnehmen", checked: login.inFetchAll, run: () => toggleFetchAll(!login.inFetchAll) });
    own.menu.push(
        ...(own.menu.length ? [{ separator: true }] : []),
        ...(login ? [{ label: "Eigene Anmeldung entfernen", icon: Trash2, danger: true, run: removeLogin }] : []),
        ...(admin
            ? [
                  { label: "Bankzugang umbenennen …", icon: Pencil, run: () => ui.open({ kind: "renameAccess", connectionId: c.id }) },
                  { label: "Bankzugang entfernen", icon: Trash2, danger: true, run: removeAccess },
              ]
            : []),
    );

    return (
        <section className="panel conn-card" aria-label={c.name}>
            <div className="cc-head">
                <span className="acc-ic"><Sym name={c.icon} size={20} /></span>
                <div className="min-w-0">
                    <h3>{c.name}</h3>
                    <p className="muted small">{c.kind === "psd2" ? `${c.bankName} · PSD2 über Enable Banking` : c.kind === "web" ? `${c.bankName} · Online-Banking, nur Umsätze` : `${c.bankName} · BLZ ${c.fints.blz}`}</p>
                </div>
                <span className="cc-tools">
                    <ConnectionSyncButton c={c} syncing={active.length > 0} />
                    <MenuButton label={`Aktionen für „${c.name}“`} items={tidyMenu(own.menu)} />
                </span>
            </div>

            <div className="fs-list">
                <div className="fs-row">
                    <span className={dotClass(login?.status ?? null)} />
                    <span className="fs-main">
                        <b>Deine Anmeldung {login ? login.loginHint : ""}</b>
                        <small>
                            {login
                                ? [statusText(login.status, c.kind), fintsLogin?.tanMethod?.name, severalConsents ? null : consent?.text, fintsLogin && !fintsLogin.savePin ? "PIN wird bei jedem Abruf abgefragt" : null, login.inFetchAll ? null : "nicht bei „Alle abrufen“", login.lastSyncAt ? `zuletzt abgerufen ${formatDateTime(login.lastSyncAt)}` : null, login.lastError]
                                      .filter(Boolean)
                                      .join(" · ")
                                : "Du hast hier noch keine eigene Anmeldung."}
                        </small>
                        {own.cta && <span className="fs-cta">{own.cta}</span>}
                    </span>
                    <span />
                </div>
                {pinOpen && fintsLogin && <PinForm connectionId={c.id} savePin={fintsLogin.savePin} onDone={() => setPinOpen(false)} />}
                {c.otherLogins.map((o) => (
                    <div className="fs-row" key={o.userName}>
                        <span className={dotClass(o.status)} />
                        <span className="fs-main">
                            <b>{o.userName}</b>
                            <small>{STATUS_TEXT[o.status]}</small>
                        </span>
                        <span />
                    </div>
                ))}
            </div>

            {accounts.length > 0 && (
                <div className="cc-accs">
                    {accounts.map((a) => (
                        <AccountRow
                            key={a.id}
                            account={a}
                            detail={
                                <>
                                    <small>{[a.kind === "credit_card" ? (a.cardNumber ? groupCardNumber(a.cardNumber) : "Kreditkarte") : a.iban && groupIban(a.iban), `Ident ${a.ident}`].filter(Boolean).join(" · ")}</small>
                                    {ownConsent(a.id) && <small className={`cc-acc-consent${ownConsent(a.id)!.attn ? " attn" : ""}`}>{ownConsent(a.id)!.text}</small>}
                                    {unlinked.has(a.id) && <small className="cc-acc-hint">Nicht mit deiner Anmeldung verknüpft: dein Abruf erfasst es nicht</small>}
                                </>
                            }
                            actions={
                                unlinked.has(a.id) ? (
                                    <button type="button" className="btn btn-sm" disabled={action.pending} onClick={() => link(a.id, a.name)}>Verknüpfen</button>
                                ) : canSync && !isClosed(a) ? (
                                    <AccountSyncButton id={a.id} name={a.name} syncing={active.some((r) => r.accountIds.includes(a.id))} />
                                ) : (
                                    // Keeps the amounts in one column with the rows that can fetch
                                    <span className="mini-gap" aria-hidden />
                                )
                            }
                            menuFirst={admin && paypal && !isClosed(a) ? [{ label: "Regeln für PayPal …", icon: Wand2, run: () => ui.open({ kind: "paypalRules", accountId: a.id }) }] : []}
                            menuLast={can(a, "manage") ? [{ label: "Vom Bankzugang lösen …", icon: Unlink, run: () => ui.open({ kind: "detachAccount", accountId: a.id }) }] : []}
                        />
                    ))}
                </div>
            )}

            {canSync && <AccountsAtBank connectionId={c.id} atBank={atBank} />}

        </section>
    );
}

type LoginActions = { cta: ReactNode; menu: MenuEntry[] };

/** What the own FinTS login offers: setting it up, then the PIN and a new setup. */
function fintsLoginActions(c: BankConnection, togglePin: () => void): LoginActions {
    const login = c.myLogin;
    if (!login || login.status === "setup" || login.status === "credentials_lost") {
        return { cta: <button className="btn btn-sm" onClick={() => ui.open({ kind: "bankSetup", connectionId: c.id })}>{login ? "Einrichtung fortsetzen" : "Anmeldung hinzufügen"}</button>, menu: [] };
    }
    return {
        cta: null,
        menu: [
            { label: "PIN ändern", icon: KeyRound, run: togglePin },
            { label: "Neu einrichten …", icon: RotateCcw, run: () => ui.open({ kind: "bankSetup", connectionId: c.id }) },
        ],
    };
}

/**
 * What the own PSD2 login offers: set up the application, approve at the bank, take over accounts,
 * then approve another account, renew the approval (a button when it runs out) or change the application.
 */
function psd2LoginActions(c: BankConnection, attn: boolean): LoginActions {
    const login = c.myLogin;
    if (!login || login.status === "credentials_lost") {
        return { cta: <button className="btn btn-sm" onClick={() => ui.open({ kind: "psd2Setup", connectionId: c.id, mode: "credentials" })}>{login ? "Zugangsdaten eingeben" : "Anmeldung hinzufügen"}</button>, menu: [] };
    }
    if (login.status === "setup" && !psd2Approvals(c)?.consentUntil) {
        return { cta: <button className="btn btn-sm" onClick={() => ui.open({ kind: "psd2Setup", connectionId: c.id, mode: "consent" })}>Bei der Bank freigeben</button>, menu: [] };
    }
    if (login.status === "setup") {
        return { cta: <button className="btn btn-sm" onClick={() => ui.open({ kind: "bankSetup", connectionId: c.id, start: "accounts" })}>Konten übernehmen</button>, menu: [] };
    }
    const renew = login.status === "consent_needed" || attn;
    const renewIt = () => ui.open({ kind: "psd2Setup", connectionId: c.id, mode: "consent" });
    return {
        cta: renew ? <button className="btn btn-sm" onClick={renewIt}>Freigabe erneuern</button> : null,
        menu: [
            { label: "Weiteres Konto freigeben …", icon: Plus, run: () => ui.open({ kind: "psd2Setup", connectionId: c.id, mode: "add" }) },
            { label: "Freigabe erneuern …", icon: ShieldCheck, run: renewIt },
            { label: "Zugangsdaten ändern …", icon: KeyRound, run: () => ui.open({ kind: "psd2Setup", connectionId: c.id, mode: "credentials" }) },
        ],
    };
}

/**
 * What the own login at a web access (VW Bank, read only) offers: user name and password, taking
 * over accounts (with the approval in the bank's app), then changing user name and password.
 */
function webLoginActions(c: BankConnection): LoginActions {
    const login = c.myLogin;
    const credentials = () => ui.open({ kind: "webSetup", connectionId: c.id });
    if (!login || login.status === "credentials_lost") {
        return { cta: <button className="btn btn-sm" onClick={credentials}>{login ? "Zugangsdaten eingeben" : "Anmeldung hinzufügen"}</button>, menu: [] };
    }
    if (login.status === "setup") {
        return { cta: <button className="btn btn-sm" onClick={() => ui.open({ kind: "bankSetup", connectionId: c.id, start: "accounts" })}>Konten übernehmen</button>, menu: [{ label: "Zugangsdaten ändern …", icon: KeyRound, run: credentials }] };
    }
    return {
        cta: login.status === "pin_wrong" ? <button className="btn btn-sm" onClick={credentials}>Zugangsdaten ändern</button> : null,
        menu: [{ label: "Zugangsdaten ändern …", icon: KeyRound, run: credentials }],
    };
}

const KIND_ICON: Record<string, string> = { giro: "landmark", savings: "piggy-bank", credit_card: "credit-card", loan: "percent", depot: "chart-line" };
const KIND_NAME: Record<string, string> = { loan: "Darlehen", depot: "Depot", other: "Sonstiges Konto" };

/**
 * Asking the bank which accounts the own login reaches. The list stays on the server (in memory),
 * so it shows again when the settings open; nothing of it goes into browser storage.
 */
function useAccountsAtBank(connectionId: number, enabled: boolean, pinStored: boolean) {
    const list = useOfferedAccounts(connectionId, enabled);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [askPin, setAskPin] = useState(false);
    const op = useBankOperation(setError);

    const fetch = async (pin?: string) => {
        setError(null);
        setBusy(true);
        try {
            const o = await call(routes.offeredAccounts, { params: { id: connectionId }, body: pin ? { pin } : {} });
            setAskPin(false);
            op.outcome(o, () => void list.refetch());
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };
    const start = () => (pinStored ? void fetch() : setAskPin(true));

    return { list: list.data ?? null, error, busy: busy || op.pending, pending: op.pending, approval: op.approval, askPin, cancelPin: () => setAskPin(false), fetch, start };
}

/** The accounts the bank reports for the own login that this access does not have (new, hidden, in MBM through another access, unsupported). */
function AccountsAtBank({ connectionId, atBank }: { connectionId: number; atBank: ReturnType<typeof useAccountsAtBank> }) {
    const { list, error, approval, askPin } = atBank;
    // What can be taken over comes first: new, then hidden, then what MBM cannot take over
    const rank = (a: OfferedAccount) => (!a.supported ? 3 : a.heldBy !== null || a.noAccess ? 2 : a.ignored ? 1 : 0);
    const outside = (list?.accounts ?? []).filter((a) => a.accountId === null || a.noAccess).sort((a, b) => rank(a) - rank(b));
    return (
        <section className="cc-bank" aria-label="Weitere Konten bei der Bank">
            <div className="cc-bank-head">
                <b>Weitere Konten bei der Bank</b>
                <small>{list ? `Stand ${formatDateTime(list.fetchedAt)}` : "Noch nicht abgerufen"}</small>
                <span className="cc-tools">
                    <Tip label={atBank.busy ? "Kontenliste wird abgerufen" : "Kontenliste abrufen"}>
                        <button type="button" className="mini" aria-label={atBank.busy ? "Kontenliste wird abgerufen" : "Kontenliste abrufen"} aria-busy={atBank.busy || undefined} disabled={atBank.pending} onClick={() => !atBank.busy && atBank.start()}>
                            <Ic icon={RefreshCw} size={15} className={atBank.busy ? "spin" : undefined} />
                        </button>
                    </Tip>
                    <span className="mini-gap" aria-hidden />
                </span>
            </div>
            {error && <Hint tone="bad">{error}</Hint>}
            {askPin && <AskPin busy={atBank.busy} onSubmit={(pin) => void atBank.fetch(pin)} onCancel={atBank.cancelPin} />}
            {approval && <Approval {...approval} />}
            {list && outside.length === 0 && <p className="muted small">{list.accounts.length === 0 ? "Die Bank hat keine Konten gemeldet." : "Alle Konten, die die Bank meldet, sind in MBM."}</p>}
            {outside.length > 0 && (
                <div className="cc-accs cc-accs-bank">
                    {outside.map((a) => <AtBankRow key={a.externalId} connectionId={connectionId} a={a} />)}
                </div>
            )}
        </section>
    );
}

/** One account at the bank that is not in MBM, and what can be done with it. */
function AtBankRow({ connectionId, a }: { connectionId: number; a: OfferedAccount }) {
    const action = useAction();
    const send = (body: { accounts: { externalId: string }[]; ignore: string[] }, ok: string) =>
        void action.succeeds(() => call(routes.importAccounts, { params: { id: connectionId }, body }), { topics: ["accounts", "connections"], ok });
    const takeOver = () => send({ accounts: [{ externalId: a.externalId }], ignore: [] }, `„${a.name}“ übernommen`);
    const ignore = () => send({ accounts: [], ignore: [a.externalId] }, `„${a.name}“ ausgeblendet`);

    const [state, tone] = !a.supported ? (["Nicht unterstützt", "off"] as const) : a.heldBy !== null || a.noAccess ? (["Schon in MBM", "off"] as const) : a.ignored ? (["Ausgeblendet", "off"] as const) : (["Neu", "warn"] as const);
    const kindName = a.supported ? null : KIND_NAME[a.kind];
    const foreign = !a.supported && !isEuro(a.currency);

    return (
        <div className="cc-acc">
            <Tile icon={KIND_ICON[a.kind] ?? "landmark"} color="neutral" size={15} />
            <span className="cc-acc-main">
                <b>{a.name}</b>
                <small>{[(a.kind === "credit_card" && a.cardNumber ? groupCardNumber(a.cardNumber) : a.iban && groupIban(a.iban)) || a.externalId, a.owner].filter(Boolean).join(" · ")}</small>
                {foreign ? <small className="cc-acc-hint">{a.currency}: MBM führt nur Konten in Euro</small> : kindName && <small className="cc-acc-hint">{kindName}: kann MBM noch nicht übernehmen</small>}
                {a.supported && a.heldBy !== null && <small className="cc-acc-hint">Läuft über „{a.heldBy}“, auch Abruf und Überweisungen</small>}
                {a.noAccess && <small className="cc-acc-hint">Dafür fehlt dir der Zugriff. Bitte einen Verwalter darum.</small>}
            </span>
            <Status tone={tone}>{state}</Status>
            <span className="cc-acc-actions">
                {a.supported && a.heldBy === null && !a.noAccess && !a.ignored && (
                    <Tip label="Ausblenden">
                        <button type="button" className="mini" aria-label={`„${a.name}“ ausblenden`} disabled={action.pending} onClick={ignore}>
                            <Ic icon={EyeOff} size={14} />
                        </button>
                    </Tip>
                )}
                {a.supported && a.heldBy === null && !a.noAccess && (
                    <Tip label="Übernehmen">
                        <button type="button" className="mini" aria-label={`„${a.name}“ übernehmen`} disabled={action.pending} onClick={takeOver}>
                            <Ic icon={Plus} size={14} />
                        </button>
                    </Tip>
                )}
            </span>
        </div>
    );
}

function AskPin({ busy, onSubmit, onCancel }: { busy: boolean; onSubmit: (pin: string) => void; onCancel: () => void }) {
    const [pin, setPin] = useState("");
    return (
        <form
            className="approval-tan pin-form"
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit(pin);
                setPin("");
            }}
        >
            <input className="inp" type="password" autoComplete="off" aria-label="PIN" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
            <Button className="btn-primary" type="submit" busy={busy} disabled={!pin}>Abrufen</Button>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
        </form>
    );
}

/** Fetches all accounts of a bank access with the own login; an empty cell without a usable login or open accounts. */
function ConnectionSyncButton({ c, syncing }: { c: BankConnection; syncing: boolean }) {
    const accounts = useAccounts().data ?? [];
    const status = c.myLogin?.status;
    if (!status || !canFetch(c) || allClosed(c.id, accounts)) return <span />;
    const label = syncing ? `„${c.name}“ wird abgerufen` : `„${c.name}“ abrufen`;
    return (
        <Tip label={label}>
            <button type="button" className="mini" aria-label={label} aria-busy={syncing || undefined} onClick={() => !syncing && void startSync({ connectionId: c.id })}>
                <Ic icon={RefreshCw} size={15} className={syncing ? "spin" : undefined} />
            </button>
        </Tip>
    );
}

/** Fetches one account with the own login; the icon spins while it runs. */
function AccountSyncButton({ id, name, syncing }: { id: number; name: string; syncing: boolean }) {
    const label = syncing ? `„${name}“ wird abgerufen` : `„${name}“ abrufen`;
    return (
        <Tip label={label}>
            <button type="button" className="mini" aria-label={label} aria-busy={syncing || undefined} onClick={() => !syncing && void startSync({ accountId: id })}>
                <Ic icon={RefreshCw} size={15} className={syncing ? "spin" : undefined} />
            </button>
        </Tip>
    );
}

function PinForm({ connectionId, savePin: initial, onDone }: { connectionId: number; savePin: boolean; onDone: () => void }) {
    const [pin, setPin] = useState("");
    const [savePin, setSavePin] = useState(initial);
    const [busy, setBusy] = useState(false);
    return (
        <form
            className="approval-tan pin-form"
            onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                    await call(routes.changePin, { params: { id: connectionId }, body: { pin, savePin } });
                    refreshBank();
                    ui.toast(savePin ? "PIN gespeichert" : "PIN wird nicht mehr gespeichert");
                    onDone();
                } catch (err) {
                    ui.toast(errorText(err), "error");
                } finally {
                    setBusy(false);
                    setPin("");
                }
            }}
        >
            <input className="inp" type="password" autoComplete="off" aria-label="Neue PIN" placeholder="Neue PIN" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
            <label className="switch-label">
                <Switch checked={savePin} onChange={setSavePin} label="PIN speichern" />
                PIN speichern
            </label>
            <Button className="btn-primary" type="submit" busy={busy} disabled={!pin}>Speichern</Button>
        </form>
    );
}
