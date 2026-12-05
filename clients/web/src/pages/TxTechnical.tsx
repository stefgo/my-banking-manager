import { useState } from "react";
import { ChevronDown, ChevronRight, Copy } from "lucide-react";
import { copyText } from "../lib/clipboard";
import { useTxTechnical } from "../lib/queries";
import { AMOUNT_COLUMNS, rawView, storedValue, technicalJson } from "../lib/technical";
import { SkeletonRows } from "../components/Skeleton";
import { Ic } from "../components/icons";

/** Everything stored about a booking, as it is; offered when the profile asks for it. */
export function TxTechnical({ id }: { id: number }) {
    const [open, setOpen] = useState(false);
    const q = useTxTechnical(id, open);
    const t = q.data;
    const raw = t ? rawView(t.raw) : null;
    return (
        <section className="tx-orig tx-tech">
            <button type="button" className="tx-orig-head" aria-expanded={open} onClick={() => setOpen(!open)}>
                <Ic icon={open ? ChevronDown : ChevronRight} size={14} />
                Technische Werte
            </button>
            {open && q.isPending && <SkeletonRows rows={4} plain />}
            {open && q.isError && <p className="muted small">Die technischen Werte ließen sich nicht laden.</p>}
            {open && t && (
                <>
                    <div className="tx-tech-head">
                        <span className="faint small mono">transactions</span>
                        <button type="button" className="link" onClick={() => copyText(technicalJson(t))}>
                            <Ic icon={Copy} size={13} />
                            Als JSON kopieren
                        </button>
                    </div>
                    <dl className="d-list">
                        {Object.entries(t.columns).map(([name, value]) => {
                            const v = storedValue(value);
                            return (
                                <div key={name}>
                                    <dt className="mono">{name}</dt>
                                    <dd>
                                        <span className={`mono${v.empty ? " faint" : ""}${AMOUNT_COLUMNS.has(name) && !v.empty ? " amt" : ""}`}>{v.text}</span>
                                        {name === "created_by" && t.createdByName && <span className="faint">{t.createdByName}</span>}
                                    </dd>
                                </div>
                            );
                        })}
                    </dl>
                    <span className="faint small">
                        <span className="mono">raw</span>
                        {raw?.format && ` · geliefert als ${raw.format}`}
                    </span>
                    {/* What the bank or the file sent holds amounts too */}
                    {raw === null ? <span className="faint small mono">NULL</span> : <pre className="tx-tech-pre has-amt">{raw.text}</pre>}
                    <span className="faint small mono">transaction_categories</span>
                    {t.categories.length ? <pre className="tx-tech-pre has-amt">{JSON.stringify(t.categories, null, 2)}</pre> : <span className="faint small">keine Zeilen</span>}
                    <span className="faint small mono">transaction_edits</span>
                    {t.edits.length ? <pre className="tx-tech-pre">{JSON.stringify(t.edits, null, 2)}</pre> : <span className="faint small">keine Zeilen</span>}
                </>
            )}
        </section>
    );
}
