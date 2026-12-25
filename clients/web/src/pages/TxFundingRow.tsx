import { routes, type Transaction, type TxFunding } from "@mbm/shared";
import { call } from "../lib/api";
import { useAction, useTxById } from "../lib/queries";
import { dateText } from "../lib/format";
import { decidedText, mixedText, SOURCE_NAME, STALE_TEXT } from "../lib/funding";
import { useShowTx } from "../lib/useShowTx";
import { ui } from "../lib/ui";

const TOPICS = ["accounts", "transactions", "funding", "activity"] as const;

/**
 * The row "Herkunft" in the details of a booking the matcher decided about: where the money came
 * from, the bookings that belong to it, who decided how sure, and the corrections.
 */
export function TxFundingRow({ tx, f, canEdit }: { tx: Transaction; f: TxFunding; canEdit: boolean }) {
    const payment = useTxById(f.role !== "payment" ? f.paymentId : null);
    const repayment = useTxById(f.role === "payment" ? f.repaymentId : null);
    // Proven by a counter booking (found by the search of a rule or picked by the user), whole or in part
    const paidBy = useTxById(f.role === "payment" ? tx.paidById : null);
    const action = useAction();
    const showTx = useShowTx();
    const source = SOURCE_NAME[f.source ?? "settled"];
    const link = (t: Transaction | undefined, id: number | null) =>
        id === null ? null : (
            <button className="link" onClick={() => showTx({ id, accountId: t?.accountId ?? tx.accountId })}>
                {t ? dateText(t.bookingDate) : "Umsatz"}
            </button>
        );

    const retry = () =>
        ui.confirm({
            title: "Falsch zugeordnet?",
            text: "Der Zuordner sucht Herkunft und Rückzahlung dieser Zahlung neu, ohne diese Zuordnung zu wählen, und lernt daraus. Was er dann nicht sicher genug weiß, bleibt offen.",
            confirm: "Neu zuordnen",
            onConfirm: () => action.succeeds(() => call(routes.retryFunding, { params: { id: f.decisionId } }), { topics: [...TOPICS], ok: "Neu zugeordnet" }),
        });
    const noRefundPayment = () => void action.run(() => call(routes.setFundingRefund, { params: { id: tx.id }, body: { paymentId: null } }), { topics: [...TOPICS], ok: "Erstattung ohne Zahlung" });
    const noPurchase = () => void action.run(() => call(routes.setFundingRepayment, { params: { id: tx.id }, body: { otherId: null } }), { topics: [...TOPICS], ok: "Als Rückzahlung ohne Kauf festgelegt" });

    let what: React.ReactNode;
    let tools: React.ReactNode = null;
    switch (f.role) {
        case "payment":
            if (tx.paidById !== null) {
                what = (
                    <>
                        {paidBy && paidBy.amount < -tx.amount ? mixedText(tx.amount, paidBy.amount) : source}, belegt durch die Abbuchung vom{" "}
                        <button className="link" onClick={() => showTx({ id: tx.paidById!, accountId: tx.accountId })}>
                            {paidBy ? dateText(paidBy.valueDate ?? paidBy.bookingDate) : "Umsatz"}
                        </button>
                    </>
                );
                tools = (
                    <button className="link" onClick={() => ui.open({ kind: "fundingSource", txIds: [tx.id] })}>
                        Herkunft ändern …
                    </button>
                );
                break;
            }
            what = (
                <>
                    {source}
                    {f.source === "credit" &&
                        (f.repaymentId !== null ? (
                            <>, Rückzahlung am {link(repayment, f.repaymentId)}</>
                        ) : f.overdueDays !== null ? (
                            `, Rückzahlung steht aus, seit ${f.overdueDays} Tagen. Fehlt ein Beleg?`
                        ) : (
                            ", Rückzahlung steht aus"
                        ))}
                </>
            );
            tools = (
                <>
                    <button className="link" onClick={() => ui.open({ kind: "fundingSource", txIds: [tx.id] })}>
                        {f.open ? "Herkunft festlegen …" : "Herkunft ändern …"}
                    </button>
                    {f.source === "credit" && (
                        <button className="link" onClick={() => ui.open({ kind: "fundingPick", txId: tx.id, as: "payment" })}>
                            Rückzahlung …
                        </button>
                    )}
                    {f.madeBy === "auto" && (
                        <button className="link" disabled={action.pending} onClick={retry}>
                            Falsch zugeordnet
                        </button>
                    )}
                </>
            );
            break;
        case "refund":
            what = f.paymentId !== null ? <>{source}, zur Zahlung vom {link(payment, f.paymentId)}</> : "Erstattung ohne Zahlung, im Saldo ausgeglichen";
            tools = (
                <>
                    <button className="link" onClick={() => ui.open({ kind: "fundingPick", txId: tx.id, as: "refund" })}>
                        Andere Zahlung …
                    </button>
                    {f.paymentId !== null && (
                        <button className="link" disabled={action.pending} onClick={noRefundPayment}>
                            Keine
                        </button>
                    )}
                </>
            );
            break;
        case "repayment":
            what = f.paymentId !== null ? <>Später bezahlen, für den Kauf vom {link(payment, f.paymentId)}</> : "Rückzahlung ohne Kauf";
            tools = (
                <>
                    <button className="link" onClick={() => ui.open({ kind: "fundingPick", txId: tx.id, as: "repayment" })}>
                        Anderer Kauf …
                    </button>
                    {f.paymentId !== null && (
                        <button className="link" disabled={action.pending} onClick={noPurchase}>
                            Kein Kauf
                        </button>
                    )}
                </>
            );
            break;
        case "entry":
            what = f.paymentId !== null ? <>{source}, angelegt vom Zuordner zur Zahlung vom {link(payment, f.paymentId)}</> : <>{source}, angelegt vom Zuordner</>;
            break;
    }

    return (
        <div>
            <dt>Herkunft</dt>
            <dd>
                <span>{what}</span>
                <span className="muted small fd-line">
                    {decidedText(f)}
                    {f.stale && ` · ${STALE_TEXT}`}
                </span>
                <span className="fd-links">
                    {canEdit && tools}
                    <button className="link" onClick={() => ui.open({ kind: "funding", accountId: tx.accountId })}>
                        Alle Fälle
                    </button>
                </span>
            </dd>
        </div>
    );
}
