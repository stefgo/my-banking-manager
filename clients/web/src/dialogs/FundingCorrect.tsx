import { useState } from "react";
import { Check } from "lucide-react";
import { FUNDING_SOURCES, routes, type FundingSource, type Transaction } from "@mbm/shared";
import { call, errorText } from "../lib/api";
import { useAction, useFundingCandidates, useTxById } from "../lib/queries";
import { dateText, fmtSigned, plural, shownParty, shownPurpose } from "../lib/format";
import { SOURCE_NAME, SOURCE_TEXT } from "../lib/funding";
import { ui } from "../lib/ui";
import { Button, Hint, Modal } from "../components/common";
import { Ic } from "../components/icons";
import { SkeletonRows } from "../components/Skeleton";

const TOPICS = ["accounts", "transactions", "funding", "activity"] as const;
const nameOf = (t: Transaction): string => shownParty(t) || shownPurpose(t) || "Umsatz";

/**
 * "Herkunft ändern", "Herkunft festlegen": where the money of a payment came from, or of several
 * picked ones (`skipped`: picked bookings that cannot have one). MBM keeps it and learns from it.
 */
export function FundingSourceDialog({ txIds, skipped = 0 }: { txIds: number[]; skipped?: number }) {
    const tx = useTxById(txIds.length === 1 ? txIds[0]! : null);
    const action = useAction();
    const now = tx?.funding?.role === "payment" ? tx.funding.source : null;
    const [picked, setPicked] = useState<FundingSource | null>(null);
    const chosen = picked ?? now;
    if (txIds.length === 1 && !tx) return null;
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!chosen) return;
        const name = `Herkunft „${SOURCE_NAME[chosen]}“`;
        const ok = tx
            ? await action.succeeds(() => call(routes.setFundingSource, { params: { id: tx.id }, body: { source: chosen } }), { topics: [...TOPICS], ok: `${name} festgelegt` })
            : await action.succeeds(() => call(routes.setFundingSources, { body: { ids: txIds, source: chosen } }), {
                  topics: [...TOPICS],
                  ok: (r) => `${name} für ${plural(r.set, "Zahlung", "Zahlungen")} festgelegt${r.skipped.length ? `, ${r.skipped.length} übersprungen` : ""}`,
              });
        if (ok) ui.close();
    };
    return (
        <Modal title={now ? "Herkunft ändern" : "Herkunft festlegen"} onClose={() => ui.close()}>
            <form className="form-grid" style={{ maxWidth: "none", gap: 16 }} onSubmit={submit} noValidate>
                {tx ? (
                    <p className="muted">
                        {nameOf(tx)} · {dateText(tx.bookingDate)} · <b className="amt">{fmtSigned(tx.amount)}</b>. Woher kam das Geld? MBM bucht danach und lernt aus deiner Wahl.
                    </p>
                ) : (
                    <p className="muted">
                        {plural(txIds.length, "Zahlung", "Zahlungen")}: Woher kam das Geld? Die Wahl gilt für jede, MBM bucht danach und lernt daraus.
                        {skipped > 0 && <> {plural(skipped, "ausgewählter Umsatz wird", "ausgewählte Umsätze werden")} übersprungen: keine Zahlung, vorgemerkt, verknüpft oder in einem Konto ohne Zuordner.</>}
                    </p>
                )}
                <div className="kind-list" role="radiogroup" aria-label="Herkunft">
                    {FUNDING_SOURCES.map((s) => (
                        <button key={s} type="button" role="radio" aria-checked={s === chosen} className={`bank-item ${s === chosen ? "on" : ""}`} onClick={() => setPicked(s)}>
                            <span className="acc-ic">{s === chosen ? <Ic icon={Check} size={16} /> : null}</span>
                            <span>
                                <b>
                                    {SOURCE_NAME[s]}
                                    {s === now && <span className="pill">bisher</span>}
                                </b>
                                <small>{SOURCE_TEXT[s]}</small>
                            </span>
                            <span />
                        </button>
                    ))}
                </div>
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>
                        Abbrechen
                    </button>
                    <Button className="btn-primary" type="submit" busy={action.pending} disabled={!chosen}>
                        Festlegen
                    </Button>
                </div>
            </form>
        </Modal>
    );
}

/** What the booking is in the pick, and what is picked for it. */
type FundingPickAs = "refund" | "repayment" | "payment";

