import { useRef, useState } from "react";
import { Check, CheckCheck, GraduationCap, RotateCcw, Settings2, Undo2 } from "lucide-react";
import { parseNeverCredit, routes, TXQUERY_MAX_LENGTH, type FundingCaseView, type FundingOverview, type FundingSettingsData, type FundingSource, type Transaction } from "@mbm/shared";
import { can } from "../lib/rights";
import { call } from "../lib/api";
import { useAccounts, useAction, useFundingModel, useFundingOverview, useFundingSettings, useGroups, useMe, useTransactions } from "../lib/queries";
import { dateText, fmt, fmtSigned, plural, shownParty, shownPurpose } from "../lib/format";
import { confirmationText, decidedText, featureName, featureValue, labelName, LEVEL_NAME, mixedText, percent, pointsText, SOURCE_NAME, STALE_TEXT } from "../lib/funding";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { useShowTx } from "../lib/useShowTx";
import { useSuggest } from "../lib/useSuggest";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Button, Hint, Modal, ModalFooter, Switch } from "../components/common";
import { Field } from "../components/form";
import { Ic } from "../components/icons";
import { QueryHelp } from "../components/QueryHelp";
import { StoredQueryHint } from "../components/StoredQueryHint";
import { storedAccountHint } from "../lib/storedQuery";
import { LoadFailed } from "../components/Loaded";
import { SkeletonRows } from "../components/Skeleton";
import { SuggestList } from "../components/SuggestList";

type Tab = "confirm" | "open" | "assigned" | "start";
type View = "cases" | "settings" | "model";

const TOPICS = ["accounts", "transactions", "funding", "activity"] as const;

/**
 * "Herkunft von Zahlungen" of an account: what the matcher decided, with why, and what it left
 * open; its settings and what it learnt. What the matcher assigned stays "neu" or "geändert" until
 * someone confirms it; opening the dialog alone changes nothing.
 */
export function FundingDialog({ accountId }: { accountId: number }) {
    const accounts = useAccounts();
    const account = (accounts.data ?? []).find((a) => a.id === accountId);
    useCloseDialogWhenGone(accounts.isSuccess && !account, GONE.account);
    const overview = useFundingOverview(accountId);
    const [view, setView] = useState<View>("cases");
    if (!account) return null;

    return (
        <Modal title={view === "settings" ? "Einstellungen des Zuordners" : view === "model" ? "Was MBM gelernt hat" : `Herkunft von Zahlungen · ${account.name}`} onClose={() => ui.close()} wide>
            <div className="form-grid wide roomy">
                {view === "cases" &&
                    (overview.isPending ? (
                        <SkeletonRows rows={4} />
                    ) : overview.isError ? (
                        <LoadFailed what="Zahlungen" of={[overview]} />
                    ) : (
                        <Cases data={overview.data} canEdit={can(account, "edit")} />
                    ))}
                {view === "settings" && <SettingsView accountId={accountId} onDone={() => setView("cases")} />}
                {view === "model" && <ModelView accountId={accountId} canReset={can(account, "manage")} />}
                <ModalFooter
                    aside={
                        view === "cases" ? (
                            <>
                                {can(account, "manage") && (
                                    <button type="button" className="btn btn-ghost" onClick={() => setView("settings")}>
                                        <Ic icon={Settings2} size={15} />
                                        Einstellungen
                                    </button>
                                )}
                                <button type="button" className="btn btn-ghost" onClick={() => setView("model")}>
                                    <Ic icon={GraduationCap} size={15} />
                                    Was MBM gelernt hat
                                </button>
                            </>
                        ) : (
                            <button type="button" className="btn btn-ghost" onClick={() => setView("cases")}>
                                <Ic icon={Undo2} size={15} />
                                Zurück
                            </button>
                        )
                    }
                >
                    <button type="button" className="btn" onClick={() => ui.close()}>
                        Schließen
                    </button>
                </ModalFooter>
            </div>
        </Modal>
    );
}

const TAB_NAME: Record<Tab, string> = { confirm: "Zu bestätigen", open: "Offen", assigned: "Zugeordnet", start: "Beim Startwissen" };

