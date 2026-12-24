import { useState } from "react";
import { ChevronDown, ChevronRight, Copy } from "lucide-react";
import { copyText } from "../lib/clipboard";
import { useTxTechnical } from "../lib/queries";
import { AMOUNT_COLUMNS, rawView, storedValue, technicalJson } from "../lib/technical";
import { LoadFailed } from "../components/Loaded";
import { SkeletonRows } from "../components/Skeleton";
import { Ic } from "../components/icons";

type Row = Record<string, string | number | null>;

/** One stored row, column by column. */
function Columns({ row, createdByName }: { row: Row; createdByName?: string | null }) {
    return (
        <dl className="d-list">
            {Object.entries(row).map(([name, value]) => {
                const v = storedValue(value);
                return (
                    <div key={name}>
                        <dt className="mono">{name}</dt>
                        <dd>
                            <span className={`mono${v.empty ? " faint" : ""}${AMOUNT_COLUMNS.has(name) && !v.empty ? " amt" : ""}`}>{v.text}</span>
                            {name === "created_by" && createdByName && <span className="faint">{createdByName}</span>}
                        </dd>
                    </div>
                );
            })}
        </dl>
    );
}

/** The rows of a table that belong to the booking, as JSON. */
function Rows({ table, rows, amounts }: { table: string; rows: Row[]; amounts?: boolean }) {
    return (
        <>
            <span className="faint small mono">{table}</span>
            {rows.length ? <pre className={`tx-tech-pre${amounts ? " has-amt" : ""}`}>{JSON.stringify(rows, null, 2)}</pre> : <span className="faint small">keine Zeilen</span>}
        </>
    );
}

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
            {open && q.isError && !q.data && <LoadFailed what="Technische Werte" of={[q]} compact />}
            {open && t && (
                <>
                    <div className="tx-tech-head">
                        <span className="faint small mono">transactions</span>
                        <button type="button" className="link" onClick={() => copyText(technicalJson(t))}>
                            <Ic icon={Copy} size={13} />
                            Als JSON kopieren
                        </button>
                    </div>
                    <Columns row={t.booking} createdByName={t.createdByName} />
                    <span className="faint small mono">transaction_records</span>
                    <Columns row={t.record} />
                    <span className="faint small">
                        <span className="mono">raw</span>
                        {raw?.format && ` · geliefert als ${raw.format}`}
                    </span>
                    {/* What the bank or the file sent holds amounts too */}
                    {raw === null ? <span className="faint small mono">NULL</span> : <pre className="tx-tech-pre has-amt">{raw.text}</pre>}
                    <Rows table="transaction_links" rows={t.links} />
                    <Rows table="funding_decision_members" rows={t.fundingMembers} />
                    <Rows table="transaction_categories" rows={t.categories} amounts />
                    <Rows table="transaction_edits" rows={t.edits} />
                </>
            )}
        </section>
    );
}
