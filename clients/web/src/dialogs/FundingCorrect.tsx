import { useId, useState } from "react";
import { Check } from "lucide-react";
import { FUNDING_SOURCES, routes, type FundingSource, type Transaction } from "@mbm/shared";
import { call, errorText } from "../lib/api";
import { useAction, useFundingCandidates, useFundingDebits, useTxById } from "../lib/queries";
import { dateText, fmt, fmtSigned, plural, shownParty, shownPurpose } from "../lib/format";
import { MIXED_NAME, MIXED_SHORT, MIXED_TEXT, SOURCE_NAME, SOURCE_SHORT, SOURCE_TEXT } from "../lib/funding";
import { ui } from "../lib/ui";
import { Button, Hint, Modal } from "../components/common";
import { Ic } from "../components/icons";
import { SkeletonRows } from "../components/Skeleton";

const TOPICS = ["accounts", "transactions", "funding", "activity"] as const;
const nameOf = (t: Transaction): string => shownParty(t) || shownPurpose(t) || "Umsatz";

/** A choice of "Herkunft ändern": a source, or a debit for part of the payment with the rest from the balance. */
type SourceChoice = FundingSource | "mixed";
const CHOICES: SourceChoice[] = FUNDING_SOURCES.flatMap((s): SourceChoice[] => (s === "debit" ? [s, "mixed"] : [s]));
const choiceName = (c: SourceChoice): string => (c === "mixed" ? MIXED_NAME : SOURCE_NAME[c]);
/** One line in the list, the full text below it for the choice picked (plans/herkunft-dialog-kompakt.md). */
const choiceText = (c: SourceChoice, full: boolean): string => (c === "mixed" ? (full ? MIXED_TEXT : MIXED_SHORT) : full ? SOURCE_TEXT[c] : SOURCE_SHORT[c]);

/**
 * "Herkunft ändern", "Herkunft festlegen": where the money of a payment came from, or of several
 * picked ones (`skipped`: picked bookings that cannot have one). MBM keeps it and learns from it. For
 * one payment, a debit can name the counter booking that paid it, in part with "Abbuchung und
 * Guthaben" (plans/herkunft-guthaben-und-abbuchung.md): that is a proof, not a correction. Any other
 * choice lets the counter booking that paid it go, for good. A proposal of the matcher that is not
 * sure enough is "festlegen", unchanged its decision is "Bestätigen".
 */