// Not confirmed yet comes first, so the tab counts what the hint at the account says
const tabOf = (c: FundingCaseView): Tab => (c.fresh ? "confirm" : c.open || c.stale || c.overdue ? "open" : c.priorOnly ? "start" : "assigned");

const confirmText = (n: number) => `${plural(n, "Zuordnung", "Zuordnungen")} bestätigt`;

function Cases({ data, canEdit }: { data: FundingOverview; canEdit: boolean }) {
    const action = useAction();
    const counts: Record<Tab, number> = { confirm: 0, open: data.unpaired.length, assigned: 0, start: 0 };
    for (const c of data.cases) counts[tabOf(c)]++;
    const [picked, setPicked] = useState<Tab | null>(null);
    // "Zu bestätigen" shows only while there is something to confirm
    const tabs = (Object.keys(TAB_NAME) as Tab[]).filter((t) => t !== "confirm" || counts.confirm > 0);
    const tab = picked && tabs.includes(picked) ? picked : counts.confirm ? "confirm" : counts.open ? "open" : "assigned";
    const byId = new Map(data.bookings.map((b) => [b.id, b]));
    const cases = data.cases.filter((c) => tabOf(c) === tab);
    const confirmAll = () => {
        const ids = cases.map((c) => c.decisionId);
        void action.run(() => call(routes.confirmFunding, { body: { ids } }), { topics: [...TOPICS], ok: (r) => confirmText(r.confirmed) });
    };

    return (
        <>
            {!data.enabled && <Hint>Der Zuordner ist für dieses Konto ausgeschaltet. MBM gleicht abgelehnte Zahlungen und Erstattungen aus wie bisher; was du festgelegt hast, bleibt.</Hint>}
            <p className="muted">
                Der Zuordner entscheidet, woher das Geld einer Zahlung kam, und bucht, was daraus folgt: einen Kredit bei „Später bezahlen“, einen Ausgleich bei Erstattungen. Was er nicht sicher genug weiß, bleibt offen.
                Korrigieren kannst du in den Details eines Umsatzes; MBM lernt daraus.
            </p>
            <div className="seg rv-filter" role="group" aria-label="Fälle filtern">
                {tabs.map((t) => (
                    <button key={t} type="button" aria-pressed={tab === t} onClick={() => setPicked(t)}>
                        {TAB_NAME[t]}
                        <b>{counts[t]}</b>
                    </button>
                ))}
            </div>
            {tab === "confirm" && (
                <div className="fd-confirm">
                    <p className="muted small">Der Zuordner hat diese Zahlungen ohne dich zugeordnet. Prüfe sie und bestätige, was stimmt; was nicht stimmt, korrigierst du in den Details des Umsatzes. Wer bestätigt, ist egal: bestätigt ist es für alle.</p>
                    {canEdit && (
                        <Button className="btn-sm" icon={CheckCheck} busy={action.pending} onClick={confirmAll}>
                            Alle bestätigen
                        </Button>
                    )}
                </div>
            )}
            <div className="fd-list">
                {tab === "open" && data.unpaired.map((u) => <Unpaired key={`r${u.repaymentId}`} repayment={byId.get(u.repaymentId)} best={u.best} byId={byId} canEdit={canEdit} />)}
                {cases.map((c) => (
                    <CaseRow key={c.decisionId} c={c} byId={byId} canEdit={canEdit} />
                ))}
                {!cases.length && !(tab === "open" && data.unpaired.length) && (
                    <p className="muted fd-empty">{tab === "open" ? "Nichts offen." : tab === "assigned" ? "Noch keine Zuordnung über das Startwissen hinaus." : "Kein Fall beim Startwissen."}</p>
                )}
            </div>
        </>
    );
}

const nameOf = (t: Transaction | undefined): string => (t ? shownParty(t) || shownPurpose(t) || "Umsatz" : "Umsatz");

/** A booking as a link that shows it in the list. */
function TxLink({ t, children }: { t: Transaction | undefined; children?: React.ReactNode }) {
    const showTx = useShowTx();
    if (!t) return <span className="faint">gelöscht</span>;
    return (
        <button
            type="button"
            className="link"
            onClick={() => {
                ui.close();
                showTx({ id: t.id, accountId: t.accountId });
            }}
        >
            {children ?? (
                <>
                    {dateText(t.bookingDate)} · <span className="amt">{fmtSigned(t.amount)}</span>
                </>
            )}
        </button>
    );
}

