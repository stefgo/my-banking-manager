import { useState } from "react";
import { Dialog as RDialog } from "radix-ui";
import { Copy, List, Send, Trash2, X } from "lucide-react";
import { groupIban, routes } from "@mbm/shared";
import { can } from "../lib/rights";
import { call } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { dateText, dateTime, fmt } from "../lib/format";
import { INSPECTOR_QUERY, useMedia } from "../lib/media";
import { useAccounts, useAction, useTransfers } from "../lib/queries";
import { executionText, isRunning, kindLabel, rhythmText, STATUS_LABEL, useStartTransfer, VOP_VIEW } from "../lib/transfer";
import { keepOpenForMessages, getUi, ui, useUi } from "../lib/ui";
import { GONE, useCloseWhenGone } from "../lib/useCloseWhenGone";
import { useShowTx } from "../lib/useShowTx";
import { BigAmount, Button } from "../components/common";
import { Ic } from "../components/icons";
import { Tip } from "../components/Tip";
import { Status } from "../components/Status";
import { localDate, statusToneOf } from "../lib/transferForm";

/** Details of a transfer of the history: a panel beside the list on wide screens, else an overlay. */
export function TransferDrawer() {
    const id = useUi((s) => s.drawerTransfer);
    const panel = useMedia(INSPECTOR_QUERY);
    if (id === null) return null;
    return <Drawer key={panel ? "panel" : id} id={id} panel={panel} />;
}

