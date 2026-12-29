// The list of bookings: pending ones bundled on top under "Vorgemerkt", booked ones by month, the day in the margin
// of its first booking. Wide lists show columns (container queries in app.css).
// Long lists are virtualized against the window scroll.

import { Fragment, memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Check, Link2 } from "lucide-react";
import { routes, type Account, type Transaction } from "@mbm/shared";
import { can, HIDDEN_ACCOUNT } from "../lib/rights";
import { call } from "../lib/api";
import { useAction, type useCategoryIndex } from "../lib/queries";
import { categoryColor, categoryPath, type CategoryIndex } from "../lib/tree";
import { dateText, dayLabel, marginDay, fmt, fmtSigned, shownParty, shownPurpose } from "../lib/format";
import { hasLinkSymbol, linkTitle } from "../lib/counter";
import { ui } from "../lib/ui";
import { Parts } from "./common";
import { Ic, Sym, Tile } from "./icons";
import { Picker } from "./pickers";
import { useCategoryItems } from "./pickItems";
import { buildDayRows, buildRows, dayRowAtOrBefore, type DayRow, type ListRow } from "./rows";
import { Tip } from "./Tip";

interface RowProps {
    idx: CategoryIndex;
    /** Account of the counter booking, for the link symbol. */
    counterName?: string;
    /** The booking with its day in the margin. */
    row: DayRow;
    /** May the user edit the account of the booking? */
    canEdit: boolean;
    /** Names the account; off in the list of a single one. */
    account?: Account;
    /** The short list on a card: its parts wrap and it has no columns. */
    card: boolean;
    focused: boolean;
    selected: boolean;
    picked: boolean;
    catOpen: boolean;
    onCatOpen: (open: boolean) => void;
    onClick: (e: React.MouseEvent, tx: Transaction) => void;
    onLongPress?: (tx: Transaction) => void;
    catItems: ReturnType<typeof useCategoryItems>;
}

/** Holding a finger still this long on a row starts picking (touch and pen only). */
const LONG_PRESS_MS = 500;

