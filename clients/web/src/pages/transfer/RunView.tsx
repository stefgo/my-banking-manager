import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, CalendarDays, Check, CircleHelp, Pencil, RefreshCw, Repeat, Send, ShieldCheck, Smartphone, X } from "lucide-react";
import { groupIban, routes, type ConnectorChallenge, type Transfer, type VopResult } from "@mbm/shared";
import { call } from "../../lib/api";
import { startSync } from "../../lib/bank";
import { orderKey } from "../../lib/orders";
import { useAccounts, useAction, useOrders, useTransfer } from "../../lib/queries";
import { executedTitle, executionText, isRunning, kindLabel, needsSecondConfirm, VOP_VIEW, type Tone } from "../../lib/transfer";
import { draftOf, orderKindOf } from "../../lib/transferForm";
import { ui, type TransferDraft } from "../../lib/ui";
import { Amt, Button, ModalFooter } from "../../components/common";
import { Ic } from "../../components/icons";
import { BankText } from "../../components/BankText";
import { TransferSteps } from "./parts";

/** Design class of the verification result (`.vop.match` …). */
const VOP_CLASS: Record<VopResult, string> = { match: "match", close_match: "close", no_match: "nomatch", not_applicable: "close", pending: "close", none: "none" };
const TONE_ICON: Record<Tone, typeof Check> = { ok: Check, warn: AlertTriangle, bad: X, neutral: CircleHelp };

export function RunView({ id, onNew, onEdit, onClose }: { id: number; onNew: () => void; onEdit: (d: TransferDraft) => void; onClose: () => void }) {
    const t = useTransfer(id).data;
    const accounts = useAccounts().data ?? [];
    if (!t) return null;
    const account = accounts.find((a) => a.id === t.accountId);
    const at = t.status === "awaiting_tan" ? 2 : isRunning(t.status) ? 1 : 3;
    return (
        <section className="panel tf-main" aria-label="Überweisung">
            <TransferSteps at={at} />
            <RunSummary t={t} account={account?.name} />
            {t.status === "submitting" && (
                <div className="tan" role="status">
                    <Orb small />
                    <h2>Wird an die Bank gesendet</h2>
                    <p className="muted">{t.action === "delete" ? "Die Bank prüft den Auftrag." : "Die Bank prüft, ob der Name zur IBAN passt."}</p>
                </div>
            )}
            {t.status === "awaiting_vop_confirm" && <VopDecision t={t} onEdit={onEdit} />}
            {t.status === "awaiting_tan" && <ApprovalWait t={t} />}
            {!isRunning(t.status) && <Outcome t={t} onNew={onNew} onEdit={onEdit} onClose={onClose} />}
        </section>
    );
}

/** What is on its way, above the state: so the approval on the phone can be compared with it. */
function RunSummary({ t, account }: { t: Transfer; account?: string }) {
    return (
        <div className="tf-sum">
            <div className="tf-sum-main">
                <span className="label">{kindLabel(t)} an</span>
                <b>{t.payeeName}</b>
                <small>
                    <span className="mono">{groupIban(t.payeeIban)}</span>
                    {account && ` · von ${account}`}
                </small>
                {t.remittance && <small className="tf-sum-rem">{t.remittance}</small>}
                {t.execution !== "now" && (
                    <small className="tf-sum-rem tf-sum-exec">
                        <Ic icon={t.execution === "standing" ? Repeat : CalendarDays} size={12} />
                        <span>{executionText(t)}</span>
                    </small>
                )}
            </div>
            <Amt cents={t.amount} className="tf-sum-amt" />
        </div>
    );
}

function Orb({ small = false }: { small?: boolean }) {
    return (
        <div className={`orb ${small ? "sm" : ""}`} aria-hidden="true">
            <span className="ring" />
            <span className="ring r2" />
            <span className="halo" />
            <span className="phone">
                <Ic icon={Smartphone} size={small ? 22 : 30} />
            </span>
        </div>
    );
}

const VOP_TEXT: Record<VopResult, (v: NonNullable<Transfer["vop"]>) => string> = {
    match: () => "Die Bank des Empfängers führt das Konto unter diesem Namen.",
    close_match: (v) => (v.payeeName ? `Die Bank des Empfängers kennt das Konto unter „${v.payeeName}“.` : "Der Name weicht etwas von dem ab, den die Bank des Empfängers kennt."),
    no_match: () => "Der Name passt nicht zu dem, den die Bank des Empfängers für diese IBAN kennt. Das Geld könnte bei jemand anderem landen.",
    not_applicable: (v) => v.reason ?? "Die Bank des Empfängers konnte den Namen nicht prüfen.",
    pending: () => "Die Bank hat das Ergebnis noch nicht geliefert.",
    none: () => "Die Bank hat keinen Namensabgleich gemeldet.",
};