export function FundingSourceDialog({ txIds, skipped = 0 }: { txIds: number[]; skipped?: number }) {
    const single = txIds.length === 1;
    const tx = useTxById(single ? txIds[0]! : null);
    const paidBy = useTxById(tx?.paidById ?? null);
    const debits = useFundingDebits(single ? txIds[0]! : null);
    const action = useAction();
    const uid = useId();
    const decision = tx?.funding?.role === "payment" ? tx.funding : null;
    const decided = decision?.source ?? null;
    // A counter booking that paid the payment says what it is now, unless the user decided otherwise
    const now: SourceChoice | null = tx && paidBy && (decided === null || decided === "debit") ? (paidBy.amount < -tx.amount ? "mixed" : "debit") : decided;
    // Not sure enough: what the matcher proposes, not yet an origin
    const proposal = !!decision?.open && !paidBy;
    const [picked, setPicked] = useState<SourceChoice | null>(null);
    // undefined: nothing picked yet; null: no counter booking
    const [counterPicked, setCounterPicked] = useState<number | null | undefined>(undefined);
    const chosen = picked ?? now;
    const choices = CHOICES.filter((c) => c !== "mixed" || single);
    if (single && !tx) return null;
    const withDebit = tx !== undefined && (chosen === "debit" || chosen === "mixed");
    const offered = withDebit ? (debits.data ?? []).filter((c) => (chosen === "mixed" ? c.amount < -tx.amount : c.amount === -tx.amount)) : [];
    const want = counterPicked === undefined ? (tx?.paidById ?? null) : counterPicked;
    const counter = offered.some((c) => c.id === want) ? want : null;
    const paidById = tx?.paidById ?? null;
    // Only the matcher's decision is worth confirming unchanged; the user's own and a proof are kept anyway
    const unchanged = single && chosen !== null && chosen === now && (!withDebit || counter === paidById);
    const confirm = unchanged && decision?.madeBy === "auto" && paidById === null;
    // The counter bookings are still loading: no choice of one yet, nothing to release by mistake
    const loading = withDebit && debits.isPending;
    // The counter booking that paid it so far does not any more, and the search never gives it back
    const releases = paidById !== null && counter === null && !loading;
    const blocked = !chosen || loading || (chosen === "mixed" && counter === null) || (unchanged && !confirm);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (blocked || !chosen) return;
        const source: FundingSource = chosen === "mixed" ? "debit" : chosen;
        const name = `Herkunft „${choiceName(chosen)}“`;
        const ok = tx
            ? await action.succeeds(() => call(routes.setFundingSource, { params: { id: tx.id }, body: { source, ...(withDebit && counter !== null ? { counterId: counter } : {}) } }), { topics: [...TOPICS], ok: `${name} ${confirm ? "bestätigt" : "festgelegt"}` })
            : await action.succeeds(() => call(routes.setFundingSources, { body: { ids: txIds, source } }), {
                  topics: [...TOPICS],
                  ok: (r) => `${name} für ${plural(r.set, "Zahlung", "Zahlungen")} festgelegt${r.skipped.length ? `, ${r.skipped.length} übersprungen` : ""}`,
              });
        if (ok) ui.close();
    };
    const counterItem = (id: number | null, title: React.ReactNode, sub: string, amount?: number) => (
        <button key={id ?? "none"} type="button" role="radio" aria-checked={id === counter} className={`bank-item ${id === counter ? "on" : ""}`} onClick={() => setCounterPicked(id)}>
            <span className="acc-ic">{id === counter ? <Ic icon={Check} size={14} /> : null}</span>
            <span>
                <b>{title}</b>
                <small>{sub}</small>
            </span>
            {amount !== undefined ? <span className="amt">{fmtSigned(amount)}</span> : <span />}
        </button>
    );
    const debitList = tx && withDebit && (
        <div className="fd-debits">
            <p className="muted small">{chosen === "mixed" ? "Welche Abbuchung? Der Rest kam aus dem Guthaben." : "Welche Abbuchung? Optional: Mit der Gegenbuchung ist die Herkunft belegt."}</p>
            {debits.isPending ? (
                <SkeletonRows rows={2} />
            ) : debits.isError ? (
                <Hint tone="bad">{errorText(debits.error)}</Hint>
            ) : (
                <div className="kind-list bank-results" role="radiogroup" aria-label="Abbuchung">
                    {offered.map((c) =>
                        counterItem(
                            c.id,
                            <>
                                {nameOf(c)}
                                {c.id === tx.paidById && <span className="pill">bisher</span>}
                            </>,
                            [dateText(c.valueDate ?? c.bookingDate), chosen === "mixed" ? `Guthaben ${fmt(-tx.amount - c.amount)}` : shownParty(c) && shownPurpose(c)].filter(Boolean).join(" · "),
                            c.amount,
                        ),
                    )}
                    {offered.length === 0 && (
                        <p className="muted small">
                            Keine Gegenbuchung passt: gesucht wird im Konto der Zahlung, {chosen === "mixed" ? "kleiner als die Zahlung" : "über genau ihren Betrag"}, noch keiner anderen Zahlung zugeordnet, von einem Tag vor der Zahlung bis zur Wartezeit auf eine Abbuchung danach. Gegenbuchungen legen die Regeln für Girokonto und Karte an; fehlt sie, ergänze die Regel.
                        </p>
                    )}
                    {chosen === "debit" && counterItem(null, "Keine bestimmte", paidById === null ? "Die Herkunft gilt ohne Beleg, wie bisher." : "Die Herkunft gilt ohne Beleg.")}
                </div>
            )}
        </div>
    );
    return (
        <Modal title={now && !proposal ? "Herkunft ändern" : "Herkunft festlegen"} onClose={() => ui.close()}>
            <form className="form-grid" style={{ maxWidth: "none", gap: 12 }} onSubmit={submit} noValidate>
                {tx ? (
                    <p className="muted">
                        {nameOf(tx)} · {dateText(tx.bookingDate)} · <b className="amt">{fmtSigned(tx.amount)}</b>
                    </p>
                ) : (
                    <p className="muted">
                        {plural(txIds.length, "Zahlung", "Zahlungen")}: Die Wahl gilt für jede.
                        {skipped > 0 && <> {plural(skipped, "ausgewählter Umsatz wird", "ausgewählte Umsätze werden")} übersprungen: keine Zahlung, vorgemerkt, verknüpft, mit einer Abbuchung belegt oder in einem Konto ohne Zuordner.</>}
                    </p>
                )}
                <div className="kind-list fd-choices" role="radiogroup" aria-label="Herkunft">
                    {choices.map((c) => (
                        <button key={c} type="button" role="radio" aria-checked={c === chosen} aria-label={choiceName(c)} aria-describedby={`${uid}-${c} ${uid}-${c}-full`} className={`bank-item ${c === chosen ? "on" : ""}`} onClick={() => setPicked(c)}>
                            <span className="acc-ic">{c === chosen ? <Ic icon={Check} size={14} /> : null}</span>
                            <span>
                                <b>
                                    {choiceName(c)}
                                    {c === now && <span className="pill">{proposal ? "Vorschlag" : "bisher"}</span>}
                                </b>
                                <small id={`${uid}-${c}`}>{choiceText(c, false)}</small>
                            </span>
                            <span />
                        </button>
                    ))}
                </div>
                <div className="fd-detail">
                    {/* Every full text in one cell, only the chosen one seen: the cell keeps the height of the longest, a change of choice moves nothing */}
                    <div className="fd-texts">
                        <p className={chosen === null ? "on" : ""}>Wähle, woher das Geld kam.</p>
                        {choices.map((c) => (
                            <p key={c} id={`${uid}-${c}-full`} className={c === chosen ? "on" : ""}>
                                {choiceText(c, true)}
                            </p>
                        ))}
                    </div>
                    {debitList}
                </div>
                {releases && chosen && (
                    <Hint>
                        Die Abbuchung{paidBy && <> vom {dateText(paidBy.valueDate ?? paidBy.bookingDate)}</>} bezahlt diese Zahlung bisher. Mit dieser Wahl löst MBM die Zuordnung, für immer: Die Suche der Regel ordnet die beiden nicht wieder zu.
                    </Hint>
                )}
                <div className="actions">
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>
                        Abbrechen
                    </button>
                    <Button className="btn-primary" type="submit" busy={action.pending} disabled={blocked}>
                        {confirm ? "Bestätigen" : "Festlegen"}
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