function Drawer({ id, panel }: { id: number; panel: boolean }) {
    const history = useTransfers().data;
    const t = (history ?? []).find((x) => x.id === id);
    // The history loads in pages, so a transfer missing from it may only be older: gone for sure is
    // one that was shown and then left the list
    const [seenId, setSeenId] = useState<number | null>(null);
    if (t && seenId !== id) setSeenId(id);
    const accounts = useAccounts().data ?? [];
    const start = useStartTransfer();
    const showTx = useShowTx();
    const action = useAction();
    const close = () => ui.openTransfer(null);
    useCloseWhenGone(!!history && seenId === id && !t, GONE.transfer, () => getUi().drawerTransfer === id, close);
    if (!t) return null;
    const remove = () =>
        ui.confirm({
            title: "Eintrag löschen?",
            text: `Der Eintrag verschwindet nur aus dem Verlauf in MBM, bei der Bank ändert sich nichts.${t.status === "unknown" ? " Ob die Bank den Auftrag ausgeführt hat, ist ungeklärt." : ""}`,
            confirm: "Löschen",
            danger: true,
            onConfirm: async () => {
                const ok = await action.succeeds(() => call(routes.deleteTransfer, { params: { id: t.id } }), { topics: ["transfers"], ok: "Eintrag gelöscht" });
                if (ok) close();
                return ok;
            },
        });
    const account = accounts.find((a) => a.id === t.accountId);
    const vop = t.vop ? VOP_VIEW[t.vop.result] : null;
    const row = (k: string, v: React.ReactNode) => (
        <div>
            <dt>{k}</dt>
            <dd>{v}</dd>
        </div>
    );

    return (
        <RDialog.Root open modal={!panel} onOpenChange={(o) => !o && close()}>
            <RDialog.Portal>
                {!panel && <RDialog.Overlay className="scrim" />}
                <RDialog.Content
                    className={`drawer details ${panel ? "panel" : ""}`}
                    aria-describedby={undefined}
                    onOpenAutoFocus={panel ? (e) => e.preventDefault() : undefined}
                    onInteractOutside={panel ? (e) => e.preventDefault() : keepOpenForMessages}
                >
                    <div className="d-card">
                        <div className="d-top">
                            <span className="label">{kindLabel(t)}</span>
                            <RDialog.Close className="icon-btn" aria-label="Schließen">
                                <Ic icon={X} />
                            </RDialog.Close>
                        </div>
                        <div className="d-hero">
                            <div className="d-head">
                                <div>
                                    <RDialog.Title asChild>
                                        <h2>{t.payeeName}</h2>
                                    </RDialog.Title>
                                    <small>{[dateText(localDate(t.createdAt)), account?.name].filter(Boolean).join(" · ")}</small>
                                </div>
                            </div>
                            <BigAmount cents={-t.amount} className={`d-amount ${t.action === "delete" ? "faint" : ""}`} />
                            <Status tone={statusToneOf(t)}>{STATUS_LABEL[t.status]}</Status>
                        </div>
                        <dl className="d-list">
                            {t.remittance && row("Verwendungszweck", t.remittance)}
                            {row("Von Konto", account?.name ?? "")}
                            {row(
                                "IBAN",
                                <>
                                    <span className="mono iban">{groupIban(t.payeeIban)}</span>
                                    <Tip label="Kopieren">
                                        <button className="copy" aria-label="IBAN kopieren" onClick={() => copyText(t.payeeIban)}>
                                            <Ic icon={Copy} size={14} />
                                        </button>
                                    </Tip>
                                </>,
                            )}
                            {t.payeeBic && row("BIC", <span className="mono">{t.payeeBic}</span>)}
                            {t.execution !== "now" && row("Ausführung", executionText(t))}
                            {t.action === "change" && t.previous && t.previous.amount !== t.amount && row("Betrag vorher", fmt(-t.previous.amount))}
                            {t.action === "change" && t.previous?.recurrence && t.recurrence && rhythmText(t.previous.recurrence) !== rhythmText(t.recurrence) && row("Turnus vorher", rhythmText(t.previous.recurrence))}
                            {t.action === "change" && t.previous?.executionDate && t.previous.executionDate !== t.executionDate && row("Ausführung vorher", executionText({ ...t, executionDate: t.previous.executionDate }))}
                            {row("Empfängerprüfung", vop ? `${vop.title}${t.vop?.payeeName ? ` (Bank kennt „${t.vop.payeeName}“)` : ""}` : "keine")}
                            {row("Gestartet", `${dateTime(t.createdAt)} von ${t.createdByName}`)}
                            {t.finishedAt && row("Abgeschlossen", dateTime(t.finishedAt))}
                            {t.execution !== "standing" && t.action === "create" && row("Buchung", t.transactionId ? "angekommen" : t.status === "executed" || t.status === "unknown" ? "noch nicht abgerufen" : "keine")}
                        </dl>
                        <section className="d-quiet" aria-labelledby="transfer-bank">
                            <h3 id="transfer-bank">Angaben der Bank</h3>
                            <dl className="d-list">
                                {t.bankMessage && row("Meldung", t.bankMessage)}
                                {t.bankReference && row("Referenz", <span className="mono">{t.bankReference}</span>)}
                                {t.bankOrderId && row("Auftragsnummer", <span className="mono">{t.bankOrderId}</span>)}
                                {row("End-to-End-ID", <span className="mono">{t.endToEndId}</span>)}
                            </dl>
                        </section>
                        <div className="d-actions">
                            {t.action !== "delete" && can(account, "edit") && (
                                <Button
                                    icon={Send}
                                    onClick={() => start({ accountId: t.accountId, payeeName: t.payeeName, payeeIban: t.payeeIban, payeeBic: t.payeeBic, amount: t.amount, remittance: t.remittance, instant: t.instant })}
                                >
                                    Erneut überweisen
                                </Button>
                            )}
                            {t.transactionId && (
                                <Button
                                    icon={List}
                                    onClick={() => {
                                        close();
                                        showTx({ id: t.transactionId, accountId: t.accountId });
                                    }}
                                >
                                    Buchung zeigen
                                </Button>
                            )}
                            {!isRunning(t.status) && can(account, "edit") && (
                                <Button className="btn-danger" icon={Trash2} onClick={remove}>
                                    Aus Verlauf löschen
                                </Button>
                            )}
                        </div>
                    </div>
                </RDialog.Content>
            </RDialog.Portal>
        </RDialog.Root>
    );
}