/** The verification result as the design shows it; `children` go below (checkbox, buttons). */
function VopCard({ t, children }: { t: Transfer; children?: React.ReactNode }) {
    const vop = t.vop;
    if (!vop) return null;
    const view = VOP_VIEW[vop.result];
    return (
        <div className={`vop ${VOP_CLASS[vop.result]}`} role="status">
            <span className="v-ic">
                <Ic icon={vop.result === "match" ? ShieldCheck : TONE_ICON[view?.tone ?? "neutral"]} size={20} />
            </span>
            <div>
                <h3>{view?.title ?? "Empfängerüberprüfung"}</h3>
                <p>{VOP_TEXT[vop.result](vop)}</p>
                {vop.explanation && <BankText text={vop.explanation} structured={vop.structured} />}
                {children}
            </div>
        </div>
    );
}

function VopDecision({ t, onEdit }: { t: Transfer; onEdit: (d: TransferDraft) => void }) {
    const [ack, setAck] = useState(false);
    const action = useAction();
    const vop = t.vop;
    const second = !!vop && needsSecondConfirm(vop.result);
    const act = (fn: () => Promise<unknown>) => action.run(fn, { topics: ["transfers"] });
    return (
        <VopCard t={t}>
            {t.mine ? (
                <>
                    {second && (
                        <label className="ack">
                            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                            <span>Ich habe den Hinweis gelesen und will trotzdem an „{t.payeeName}“ überweisen. Das Geld kann bei einem falschen Empfänger landen.</span>
                        </label>
                    )}
                    <div className="v-actions">
                        {vop?.result === "close_match" && vop.payeeName && (
                            <Button
                                className="btn-primary"
                                icon={Pencil}
                                busy={action.pending}
                                onClick={() =>
                                    void act(() => call(routes.cancelTransfer, { params: { id: t.id } })).then((r) => {
                                        if (r) onEdit({ ...draftOf(t), payeeName: vop.payeeName!, review: true });
                                    })
                                }
                            >
                                Mit diesem Namen neu einreichen
                            </Button>
                        )}
                        <Button className={second ? "btn-danger" : ""} disabled={second && !ack} busy={action.pending} onClick={() => void act(() => call(routes.confirmTransfer, { params: { id: t.id } }))}>
                            Trotzdem überweisen
                        </Button>
                        <Button className="btn-ghost" busy={action.pending} onClick={() => void act(() => call(routes.cancelTransfer, { params: { id: t.id } }))}>
                            Abbrechen
                        </Button>
                    </div>
                </>
            ) : (
                <p>Gestartet von {t.createdByName}. Nur {t.createdByName} kann bestätigen oder abbrechen.</p>
            )}
        </VopCard>
    );
}

/** Waiting for the approval: a calm animation for the app, or the field for the TAN. */
function ApprovalWait({ t }: { t: Transfer }) {
    const [tan, setTan] = useState("");
    const action = useAction();
    const c: ConnectorChallenge | null = t.challenge;
    const decoupled = !c || c.decoupled;
    const until = c?.validUntil ? c.validUntil.slice(11, 16) : "";
    const cancel = () => void action.run(() => call(routes.cancelTransfer, { params: { id: t.id } }), { topics: ["transfers"] });
    return (
        <>
            {/* A deviation was confirmed in the step before: only a match stays beside the approval */}
            {t.vop?.result === "match" && <VopCard t={t} />}
            <div className="tan" role="status" aria-live="polite">
                {decoupled && <Orb />}
                <h2>{!t.mine ? `Wartet auf die Freigabe durch ${t.createdByName}` : decoupled ? "Bitte in der App freigeben" : "TAN eingeben"}</h2>
                {t.mine && c?.text && <p className="muted approval-text">{c.text}</p>}
                {t.mine && (c?.medium || c?.methodName) && <small className="faint">{[c.methodName, c.medium && `Gerät: ${c.medium}`].filter(Boolean).join(" · ")}</small>}
                {until && <span className="countdown">gültig bis {until} Uhr</span>}
                {t.mine && !decoupled && (
                    <form
                        className="approval-tan"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!tan.trim()) return;
                            void action.run(() => call(routes.transferTan, { params: { id: t.id }, body: { tan: tan.trim() } }), { topics: ["transfers"] }).then(() => setTan(""));
                        }}
                    >
                        <input className="inp" inputMode="numeric" autoComplete="one-time-code" aria-label="TAN" placeholder="TAN" value={tan} onChange={(e) => setTan(e.target.value)} autoFocus />
                        <Button className="btn-primary" type="submit" busy={action.pending} disabled={!tan.trim()}>
                            Freigeben
                        </Button>
                    </form>
                )}
                {t.mine && (
                    <Button className="btn-ghost" onClick={cancel} busy={action.pending}>
                        Abbrechen
                    </Button>
                )}
            </div>
        </>
    );
}