function CaseRow({ c, byId, canEdit }: { c: FundingCaseView; byId: ReadonlyMap<number, Transaction>; canEdit: boolean }) {
    const [why, setWhy] = useState(false);
    const action = useAction();
    const me = useMe(true).data?.name;
    const fresh = c.fresh;
    const main = byId.get(c.paymentId ?? c.refundIds[0] ?? -1);
    const repayment = c.repaymentId !== null ? byId.get(c.repaymentId) : undefined;
    const paidBy = c.paidBy !== null ? byId.get(c.paidBy) : undefined;
    const refunds = c.refundIds.map((id) => byId.get(id));
    const source = c.source ?? "settled";
    const take = (s: FundingSource) =>
        void action.run(() => call(routes.setFundingSource, { params: { id: c.paymentId! }, body: { source: s } }), { topics: [...TOPICS], ok: `Herkunft „${SOURCE_NAME[s]}“ festgelegt` });
    const confirm = () => void action.run(() => call(routes.confirmFunding, { body: { ids: [c.decisionId] } }), { topics: [...TOPICS], ok: "Zuordnung bestätigt" });

    return (
        <div className="fd-row">
            <div className="fd-head">
                <span className="fd-main">
                    <b>
                        {nameOf(main)}
                        {fresh && <span className="pill">{fresh === "new" ? "neu" : "geändert"}</span>}
                        {c.stale && <span className="pill">{STALE_TEXT}</span>}
                        {c.overdue && <span className="pill">Kredit ohne Rückzahlung, fehlt ein Beleg?</span>}
                    </b>
                    <small>
                        <TxLink t={main} />
                        {repayment && (
                            <>
                                {" · Rückzahlung "}
                                <TxLink t={repayment} />
                            </>
                        )}
                        {paidBy && (
                            <>
                                {" · belegt durch Abbuchung vom "}
                                <TxLink t={paidBy}>{dateText(paidBy.valueDate ?? paidBy.bookingDate)}</TxLink>
                            </>
                        )}
                        {refunds.length > 0 && <> · {plural(refunds.length, "Erstattung", "Erstattungen")} </>}
                        {refunds.map((r, i) => (
                            <span key={c.refundIds[i]}>
                                {i > 0 && ", "}
                                <TxLink t={r} />
                            </span>
                        ))}
                    </small>
                </span>
                <span className="fd-source">
                    <b>{c.paymentId === null && c.repaymentId !== null && c.source === null ? "Rückzahlung ohne Kauf" : c.paymentId === null ? "Erstattung ohne Zahlung" : c.paidAmount !== null && main ? mixedText(main.amount, c.paidAmount) : SOURCE_NAME[source]}</b>
                    <small>{decidedText(c, c.madeBy === "auto" ? c.probability : undefined, { name: c.madeByName, me })}</small>
                    {c.confirmation && <small>{confirmationText(c.confirmation, me)}</small>}
                </span>
            </div>
            <div className="fd-tools">
                {c.madeBy === "auto" && (
                    <button type="button" className="link" aria-expanded={why} onClick={() => setWhy(!why)}>
                        Warum?
                    </button>
                )}
                {canEdit && fresh && (
                    <Button className="btn-sm" icon={Check} busy={action.pending} onClick={confirm}>
                        Bestätigen
                    </Button>
                )}
                {canEdit && c.open && c.paymentId !== null && c.source && (
                    <Button className="btn-sm" icon={Check} busy={action.pending} onClick={() => take(source)}>
                        Vorschlag übernehmen
                    </Button>
                )}
            </div>
            {why && <Why c={c} />}
        </div>
    );
}

