import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowUp, ArrowUpRight, Check, ChevronRight, GripVertical, List, Minus, MoveDiagonal2, Pencil, Plus, RotateCcw } from "lucide-react";
import { CARD_LABELS, clampCardSize, routes, todayIso, type Account, type AccountScope, type Card, type Transaction } from "@mbm/shared";
import { call } from "../lib/api";
import { setCardsInCache, useAccounts, useAction, useCashflow, useCategoryIndex, useCategorySums, useForecast, useGroups, useProfile, useSeries, useTransactions, useUpcomingOrders } from "../lib/queries";
import { accountsInScope, categorySubtree, childRows, groupRows, hasBalance, MAX_INDENT, scopeName, subtreeHasNone, sumBooked, type GroupCardConfig } from "../lib/tree";
import { dateText, plural } from "../lib/format";
import { forecastFlags, lowestAmount, lowestLabel } from "./overview/forecast";
import { getUi, ui, useUi } from "../lib/ui";
import { listHolds } from "../lib/txJump";
import { useMedia } from "../lib/media";
import { useOpenTransactions } from "../lib/useOpenTransactions";
import { Amt, BalanceAmt, BigAmount, Empty, Kbd, NoBankAccess, Parts } from "../components/common";
import { CatTile, Ic, Tile } from "../components/icons";
import { BalanceChart } from "../components/BalanceChart";
import { OrderRow } from "../components/OrderRow";
import { chipDate, dueText, upcomingKey } from "../lib/orders";
import { comingDates, type ComingDate } from "../lib/info";
import { readLocalSetting, writeLocalSetting } from "../lib/localSettings";
import { withHead } from "../lib/txHead";
import { TxList } from "../components/TxList";
import { SkeletonCard } from "../components/Skeleton";
import { Loaded, LoadFailed } from "../components/Loaded";
import { MenuButton } from "../components/menu";
import type { MenuEntry } from "../lib/menus";
import { changeBaseDay, PERIOD_LABELS, PERIOD_LINKS, PERIOD_RANGES, periodBounds, periodFlow, type Period } from "./overview/period";
import { dragSize, FULL_GRID_QUERY, pxToRows, rowsToPx, sizeLabel, spanOfSix, unitSpan } from "./overview/grid";
import { Tip } from "../components/Tip";

interface Size {
    width: number;
    height: number | null;
}

