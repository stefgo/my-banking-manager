import type { ReactNode } from "react";
import { Mark } from "./icons";

/** A whole window outside the app: the mark, a title and what to do next, on one card. */
export function CenterScreen({ title, text, children, foot, role }: { title: string; text?: ReactNode; children?: ReactNode; foot?: ReactNode; role?: "alert" }) {
    return (
        <div className="center-screen">
            <div className="lock-card" role={role}>
                <span className="mark mark-lg">
                    <Mark size={30} />
                </span>
                <h2>{title}</h2>
                {text && <p className="muted">{text}</p>}
                {children}
                {foot && <p className="faint small">{foot}</p>}
            </div>
        </div>
    );
}

/** While the server has not answered yet; the text comes late, so that a quick start does not flicker. */
export function StartScreen() {
    return (
        <div className="center-screen" aria-busy="true">
            <div className="start-wait">
                <span className="mark mark-lg">
                    <Mark size={30} />
                </span>
                <p className="muted" role="status">Verbinde mit dem Server …</p>
            </div>
        </div>
    );
}
