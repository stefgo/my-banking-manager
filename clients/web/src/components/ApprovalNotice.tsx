import { useState } from "react";
import { Smartphone } from "lucide-react";
import type { SyncRun } from "@mbm/shared";
import { cancelApproval, useSyncRuns, waitsInApp } from "../lib/bank";
import { useUi } from "../lib/ui";
import { Button, Spinner } from "./common";
import { Ic } from "./icons";

/**
 * Fetches waiting for an approval in the bank's app: each stays on screen above the messages, over
 * every page and dialog, until it is approved, cancelled or has run out. The open fetch panel shows
 * them itself.
 */
export function ApprovalNotices() {
    const runs = useSyncRuns().data ?? [];
    const inPanel = useUi((s) => s.dialog?.kind === "sync");
    if (inPanel) return null;
    return runs.filter(waitsInApp).map((r) => <ApprovalNotice key={r.id} run={r} />);
}

function ApprovalNotice({ run }: { run: SyncRun }) {
    // The server ends the run at its next look at the approval, up to two seconds later
    const [cancelling, setCancelling] = useState(false);
    const c = run.challenge;
    return (
        <section className="approval-notice" aria-label={`Freigabe für ${run.connectionName}`}>
            <span className="approval-notice-ic"><Ic icon={Smartphone} size={22} /></span>
            <div className="approval-main" role="status">
                <b>{run.connectionName}: Bitte in der App freigeben</b>
                {c?.text && <p className="muted small approval-text">{c.text}</p>}
                {c?.medium && <small className="faint">Gerät: {c.medium}</small>}
                <span className="approval-wait"><Spinner size={14} /> {cancelling ? "Wird abgebrochen …" : "Warte auf die Freigabe …"}</span>
            </div>
            <Button
                disabled={cancelling}
                onClick={async () => {
                    setCancelling(true);
                    if (!(await cancelApproval(run))) setCancelling(false);
                }}
            >
                Abbrechen
            </Button>
        </section>
    );
}
