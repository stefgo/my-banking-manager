import { useState } from "react";
import { List, Route } from "lucide-react";
import type { ReconcileSectionView } from "@mbm/shared";
import { errorText } from "../lib/api";
import { useAccounts, useFundingSummary, useReconciliation } from "../lib/queries";
import { dateText, fmt, fmtSigned, plural } from "../lib/format";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { staleBalance, staleBalanceText } from "../lib/staleBalance";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { Hint, Modal, ModalFooter, Switch } from "../components/common";
import { Ic } from "../components/icons";
import { SkeletonRows } from "../components/Skeleton";

const STATUS_NAME: Record<ReconcileSectionView["status"], string> = {
    pending: "vorläufig",
    proven: "belegt",
    unproven: "nicht belegt",
    overproven: "überbelegt",
};

/**
 * "Abgleich mit dem Saldo der Bank" (plans/herkunft-schritt-4b-5-6.md, C1): for every two days with
 * a balance, whether the bookings in between explain its change, and what is left over once
 * differences a few days apart cancelled out.
 */
export function BankBalanceDialog({ accountId }: { accountId: number }) {
    const accounts = useAccounts();
    const account = (accounts.data ?? []).find((a) => a.id === accountId);
    useCloseDialogWhenGone(accounts.isSuccess && !account, GONE.account);
    const { data, isPending, isError, error } = useReconciliation(accountId);
    const funding = (useFundingSummary().data ?? []).some((s) => s.accountId === accountId);
    const openTransactions = useOpenTransactions();
    const [onlyOpen, setOnlyOpen] = useState(true);
    if (!account) return null;
    const stale = staleBalance(account);
    const open = (s: ReconcileSectionView) => s.status === "unproven" || s.status === "overproven";
    const shown = (data?.sections ?? []).filter((s) => !onlyOpen || open(s));
    const showBookings = (s: ReconcileSectionView) => {
        ui.close();
        void openTransactions({ kind: "query", q: `datum>${s.from} datum<=${s.to}`, scope: `account:${accountId}` });
    };

    return (
        <Modal title={`Abgleich mit dem Saldo der Bank · ${account.name}`} onClose={() => ui.close()} wide>
            <div className="form-grid wide roomy">
                <p className="muted">
                    Zwischen zwei Tagen mit einem Saldo der Bank sollten die Umsätze erklären, wie sich der Saldo geändert hat. Was übrig bleibt, ist eine Differenz. Differenzen mit
                    entgegengesetztem Vorzeichen, höchstens 13 Tage auseinander, heben sich auf: Das ist nur ein anderer Tag bei der Bank. Abschnitte der letzten 13 Tage sind vorläufig.
                </p>
                {stale && <Hint>{staleBalanceText(account, stale)}</Hint>}
                {isPending ? (
                    <SkeletonRows rows={4} />
                ) : isError ? (
                    <Hint tone="bad">{errorText(error)}</Hint>
                ) : data.sections.length === 0 ? (
                    <Hint>Es gibt noch keine zwei Tage mit einem Saldo der Bank. Jeder Abruf mit Saldo merkt sich den Saldo des Tages.</Hint>
                ) : (
                    <>
                        <div className="bb-sum">
                            <span>
                                <b>{data.unproven ? `${fmt(data.unproven)} nicht belegt` : "Alles belegt"}</b>
                                {data.overproven > 0 && <> · {fmt(data.overproven)} überbelegt</>}
                                {data.pending > 0 && <> · {plural(data.pending, "Abschnitt", "Abschnitte")} vorläufig</>}
                            </span>
                            <span className="bb-toggle">
                                Nur offene
                                <Switch checked={onlyOpen} onChange={setOnlyOpen} label="Nur offene" />
                            </span>
                        </div>
                        {data.unproven > 0 && (
                            <p className="muted small">
                                Nicht belegt: Es kam mehr Geld, als die Umsätze erklären, etwa ein Kauf, zu dem keine Regel eine Abbuchung gegenbucht und für den MBM keinen Kredit
                                gebucht hat. Prüfe die Umsätze des Abschnitts; einzelne Zahlungen gleichst du in den Details aus.
                            </p>
                        )}
                        {shown.length === 0 ? (
                            <p className="muted small">Kein offener Abschnitt.</p>
                        ) : (
                            <div className="fd-list">
                                {shown.map((s) => (
                                    <div key={s.to} className="fd-row">
                                        <div className="fd-head">
                                            <span className="fd-main">
                                                <b>
                                                    {dateText(s.from)} – {dateText(s.to)}
                                                </b>
                                                <small>
                                                    Saldo <span className="amt">{fmt(s.startBalance)}</span> → <span className="amt">{fmt(s.endBalance)}</span> · {plural(s.count, "Umsatz", "Umsätze")}{" "}
                                                    <span className="amt">{fmtSigned(s.booked)}</span>
                                                    {s.diff !== 0 && (
                                                        <>
                                                            {" "}
                                                            · Differenz <span className="amt">{fmtSigned(s.diff)}</span>
                                                            {s.rest !== s.diff && (
                                                                <>
                                                                    , verrechnet bis auf <span className="amt">{fmtSigned(s.rest)}</span>
                                                                </>
                                                            )}
                                                        </>
                                                    )}
                                                </small>
                                            </span>
                                            <span className="fd-source">
                                                <b className={`bb-${s.status}`}>{STATUS_NAME[s.status]}</b>
                                                {open(s) && (
                                                    <small>
                                                        <span className="amt">{fmt(Math.abs(s.rest))}</span>
                                                    </small>
                                                )}
                                            </span>
                                        </div>
                                        <div className="fd-tools">
                                            <button type="button" className="link" onClick={() => showBookings(s)}>
                                                <Ic icon={List} size={13} /> Umsätze
                                            </button>
                                            {s.gap && funding && (
                                                <button type="button" className="link" onClick={() => ui.open({ kind: "funding", accountId })}>
                                                    <Ic icon={Route} size={13} /> Herkunft von Zahlungen …
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
                <ModalFooter>
                    <button type="button" className="btn btn-primary" onClick={() => ui.close()}>
                        Schließen
                    </button>
                </ModalFooter>
            </div>
        </Modal>
    );
}