function Why({ c }: { c: FundingCaseView }) {
    if (c.paidBy !== null)
        return (
            <p className="muted small fd-why">
                Belegt: Die Gegenbuchung der Abbuchung bezahlt diese Zahlung, gefunden durch die Suche der Regel oder von dir gewählt.
                {c.paidAmount !== null && <> Sie deckt {fmt(c.paidAmount)}, den Rest zahlte das Guthaben.</>} Es gibt nichts zu gewichten und nichts zu buchen.
            </p>
        );
    if (c.priorOnly)
        return <p className="muted small fd-why">Kein Merkmal hatte Daten. Der Zuordner bleibt beim Startwissen und bucht wie bisher: abgelehnte Zahlungen und Erstattungen werden ausgeglichen.</p>;
    const others = c.alternatives.filter((a) => a.source !== c.source && a.probability >= 0.01);
    return (
        <div className="fd-why">
            {c.points.length > 0 && <Points title={`Für „${SOURCE_NAME[c.source ?? "settled"]}“ gegen die nächstbeste Herkunft`} points={c.points} />}
            {c.repaymentPoints.length > 0 && <Points title="Rückzahlung zum Kauf" points={c.repaymentPoints} />}
            {c.neverCredit && <p className="muted small">Nie auf Kredit: Die Zahlung passt zur Suche in den Einstellungen, „Später bezahlen“ kommt nicht in Frage.</p>}
            {c.source === "external" && c.madeBy === "auto" && c.probability === 0 && <p className="muted small">Alle anderen Herkünfte hast du verworfen. „{SOURCE_NAME.external}“ bucht MBM nie von selbst.</p>}
            {c.source === "external" && c.madeBy === "auto" && c.probability > 0 && (
                <p className="muted small">
                    Dem Saldo der Bank fehlt genau dieser Betrag{c.points.some((p) => p.key === "R" && p.value === "no") ? ", und eine Rückzahlung kam auch nach dem Suchfenster nicht" : ""}. „{SOURCE_NAME.external}“ bucht MBM nie von selbst: Die Lücke kann auch eine Abbuchung sein, die eine Regel übersehen hat.
                </p>
            )}
            {c.source === "credit" && c.repaymentId === null && (
                <p className="muted small">
                    Dem Saldo der Bank fehlt genau dieser Betrag, eine Rückzahlung gibt es {c.overdue ? "auch nach dem Suchfenster nicht. Fehlt eine Abbuchung, passe die Regel an oder ändere die Herkunft." : "noch nicht."}
                    {c.open && " Ob MBM den Kredit selbst bucht, legst du in den Einstellungen fest („Kredit aus dem Saldo schließen“)."}
                </p>
            )}
            {others.length > 0 && (
                <p className="muted small">
                    Sonst: {others.map((a) => `${SOURCE_NAME[a.source]} ${percent(a.probability)}`).join(", ")}. Zugeordnet wird ab „{LEVEL_NAME.likely}“, darunter bleibt der Fall offen.
                </p>
            )}
        </div>
    );
}