const OUTCOME_TITLE: Partial<Record<Transfer["status"], (t: Transfer) => string>> = {
    executed: executedTitle,
    rejected: () => "Von der Bank abgelehnt",
    failed: () => "Nicht gesendet",
    cancelled: () => "Abgebrochen",
    unknown: () => "Ausgang unbekannt",
};

function Outcome({ t, onNew, onEdit, onClose }: { t: Transfer; onNew: () => void; onEdit: (d: TransferDraft) => void; onClose: () => void }) {
    const ok = t.status === "executed";
    return (
        <div className="tan" role="status">
            {ok ? (
                <span className="okmark" aria-hidden="true">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                </span>
            ) : (
                <span className={`nomark ${t.status === "unknown" ? "warn" : t.status === "cancelled" ? "" : "bad"}`} aria-hidden="true">
                    <Ic icon={t.status === "unknown" ? AlertTriangle : X} size={36} />
                </span>
            )}
            <h2>{OUTCOME_TITLE[t.status]?.(t)}</h2>
            {t.bankMessage && <p className="muted">{t.bankMessage}</p>}
            {t.bankReference && (
                <small className="faint">
                    Referenz der Bank: <span className="mono">{t.bankReference}</span>
                </small>
            )}
            {ok && t.unconfirmed && <p className="muted small">Die Bank hat den Eingang beim Empfänger noch nicht bestätigt. Bitte beim nächsten Abruf in den Umsätzen prüfen.</p>}
            {ok && t.execution === "now" && !t.transactionId && <p className="muted small">Die Buchung erscheint beim nächsten Abruf.</p>}
            {t.execution !== "now" && (ok || t.status === "unknown" || t.status === "failed") && <OrderAfter t={t} onClose={onClose} />}
            <ModalFooter
                aside={
                    <>
                        {(t.status === "rejected" || t.status === "failed" || t.status === "cancelled") && t.action !== "delete" && (
                            <Button icon={Pencil} onClick={() => onEdit(draftOf(t))}>
                                Ändern und neu senden
                            </Button>
                        )}
                        {t.status === "unknown" && t.action !== "delete" && (
                            <Button
                                icon={Pencil}
                                onClick={() =>
                                    ui.confirm({
                                        title: "Neu erfassen?",
                                        text:
                                            t.execution === "now"
                                                ? "Ob die erste Überweisung ausgeführt wurde, ist unbekannt. Bitte erst nach dem nächsten Abruf in den Umsätzen prüfen, sonst überweist du womöglich doppelt."
                                                : "Ob der Auftrag bei der Bank angekommen ist, ist unbekannt. Bitte erst in den Aufträgen oder im Online-Banking nachsehen, sonst legst du ihn womöglich doppelt an.",
                                        confirm: "Trotzdem neu erfassen",
                                        onConfirm: () => onEdit(draftOf(t)),
                                    })
                                }
                            >
                                Neu erfassen …
                            </Button>
                        )}
                    </>
                }
            >
                <Button onClick={onClose}>Schließen</Button>
                {t.execution === "now" ? (
                    <Button className="btn-primary" icon={Send} onClick={onNew}>
                        Neue Überweisung
                    </Button>
                ) : (
                    <Button className="btn-primary" icon={Repeat} onClick={() => onEdit({ accountId: t.accountId, execution: t.execution })}>
                        Neuer Auftrag
                    </Button>
                )}
            </ModalFooter>
        </div>
    );
}

/**
 * After an order: the bank's list shows what happened. MBM fetches it on its own unless the bank
 * wants an approval for that; then a button does.
 */
function OrderAfter({ t, onClose }: { t: Transfer; onClose: () => void }) {
    const navigate = useNavigate();
    const account = useOrders("all").data?.accounts.find((a) => a.accountId === t.accountId);
    const open = t.status === "executed" && t.action !== "delete" && t.orderId !== null;
    return (
        <>
            {account?.needsApproval ? (
                <p className="muted small">Deine Bank verlangt für den Abruf der Aufträge eine Freigabe. Ruf sie ab, um den neuen Stand zu sehen.</p>
            ) : (
                <p className="muted small">MBM ruft die Aufträge des Kontos neu ab und zeigt dort den Stand der Bank.</p>
            )}
            {(account?.needsApproval || open) && (
                <div className="actions tan-actions">
                    {account?.needsApproval && (
                        <Button icon={RefreshCw} onClick={() => void startSync({ accountId: t.accountId }, undefined, true)}>
                            Aufträge abrufen
                        </Button>
                    )}
                    {open && (
                        <Button
                            icon={CalendarDays}
                            onClick={() => {
                                onClose();
                                void navigate({ to: "/orders" }).then(() => ui.openOrder(orderKey({ kind: orderKindOf(t), id: t.orderId! })));
                            }}
                        >
                            Zum Auftrag
                        </Button>
                    )}
                </div>
            )}
        </>
    );
}