export const TxRow = memo(function TxRow({ row, idx, counterName, canEdit, account, card, focused, selected, picked, catOpen, onCatOpen, onClick, onLongPress, catItems }: RowProps) {
    const { tx, inPending } = row;
    const action = useAction();
    // A long press picks the row; the click that follows it must not open the details
    const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
    const endPress = () => {
        if (press.current && !press.current.fired) {
            clearTimeout(press.current.timer);
            press.current = null;
        }
    };
    const c = tx.categoryId !== null ? idx.byId.get(tx.categoryId) : undefined;
    const party = shownParty(tx);
    const purpose = shownPurpose(tx);
    const name = party || purpose || "—";
    const details = [
        { key: "category", text: c ? c.name : "Ohne Kategorie", warn: !c },
        ...(tx.isReturn || tx.returnedById !== null ? [{ key: "return", text: tx.isReturn ? "Rückbuchung" : "zurückgegeben", warn: false }] : []),
        ...(purpose && party ? [{ key: "purpose", text: purpose, warn: false }] : []),
    ];
    return (
        <div
            className={`tx ${card && row.booked ? "booked" : ""} ${!card && row.day && !row.top ? "opens" : ""} ${tx.status === "pending" ? "pending" : ""} ${tx.unread ? "is-new" : ""} ${selected ? "sel" : ""} ${picked ? "is-picked" : ""} ${focused ? "focus" : ""}`}
            data-tx={tx.id}
            onClick={(e) => {
                const long = press.current?.fired;
                press.current = null;
                if (!long) onClick(e, tx);
            }}
            // Shift+click picks a range of rows; the browser would also select the text between them
            onMouseDown={(e) => e.shiftKey && e.preventDefault()}
            onPointerDown={(e) => {
                if (!onLongPress || e.pointerType === "mouse") return;
                const timer = window.setTimeout(() => {
                    if (!press.current) return;
                    press.current.fired = true;
                    onLongPress(tx);
                }, LONG_PRESS_MS);
                press.current = { timer, x: e.clientX, y: e.clientY, fired: false };
            }}
            onPointerMove={(e) => {
                const p = press.current;
                if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) endPress();
            }}
            onPointerUp={endPress}
            onPointerCancel={endPress}
            // The system menu of a long press would cover the row
            onContextMenu={(e) => press.current && e.preventDefault()}
        >
            <span className="tx-day">
                {row.day && (
                    <>
                        <span className="sr-only">{dayLabel(row.day)}</span>
                        <b aria-hidden="true">{marginDay(row.day)[0]}</b>
                        {/* Below the head of its month a day needs no month */}
                        <span aria-hidden="true">{marginDay(row.day, card || inPending ? undefined : row.day)[1]}</span>
                    </>
                )}
            </span>
            {canEdit ? <Picker
                open={catOpen}
                onOpenChange={onCatOpen}
                items={catItems}
                value={tx.categoryId === null ? "none" : String(tx.categoryId)}
                placeholder="Kategorie suchen …"
                onPick={(v) =>
                    void action.run(() => call(routes.assignCategory, { body: { ids: [tx.id], categoryId: v === "none" ? null : Number(v) } }), { topics: ["transactions", "categories"] })
                }
                trigger={
                    <Tip label={`${c ? `${categoryPath(idx, c.id)} · ` : ""}Kategorie wählen`} keys="category">
                        <button
                            className={`av ${c ? `k-${categoryColor(idx, c.id)}` : "none"} ${picked ? "picked" : ""}`}
                            aria-label="Kategorie wählen"
                            onClick={(e) => e.stopPropagation()}
                            style={c ? ({ "--c": `var(--p-${categoryColor(idx, c.id)})` } as React.CSSProperties) : undefined}
                        >
                            {picked ? <Ic icon={Check} size={16} strokeWidth={2.4} /> : c ? <Sym name={c.icon} size={17} /> : "?"}
                        </button>
                    </Tip>
                }
            /> : (
                <span className={`av ${c ? `k-${categoryColor(idx, c.id)}` : "none"} ${picked ? "picked" : ""}`} title={c ? categoryPath(idx, c.id) : "Ohne Kategorie"} style={c ? ({ "--c": `var(--p-${categoryColor(idx, c.id)})` } as React.CSSProperties) : undefined}>
                    {picked ? <Ic icon={Check} size={16} strokeWidth={2.4} /> : c ? <Sym name={c.icon} size={17} /> : "?"}
                </span>
            )}
            <span className="tx-main">
                <span className={`tx-name ${hasLinkSymbol(tx) ? "has-link" : ""}`}>
                    {tx.unread && (
                        <span className="new-dot" title="Neu">
                            <span className="sr-only">Neu: </span>
                        </span>
                    )}
                    <span className="tx-name-t">{name}</span>
                    {hasLinkSymbol(tx) && (
                        <span className="tx-link" title={linkTitle(tx, counterName)}>
                            <Ic icon={Link2} size={13} aria-hidden />
                            <span className="sr-only"> {linkTitle(tx, counterName)}</span>
                        </span>
                    )}
                    {tx.status === "pending" && !inPending && <span className="pill">vorgemerkt</span>}
                    {tx.original && (
                        <span className="pill" title={`Ursprünglich ${fmtSigned(tx.original.amount)} am ${dateText(tx.original.bookingDate)}`}>
                            geändert
                        </span>
                    )}
                </span>
                {card ? (
                    <Parts className="tx-sub">
                        {inPending && <span className="part">Vorgemerkt</span>}
                        {account && <TxAccount account={account} className="part" />}
                        {details.map((d) => (
                            <span key={d.key} className={`part ${d.warn ? "warn-text" : ""}`}>{d.text}</span>
                        ))}
                    </Parts>
                ) : (
                    <span className="tx-sub">
                        {account && (
                            <>
                                <TxAccount account={account} />
                                <span className="sep">·</span>
                            </>
                        )}
                        <span className="tx-rest">
                            {details.map((d, i) => (
                                <Fragment key={d.key}>
                                    {i > 0 && <span className="sep">·</span>}
                                    <span className={d.warn ? "warn-text" : undefined}>{d.text}</span>
                                </Fragment>
                            ))}
                        </span>
                    </span>
                )}
            </span>
            <span className="tx-end">
                <span className={`amt ${tx.amount > 0 ? "pos" : ""}`}>{fmtSigned(tx.amount)}</span>
                {row.balance !== undefined && (
                    <span className={`tx-note ${row.balance < 0 ? "neg" : ""}`} title="Saldo am Ende des Tages, ohne vorgemerkte Umsätze">
                        <span className="sr-only">Saldo </span>
                        <span className="amt">{fmt(row.balance)}</span>
                    </span>
                )}
                {row.daySum !== undefined && <span className="tx-note">Tag <span className="amt">{fmtSigned(row.daySum)}</span></span>}
            </span>
        </div>
    );
});