export function OverviewPage() {
    const profile = useProfile();
    const cards = profile.data?.cards ?? [];
    const editing = useUi((s) => s.cardsEditing);
    const accounts = useAccounts();
    const action = useAction();
    const [dragId, setDragId] = useState<number | null>(null);
    const [overId, setOverId] = useState<number | null>(null);
    // Size of the card being resized, shown live and saved when the handle is let go
    const [draft, setDraft] = useState<(Size & { id: number }) | null>(null);
    const resizing = useRef(false);
    const gridRef = useRef<HTMLDivElement>(null);
    const fullGrid = useMedia(FULL_GRID_QUERY);
    useCardSpans(gridRef, cards.map((c) => c.id).join(","));

    const move = (from: number, to: number) => {
        const ids = cards.map((c) => c.id);
        const [moved] = ids.splice(ids.indexOf(from), 1);
        ids.splice(ids.indexOf(to), 0, moved!);
        setCardsInCache((cs) => ids.map((id, i) => ({ ...cs.find((c) => c.id === id)!, position: i })));
        void action.run(() => call(routes.orderCards, { body: { ids } }));
    };

    const draftOf = (card: Card) => (size: Size | null) => {
        resizing.current = size !== null;
        setDraft(size && { id: card.id, ...size });
    };
    const overviewMenu: MenuEntry[] = [
        {
            label: "Standard wiederherstellen …",
            icon: RotateCcw,
            danger: true,
            run: () =>
                ui.confirm({
                    title: "Standard wiederherstellen?",
                    text: "Deine Karten und ihre Einstellungen werden durch die Standard-Übersicht ersetzt. Das lässt sich nicht rückgängig machen.",
                    confirm: "Wiederherstellen",
                    danger: true,
                    onConfirm: async () => {
                        const cs = await action.run(() => call(routes.resetCards), { ok: "Übersicht zurückgesetzt" });
                        if (cs) setCardsInCache(() => cs);
                        return !!cs;
                    },
                }),
        },
    ];

    const commitSize = (card: Card) => (size: Size) => {
        resizing.current = false;
        setDraft(null);
        if (size.width !== card.width || size.height !== card.height) resizeCard(card, size, action);
    };

    return (
        <>
            <h1 className="sr-only">Übersicht</h1>
            {accounts.data && accounts.data.length === 0 && (
                <section className="panel">
                    <NoBankAccess offline />
                </section>
            )}
            {profile.isPending && (
                <div className="card-grid">
                    <div className="card-cell" style={{ "--w": 8, "--w6": 6 } as React.CSSProperties}><SkeletonCard tall /></div>
                    <div className="card-cell" style={{ "--w": 4, "--w6": 6 } as React.CSSProperties}><SkeletonCard tall /></div>
                    <div className="card-cell" style={{ "--w": 8, "--w6": 6 } as React.CSSProperties}><SkeletonCard /></div>
                    <div className="card-cell" style={{ "--w": 4, "--w6": 6 } as React.CSSProperties}><SkeletonCard /></div>
                </div>
            )}
            {profile.isError && !profile.data && (
                <section className="panel">
                    <LoadFailed what="Übersicht" of={[profile]} />
                </section>
            )}
            <div ref={gridRef} className={`card-grid ${editing ? "editing" : ""} ${draft ? "resizing" : ""}`}>
                {cards.map((card) => {
                    const size = draft?.id === card.id ? draft : card;
                    return (
                        <div
                            key={card.id}
                            className={`card-cell ${size.height !== null ? "fixed" : ""} ${overId === card.id && dragId !== card.id ? "drop-before" : ""}`}
                            style={{ "--w": size.width, "--w6": spanOfSix(size.width), "--h": size.height !== null ? `${rowsToPx(size.height)}px` : undefined } as React.CSSProperties}
                            data-card={card.id}
                            // In "Anordnen" a card takes the focus; Alt + arrows move it
                            tabIndex={editing ? 0 : undefined}
                            aria-label={editing ? `Karte „${card.title || CARD_LABELS[card.type]}“, Alt und Pfeiltasten verschieben` : undefined}
                            onKeyDown={(e) => {
                                if (!editing || !e.altKey || e.target !== e.currentTarget) return;
                                const delta = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
                                if (!delta) return;
                                e.preventDefault();
                                shiftCard(cards, card.id, delta, action);
                                requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-card="${card.id}"]`)?.focus());
                            }}
                            draggable={editing}
                            onDragStart={(e) => {
                                if (resizing.current) {
                                    e.preventDefault();
                                    return;
                                }
                                setDragId(card.id);
                                e.dataTransfer.setData("mbm/card", String(card.id));
                            }}
                            onDragOver={(e) => {
                                if (dragId !== null) {
                                    e.preventDefault();
                                    setOverId(card.id);
                                }
                            }}
                            onDragEnd={() => {
                                setDragId(null);
                                setOverId(null);
                            }}
                            onDrop={(e) => {
                                e.preventDefault();
                                if (dragId !== null && dragId !== card.id) move(dragId, card.id);
                                setDragId(null);
                                setOverId(null);
                            }}
                        >
                            <CardView card={card} fixed={size.height !== null} />
                            {editing && fullGrid && <SizeControls card={card} size={size} gridRef={gridRef} onDraft={draftOf(card)} onCommit={commitSize(card)} />}
                        </div>
                    );
                })}
            </div>
            {editing && cards.length > 1 && (
                <p className="hint center">Karten ziehen oder mit <Kbd>Alt</Kbd> + Pfeiltasten verschieben; die Ecke unten rechts ändert die Größe.</p>
            )}
            <div className="overview-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => ui.open({ kind: "addCard" })}>
                    <Ic icon={Plus} size={15} />
                    Karte hinzufügen
                </button>
                <button className="btn btn-ghost btn-sm" aria-pressed={editing} onClick={() => ui.setCardsEditing(!editing)} title={editing ? "Anordnen beenden" : "Karten verschieben und in der Größe ändern"}>
                    <Ic icon={editing ? Check : Pencil} size={15} />
                    {editing ? "Fertig" : "Anordnen"}
                </button>
                <MenuButton items={overviewMenu} label="Weitere Aktionen" className="icon-btn" />
            </div>
        </>
    );
}

/**
 * Lets each card span as many fine grid rows as it is high, so a card fills the space under a
 * shorter neighbour instead of waiting for the tallest card of the row. Written to the element
 * directly: it changes with the content and needs no render.
 */
function useCardSpans(gridRef: React.RefObject<HTMLDivElement | null>, key: string) {
    useLayoutEffect(() => {
        const grid = gridRef.current;
        if (!grid) return;
        const fit = (el: HTMLElement, px: number) => {
            el.style.gridRowEnd = `span ${unitSpan(px)}`;
        };
        const observer = new ResizeObserver((entries) => {
            for (const e of entries) fit(e.target as HTMLElement, e.borderBoxSize[0]?.blockSize ?? e.target.getBoundingClientRect().height);
        });
        for (const el of grid.querySelectorAll<HTMLElement>(":scope > .card-cell")) {
            fit(el, el.getBoundingClientRect().height);
            observer.observe(el);
        }
        return () => observer.disconnect();
    }, [gridRef, key]);
}

function resizeCard(card: Card, size: Size, action: ReturnType<typeof useAction>) {
    const next = clampCardSize(card.type, size.width, size.height);
    setCardsInCache((cs) => cs.map((c) => (c.id === card.id ? { ...c, ...next } : c)));
    void action.run(() => call(routes.updateCard, { params: { id: card.id }, body: next }));
}

// ---------- Resizing in "Anordnen" ----------

function SizeControls({
    card,
    size,
    gridRef,
    onDraft,
    onCommit,
}: {
    card: Card;
    size: Size;
    gridRef: React.RefObject<HTMLDivElement | null>;
    onDraft: (size: Size | null) => void;
    onCommit: (size: Size) => void;
}) {
    const start = useRef<{ x: number; y: number; gridPx: number; base: Size & { measuredRows: number } } | null>(null);
    const measuredRows = (el: Element) => pxToRows(el.closest(".card-cell")?.getBoundingClientRect().height ?? 0);
    const at = (e: React.PointerEvent) => {
        const s = start.current!;
        return dragSize(card.type, s.base, e.clientX - s.x, e.clientY - s.y, s.gridPx);
    };
    const step = (dw: number, dh: number, el: Element) => {
        const height = dh === 0 ? card.height : (card.height ?? measuredRows(el)) + dh;
        onCommit(clampCardSize(card.type, card.width + dw, height));
    };
    return (
        <>
            <div className="card-size" onPointerDown={(e) => e.stopPropagation()}>
                <Tip label="Schmaler">
                    <button type="button" className="mini" aria-label="Schmaler" onClick={(e) => step(-1, 0, e.currentTarget)}>
                        <Ic icon={Minus} size={14} />
                    </button>
                </Tip>
                <b aria-live="polite">{sizeLabel(size.width, size.height)}</b>
                <Tip label="Breiter">
                    <button type="button" className="mini" aria-label="Breiter" onClick={(e) => step(1, 0, e.currentTarget)}>
                        <Ic icon={Plus} size={14} />
                    </button>
                </Tip>
                {card.height !== null && (
                    <button type="button" className="mini auto" title="Höhe nach Inhalt" onClick={() => onCommit({ width: card.width, height: null })}>
                        auto
                    </button>
                )}
            </div>
            <button
                type="button"
                className="card-resize"
                aria-label={`Größe ändern, ${size.width} von 12 Spalten, Höhe ${size.height ?? "automatisch"}`}
                title="Ziehen ändert die Größe; Pfeiltasten ebenso"
                onPointerDown={(e) => {
                    if (e.button !== 0 || !gridRef.current) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    start.current = { x: e.clientX, y: e.clientY, gridPx: gridRef.current.clientWidth, base: { width: card.width, height: card.height, measuredRows: measuredRows(e.currentTarget) } };
                    onDraft({ width: card.width, height: card.height });
                }}
                onPointerMove={(e) => start.current && onDraft(at(e))}
                onPointerUp={(e) => {
                    if (!start.current) return;
                    const next = at(e);
                    start.current = null;
                    onCommit(next);
                }}
                onPointerCancel={() => {
                    start.current = null;
                    onDraft(null);
                }}
                onKeyDown={(e) => {
                    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                    if (!d) return;
                    e.preventDefault();
                    step(d[0]!, d[1]!, e.currentTarget);
                }}
            >
                <Ic icon={MoveDiagonal2} size={12} />
            </button>
        </>
    );
}

// ---------- One card ----------

/** Moves a card one place to the front (-1) or back (1). */
function shiftCard(cards: Card[], id: number, delta: number, action: ReturnType<typeof useAction>): void {
    const ids = cards.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    setCardsInCache((cs) => ids.map((cid, position) => ({ ...cs.find((c) => c.id === cid)!, position })));
    void action.run(() => call(routes.orderCards, { body: { ids } }));
}

function cardMenu(card: Card, action: ReturnType<typeof useAction>, cards: Card[], extra: MenuEntry[] = []): MenuEntry[] {
    const title = card.title || CARD_LABELS[card.type];
    const at = cards.findIndex((c) => c.id === card.id);
    return [
        { label: "Einstellen …", run: () => ui.open({ kind: "cardSettings", cardId: card.id }) },
        ...extra,
        { separator: true },
        { label: "Nach vorne", icon: ArrowUp, disabled: at <= 0, run: () => shiftCard(cards, card.id, -1, action) },
        { label: "Nach hinten", icon: ArrowDown, disabled: at < 0 || at >= cards.length - 1, run: () => shiftCard(cards, card.id, 1, action) },
        { separator: true },
        {
            label: "Entfernen …",
            danger: true,
            run: () =>
                ui.confirm({
                    title: `Karte „${title}“ entfernen?`,
                    text: "Die Einstellungen der Karte gehen verloren. Das lässt sich nicht rückgängig machen.",
                    confirm: "Entfernen",
                    danger: true,
                    onConfirm: async () => {
                        const ok = await action.succeeds(() => call(routes.deleteCard, { params: { id: card.id } }), { ok: "Karte entfernt" });
                        if (ok) setCardsInCache((cs) => cs.filter((c) => c.id !== card.id));
                        return ok;
                    },
                }),
        },
    ];
}

function CardHead({ card, title, extra }: { card: Card; title: string; extra?: React.ReactNode }) {
    const action = useAction();
    const cards = useProfile().data?.cards ?? [];
    const editing = useUi((s) => s.cardsEditing);
    return (
        <div className="panel-head">
            <h3 className="flex items-center gap-1.5">
                {editing && <Ic icon={GripVertical} size={14} />}
                {card.title || title}
            </h3>
            <span className="card-tools">
                {extra}
                <MenuButton items={cardMenu(card, action, cards)} label="Karte einstellen" />
            </span>
        </div>
    );
}

function CardView({ card, fixed }: { card: Card; fixed: boolean }) {
    switch (card.type) {
        case "balance":
            return <BalanceCard card={card} fixed={fixed} />;
        case "recent":
            return <RecentCard card={card} />;
        case "groups":
            return <GroupsCard card={card} />;
        case "cashflow":
            return <CashflowCard card={card} />;
        case "upcoming":
            return <UpcomingCard card={card} />;
        case "category":
            return <CategoryCard card={card} />;
        case "dates":
            return <DatesCard card={card} />;
        default:
            return (
                <section className="panel">
                    <div className="card-ph">Diese Karte kennt der Web-Client noch nicht.</div>
                </section>
            );
    }
}

function useScopeLabel(scope: AccountScope) {
    const groups = useGroups().data ?? [];
    const accounts = useAccounts().data ?? [];
    return { label: scopeName(scope, groups, accounts), ids: accountsInScope(scope, groups, accounts), groups, accounts };
}

function BalanceCard({ card, fixed }: { card: Card; fixed: boolean }) {
    const cards = useProfile().data?.cards ?? [];
    const cfg = card.config as { scope: AccountScope; days: 30 | 90; forecast: boolean };
    const { label, ids } = useScopeLabel(cfg.scope);
    const sources = [useAccounts(), useGroups()];
    const loaded = sources.every((q) => q.data !== undefined);
    const total = sumBooked(ids);
    // Closed accounts alone, or none at all, have no balance
    const balance = hasBalance(ids);
    const forecast = useForecast(cfg.scope, cfg.forecast && balance).data;
    const flags = cfg.forecast && balance && forecast?.points.length ? forecastFlags(forecast) : null;
    const showForecast = () => ui.open({ kind: "forecast", scope: cfg.scope });
    // The change over the chart's 30 or 90 days counts from the balance at the end of the day before
    // its first: points are end-of-day balances, and the chart's series starts a day later. With a
    // span the days do not count; a fixed value keeps one key per day.
    const baseDay = changeBaseDay(cfg.days);
    const base = useSeries(cfg.scope, 30, undefined, { from: baseDay, to: baseDay }).data?.points.find((p) => p.date === baseDay);
    const delta = base ? total - base.booked : null;
    const action = useAction();
    const open = useOpenTransactions();
    const setDays = (days: 30 | 90) => {
        setCardsInCache((cs) => cs.map((c) => (c.id === card.id ? { ...c, config: { ...c.config, days } } : c)));
        void action.run(() => call(routes.updateCard, { params: { id: card.id }, body: { config: { days } } }));
    };
    return (
        <section className="hero" aria-label="Saldo">
            <div className="hero-top">
                <span className="hero-title">
                    <button className="hero-name" onClick={() => void open({ kind: "show", search: { scope: cfg.scope } })}>
                        {card.title || label}
                        <Ic icon={ChevronRight} size={15} />
                    </button>
                    {loaded && <span className="muted small">{plural(ids.length, "Konto", "Konten")}</span>}
                </span>
                <span className="card-tools">
                    <span className="seg" role="group" aria-label="Zeitraum">
                        <button aria-pressed={cfg.days === 30} onClick={() => setDays(30)}>30 Tage</button>
                        <button aria-pressed={cfg.days === 90} onClick={() => setDays(90)}>90 Tage</button>
                    </span>
                    <MenuButton items={cardMenu(card, action, cards, flags ? [{ label: "So entsteht die Prognose", run: showForecast }] : [])} label="Karte einstellen" />
                </span>
            </div>
            {/* Beside each other; the change moves below the amount where the card is too narrow for both */}
            <div className="hero-sub">
                <Loaded of={sources} what="Saldo" compact skeleton={<span className="skel skel-hero" role="status" aria-label="Wird geladen" />}>
                    {balance ? <BigAmount cents={total} className="hero-amount" /> : <p className="hero-none">{ids.length ? "Aufgelöst" : "Keine Konten"}</p>}
                </Loaded>
                {balance && delta !== null && (
                    <span className="hero-delta muted">
                        <span className={`delta ${delta >= 0 ? "" : "down"}`}>
                            <Ic icon={delta >= 0 ? ArrowUpRight : ArrowDownRight} size={14} strokeWidth={2.2} />
                            <Amt cents={delta} signed />
                        </span>
                        seit {cfg.days} Tagen
                    </span>
                )}
            </div>
            {ids.length > 0 && <BalanceChart scope={cfg.scope} days={cfg.days} height={fixed ? "fill" : 210} forecast={cfg.forecast} />}
            {ids.length > 0 && (
                <div className="fc-low">
                    <span className="legend">
                        <span><i className="lg-line" />Verlauf</span>
                        {flags && <span><i className="lg-line dashed" />Prognose{flags.withoutRest && " ohne Alltag"}</span>}
                    </span>
                    {flags && forecast && (
                        <button type="button" className="fc-link" onClick={showForecast}>
                            {lowestLabel(forecast)} <span className="amt">{lowestAmount(forecast)}</span>
                            <Ic icon={ChevronRight} size={13} />
                        </button>
                    )}
                    {flags?.stale && <span className="muted">Letzter Abruf am {dateText(flags.stale)}</span>}
                </div>
            )}
        </section>
    );
}

function RecentCard({ card }: { card: Card }) {
    const cfg = card.config as { scope: AccountScope; categoryId: number | null; pendingOnly: boolean; count: number };
    const accounts = useAccounts().data ?? [];
    const { index } = useCategoryIndex();
    const open = useOpenTransactions();
    const list = useTransactions({
        scope: cfg.scope,
        range: "all",
        category: cfg.categoryId ? String(cfg.categoryId) : "all",
        pending: cfg.pendingOnly ? "true" : undefined,
        limit: cfg.count,
    });
    // Details opened here belong to this card: once its loaded list lacks the booking, they close
    const drawer = useUi((s) => s.drawerTx);
    const [mine, setMine] = useState<number | null>(null);
    useEffect(() => {
        if (!list.data || list.isPlaceholderData || mine === null || getUi().drawerTx !== mine) return;
        if (!listHolds(mine, list.data.items)) ui.openTx(null);
    }, [list.data, list.isPlaceholderData, mine]);
    const openTx = (_e: React.MouseEvent, tx: Transaction) => {
        setMine(tx.id);
        ui.openTx(tx.id);
    };
    return (
        <section className="panel list-panel" aria-label="Letzte Umsätze">
            <div className="px-3 pt-1.5">
                <CardHead
                    card={card}
                    title={CARD_LABELS.recent}
                    extra={
                        <button className="link" onClick={() => void open({ kind: "show", search: { scope: cfg.scope, ctx: "all", cat: cfg.categoryId ? String(cfg.categoryId) : undefined, range: "all" } })}>
                            Alle Umsätze <Ic icon={ChevronRight} size={14} />
                        </button>
                    }
                />
            </div>
            <div className="card-body">
                {list.data?.items.length ? <TxList items={list.data.items} accounts={accounts} cat={index} card selectedId={drawer === mine ? drawer : null} onClick={openTx} /> : (
                    <Loaded of={[list]} what="Umsätze" rows={Math.min(cfg.count, 6)} compact>
                        <Empty icon={List} title="Noch keine Umsätze" />
                    </Loaded>
                )}
            </div>
        </section>
    );
}

/** Symbols of the accounts of a group, as many as fit, then "+3"; read out as their number. */
function AccountSymbols({ accounts }: { accounts: Account[] }) {
    const ref = useRef<HTMLElement>(null);
    const [fits, setFits] = useState(accounts.length);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const measure = () => setFits(Math.max(1, Math.floor((el.clientWidth + SYMBOL_GAP) / (SYMBOL_SIZE + SYMBOL_GAP))));
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    // "+3" takes the room of a symbol
    const shown = accounts.length <= fits ? accounts : accounts.slice(0, Math.max(1, fits - 1));
    const rest = accounts.length - shown.length;
    return (
        <small ref={ref} className="acc-syms" title={accounts.map((a) => a.name).join(", ")}>
            <span className="sr-only">{plural(accounts.length, "Konto", "Konten")}</span>
            {shown.map((a) => (
                <Tile key={a.id} icon={a.icon} color={a.color} size={11} className="ti-s" />
            ))}
            {rest > 0 && <span aria-hidden="true">+{rest}</span>}
        </small>
    );
}

const SYMBOL_SIZE = 20;
const SYMBOL_GAP = 4;

function GroupsCard({ card }: { card: Card }) {
    const cfg = card.config as unknown as GroupCardConfig;
    const groupsQuery = useGroups();
    const accountsQuery = useAccounts();
    const groups = groupsQuery.data;
    const accounts = accountsQuery.data;
    const open = useOpenTransactions();
    const root = !cfg.groupIds && cfg.rootGroupId ? groups?.find((g) => g.id === cfg.rootGroupId) : undefined;
    // Not before the accounts are there: until then every group would count as empty
    const rows = groups && accounts ? groupRows(groups, accounts, { ...cfg, rootGroupId: root?.id ?? null }) : null;
    const none = () => {
        if (cfg.groupIds && groups?.length) return "Keine Kontogruppen ausgewählt.";
        if (groups?.some((g) => g.parentId === (root?.id ?? null))) return "Keine passenden Kontogruppen.";
        return root ? "Keine Untergruppen." : "Noch keine Kontogruppen.";
    };
    return (
        <section className="panel" aria-label="Kontogruppen">
            <CardHead card={card} title={root ? root.name : CARD_LABELS.groups} />
            <div className="card-body">
                {!rows ? (
                    <Loaded of={[groupsQuery, accountsQuery]} what="Kontogruppen" rows={3} compact />
                ) : rows.length > 0 ? (
                    <div className="grp-rows">
                        {rows.map(({ group: g, accounts: accs, depth }) => (
                            <button key={g.id} className="grp-row" style={{ "--d": Math.min(depth, MAX_INDENT) } as React.CSSProperties} onClick={() => void open({ kind: "show", search: { scope: `group:${g.id}` } })}>
                                {/* Without a colour of its own a group wears iris, not grey */}
                                <Tile icon={g.icon} color={g.color === "neutral" ? "iris" : g.color} size={17} />
                                <span>
                                    <b>{g.name}</b>
                                    {accs.length === 0 || groups?.some((x) => x.parentId === g.id) ? <small>{plural(accs.length, "Konto", "Konten")}</small> : <AccountSymbols accounts={accs} />}
                                </span>
                                <BalanceAmt accounts={accs} />
                            </button>
                        ))}
                    </div>
                ) : (
                    <p className="muted small">{none()}</p>
                )}
            </div>
        </section>
    );
}

function CashflowCard({ card }: { card: Card }) {
    const cfg = card.config as { scope: AccountScope; period: Period };
    const { from, to } = periodBounds(cfg.period);
    const flow = useCashflow(cfg.scope, from, to);
    const sums = flow.data && periodFlow(cfg.period, flow.data);
    const { label } = useScopeLabel(cfg.scope);
    const open = useOpenTransactions();
    const wait = <span className="skel skel-sum" role="status" aria-label="Wird geladen" />;
    // The bookings the card adds up
    const show = (dir?: "in" | "out") => void open({ kind: "show", search: { scope: cfg.scope, ctx: "all", range: PERIOD_RANGES[cfg.period], stats: "reportable", dir }, q: sums?.query });
    return (
        <section className="panel" aria-label="Eingänge und Ausgaben">
            <CardHead
                card={card}
                title={PERIOD_LABELS[cfg.period]}
                extra={
                    <button className="link" onClick={() => show()}>
                        {PERIOD_LINKS[cfg.period]} <Ic icon={ChevronRight} size={14} />
                    </button>
                }
            />
            <div className="card-body">
                {flow.isError && !sums ? (
                    <LoadFailed what="Summen" of={[flow]} compact />
                ) : (
                    <div className="io">
                        <button title="Eingänge anzeigen" onClick={() => show("in")}>
                            <span className="io-ic in"><Ic icon={ArrowDownLeft} size={17} /></span>
                            <span className="muted small">Eingänge</span>
                            {sums ? <Amt cents={sums.income} signed as="b" /> : wait}
                        </button>
                        <button title="Ausgaben anzeigen" onClick={() => show("out")}>
                            <span className="io-ic"><Ic icon={ArrowUpRight} size={17} /></span>
                            <span className="muted small">Ausgaben</span>
                            {/* Refunds in categories of expenses may outweigh them: then the sign shows it */}
                            {sums ? <Amt cents={sums.expenses} signed={sums.expenses > 0} as="b" /> : wait}
                        </button>
                    </div>
                )}
                <p className="muted small" style={{ marginTop: 10 }}>
                    {label} · ohne Umbuchungen
                </p>
            </div>
        </section>
    );
}

function UpcomingCard({ card }: { card: Card }) {
    const cfg = card.config as { scope: AccountScope; count: number; days: number };
    const upcoming = useUpcomingOrders(cfg.scope, cfg.days, cfg.count);
    const accounts = useAccounts().data ?? [];
    const navigate = useNavigate();
    const items = upcoming.data?.items ?? [];
    const several = new Set(items.map((i) => i.accountId)).size > 1;
    const openOrder = (key: string | null) => {
        ui.openOrder(key);
        void navigate({ to: "/orders" });
    };
    return (
        <section className="panel" aria-label="Demnächst">
            <CardHead
                card={card}
                title={CARD_LABELS.upcoming}
                extra={
                    <button className="link" onClick={() => openOrder(null)}>
                        Alle Aufträge <Ic icon={ChevronRight} size={14} />
                    </button>
                }
            />
            <div className="card-body">
                {items.length > 0 ? (
                    <div className="up-list">
                        {items.map((i) => (
                            <OrderRow
                                key={`${upcomingKey(i)}:${i.date}`}
                                date={i.date}
                                name={i.payeeName}
                                details={[i.remittance, several ? (accounts.find((a) => a.id === i.accountId)?.name ?? "") : ""]}
                                due={dueText(i.date)}
                                amount={i.amount}
                                ownPayee={i.payeeAccountId !== null ? (accounts.find((a) => a.id === i.payeeAccountId)?.name ?? "") : undefined}
                                onClick={() => openOrder(upcomingKey(i))}
                            />
                        ))}
                    </div>
                ) : !upcoming.data ? (
                    <Loaded of={[upcoming]} what="Aufträge" rows={Math.min(cfg.count, 4)} compact />
                ) : (
                    <p className="muted small py-1">
                        In den nächsten {cfg.days} Tagen steht kein Dauer- oder Terminauftrag an. Aufträge kommen mit dem Abruf von der Bank.
                    </p>
                )}
            </div>
        </section>
    );
}

function CategoryCard({ card }: { card: Card }) {
    const cfg = card.config as { categoryId: number | null; scope: AccountScope; period: Period };
    const categories = useCategoryIndex();
    const { index } = categories;
    const { from, to } = periodBounds(cfg.period);
    const sumsQuery = useCategorySums(cfg.scope, from, to);
    const sums = sumsQuery.data?.sums ?? [];
    const open = useOpenTransactions();
    const c = cfg.categoryId ? index.byId.get(cfg.categoryId) : undefined;
    if (cfg.categoryId && (!categories.data || !sumsQuery.data)) {
        return (
            <section className="panel">
                <CardHead card={card} title={c?.name ?? CARD_LABELS.category} />
                <div className="card-body">
                    <Loaded of={[categories, sumsQuery]} what="Summen" rows={2} compact />
                </div>
            </section>
        );
    }
    if (!c) {
        return (
            <section className="panel">
                <CardHead card={card} title={CARD_LABELS.category} />
                <div className="card-ph card-body">
                    Noch keine Kategorie gewählt.
                    <button className="btn btn-sm justify-self-start" onClick={() => ui.open({ kind: "cardSettings", cardId: card.id })}>
                        Kategorie wählen
                    </button>
                </div>
            </section>
        );
    }
    const of = (id: number | null) => sums.find((s) => s.categoryId === id)?.amount ?? 0;
    // A subtree's sum; bookings without a category count where "Ohne Kategorie" sits
    const sumOf = (id: number) => categorySubtree(index, id).reduce((s, x) => s + of(x), 0) + (subtreeHasNone(index, id) ? of(null) : 0);
    const total = sumOf(c.id);
    // Each child stands for its whole subtree
    const kids = childRows(index, c.id)
        .map((k) => (k === "none" ? { key: "none", name: "Ohne Kategorie", v: of(null) } : { key: String(k.id), name: k.name, v: sumOf(k.id) }))
        .filter((x) => x.v !== 0)
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const max = Math.max(1, ...kids.map((x) => Math.abs(x.v)));
    return (
        <section className="panel">
            <CardHead card={card} title={c.name} />
            <div className="card-body">
                <button className="grp-row" onClick={() => void open({ kind: "show", search: { cat: String(c.id), ctx: "cat", scope: cfg.scope, range: PERIOD_RANGES[cfg.period] } })}>
                    <CatTile idx={index} id={c.id} size={15} />
                    <span>
                        <b>{PERIOD_LABELS[cfg.period]}</b>
                        <small>{c.name}{kids.length ? ` und Unterkategorien` : ""}</small>
                    </span>
                    <Amt cents={total} signed />
                </button>
                {kids.map(({ key, name, v }) => (
                    <div key={key} className="grid gap-1 mt-2">
                        <div className="small flex justify-between gap-3">
                            <span className="muted">{name}</span>
                            <Amt cents={v} signed />
                        </div>
                        <div className="limit full">
                            <span style={{ width: `${(Math.abs(v) / max) * 100}%` }} />
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

function DatesCard({ card }: { card: Card }) {
    const cfg = card.config as { scope: AccountScope; count: number; days: number };
    const groupsQuery = useGroups();
    const accountsQuery = useAccounts();
    const groups = groupsQuery.data;
    const accounts = accountsQuery.data;
    const open = useOpenTransactions();
    const items = groups && accounts ? comingDates(cfg.scope, groups, accounts, todayIso(), cfg.days, cfg.count) : null;
    // The transactions of the account or group, with its "Infos" open
    const show = (owner: ComingDate["owner"]) => {
        const view = `${owner.kind}:${owner.id}` as const;
        writeLocalSetting("txHeads", withHead(readLocalSetting("txHeads"), view, { info: true }));
        void open({ kind: "show", search: { scope: view } });
    };
    return (
        <section className="panel" aria-label="Termine">
            <CardHead card={card} title={CARD_LABELS.dates} />
            <div className="card-body">
                {!items ? (
                    <Loaded of={[groupsQuery, accountsQuery]} what="Termine" rows={Math.min(cfg.count, 4)} compact />
                ) : items.length > 0 ? (
                    <div className="up-list">
                        {items.map((d, i) => {
                            const [day, month] = chipDate(d.date);
                            return (
                                <button key={i} type="button" className="up" title={`${dateText(d.date)} · Infos von „${d.owner.name}“ zeigen`} onClick={() => show(d.owner)}>
                                    <span className="datechip">
                                        <b>{day}</b>
                                        <span>{month}</span>
                                    </span>
                                    <span className="up-main">
                                        <b>{d.key}</b>
                                        <small>
                                            <Parts>
                                                <span className="part">{d.owner.name}</span>
                                                {dueText(d.date) && <span className="part due">{dueText(d.date)}</span>}
                                            </Parts>
                                        </small>
                                    </span>
                                    {/* The amount or the current balance, both signed like the other cards */}
                                    {d.value !== null ? <Amt cents={d.value} signed className="up-amt" /> : <span />}
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <p className="muted small py-1">
                        In den nächsten {cfg.days} Tagen steht kein Termin an. Termine legst du in den Infos eines Kontos oder einer Kontogruppe an.
                    </p>
                )}
            </div>
        </section>
    );
}
