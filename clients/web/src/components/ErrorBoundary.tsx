// Errors while rendering: a page shows a notice in its place, a dialog or details panel closes, and
// only an error in the frame of the app takes the whole window. The error's text is not shown, as it
// may hold values of bank data; the browser's console has it.

import { Component, type ReactNode } from "react";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { Button, Empty } from "./common";
import { Mark } from "./icons";

interface BoundaryProps {
    /** A new value renders the children again, e.g. the next dialog. */
    resetKey?: unknown;
    /** Called once the children failed, e.g. to close what they show. */
    onError?: (error: unknown) => void;
    /** Shown instead of the children after an error; nothing by default. */
    fallback?: ReactNode;
    children: ReactNode;
}

interface BoundaryState {
    failed: boolean;
    resetKey: unknown;
}

/** Keeps an error of its children from taking down everything around them. */
export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
    override state: BoundaryState = { failed: false, resetKey: this.props.resetKey };

    static getDerivedStateFromError(): Partial<BoundaryState> {
        return { failed: true };
    }

    static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
        return Object.is(props.resetKey, state.resetKey) ? null : { failed: false, resetKey: props.resetKey };
    }

    override componentDidCatch(error: unknown): void {
        this.props.onError?.(error);
    }

    override render(): ReactNode {
        return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
    }
}

/** A page that failed to render (router: `defaultErrorComponent`); navigation and sidebar stay. */
export function PageError({ reset }: ErrorComponentProps) {
    return (
        <section className="panel" role="alert">
            <Empty
                icon={AlertTriangle}
                title="Hier ist etwas schiefgegangen"
                text="Diese Seite konnte nicht angezeigt werden. Versuche es noch einmal oder lade MBM neu."
                action={
                    <div className="actions" style={{ justifyContent: "center" }}>
                        <Button onClick={() => location.reload()}>Neu laden</Button>
                        <Button className="btn-primary" onClick={reset}>
                            Erneut versuchen
                        </Button>
                    </div>
                }
            />
        </section>
    );
}

/** The frame of the app failed to render (root route): only a reload helps. */
export function AppError() {
    return (
        <div className="center-screen">
            <div className="lock-card" role="alert">
                <span className="mark mark-lg">
                    <Mark size={30} />
                </span>
                <h2>Hier ist etwas schiefgegangen</h2>
                <p className="muted">MBM konnte nicht angezeigt werden. Lade die Seite neu, um weiterzuarbeiten.</p>
                <button className="btn btn-primary" onClick={() => location.reload()}>
                    Neu laden
                </button>
            </div>
        </div>
    );
}
