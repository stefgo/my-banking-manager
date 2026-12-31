import { quoteTxQueryValue, TXQUERY_MAX_LENGTH } from "@mbm/shared";
import { Link2 } from "lucide-react";
import { useCounterLinkSummary } from "../../lib/queries";
import { useOpenTransactions } from "../../lib/useOpenTransactions";
import { Loaded } from "../../components/Loaded";
import { Ic } from "../../components/icons";

/** The search for the pairs of a rule; a rule without a name goes by its search, which may be too long as a whole. */
function ruleSearch(name: string): string {
    const whole = `regel=${quoteTxQueryValue(name)}`;
    return whole.length <= TXQUERY_MAX_LENGTH ? whole : `regel:${quoteTxQueryValue(name.slice(0, 90))}`;
}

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
    const rows: { key?: string; label: string; text: string; n: number; q: string }[] = [
        { label: "Per Regel oder Suche verknüpft", text: "Beim Abruf oder über „Umsätze verknüpfen“, insgesamt", n: summary.auto, q: "ist:autoverknüpft" },
        ...summary.rules.map((r) => ({ key: `rule-${r.id}`, label: `Regel „${r.name}“`, text: "Davon durch diese Regel", n: r.pairs, q: ruleSearch(r.name) })),
        { label: "Von Hand verknüpft", text: "In den Details oder über die Auswahlleiste", n: summary.manual, q: "ist:handverknüpft" },
        { label: "Angelegte Gegenbuchungen", text: "Von Hand oder per Regel in einem anderen Konto angelegt", n: summary.created, q: "ist:gegenbuchung" },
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
                Verknüpfte Umsätze sind die zwei Seiten einer Umbuchung zwischen deinen Konten. Welche zusammengehören, legen deine Regeln fest: Der Abruf wendet sie auf neue Umsätze an,
                „Umsätze verknüpfen“ auf schon vorhandene. Kategorien ändert das nicht.
            </p>
            <div className="row-list">
                {rows.map((r) => (
                    <div className="row-item" key={r.key ?? r.label}>
                        <span className="links-main">
                            <b>{r.label}</b>
                            <small>{r.text}</small>
                        </span>
                        <span className="row-actions">
                            {r.n > 0 && (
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
