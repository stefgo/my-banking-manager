import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { CalendarDays, Eye, EyeOff, Home, Landmark, List, Search, Send, Settings } from "lucide-react";
import type { MaxWidth, Me } from "@mbm/shared";
import { ROUTE_TITLES } from "../lib/routeTitles";
import { useProfile } from "../lib/queries";
import { useTxHome } from "../lib/useTxHome";
import { badgeText, unreadLabel, useUnreadTotal } from "../lib/unread";
import { SIDEBAR_WIDTH, useLocalSetting, writeLocalSetting } from "../lib/localSettings";
import { usePruneViews } from "../lib/usePruneViews";
import { useTransferWaits } from "../lib/useTransferWaits";
import { useServerEvents } from "../lib/socket";
import { useIdleLock } from "./idle";
import { getUi, ui, useUi } from "../lib/ui";
import { Ic, Mark } from "../components/icons";
import { applyTheme } from "../lib/theme";
import { INSPECTOR_QUERY, useMedia } from "../lib/media";
import { Sidebar } from "./Sidebar";
import { DialogHost } from "./DialogHost";
import { KeepRowInPlace } from "./KeepRowInPlace";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { useShortcuts } from "./shortcuts";
import { TxDrawer } from "../pages/TxDrawer";
import { OrderDrawer } from "../pages/OrderDrawer";
import { TransferDrawer } from "../pages/TransferDrawer";
import { Tip } from "../components/Tip";
import { PageScrollbar } from "./PageScrollbar";

export function Shell({ me }: { me: Me }) {
    useServerEvents(true);
    useIdleLock(me.sessionIdleMinutes);
    usePruneViews();
    const profile = useProfile();
    const settings = profile.data?.settings;
    const router = useRouter();
    const path = useRouterState({ select: (s) => s.location.pathname });
    const privacy = useUi((s) => s.privacy);
    const panelOpen = useUi((s) => s.drawerTx !== null || s.drawerOrder !== null || s.drawerTransfer !== null);
    const wide = useMedia(INSPECTOR_QUERY);
    const savedWidth = useLocalSetting("sidebarWidth");
    const collapsed = useLocalSetting("sidebarCollapsed");
    // Collapsed, only the trees on "Umsätze" have a width to drag
    const trees = path === "/transactions";
    const resizable = !collapsed || trees;
    const [width, setWidth] = useState<number | null>(null);
    const appliedStart = useRef(false);
    useShortcuts();

    // Theme from the profile; "system" follows the operating system
    useEffect(() => {
        if (settings) applyTheme(settings.theme);
    }, [settings]);

    useEffect(() => {
        if (settings && !appliedStart.current) {
            appliedStart.current = true;
            ui.setPrivacy(settings.hideAmountsOnStart);
        }
    }, [settings]);

    useEffect(() => {
        document.title = `${ROUTE_TITLES[path] ?? "MBM"} · My Banking Manager`;
        // The details of an order belong to the orders page
        if (path !== "/orders") ui.openOrder(null);
        if (path !== "/transfer") {
            ui.openTransfer(null);
            ui.showTransferForm(false);
        }
    }, [path]);

    // A booking's details belong to the page they were opened on. Closed when the navigation
    // starts, so a jump that opens a booking once it has arrived keeps that booking open.
    useEffect(
        () =>
            router.subscribe("onBeforeNavigate", (e) => {
                if (e.pathChanged) ui.openTx(null);
            }),
        [router],
    );

    const sbWidth = width ?? savedWidth;
    const style = { "--sb-w": `${sbWidth}px`, "--app-max": appMax(settings?.maxWidth) } as React.CSSProperties;

    return (
        <>
            <div className={appClass(panelOpen && wide, collapsed, trees)} style={style}>
                <Sidebar me={me} collapsed={collapsed} />
                {resizable && (
                    <ResizeHandle
                        label={collapsed ? "Breite der Konten und Kategorien ändern" : "Breite der Seitenleiste ändern"}
                        width={sbWidth}
                        onDrag={setWidth}
                        onDone={(w) => {
                            setWidth(null);
                            writeLocalSetting("sidebarWidth", w);
                        }}
                    />
                )}
                <Topbar path={path} privacy={privacy} />
                <main id="main" tabIndex={-1}>
                    <Outlet />
                </main>
                {panelOpen && wide && <PageScrollbar />}
            </div>
            <KeepRowInPlace inspector={panelOpen && wide} />
            <Tabbar path={path} />
            <Guarded shown={(s) => s.drawerTx} close={() => ui.openTx(null)}>
                <TxDrawer />
            </Guarded>
            <Guarded shown={(s) => s.drawerOrder} close={() => ui.openOrder(null)}>
                <OrderDrawer />
            </Guarded>
            <Guarded shown={(s) => s.drawerTransfer} close={() => ui.openTransfer(null)}>
                <TransferDrawer />
            </Guarded>
            <Guarded shown={(s) => s.dialog} close={() => ui.close()}>
                <DialogHost />
            </Guarded>
        </>
    );
}

/**
 * A dialog or details panel that fails to render closes with a message; the next one it shows
 * starts afresh. Watches what is shown itself, so a new booking in the panel renders not the shell.
 */
