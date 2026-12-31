import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useRulePath } from "../lib/queries";
import { openRuleForm } from "../lib/rules";
import { ui } from "../lib/ui";
import { LoadFailed } from "../components/Loaded";
import { RulePathList } from "../components/RulePathList";
import { SkeletonRows } from "../components/Skeleton";
import { Ic } from "../components/icons";

/** "Welche Regeln wirken?": the way of this booking through the rules of today. Loaded once opened; administrators only. */
export function TxRules({ id }: { id: number }) {
    const [open, setOpen] = useState(false);
    const q = useRulePath(id, open);
    return (
        <section className="tx-orig">
            <button type="button" className="tx-orig-head" aria-expanded={open} onClick={() => setOpen(!open)}>
                <Ic icon={open ? ChevronDown : ChevronRight} size={14} />
                Welche Regeln wirken?
            </button>
            {open && q.isPending && <SkeletonRows rows={3} plain />}
            {open && q.isError && !q.data && <LoadFailed what="Regeln" of={[q]} compact />}
            {open && q.data && (
                <>
                    <p className="muted small">Berechnet mit den heutigen Regeln und den Werten der Bank. Gespeicherte Werte können davon abweichen.</p>
                    <RulePathList
                        path={q.data}
                        onRule={(ruleId) => {
                            ui.openTx(null);
                            openRuleForm({ kind: "edit", ruleId });
                        }}
                    />
                </>
            )}
        </section>
    );
}
