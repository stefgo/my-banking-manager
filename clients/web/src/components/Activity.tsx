import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, FileUp, ReceiptText } from "lucide-react";
import type { ActivityChange, ActivityEntry, ActivityRef } from "@mbm/shared";
import { accountText, changeLine, isCreation, type Shown } from "../lib/activity";
import { dateText, plural } from "../lib/format";
import { useActivityRefs } from "../lib/queries";
import { ui } from "../lib/ui";
import { useShowTx } from "../lib/useShowTx";
import { Amt } from "./common";
import { Ic } from "./icons";
import { Loaded } from "./Loaded";

function Value({ v }: { v: Shown }) {
    if ("cents" in v) return <Amt cents={v.cents} signed />;
    if ("none" in v) return <span className="faint">–</span>;
    return <span>{v.text}</span>;
}

/** The fields an entry changed at one record, before → after; of a new booking only its values. */
export function ActivityChanges({ changes }: { changes: ActivityChange[] }) {
    if (!changes.length) return null;
    const created = isCreation(changes);
    return (
        <dl className="act-changes">
            {changes.map((c) => {
                const line = changeLine(c);
                return (
                    <div key={c.field}>
                        <dt>{line.label}</dt>
                        <dd>
                            {"statement" in line ? (
                                line.statement
                            ) : created ? (
                                <Value v={line.after} />
                            ) : (
                                <>
                                    <span className="act-before"><Value v={line.before} /></span>
                                    <span className="faint" aria-label="wird zu">→</span>
                                    <Value v={line.after} />
                                </>
                            )}
                        </dd>
                    </div>
                );
            })}
        </dl>
    );
}

/** A record of an entry as it was then; a link to it while it is there. */
export function ActivityRefItem({ r, showChanges = true }: { r: ActivityRef; showChanges?: boolean }) {
    const showTx = useShowTx();
    const navigate = useNavigate();
    const s = r.snapshot;
    const account = s.account && accountText(s.account);
    const label =
        r.kind === "transaction" ? (
            <>
                {[account, s.bookingDate ? dateText(s.bookingDate) : null].filter(Boolean).join(" · ")}
                {s.amount !== undefined && <> · <Amt cents={s.amount} signed /></>}
                {s.counterparty ? ` · ${s.counterparty}` : ""}
            </>
        ) : (
            <>{[s.name, account].filter(Boolean).join(" · ")}</>
        );
    const open = () => {
        if (r.kind === "import") void navigate({ to: "/settings", search: { tab: "imports" } });
        // A deleted booking is not in the list: its details open where the user is
        else if (r.state === "deleted") ui.openTx(r.id);
        else showTx({ id: r.id, accountId: r.accountId ?? undefined });
    };
    const icon = r.kind === "import" ? FileUp : ReceiptText;
    return (
        <div className="act-ref">
            {r.state === "gone" ? (
                <span className="act-ref-head muted">
                    <Ic icon={icon} size={13} />
                    <span>{label}</span>
                    <span className="pill">{r.kind === "import" ? "entfernt" : "endgültig gelöscht"}</span>
                </span>
            ) : (
                <button type="button" className="act-ref-head cc-link" onClick={open} title={r.kind === "import" ? "In den Importen zeigen" : "Umsatz zeigen"}>
                    <Ic icon={icon} size={13} />
                    <b>{label}</b>
                    {r.state === "deleted" && <span className="pill">gelöscht</span>}
                </button>
            )}
            {showChanges && <ActivityChanges changes={r.changes} />}
        </div>
    );
}

/** The records of an entry: the first ones it brings along, all of them on request. */
export function ActivityRefs({ entry }: { entry: ActivityEntry }) {
    const [all, setAll] = useState(false);
    const more = entry.refCount > entry.refs.length;
    const q = useActivityRefs(entry.id, all && more);
    if (!entry.refCount) return null;
    const refs = all && q.data ? q.data : entry.refs;
    return (
        <div className="act-refs">
            {refs.map((r) => (
                <ActivityRefItem key={`${r.kind}:${r.id}`} r={r} />
            ))}
            {all && more && <Loaded of={[q]} what="Datensätze" rows={3} plain compact />}
            {more && (
                <button type="button" className="tx-orig-head" aria-expanded={all} onClick={() => setAll(!all)}>
                    <Ic icon={all ? ChevronDown : ChevronRight} size={14} />
                    {all ? "Weniger zeigen" : `Alle ${plural(entry.refCount, "Datensatz", "Datensätze")} zeigen`}
                </button>
            )}
        </div>
    );
}