function Points({ title, points }: { title: string; points: FundingCaseView["points"] }) {
    return (
        <table className="fd-points">
            <caption>{title}</caption>
            <tbody>
                {points.map((p) => (
                    <tr key={p.key}>
                        <th scope="row">{featureName(p.key)}</th>
                        <td>{featureValue(p.key, p.value)}</td>
                        <td className={`amt ${p.points > 0.05 ? "pos" : p.points < -0.05 ? "neg" : ""}`}>{pointsText(p.points)}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/** A repayment without a purchase: the best candidate, if any, to take over, or none. */
function Unpaired({ repayment, best, byId, canEdit }: { repayment: Transaction | undefined; best: FundingOverview["unpaired"][number]["best"]; byId: ReadonlyMap<number, Transaction>; canEdit: boolean }) {
    const action = useAction();
    if (!repayment) return null;
    const purchase = best ? byId.get(best.paymentId) : undefined;
    const pair = (otherId: number | null) =>
        void action.run(() => call(routes.setFundingRepayment, { params: { id: repayment.id }, body: { otherId } }), { topics: [...TOPICS], ok: otherId === null ? "Als Rückzahlung ohne Kauf festgelegt" : "Rückzahlung zugeordnet" });
    return (
        <div className="fd-row">
            <div className="fd-head">
                <span className="fd-main">
                    <b>{nameOf(repayment)}</b>
                    <small>
                        <TxLink t={repayment} />
                    </small>
                </span>
                <span className="fd-source">
                    <b>Rückzahlung ohne Kauf</b>
                    <small>
                        {best && purchase ? (
                            <>
                                Vorschlag: {nameOf(purchase)} vom {dateText(purchase.bookingDate)} ({percent(best.probability)})
                            </>
                        ) : (
                            "kein passender Kauf"
                        )}
                    </small>
                </span>
            </div>
            {canEdit && <div className="fd-tools">
                {best && (
                    <Button className="btn-sm" icon={Check} busy={action.pending} onClick={() => pair(best.paymentId)}>
                        Vorschlag übernehmen
                    </Button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => ui.open({ kind: "fundingPick", txId: repayment.id, as: "repayment" })}>
                    Kauf wählen …
                </button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={action.pending} onClick={() => pair(null)}>
                    Kein Kauf
                </button>
            </div>}
        </div>
    );
}

function SettingsView({ accountId, onDone }: { accountId: number; onDone: () => void }) {
    const settings = useFundingSettings(accountId);
    if (settings.isPending) return <SkeletonRows rows={4} />;
    if (settings.isError) return <LoadFailed what="Einstellungen" of={[settings]} />;
    return <SettingsForm accountId={accountId} initial={settings.data} onDone={onDone} />;
}

function SettingsForm({ accountId, initial, onDone }: { accountId: number; initial: FundingSettingsData; onDone: () => void }) {
    const [s, setS] = useState(initial);
    const action = useAction();
    const set = (patch: Partial<FundingSettingsData>) => setS({ ...s, ...patch });
    const days = (id: string, label: string, key: "repaymentDays" | "refundDays" | "waitDays" | "quietDays", hint: string, max: number) => (
        <Field id={id} label={label} hint={hint}>
            <input id={id} type="number" min={0} max={max} value={s[key]} onChange={(e) => set({ [key]: Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))) })} />
        </Field>
    );
    const level = (key: "sure" | "likely" | "possible", label: string) => (
        <Field id={`fs-${key}`} label={label}>
            <input id={`fs-${key}`} type="number" min={0} max={100} value={Math.round(s.levels[key] * 100)} onChange={(e) => set({ levels: { ...s.levels, [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100 } })} />
        </Field>
    );
    const ordered = s.levels.sure >= s.levels.likely && s.levels.likely >= s.levels.possible;
    const neverCredit = (s.neverCreditQuery ?? "").trim();
    const neverCreditOk = !neverCredit || parseNeverCredit(neverCredit).ok;
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const ok = await action.succeeds(() => call(routes.updateFundingSettings, { params: { id: accountId }, body: s }), { topics: [...TOPICS], ok: "Einstellungen gespeichert, der Zuordner hat neu gerechnet" });
        if (ok) onDone();
    };
    return (
        <form className="form-grid wide" onSubmit={submit} noValidate>
            <div className="switch-row">
                <span>
                    <b>Zuordner für dieses Konto</b>
                    <small>Entscheidet die Herkunft von Zahlungen und bucht Kredit und Ausgleich danach.</small>
                </span>
                <Switch checked={s.enabled} onChange={(enabled) => set({ enabled })} label="Zuordner für dieses Konto" />
            </div>
            {!s.enabled && <Hint>Ausgeschaltet gleicht MBM abgelehnte Zahlungen und Erstattungen aus wie bisher. Was du festgelegt hast, bleibt.</Hint>}
            <div className="fd-grid">
                {days("fs-repay", "Rückzahlung bis Tage nach dem Kauf", "repaymentDays", "„Später bezahlen“: in 30 Tagen", 365)}
                {days("fs-refund", "Erstattung bis Tage nach der Zahlung", "refundDays", "Ältere Zahlungen werden nicht gesucht.", 730)}
                {days("fs-wait", "Wartezeit auf eine Abbuchung, Tage", "waitDays", "So lange bleibt offen, ob Girokonto oder Karte zahlten.", 60)}
                {days("fs-quiet", "Ruhezeit, Tage", "quietDays", "Erst danach zählt eine Zuordnung, die du nicht korrigiert hast, beim Lernen mit.", 365)}
                <Field id="fs-tol" label="Toleranz zur Rückzahlung, Cent" hint="Wie weit Kauf und Rückzahlung voneinander abweichen dürfen.">
                    <input id="fs-tol" type="number" min={0} max={10000} value={s.toleranceCents} onChange={(e) => set({ toleranceCents: Math.max(0, Math.min(10000, Math.round(Number(e.target.value) || 0))) })} />
                </Field>
            </div>
            <div className="field">
                <span className="flabel" id="fs-assign">
                    Zuordnen ab
                </span>
                <div className="seg justify-self-start" role="group" aria-labelledby="fs-assign">
                    {(["likely", "sure"] as const).map((l) => (
                        <button key={l} type="button" aria-pressed={s.assignLevel === l} onClick={() => set({ assignLevel: l })}>
                            {LEVEL_NAME[l]}
                        </button>
                    ))}
                </div>
                <p className="hint">Darunter bleibt ein Fall offen, MBM bucht dann wie bisher.</p>
            </div>
            <div className="fd-grid">
                {level("sure", "„sicher“ ab %")}
                {level("likely", "„wahrscheinlich“ ab %")}
                {level("possible", "„möglich“ ab %")}
            </div>
            {!ordered && <Hint tone="bad">Die Schwellen müssen von „sicher“ nach „möglich“ fallen.</Hint>}
            <NeverCredit accountId={accountId} value={s.neverCreditQuery ?? ""} onChange={(v) => set({ neverCreditQuery: v })} />
            <div className="switch-row">
                <span>
                    <b>Kredit aus dem Saldo schließen</b>
                    <small>
                        Fehlt im Saldo der Bank genau der Betrag einer Zahlung, bucht MBM „Später bezahlen“ schon vor der Rückzahlung. Nur einschalten, wenn deine Regeln alle
                        Abbuchungen von Girokonto und Karte erfassen. Aus: Der Fall bleibt offen mit dem Vorschlag.
                    </small>
                </span>
                <Switch checked={s.creditFromGap} onChange={(creditFromGap) => set({ creditFromGap })} label="Kredit aus dem Saldo schließen" />
            </div>
            <ModalFooter>
                <Button className="btn-primary" type="submit" busy={action.pending} disabled={!ordered || !neverCreditOk}>
                    Speichern
                </Button>
            </ModalFooter>
        </form>
    );
}

/** "Nie auf Kredit": a search for payments that never run on credit, with how many it finds now. */
function NeverCredit({ accountId, value, onChange }: { accountId: number; value: string; onChange: (v: string) => void }) {
    const ref = useRef<HTMLInputElement>(null);
    const hints = useSuggest({ value, onChange, inputRef: ref, stored: true });
    const open = useOpenTransactions();
    const q = value.trim();
    const parsed = q ? parseNeverCredit(q) : null;
    const scope = `account:${accountId}`;
    const hits = useTransactions({ scope, q, range: "all", dir: "out", stored: "true", limit: 1 }, parsed?.ok === true);
    // The list finds names and groups too: with one in the search it would show other payments
    const accounts = useAccounts().data;
    const groups = useGroups().data;
    const named = !accounts || !groups || storedAccountHint(q, "search", accounts, groups) !== null;
    return (
        <div className="field">
            <label className="flabel" htmlFor="fs-never">
                Nie auf Kredit
            </label>
            <span className="q-field">
                <input
                    id="fs-never"
                    ref={ref}
                    placeholder="z. B. gegenseite:Steam ODER gegenseite:Spotify"
                    spellCheck={false}
                    autoComplete="off"
                    maxLength={TXQUERY_MAX_LENGTH}
                    value={value}
                    {...hints.inputProps}
                    onChange={(e) => {
                        onChange(e.target.value);
                        hints.onInput();
                    }}
                    onKeyDown={(e) => void hints.onKeyDown(e)}
                />
                <QueryHelp stored />
                <SuggestList list={hints.list} />
            </span>
            <StoredQueryHint query={value} />
            {parsed && !parsed.ok ? (
                <p className="hint bad">{parsed.error}</p>
            ) : (
                <p className="hint">
                    <span>
                        Zahlungen, die diese Suche findet, bekommen keine Rückzahlung und nie „Später bezahlen“. Was du selbst festgelegt hast, bleibt.
                        {parsed?.ok && hits.data && (
                            <>
                                {" "}
                                Trifft jetzt {plural(hits.data.count, "Zahlung", "Zahlungen")}.{" "}
                                {!named && (
                                    <button type="button" className="link" onClick={() => void open({ kind: "query", q, scope }).then(() => ui.close())}>
                                        Zeigen
                                    </button>
                                )}
                            </>
                        )}
                    </span>
                </p>
            )}
        </div>
    );
}

function ModelView({ accountId, canReset }: { accountId: number; canReset: boolean }) {
    const model = useFundingModel(accountId, true);
    const action = useAction();
    const [all, setAll] = useState(false);
    if (model.isPending) return <SkeletonRows rows={4} />;
    if (model.isError) return <LoadFailed what="Gelerntes" of={[model]} />;
    const m = model.data;
    const moved = (v: { start: number; now: number }) => Math.abs(v.now - v.start) >= 0.01;
    const features = m.features.map((f) => ({ ...f, values: all ? f.values : f.values.filter(moved) })).filter((f) => f.values.length);
    const reset = () =>
        ui.confirm({
            title: "Gelerntes zurücksetzen?",
            text: "Alle bisherigen Zuordnungen und Korrekturen zählen beim Lernen nicht mehr. Der Zuordner rechnet wieder mit dem Startwissen. Buchungen und deine Festlegungen bleiben.",
            confirm: "Zurücksetzen",
            danger: true,
            onConfirm: () => action.succeeds(() => call(routes.resetFundingModel, { params: { id: accountId } }), { topics: [...TOPICS], ok: "Gelerntes zurückgesetzt" }),
        });
    return (
        <>
            <p className="muted">
                {plural(m.corrections, "Korrektur", "Korrekturen")} von dir, {m.examples.toLocaleString("de-DE", { maximumFractionDigits: 2 })} Beispiele gewichtet. Von {plural(m.kept.of, "Zuordnung", "Zuordnungen")} über das Startwissen hinaus hast du{" "}
                {m.kept.left} so gelassen. {plural(m.priorOnly, "Fall bleibt", "Fälle bleiben")} beim Startwissen, weil kein Merkmal Daten hatte.
            </p>
            <p className="muted small">
                Je Merkmal: wie oft ein Wert bei einer Herkunft oder Zuordnung vorkommt, im Startwissen und heute. Mit wenigen Beispielen bestimmt das Startwissen, mit vielen bestimmen es deine Daten.
            </p>
            <label className="check-row">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
                Auch Werte zeigen, die sich nicht verschoben haben
            </label>
            {features.length === 0 ? (
                <p className="muted fd-empty">Noch nichts gelernt: Alle Werte sind beim Startwissen.</p>
            ) : (
                <table className="fd-points fd-model">
                    <thead>
                        <tr>
                            <th scope="col">Merkmal</th>
                            <th scope="col">bei</th>
                            <th scope="col">Wert</th>
                            <th scope="col">Start</th>
                            <th scope="col">heute</th>
                        </tr>
                    </thead>
                    <tbody>
                        {features.flatMap((f) =>
                            f.values.map((v) => (
                                <tr key={`${f.task}-${f.key}-${f.label}-${v.value}`}>
                                    <th scope="row">{featureName(f.key)}</th>
                                    <td>{labelName(f.task, f.label)}</td>
                                    <td>{featureValue(f.key, v.value)}</td>
                                    <td className="amt">{percent(v.start)}</td>
                                    <td className={`amt ${v.now > v.start + 0.005 ? "pos" : v.now < v.start - 0.005 ? "neg" : ""}`}>{percent(v.now)}</td>
                                </tr>
                            )),
                        )}
                    </tbody>
                </table>
            )}
            {canReset && (
                <div className="row">
                    <Button className="btn-ghost btn-danger" icon={RotateCcw} busy={action.pending} disabled={m.examples === 0} onClick={reset}>
                        Gelerntes zurücksetzen
                    </Button>
                </div>
            )}
        </>
    );
}
