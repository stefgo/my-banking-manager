import { useEffect, useMemo, useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { Landmark } from "lucide-react";
import { dateBounds, singleAccount, todayIso, TX_LIMIT_MAX, type TxRange } from "@mbm/shared";
import { useAccounts, useCategoryIndex, useGroups, useSeries, useTransactions } from "../lib/queries";
import { readLocalSetting, writeLocalSetting } from "../lib/localSettings";
import { accountsInScope, hasBalance } from "../lib/tree";
import { truncatedText } from "../lib/format";
import { parseTxSearch, RANGE_LABELS, txViewOf, viewKeyOf, viewKind, type TxSearch } from "../lib/search";
import { showsDayBalances, txFigure, txSelection } from "../lib/txFigure";
import { ui } from "../lib/ui";
import { Empty, Hint, Kbd, NoBankAccess } from "../components/common";
import { TxList } from "../components/TxList";
import { Loaded } from "../components/Loaded";
import { listOrder } from "../components/rows";
import { NARROW_QUERY, useMedia } from "../lib/media";
import { useStickyBar } from "../lib/useStickyBar";
import { ContextHeader } from "./transactions/ContextHeader";
import { FilterBar, SearchField } from "./transactions/Toolbar";
import { PickedBar } from "./transactions/PickedBar";
import { useViewSearch } from "./transactions/useViewSearch";
import { useViewFilters } from "./transactions/useViewFilters";
import { useListSelection } from "./transactions/useListSelection";
import { useHeldFigure, useListedTx, usePeriodJump } from "./transactions/useListView";

const route = getRouteApi("/transactions");

/** Range of the list while neither the URL nor the kept filters of the view set one. */
const DEFAULT_RANGE: TxRange = "all";

export function TransactionsPage() {
    const raw = route.useSearch();
    return parseTxSearch(raw as Record<string, unknown>).view === "none" ? <NoView /> : <TransactionList />;
}

/** "Umsätze" without a last view (or one that is gone): ask to pick one instead of a list. */
function NoView() {
    const narrow = useMedia(NARROW_QUERY);
    const navigate = useNavigate();
    const accounts = useAccounts();
    // Without a list there is no selected booking
    useEffect(() => ui.openTx(null), []);
    return (
        <>
            <h1 className="sr-only">Umsätze</h1>
            <section className="panel list-panel" aria-label="Umsatzliste">
                <Loaded of={[accounts]} what="Konten">
                    {accounts.data?.length === 0 ? (
                        <NoBankAccess offline />
                    ) : (
                        <Empty
                            icon={Landmark}
                            title="Keine Ansicht gewählt"
                            text={`Wähle ${narrow ? "unter „Konten“" : "links"} ein Konto, eine Kontogruppe oder eine Kategorie, um die Umsätze zu sehen.`}
                            action={narrow ? <button className="btn btn-sm btn-primary" onClick={() => void navigate({ to: "/accounts" })}>Zu den Konten</button> : undefined}
                        />
                    )}
                </Loaded>
            </section>
        </>
    );
}

function TransactionList() {
    const raw = route.useSearch();
    // Stable while the URL stays: what depends on the view needs no list of its parts
    const search: TxSearch = useMemo(() => parseTxSearch(raw as Record<string, unknown>), [raw]);
    const range: TxRange = search.range ?? DEFAULT_RANGE;
    const accountsQuery = useAccounts();
    const accounts = accountsQuery.data ?? [];
    const groups = useGroups().data ?? [];
    const { index } = useCategoryIndex();
    const kind = viewKind(search);
    const catView = kind === "category";
    // Filters, search text and head belong to the view shown; other views keep theirs
    const viewKey = viewKeyOf(search);
    const { pinned, setFilters, togglePin } = useViewFilters(search, viewKey);
    const { q, setQ, searchText, replaceSearch, parsed, validQ, valid } = useViewSearch(viewKey, pinned);
    const toolbar = useStickyBar();

    // "Umsätze" in the navigation returns to the last view the sidebar marks (see `txHome`)
    const view = txViewOf(search);
    useEffect(() => {
        if (view && readLocalSetting("lastTxView") !== view) writeLocalSetting("lastTxView", view);
    }, [view]);

    // ---------- The list ----------

    // A date condition in the search replaces the range filter
    const dateInSearch = valid.ok && valid.hasDate;
    const listRange: TxRange = dateInSearch ? "all" : range;
    // The balance chart covers the days the search can match
    const span = useMemo(() => (valid.ok && valid.hasDate ? dateBounds(valid.query) : undefined), [valid]);
    const list = useTransactions({
        scope: search.scope,
        range: listRange,
        q: validQ || undefined,
        category: search.cat,
        dir: search.dir,
        stats: search.stats,
        limit: TX_LIMIT_MAX,
    });
    const items = useMemo(() => list.data?.items ?? [], [list.data]);
    const order = useMemo(() => listOrder(items), [items]);
    // Booked balance at the end of each day, to match the booked bookings below it (pending ones stand in
    // their own block); same request as the daily balance chart
    const series = useSeries(search.scope, 90, listRange, span);
    const balances = useMemo(() => new Map(series.data?.points.map((p) => [p.date, p.booked])), [series.data]);
    useListedTx(list);

    // ---------- Figure and chart of the head ----------

    const selection = useMemo(
        () => txSelection({ search, query: valid.ok ? valid.query : null, dateInSearch, span, range, today: todayIso() }),
        [search, valid, dateInSearch, span, range],
    );
    const hasAccounts = !catView && accountsInScope(search.scope, groups, accounts).length > 0;
    const figure = useMemo(() => txFigure({ selection, list: list.data, points: series.data?.points, hasAccounts }), [selection, list.data, series.data, hasAccounts]);
    const shownFigure = useHeldFigure(figure, catView ? `${search.scope}|${search.cat}` : search.scope, list.isPlaceholderData);
    const seriesPoints = series.data?.points;
    // With a sum in the head the chart shows the bookings it adds up
    const listed = useMemo(
        () => {
            if (shownFigure.kind !== "sum") return undefined;
            // The series ends with the newest booked booking; a pending one may be dated later
            const last = seriesPoints?.at(-1)?.date;
            return { items, from: seriesPoints?.[0]?.date, to: last && items.reduce((d, t) => (t.bookingDate > d ? t.bookingDate : d), last) };
        },
        [shownFigure.kind, items, seriesPoints],
    );
    const listView = JSON.stringify([search.scope, search.cat, validQ, search.dir, search.stats, listRange]);
    const { jump, jumpToPeriod } = usePeriodJump(listView);

    // ---------- Search and filters ----------

    const rangeSet = !dateInSearch && range !== DEFAULT_RANGE;
    // An account or category is a filter unless it is the view itself
    const scopeSet = kind !== "account" && search.scope !== "all";
    const catSet = kind !== "category" && search.cat !== "all";
    const filtersSet = scopeSet || catSet || search.dir !== "all" || search.stats !== "all" || rangeSet;
    // The search counts as soon as something is typed, also a period of own choice
    const searching = q.trim() !== "" || searchText.trim() !== "";
    // Back to the view alone: the account (or category) stays, search and filters go
    const resetAll = () => {
        if (searching) replaceSearch("");
        if (filtersSet) setFilters({ ...(scopeSet && { scope: undefined }), ...(catSet && { cat: undefined }), dir: undefined, stats: undefined, range: undefined });
    };
    // What narrows the list, for the empty list
    const narrowedBy = [
        searching && "Suche",
        scopeSet && "Konto",
        catSet && "Kategorie",
        search.dir !== "all" && "Richtung",
        search.stats !== "all" && "Auswertung",
        !dateInSearch && listRange !== "all" && `Zeitraum „${RANGE_LABELS[range]}“`,
    ].filter((x): x is string => !!x);

    // ---------- Selection and keyboard ----------

    const [catFor, setCatFor] = useState<number | null>(null);
    const [bulkCat, setBulkCat] = useState(false);
    const { picked, drawer, focus, selecting, onRowClick, onLongPress } = useListSelection(order, { onPickedCategory: () => setBulkCat(true), onRowCategory: setCatFor });
    const pickedTxs = useMemo(() => order.filter((t) => picked.has(t.id)), [order, picked]);
    useEffect(() => () => ui.clearPick(), []);
    useEffect(() => ui.clearPick(), [search.scope, search.cat, validQ, search.dir, search.stats, listRange]);

    return (
        <>
            <div className="toolbar" ref={toolbar}>
                <SearchField q={q} onType={setQ} onReplace={replaceSearch} error={parsed.ok ? null : parsed.error} />
                <FilterBar
                    search={search}
                    kind={kind}
                    range={range}
                    rangeSet={rangeSet}
                    span={span}
                    dateInSearch={dateInSearch}
                    q={q}
                    pinned={pinned}
                    setFilters={setFilters}
                    replaceSearch={replaceSearch}
                    onTogglePin={() => togglePin(q)}
                />
            </div>
            <ContextHeader
                search={search}
                range={listRange}
                span={span}
                rangeLabel={dateInSearch ? "Zeitraum aus Suche" : RANGE_LABELS[range]}
                figure={shownFigure}
                listed={listed}
                onPickPeriod={jumpToPeriod}
            />
            {list.data?.truncated && (
                <Hint>
                    {truncatedText(items.length, list.data.count)} Grenze Zeitraum, Filter oder Suche ein, um ältere zu sehen. Summe und Saldo im Kopf zählen alle.
                </Hint>
            )}
            <section className="panel list-panel" aria-label="Umsatzliste" aria-busy={list.isFetching}>
                {items.length ? (
                    <TxList
                        items={items}
                        balances={showsDayBalances(shownFigure) && hasBalance(accountsInScope(search.scope, groups, accounts)) ? balances : undefined}
                        accounts={accounts}
                        cat={index}
                        showAccount={singleAccount(search.scope) === null}
                        virtual
                        focusId={focus}
                        selectedId={drawer}
                        picked={picked}
                        catOpenFor={catFor}
                        onCatOpen={setCatFor}
                        onClick={onRowClick}
                        onLongPress={onLongPress}
                        jumpTo={jump}
                    />
                ) : !list.data || !accountsQuery.data ? (
                    <Loaded of={[list, accountsQuery]} what="Umsätze" />
                ) : accounts.length === 0 ? (
                    <NoBankAccess offline />
                ) : (
                    <Empty
                        title={searchText ? `Keine Umsätze für „${searchText}“` : "Keine Umsätze mit diesen Filtern"}
                        text={
                            (narrowedBy.length ? `Die Liste ist eingeschränkt durch: ${narrowedBy.join(", ")}. ` : "") +
                            "Probiere eine andere Schreibweise, einen längeren Zeitraum oder weniger Filter. Die Suchsyntax steht hinter dem Info-Symbol im Suchfeld."
                        }
                        action={
                            filtersSet || searching ? (
                                <button className="btn btn-sm" onClick={resetAll}>
                                    {filtersSet && searching ? "Suche und Filter zurücksetzen" : searching ? "Suche leeren" : "Filter zurücksetzen"}
                                </button>
                            ) : undefined
                        }
                    />
                )}
            </section>
            <p className="hint center">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd> bewegen · <Kbd>X</Kbd> oder <Kbd>⌘</Kbd>-Klick auswählen · Symbol oder <Kbd>C</Kbd> Kategorie · <Kbd>↵</Kbd> Details
            </p>
            <PickedBar txs={pickedTxs} all={order} selecting={selecting} categoryOpen={bulkCat} onCategoryOpen={setBulkCat} />
        </>
    );
}