function Guarded({ shown, close, children }: { shown: (s: ReturnType<typeof getUi>) => unknown; close: () => void; children: React.ReactNode }) {
    const key = useUi(shown);
    return (
        <ErrorBoundary
            resetKey={key}
            onError={() => {
                close();
                ui.toast("Das Fenster konnte nicht angezeigt werden.", "error");
            }}
        >
            {children}
        </ErrorBoundary>
    );
}

function appClass(inspector: boolean, collapsed: boolean, trees: boolean): string {
    return ["app", inspector && "with-inspector", collapsed && "sb-collapsed", collapsed && trees && "with-trees"].filter(Boolean).join(" ");
}

/** "Maximale Breite" from the profile; until it has loaded the stylesheet's default applies. */
function appMax(maxWidth: MaxWidth | undefined): string | undefined {
    if (maxWidth === undefined) return undefined;
    return maxWidth === null ? "100%" : `${maxWidth}px`;
}

const clampWidth = (w: number) => Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, w)));

function ResizeHandle({ label, width, onDrag, onDone }: { label: string; width: number; onDrag: (w: number) => void; onDone: (w: number) => void }) {
    const [drag, setDrag] = useState(false);
    return (
        <div
            className={`sb-resize ${drag ? "drag" : ""}`}
            role="separator"
            aria-orientation="vertical"
            aria-label={label}
            aria-valuenow={width}
            aria-valuemin={SIDEBAR_WIDTH.min}
            aria-valuemax={SIDEBAR_WIDTH.max}
            tabIndex={0}
            title="Ziehen zum Ändern der Breite, Doppelklick setzt sie zurück"
            onDoubleClick={() => onDone(SIDEBAR_WIDTH.default)}
            onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    onDone(clampWidth(width + (e.key === "ArrowLeft" ? -16 : 16)));
                }
            }}
            onPointerDown={(e) => {
                const startX = e.clientX;
                const start = width;
                let last = start;
                setDrag(true);
                document.body.classList.add("resizing");
                const move = (ev: PointerEvent) => {
                    last = clampWidth(start + ev.clientX - startX);
                    onDrag(last);
                };
                const up = () => {
                    setDrag(false);
                    document.body.classList.remove("resizing");
                    window.removeEventListener("pointermove", move);
                    window.removeEventListener("pointerup", up);
                    if (last !== start) onDone(last);
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", up);
            }}
        />
    );
}

function Topbar({ path, privacy }: { path: string; privacy: boolean }) {
    return (
        <header className="topbar">
            <Link className="mark" to="/" aria-label="Übersicht">
                <Mark size={17} />
            </Link>
            <span className="t-title">{ROUTE_TITLES[path] ?? ""}</span>
            <Tip label="Konten, Kategorien, Umsätze und Befehle" keys="palette" side="bottom">
                <button className="icon-btn" onClick={() => ui.open({ kind: "palette" })} aria-label="Suchen oder springen">
                    <Ic icon={Search} size={17} />
                </button>
            </Tip>
            <Tip label="Beträge ausblenden" keys="privacy" side="bottom">
                <button className="icon-btn" onClick={() => ui.togglePrivacy()} aria-pressed={privacy} aria-label="Beträge ausblenden">
                    <Ic icon={privacy ? EyeOff : Eye} size={17} />
                </button>
            </Tip>
            <Tip label="Einstellungen" side="bottom">
                <button className="icon-btn" onClick={() => ui.open({ kind: "settings" })} aria-haspopup="dialog" aria-label="Einstellungen">
                    <Ic icon={Settings} size={17} />
                </button>
            </Tip>
        </header>
    );
}

function Tabbar({ path }: { path: string }) {
    // The areas of the sidebar plus "Konten" (the trees); settings sit behind the gear in the top bar
    const tabs = [
        ["/", "Übersicht", Home],
        ["/transactions", "Umsätze", List],
        ["/accounts", "Konten", Landmark],
        ["/transfer", "Überweisen", Send],
        ["/orders", "Aufträge", CalendarDays],
    ] as const;
    const navigate = useNavigate();
    // "Umsätze" returns to the last view shown
    const home = useTxHome();
    const unread = useUnreadTotal();
    // A transfer of this user waits for the confirmation or the approval, as in the sidebar
    const waits = useTransferWaits();
    return (
        <nav className="tabbar" aria-label="Navigation">
            {tabs.map(([to, label, icon]) => (
                <a
                    key={to}
                    href={to}
                    aria-current={path === to ? "page" : undefined}
                    onClick={(e) => {
                        e.preventDefault();
                        void navigate({ to, search: to === "/transactions" ? home : {} });
                    }}
                >
                    <span className="tab-ic">
                        <Ic icon={icon} size={21} />
                        {to === "/transactions" && unread > 0 && <span className="rail-badge" aria-hidden="true">{badgeText(unread)}</span>}
                        {to === "/transfer" && waits && <span className="tab-dot" aria-hidden="true" />}
                    </span>
                    <span>{label}</span>
                    {to === "/transactions" && unread > 0 && <span className="sr-only">{unreadLabel(unread)}</span>}
                    {to === "/transfer" && waits && <span className="sr-only">wartet auf dich</span>}
                </a>
            ))}
        </nav>
    );
}