function TxAccount({ account, className = "" }: { account: Account; className?: string }) {
    return (
        <span className={`tx-account ${className}`}>
            <Tile icon={account.icon} color={account.color} size={11} className="ti-s" />
            <span>{account.name}</span>
        </span>
    );
}

export interface TxListProps {
    items: Transaction[];
    /** Booked balance at the end of each day, shown at the first booking of the day. */
    balances?: ReadonlyMap<string, number>;
    accounts: Account[];
    cat: ReturnType<typeof useCategoryIndex>["index"];
    /** Names the account of each booking; off for the list of a single account. */
    showAccount?: boolean;
    focusId?: number | null;
    selectedId?: number | null;
    picked?: ReadonlySet<number>;
    catOpenFor?: number | null;
    onCatOpen?: (id: number | null) => void;
    onClick?: (e: React.MouseEvent, tx: Transaction) => void;
    onLongPress?: (tx: Transaction) => void;
    virtual?: boolean;
    /** The short list on a card of the overview: no heads, no columns. */
    card?: boolean;
    /** Scrolls to the newest booked day on or before `to` (a period picked in the chart); a new `n` scrolls again. */
    jumpTo?: { to: string; n: number } | null;
}

/** Glides to a picked period, unless the system asks for less motion. */
const glide = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** Scroll padding of the page: the height of the sticky bars above the list. */
const stickyTop = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;

export function TxList({ items, balances, accounts, cat, showAccount = true, focusId = null, selectedId = null, picked, catOpenFor = null, onCatOpen, onClick, onLongPress, virtual = false, card = false, jumpTo = null }: TxListProps) {
    const rows = useMemo(() => (card ? [] : buildRows(items, balances)), [card, items, balances]);
    const cardRows = useMemo(() => (card ? buildDayRows(items) : []), [card, items]);
    const byId = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
    const catItems = useCategoryItems({ none: true });
    const [localOpen, setLocalOpen] = useState<number | null>(null);
    const openFor = onCatOpen ? catOpenFor : localOpen;
    const setOpen = onCatOpen ?? setLocalOpen;
    const click = onClick ?? ((_e: React.MouseEvent, tx: Transaction) => ui.openTx(tx.id));

    const booking = (r: DayRow) => (
        <TxRow
            key={r.tx.id}
            row={r}
            idx={cat}
            counterName={r.tx.counter === null ? undefined : (byId.get(r.tx.counter.accountId)?.name ?? HIDDEN_ACCOUNT)}
            canEdit={can(byId.get(r.tx.accountId), "edit")}
            account={showAccount ? byId.get(r.tx.accountId) : undefined}
            card={card}
            focused={focusId === r.tx.id}
            selected={selectedId === r.tx.id}
            picked={picked?.has(r.tx.id) ?? false}
            catOpen={openFor === r.tx.id}
            onCatOpen={(o) => setOpen(o ? r.tx.id : null)}
            onClick={click}
            onLongPress={onLongPress}
            catItems={catItems}
        />
    );
    if (card) return <div className="txlist">{cardRows.map(booking)}</div>;

    const render = (r: ListRow) =>
        r.type === "head" ? (
            <div className={`tx-head ${r.first ? "" : "next"}`} data-row={r.key}>
                <span className="tx-head-t">
                    {r.label}
                    {r.sum !== undefined && <span className="amt">{fmtSigned(r.sum)}</span>}
                </span>
                {/* Only seen where the list has columns */}
                {r.first && (
                    <>
                        {showAccount && <span className="tx-h acc">Konto</span>}
                        <span className="tx-h rest">Kategorie und Zweck</span>
                        <span className="tx-h sum">Betrag</span>
                        {balances && <span className="tx-h bal">Saldo</span>}
                    </>
                )}
            </div>
        ) : (
            booking(r)
        );

    const className = `txlist cols ${showAccount ? "several" : ""} ${balances ? "" : "no-bal"}`;
    if (!virtual || rows.length < 150) return <PlainRows className={className} rows={rows} render={render} jumpTo={jumpTo} />;
    return <VirtualRows className={className} rows={rows} render={render} focusId={focusId} jumpTo={jumpTo} />;
}

