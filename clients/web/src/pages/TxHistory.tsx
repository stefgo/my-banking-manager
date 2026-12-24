import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { activityLabel } from "@mbm/shared";
import { dateTime, plural } from "../lib/format";
import { useTxActivity } from "../lib/queries";
import { ActivityChanges } from "../components/Activity";
import { LoadFailed } from "../components/Loaded";
import { SkeletonRows } from "../components/Skeleton";
import { Ic } from "../components/icons";

/**
 * The entries of the activity log that name this booking, newest first, each with what it changed
 * here. Loaded once opened.
 */
export function TxHistory({ id }: { id: number }) {
    const [open, setOpen] = useState(false);
    const q = useTxActivity(id, open);
    const entries = q.data ?? [];
    return (
        <section className="tx-orig tx-history">
            <button type="button" className="tx-orig-head" aria-expanded={open} onClick={() => setOpen(!open)}>
                <Ic icon={open ? ChevronDown : ChevronRight} size={14} />
                Protokoll
            </button>
            {open && q.isPending && <SkeletonRows rows={3} plain />}
            {open && q.isError && !q.data && <LoadFailed what="Protokoll" of={[q]} compact />}
            {open && q.isSuccess && !entries.length && <p className="muted small">Keine Einträge im Protokoll. Abrufe und Importe stehen dort ohne einzelne Umsätze.</p>}
            {open &&
                entries.map((e) => {
                    // The server puts this booking first among the records of each entry
                    const own = e.refs[0]?.kind === "transaction" && e.refs[0].id === id ? e.refs[0] : undefined;
                    const others = e.refCount - (own ? 1 : 0);
                    return (
                        <div className="tx-history-entry" key={e.id}>
                            <b>{activityLabel(e.action)}</b>
                            <small className="muted">
                                {dateTime(e.createdAt)} · {e.userName ?? "System"}
                                {others > 0 ? ` · mit ${plural(others, "weiterem Datensatz", "weiteren Datensätzen")}` : ""}
                            </small>
                            {own && <ActivityChanges changes={own.changes} />}
                        </div>
                    );
                })}
        </section>
    );
}
