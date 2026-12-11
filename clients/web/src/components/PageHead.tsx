import { Children, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Ic } from "./icons";

/**
 * The head of a main page: a slim card in one row with symbol, title, a line beside it (`sub`) and
 * the page's actions (small buttons) on the right. A note goes below the bar. On the phone the top bar shows the title; there only `sub`
 * and the actions remain visible. The overview has none: its balance card is its head.
 */
export function PageHead({ icon, title, sub, note, children }: { icon: LucideIcon; title: ReactNode; sub?: ReactNode; note?: ReactNode; children?: ReactNode }) {
    return (
        <>
            <header className="page-bar">
                <span className="page-bar-ic">
                    <Ic icon={icon} size={16} />
                </span>
                <div className="page-bar-title">
                    <h1>{title}</h1>
                    {sub && <p className="page-bar-sub">{sub}</p>}
                </div>
                {Children.toArray(children).length > 0 && <div className="page-bar-actions">{children}</div>}
            </header>
            {note && <p className="muted small page-note">{note}</p>}
        </>
    );
}
