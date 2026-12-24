import type { ReactNode } from "react";

/**
 * The parts of the head above a list (bookings, orders): who it is about, its figure, the actions, and below them
 * chart and notes. The style arranges them by the width of the list (app.css, "Context header"): from 840 px the
 * figure stands left of the chart, narrower right of the name, on the phone in one line with it.
 */
export function ContextHead({ icon, kind, name, lines, figure, notes, actions, chart, children }: {
    icon: ReactNode;
    /** What it is, where name and lines do not say so; only read aloud. */
    kind?: string;
    name: ReactNode;
    /** `.part` elements below the name (see `Parts`). */
    lines: ReactNode;
    figure?: ReactNode;
    /** Small lines that belong to the figure. */
    notes?: ReactNode;
    actions: ReactNode;
    chart?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className={`ctx-body ${chart ? "" : "no-chart"}`}>
            <div className="ctx-id">
                {icon}
                {kind && <span className="sr-only">{kind}</span>}
                <h1>{name}</h1>
                {lines}
            </div>
            <div className="ctx-fig">
                <div className="ctx-fig-main">{figure}</div>
                {notes && <div className="ctx-notes">{notes}</div>}
            </div>
            <div className="ctx-actions">{actions}</div>
            {chart}
            {children}
        </div>
    );
}