const PICK: Record<FundingPickAs, { title: string; what: string; none: string; noneText: string; empty: string }> = {
    refund: {
        title: "Zahlung zur Erstattung",
        what: "Zu welcher Zahlung gehört diese Erstattung?",
        none: "Keine",
        noneText: "Die Zahlung liegt vor den Daten in MBM oder lässt sich nicht zuordnen. MBM gleicht die Erstattung im Saldo aus.",
        empty: "Keine Zahlung in diesem Konto passt: Gesucht wird vor der Erstattung, über mindestens ihren Betrag, im Zeitraum aus den Einstellungen des Zuordners.",
    },
    repayment: {
        title: "Kauf zur Rückzahlung",
        what: "Welchen Kauf zahlt diese Rückzahlung zurück?",
        none: "Kein Kauf",
        noneText: "Der Kauf liegt vor den Daten in MBM, oder es ist eine Rate. MBM bucht dazu nichts.",
        empty: "Kein Kauf in diesem Konto passt: Gesucht wird vor der Rückzahlung, im Zeitraum aus den Einstellungen des Zuordners.",
    },
    payment: {
        title: "Rückzahlung zum Kauf",
        what: "Mit welcher Rückzahlung wurde dieser Kauf bezahlt?",
        none: "Keine",
        noneText: "Der Kauf lief nicht über „Später bezahlen“. Der Zuordner sucht seine Herkunft neu.",
        empty: "Keine Rückzahlung in diesem Konto passt: Gesucht wird nach dem Kauf, im Zeitraum aus den Einstellungen des Zuordners.",
    },
};

/** "Andere Zahlung …", "Anderer Kauf …", "Rückzahlung …": picks the other booking of a pairing, or none. */
export function FundingPickDialog({ txId, as }: { txId: number; as: FundingPickAs }) {
    const tx = useTxById(txId);
    const candidates = useFundingCandidates(txId);
    const action = useAction();
    const f = tx?.funding;
    // The pairing so far; undefined without a decision
    const now = !f ? undefined : as === "payment" ? f.repaymentId : f.paymentId;
    // undefined: nothing picked yet; null: none
    const [picked, setPicked] = useState<number | null | undefined>(undefined);
    const chosen = picked === undefined ? now : picked;
    if (!tx) return null;
    const t = PICK[as];
    const list = candidates.data ?? [];
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (chosen === undefined || picked === undefined) return;
        const ok =
            as === "refund"
                ? await action.succeeds(() => call(routes.setFundingRefund, { params: { id: tx.id }, body: { paymentId: chosen } }), { topics: [...TOPICS], ok: chosen === null ? "Erstattung ohne Zahlung" : "Erstattung zugeordnet" })
                : await action.succeeds(() => call(routes.setFundingRepayment, { params: { id: tx.id }, body: { otherId: chosen } }), { topics: [...TOPICS], ok: chosen === null ? "Ohne Zuordnung festgelegt" : "Rückzahlung zugeordnet" });
        if (ok) ui.close();
    };
    const item = (id: number | null, title: React.ReactNode, sub: string, amount?: number) => (
        <button key={id ?? "none"} type="button" role="radio" aria-checked={id === chosen} className={`bank-item ${id === chosen ? "on" : ""}`} onClick={() => setPicked(id)}>
            <span className="acc-ic">{id === chosen ? <Ic icon={Check} size={16} /> : null}</span>
            <span>
                <b>{title}</b>
                <small>{sub}</small>
            </span>
            {amount !== undefined ? <span className="amt">{fmtSigned(amount)}</span> : <span />}
        </button>
    );
    return (
        <Modal title={t.title} onClose={() => ui.close()}>
            <form className="form-grid" style={{ maxWidth: "none", gap: 16 }} onSubmit={submit} noValidate>
                <p className="muted">
                    {nameOf(tx)} · {dateText(tx.bookingDate)} · <b className="amt">{fmtSigned(tx.amount)}</b>. {t.what}
                </p>
                {candidates.isPending ? (
                    <SkeletonRows rows={3} />
                ) : candidates.isError ? (
                    <Hint tone="bad">{errorText(candidates.error)}</Hint>
                ) : (
                    <div className="kind-list bank-results" role="radiogroup" aria-label={t.title}>
                        {list.map((c) =>
                            item(
                                c.id,
                                <>
                                    {nameOf(c)}
                                    {c.id === now && <span className="pill">bisher</span>}
                                </>,
                                [dateText(c.bookingDate), shownParty(c) && shownPurpose(c)].filter(Boolean).join(" · "),
                                c.amount,
                            ),
                        )}
                        {list.length === 0 && <p className="muted small">{t.empty}</p>}
                        {item(null, t.none, t.noneText)}
                    </div>
                )}
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>
                        Abbrechen
                    </button>
                    <Button className="btn-primary" type="submit" busy={action.pending} disabled={picked === undefined || picked === now}>
                        Zuordnen
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
