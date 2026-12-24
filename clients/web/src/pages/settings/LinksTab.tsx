import { Link2 } from "lucide-react";
import { useCounterLinkSummary } from "../../lib/queries";
import { useOpenTransactions } from "../../lib/useOpenTransactions";
import { Loaded } from "../../components/Loaded";
import { Ic } from "../../components/icons";

/** How many pairs of bookings are linked, and the way to them. */
export function LinksTab() {
    const query = useCounterLinkSummary();
    const summary = query.data;
    const open = useOpenTransactions();
    if (!summary) {
        return (
            <section className="panel">
                <Loaded of={[query]} what="Verknüpfungen" rows={4} plain />
            </section>
        );
    }
    const rows = [
        { label: "Automatisch verknüpft", text: "Beim Abruf oder hier erkannt und verknüpft", n: summary.auto, q: "ist:autoverknüpft" },
        { label: "Von Hand verknüpft", text: "In den Details oder über die Auswahlleiste", n: summary.manual },
        { label: "Angelegte Gegenbuchungen", text: "Von Hand oder per Regel in einem anderen Konto angelegt", n: summary.created },
        { label: "Ausgeglichen", text: "Im Saldo ausgeglichen, im selben Konto", n: summary.settled, q: "ist:ausgeglichen" },
        { label: "Alle", text: "Alle Umsätze mit Gegenbuchung", n: summary.auto + summary.manual + summary.created + summary.settled, q: "ist:verknüpft" },
    ];
    return (
        <section className="panel" aria-label="Verknüpfte Umsätze">
            <div className="panel-head">
                <h3>Verknüpfte Umsätze</h3>
                <span className="muted small">Anzahl der Paare</span>
            </div>
            <p className="muted small links-text">
                Verknüpfte Umsätze sind die zwei Seiten einer Umbuchung zwischen deinen Konten. Der Abruf verknüpft neue Umsätze selbst, wenn die Zuordnung sicher ist. Für schon
                vorhandene schlägt „Umsätze verknüpfen“ Paare vor. Kategorien ändert das nicht.
            </p>
            <div className="row-list">
                {rows.map((r) => (
                    <div className="row-item" key={r.label}>
                        <span className="links-main">
                            <b>{r.label}</b>
                            <small>{r.text}</small>
                        </span>
                        <span className="row-actions">
                            {r.q && r.n > 0 && (
                                <button className="btn btn-sm btn-ghost" onClick={() => void open({ kind: "query", q: r.q })}>
                                    <Ic icon={Link2} size={14} />
                                    Umsätze
                                </button>
                            )}
                            <b className="links-n">{r.n.toLocaleString("de-DE")}</b>
                        </span>
                    </div>
                ))}
            </div>
        </section>
    );
}