interface RowsProps {
    className: string;
    rows: ListRow[];
    render: (r: ListRow) => React.ReactNode;
    jumpTo: TxListProps["jumpTo"];
}

function PlainRows({ className, rows, render, jumpTo }: RowsProps) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (!jumpTo) return;
        const row = rows[dayRowAtOrBefore(rows, jumpTo.to)];
        // The scroll padding keeps the day clear of the sticky bars, the scroll margin of a booking of the head of its month
        if (row) ref.current?.querySelector(row.type === "head" ? `[data-row="${row.key}"]` : `[data-tx="${row.tx.id}"]`)?.scrollIntoView({ block: "start", behavior: glide() });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jumpTo]);
    // Each month in a block of its own: its head sticks as long as the month is in sight
    const blocks: ListRow[][] = [];
    for (const r of rows) {
        if (r.type === "head") blocks.push([r]);
        else blocks.at(-1)!.push(r);
    }
    return (
        <div className={className} ref={ref}>
            {blocks.map((block) => (
                <div key={block[0]!.key}>
                    {block.map((r) => (
                        <Fragment key={r.key}>{render(r)}</Fragment>
                    ))}
                </div>
            ))}
        </div>
    );
}

/** Heights before a row is measured. */
const HEAD_HEIGHT = 43;
const ROW_HEIGHT = { columns: 52, lines: 55 };
/** From this width of the panel the bookings show columns side by side, as in app.css (.txlist.cols). */
const COLUMNS_FROM = { one: 840, several: 940 };

