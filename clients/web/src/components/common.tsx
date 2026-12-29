import { Children, Fragment, useState, type ReactNode } from "react";
import { Dialog as RDialog } from "radix-ui";
import { AlertTriangle, Check, Info, Landmark, Plus, Search, X, type LucideIcon } from "lucide-react";
import type { Account } from "@mbm/shared";
import { fmt, fmtSigned, splitAmount } from "../lib/format";
import { chipDate } from "../lib/orders";
import { hasBalance, sumBooked } from "../lib/tree";
import { keepOpenForMessages, ui, useUi } from "../lib/ui";
import { badgeText, unreadLabel } from "../lib/unread";
import { Ic } from "./icons";

/** Number of new bookings as a small pill; nothing without any. */
export function NewBadge({ count, className = "" }: { count: number; className?: string }) {
    if (count <= 0) return null;
    return (
        <span className={`badge-new ${className}`} title={unreadLabel(count)}>
            <span aria-hidden="true">{badgeText(count)}</span>
            <span className="sr-only">{unreadLabel(count)}</span>
        </span>
    );
}

/** `.part` elements on one line, wrapping one by one. The style draws the dots; the hidden ones keep the parts apart when read aloud. */
export function Parts({ children, className = "" }: { children: ReactNode; className?: string }) {
    return (
        <span className={`parts ${className}`}>
            {Children.toArray(children).map((part, i) => (
                <Fragment key={i}>
                    {i > 0 && <span className="sr-only"> · </span>}
                    {part}
                </Fragment>
            ))}
        </span>
    );
}

/** A leaf of a calendar for a day still to come; null for an order that has ended. */
export function DateChip({ date }: { date: string | null }) {
    const chip = date ? chipDate(date) : null;
    return (
        <span className="datechip" aria-hidden={!chip || undefined}>
            {chip ? (
                <>
                    <b>{chip[0]}</b>
                    <span>{chip[1]}</span>
                </>
            ) : (
                <span>Ende</span>
            )}
        </span>
    );
}

/** An amount; blurred while amounts are hidden (H). */
export function Amt({ cents, signed = false, className = "", as: As = "span" }: { cents: number; signed?: boolean; className?: string; as?: "span" | "b" }) {
    return <As className={`amt ${signed && cents > 0 ? "pos" : ""} ${className}`}>{signed ? fmtSigned(cents) : fmt(cents)}</As>;
}

/** The balance of an account or of several together, without pending bookings; nothing without an open account. */
export function BalanceAmt({ accounts, className, as }: { accounts: Account[]; className?: string; as?: "span" | "b" }) {
    return hasBalance(accounts) ? <Amt cents={sumBooked(accounts)} className={className} as={as} /> : null;
}

/** The amount a card, head or dialog is about, its cents smaller; `signed` with a plus and income green. */
export function BigAmount({ cents, signed = false, className = "", as: As = "div" }: { cents: number; signed?: boolean; className?: string; as?: "div" | "b" }) {
    const [main, dec] = splitAmount(cents);
    return (
        <As className={`amt big-amt ${signed && cents > 0 ? "pos" : ""} ${className}`}>
            {signed && cents > 0 && "+"}
            {main}
            <span className="dec">{dec}</span>
        </As>
    );
}

/**
 * The buttons at the end of a dialog or a step: a side action
 * such as "Zurück" on the left (`aside`), then the buttons in `children` on the right, "Abbrechen"
 * before the main button, which comes last. As the bar below a step of a page (`bar`, "narrow" for
 * the small steps), `info` stands between the two: a short summary of what the main button does.
 */
export function ModalFooter({ aside, info, bar, children }: { aside?: ReactNode; info?: ReactNode; bar?: boolean | "narrow"; children?: ReactNode }) {
    return (
        <div className={bar ? `imp-bar${bar === "narrow" ? " narrow" : ""}` : "actions"}>
            {aside && <span className="actions-aside">{aside}</span>}
            {info}
            {children}
        </div>
    );
}

/** Dialog: scrim, card, title with close button. */
export function Modal({
    title,
    children,
    onClose,
    narrow = false,
    wide = false,
    labelOnly = false,
}: {
    title: string;
    children: ReactNode;
    onClose: () => void;
    narrow?: boolean;
    wide?: boolean;
    labelOnly?: boolean;
}) {
    return (
        <RDialog.Root open onOpenChange={(open) => !open && onClose()}>
            <RDialog.Portal>
                <div className="modal-wrap">
                    <RDialog.Overlay className="scrim" />
                    <RDialog.Content className={`modal ${narrow ? "narrow" : wide ? "wide" : ""}`} aria-describedby={undefined} onInteractOutside={keepOpenForMessages}>
                        {labelOnly ? (
                            <>
                                <RDialog.Title className="sr-only">{title}</RDialog.Title>
                                {children}
                            </>
                        ) : (
                            <div className="m-body">
                                <div className="d-top">
                                    <RDialog.Title asChild>
                                        <h2>{title}</h2>
                                    </RDialog.Title>
                                    <RDialog.Close className="icon-btn" aria-label="Schließen">
                                        <Ic icon={X} />
                                    </RDialog.Close>
                                </div>
                                {children}
                            </div>
                        )}
                    </RDialog.Content>
                </div>
            </RDialog.Portal>
        </RDialog.Root>
    );
}

/**
 * Messages: they pause while pointer or focus is on them; errors stay until closed. `update`: the
 * server delivers a new web client; a notice above the messages offers to reload. `children`:
 * further notices that stay, above the messages.
 */
