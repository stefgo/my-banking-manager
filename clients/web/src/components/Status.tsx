import type { ReactNode } from "react";

/**
 * A state as a dot in its tone and a text that starts with a capital („Ausgeführt“, „Neu“): the one
 * form for states in lists and tables. `ok` done or fine, `warn` needs a look, `bad` failed, `info`
 * worth noting, `off` neutral or inactive.
 */
export function Status({ tone, title, className = "", children }: { tone: "ok" | "warn" | "bad" | "info" | "off"; title?: string; className?: string; children: ReactNode }) {
    return (
        <span className={`st ${tone} ${className}`} title={title}>
            <span className="st-dot" aria-hidden="true" />
            <span>{children}</span>
        </span>
    );
}