function VirtualRows({ className, rows, render, focusId, jumpTo }: RowsProps & { focusId: number | null }) {
    const ref = useRef<HTMLDivElement>(null);
    const [margin, setMargin] = useState(0);
    const [columns, setColumns] = useState(false);
    const from = className.includes("several") ? COLUMNS_FROM.several : COLUMNS_FROM.one;
    // The booking at the top edge while the layout changes, to hold it there
    const anchor = useRef<{ index: number; offset: number } | null>(null);
    // The content above the list changes height, for example when the details panel narrows the page
    useLayoutEffect(() => {
        const list = ref.current;
        if (!list) return;
        const update = () => {
            setMargin(list.getBoundingClientRect().top + window.scrollY);
            setColumns((list.closest(".list-panel")?.clientWidth ?? 0) + 2 >= from);
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(list.closest("main") ?? document.body);
        return () => observer.disconnect();
    }, [from]);
    // Keep the focused booking in view while moving with J/K: clear of the sticky bars and the head of its month
    const focusIndex = focusId === null ? -1 : rows.findIndex((r) => r.type === "tx" && r.tx.id === focusId);
    // Scrolling to a head puts it at the top, a booking keeps room for the head above it
    const [target, setTarget] = useState<"head" | "tx" | null>(null);
    const [seen, setSeen] = useState({ jumpTo, focusIndex });
    if (seen.jumpTo !== jumpTo || seen.focusIndex !== focusIndex) {
        setSeen({ jumpTo, focusIndex });
        const jumped = !!jumpTo && seen.jumpTo !== jumpTo;
        setTarget(jumped ? (rows[dayRowAtOrBefore(rows, jumpTo.to)]?.type ?? null) : focusIndex >= 0 ? "tx" : null);
    }
    const padStart = useMemo(() => (target === null ? 0 : stickyTop() + (target === "tx" ? HEAD_HEIGHT : 0)), [target, jumpTo, focusIndex]); // eslint-disable-line react-hooks/exhaustive-deps
    const v = useWindowVirtualizer({
        count: rows.length,
        estimateSize: (i) => (rows[i]!.type === "head" ? HEAD_HEIGHT : columns ? ROW_HEIGHT.columns : ROW_HEIGHT.lines),
        overscan: 12,
        scrollMargin: margin,
        scrollPaddingStart: padStart,
        getItemKey: (i) => rows[i]!.key,
    });
    // Columns or two lines: every height measured so far is void
    const laidOut = useRef(columns);
    useLayoutEffect(() => {
        if (laidOut.current === columns) return;
        laidOut.current = columns;
        const at = anchor.current;
        v.measure();
        const start = at && v.getOffsetForIndex(at.index, "start")?.[0];
        if (at && start != null) window.scrollTo({ top: start + padStart + at.offset });
    }, [columns, padStart, v]);
    useLayoutEffect(() => {
        const onScroll = () => {
            const top = window.scrollY + stickyTop();
            const item = top > margin ? v.getVirtualItemForOffset(top) : undefined;
            anchor.current = item ? { index: item.index, offset: window.scrollY - item.start } : null;
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, [margin, v]);
    useLayoutEffect(() => {
        if (focusIndex >= 0) v.scrollToIndex(focusIndex, { align: "auto" });
    }, [focusIndex, v]);
    // A period picked in the chart: its newest day at the top
    useLayoutEffect(() => {
        if (!jumpTo) return;
        const row = dayRowAtOrBefore(rows, jumpTo.to);
        if (row >= 0) v.scrollToIndex(row, { align: "start", behavior: glide() });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jumpTo]);
    const items = v.getVirtualItems();
    const heads = useMemo(() => rows.flatMap((r, i) => (r.type === "head" ? [i] : [])), [rows]);
    const end = v.getTotalSize();
    // The months in sight, each a box over its rows in which its head sticks
    const months = heads
        .map((index, n) => ({ index, next: heads[n + 1] ?? rows.length }))
        .filter((m) => items.length > 0 && m.index <= items.at(-1)!.index && m.next > items[0]!.index);
    const startOf = (i: number) => (i < rows.length ? v.measurementsCache[i]!.start - margin : end);
    return (
        <div ref={ref} className={`${className} vlist`} style={{ height: end }}>
            {months.map((m) => (
                <div key={rows[m.index]!.key} className="vmonth" style={{ top: startOf(m.index), height: startOf(m.next) - startOf(m.index) }}>
                    <div className="vhead" data-index={m.index} ref={v.measureElement}>
                        {render(rows[m.index]!)}
                    </div>
                </div>
            ))}
            {items
                .filter((it) => rows[it.index]!.type === "tx")
                .map((it) => (
                    <div key={it.key} className="vrow" data-index={it.index} ref={v.measureElement} style={{ transform: `translateY(${it.start - margin}px)` }}>
                        {render(rows[it.index]!)}
                    </div>
                ))}
        </div>
    );
}