export function Toasts({ update, lost, children }: { update?: { onClose: () => void }; lost?: { onRetry: () => void }; children?: ReactNode }) {
    const toasts = useUi((s) => s.toasts);
    return (
        <div className="toasts" aria-live="polite">
            {lost && (
                <div className="toast error update-notice" role="status">
                    <Ic icon={AlertTriangle} size={16} />
                    <span>Keine Verbindung zum Server. Die Anzeige ist vielleicht nicht aktuell.</span>
                    <button type="button" className="btn btn-sm" onClick={lost.onRetry}>Erneut versuchen</button>
                </div>
            )}
            {update && (
                <div className="toast update-notice" role="status">
                    <Ic icon={Info} size={16} />
                    <span>Eine neue Version von MBM ist da.</span>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => location.reload()}>
                        Neu laden
                    </button>
                    <button type="button" className="toast-x" aria-label="Hinweis schließen" onClick={update.onClose}>
                        <Ic icon={X} size={14} />
                    </button>
                </div>
            )}
            {children}
            {toasts.map((t) => (
                <div
                    key={t.id}
                    className={`toast ${t.tone}`}
                    role={t.tone === "error" ? "alert" : "status"}
                    onPointerEnter={() => ui.pauseToast(t.id)}
                    onPointerLeave={() => ui.resumeToast(t.id)}
                    onFocus={() => ui.pauseToast(t.id)}
                    onBlur={() => ui.resumeToast(t.id)}
                >
                    <Ic icon={t.tone === "error" ? AlertTriangle : t.tone === "info" ? Info : Check} size={16} />
                    <span>{t.text}</span>
                    <button type="button" className="toast-x" aria-label="Meldung schließen" onClick={() => ui.dismissToast(t.id)}>
                        <Ic icon={X} size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}

/**
 * Asks before something is deleted or replaced. The title is a question ending in "?" with names in
 * „…“ (except a prompt for a secret, or a notice with an action). The confirm button names the
 * action; it is red (`danger`) exactly when stored data are lost for good, and so is the menu entry
 * or button that opens it. `onConfirm` returns false when it failed: then the dialog stays open and the error
 * message shows.
 */
export function ConfirmDialog({
    title,
    text,
    confirm,
    danger,
    onConfirm,
    onCancel,
}: {
    title: string;
    text: string;
    confirm: string;
    danger?: boolean;
    onConfirm: () => Promise<boolean | void> | boolean | void;
    onCancel?: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const cancel = () => {
        onCancel?.();
        ui.close();
    };
    return (
        <Modal title={title} onClose={cancel} narrow>
            <p className="muted">{text}</p>
            <ModalFooter>
                <button type="button" className="btn btn-ghost" onClick={cancel}>
                    Abbrechen
                </button>
                <Button
                    className={danger ? "btn-danger" : "btn-primary"}
                    busy={busy}
                    autoFocus
                    onClick={async () => {
                        setBusy(true);
                        try {
                            if ((await onConfirm()) === false) return;
                            ui.close();
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    {confirm}
                </Button>
            </ModalFooter>
        </Modal>
    );
}

/** A button that shows a spinner instead of its symbol and is disabled while `busy`. */
export function Button({ busy = false, icon, iconSize = 15, className = "", disabled, children, ...rest }: { busy?: boolean; icon?: LucideIcon; iconSize?: number } & React.ComponentProps<"button">) {
    return (
        <button type="button" className={`btn ${className}`} disabled={busy || disabled} aria-busy={busy || undefined} {...rest}>
            {busy ? <Spinner size={iconSize} /> : icon && <Ic icon={icon} size={iconSize} />}
            {children}
        </button>
    );
}

/** An empty list or page; the default symbol is for "nothing found". */
export function Empty({ icon = Search, title, text, action }: { icon?: LucideIcon; title: string; text?: ReactNode; action?: ReactNode }) {
    return (
        <div className="empty">
            <span className="acc-ic">
                <Ic icon={icon} size={20} />
            </span>
            <b>{title}</b>
            {text && <p>{text}</p>}
            {action}
        </div>
    );
}

/**
 * The one empty state for "no bank access yet", the same on every page. `reason` says why the
 * page needs one; `offline` adds the way to an offline account (for pages that work without a bank).
 */
export function NoBankAccess({ reason, offline = false }: { reason?: string; offline?: boolean }) {
    return (
        <div className="empty">
            <span className="acc-ic">
                <Ic icon={Landmark} size={20} />
            </span>
            <b>Noch kein Bankzugang</b>
            <p>
                {reason && `${reason} `}
                Richte einen Bankzugang ein, dann ruft MBM Salden und Umsätze bei deiner Bank ab. Bei Banken mit FinTS kannst du dann auch überweisen und Aufträge sehen.
            </p>
            <div className="empty-actions">
                <Button className="btn-primary" icon={Landmark} onClick={() => ui.open({ kind: "bankSetup" })}>
                    Bankzugang einrichten
                </Button>
                {offline && (
                    <Button icon={Plus} onClick={() => ui.open({ kind: "addAccount", offline: true })}>
                        Offline-Konto anlegen
                    </Button>
                )}
            </div>
        </div>
    );
}

export function Hint({ children, tone }: { children: ReactNode; tone?: "ok" | "bad" }) {
    return (
        <p className={`hint ${tone ?? ""}`} role={tone === "bad" ? "alert" : undefined}>
            {tone === "bad" && <Ic icon={AlertTriangle} size={14} />}
            {children}
        </p>
    );
}

export function Kbd({ children }: { children: ReactNode }) {
    return <span className="kbd">{children}</span>;
}

export function Spinner({ size = 15 }: { size?: number }) {
    return (
        <span className="spin grid">
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-6.2-8.6" />
            </svg>
        </span>
    );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button type="button" className="switch" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}>
            <span />
        </button>
    );
}
