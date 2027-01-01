import { useId, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Ic, Sym } from "./icons";

/**
 * A bank access (or the offline accounts) in the settings. Folded, the head carries the state of
 * fetching; unfolded, what the access is, since the rows below show the state in detail.
 */
export function ConnCard({ name, icon, dot, state, about, open, onToggle, tools, children }: { name: string; icon: string; dot: string; state: string; about: string; open: boolean; onToggle: () => void; tools?: ReactNode; children: ReactNode }) {
    const textId = useId();
    return (
        <section className="panel conn-card" aria-label={name}>
            <div className="cc-head">
                <Ic icon={open ? ChevronDown : ChevronRight} size={15} />
                <span className="acc-ic"><Sym name={icon} size={20} /></span>
                <div className="min-w-0">
                    <h3>
                        <button type="button" className="cc-toggle" aria-expanded={open} aria-describedby={textId} onClick={onToggle}>{name}</button>
                    </h3>
                    <p className="muted small cc-state" id={textId}>
                        {!open && <span className={dot} />}
                        <span>{open ? about : state}</span>
                    </p>
                </div>
                <span className="cc-tools">{tools}</span>
            </div>
            {open && children}
        </section>
    );
}
