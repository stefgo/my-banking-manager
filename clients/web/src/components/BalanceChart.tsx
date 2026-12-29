import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, usePlotArea, useYAxisDomain, type MouseHandlerDataParam } from "recharts";
import type { AccountScope, TxDateBounds, TxRange } from "@mbm/shared";
import type { FlowDay } from "../lib/listFlows";
import { useFlows, useForecast, useSeries } from "../lib/queries";
import { dateText, dayLabel, fmt, monthYear, roughly, shortDate, shortEuro } from "../lib/format";
import { axisLayout, groupFlows, groupPointLabel, groupSeries, groupSums, niceScale, periodLabel, periodOf, type ChartStyle, type FlowGroupPoint, type GroupPoint, type SeriesGroup } from "../lib/seriesGroups";

type ChartPoint = { date: string; balance?: number; forecast?: number; group?: GroupPoint; income?: number; expenses?: number; net?: number; flow?: FlowGroupPoint };
/** The days a picked value covers. */
export type ChartPeriod = { from: string; to: string };
type PickHandler = (period: ChartPeriod) => void;
/** What bars and line show: the balance of the accounts, or the sum of the bookings found. */
type ChartMeasure = "balance" | "sum";

/** Room for the amounts beside the plot: enough for the longest of `values` as "−1.000.000 €". */
const axisWidth = (values: readonly number[]) => Math.max(64, Math.ceil(Math.max(0, ...values.map((v) => shortEuro(v).length)) * 6.4) + 6);
const MARGIN = { top: 8, right: 0, bottom: 0, left: 0 };
/** With a forecast: room above the plot for "Heute" at the line of today. */
const MARGIN_TODAY = { ...MARGIN, top: 24 };
const TICK = { fill: "var(--faint)", fontSize: 11 };
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Balance as an area with the Iris → Glacier line; `range` replaces `days`, a `span` with an end replaces both.
 * `height: "fill"` takes the room left in a flex column (a card of fixed height).
 * With `group` every value has its own place, as a bar or a point of the line (`chartStyle`): daily balances
 * or averages per month, quarter or year; when they do not fit, the plot scrolls sideways under a fixed amount axis.
 * `chartStyle` "flow" shows instead the income and expenses of each period as bars, their total as a line, counted as
 * the cashflow does.
 * `flows` are the bookings of a list that search or filters narrow (or of a category): bars and line then show their
 * total per day, month, quarter or year, "flow" their income and expenses.
 * `forecast` continues the line without `group` with the expected balance of the next 30 days.
 * `onPick` gets the days of the value clicked, anywhere in its column; a value of the forecast is not picked.
 */
export function BalanceChart(props: {
    scope: AccountScope;
    days?: number;
    range?: TxRange;
    span?: TxDateBounds;
    flows?: readonly FlowDay[];
    height?: number | "fill";
    forecast?: boolean;
    group?: SeriesGroup;
    chartStyle?: ChartStyle;
    onPick?: PickHandler;
}) {
    const { flows, group = "day", chartStyle = "bar", height = 210, onPick } = props;
    if (flows) return <FlowsChart flows={flows} group={group} chartStyle={chartStyle} height={height} onPick={onPick} />;
    if (chartStyle === "flow") return <CashflowChart {...props} group={group} />;
    return <BalanceSeriesChart {...props} />;
}

/** Income and expenses of the accounts per period; own transfers left out. */
function CashflowChart({
    scope,
    days = 90,
    range,
    span,
    height = 210,
    group,
    onPick,
}: {
    scope: AccountScope;
    days?: number;
    range?: TxRange;
    span?: TxDateBounds;
    height?: number | "fill";
    group: SeriesGroup;
    onPick?: PickHandler;
}) {
    const flows = useFlows(scope, days, range, span);
    return <FlowsChart flows={flows.data?.points ?? NO_FLOWS} group={group} chartStyle="flow" height={height} onPick={onPick} />;
}

const NO_FLOWS: readonly FlowDay[] = [];

/** Per period income and expenses as bars up and down with their total as a line ("flow"), or the total alone as bars or a line. */
function FlowsChart({ flows, group, chartStyle, height, onPick }: { flows: readonly FlowDay[]; group: SeriesGroup; chartStyle: ChartStyle; height: number | "fill"; onPick?: PickHandler }) {
    const id = useId().replace(/:/g, "");
    const points = useMemo<ChartPoint[]>(
        () =>
            chartStyle === "flow"
                ? groupFlows(flows, group).map((f) => ({ date: f.date, income: f.income, expenses: f.expenses, net: f.net, flow: f }))
                : groupSums(flows, group).map((g) => ({ date: g.date, balance: g.balance, group: g })),
        [flows, group, chartStyle],
    );
    const style = height === "fill" ? undefined : ({ "--ch": `${height}px` } as React.CSSProperties);
    return (
        <div className={`chart-wrap amt ${onPick ? "pick" : ""}`} style={style}>
            {points.length > 0 && <ScrollingChart id={id} points={points} group={group} chartStyle={chartStyle} measure="sum" onPick={onPick} />}
        </div>
    );
}

function BalanceSeriesChart({
    scope,
    days = 90,
    range,
    span,
    height = 210,
    forecast = false,
    group,
    chartStyle = "bar",
    onPick,
}: {
    scope: AccountScope;
    days?: number;
    range?: TxRange;
    span?: TxDateBounds;
    height?: number | "fill";
    forecast?: boolean;
    group?: SeriesGroup;
    chartStyle?: ChartStyle;
    onPick?: PickHandler;
}) {
    const series = useSeries(scope, days, range, span);
    const forecastQuery = useForecast(scope, forecast && !group);
    const expected = forecastQuery.data;
    // Past and forecast are drawn in one sweep: the past waits for its forecast, but not for one that fails
    const waiting = forecast && !group && forecastQuery.isPending && forecastQuery.failureCount === 0;
    // Once drawn, new data and a new size show at once: animated one by one, past and forecast would part where they meet
    const drawKey = [scope, days, range, span?.from, span?.to].join("|");
    const [drawnKey, setDrawnKey] = useState<string>();
    // A new function would start the animation over
    const onDrawn = useCallback(() => setDrawnKey(drawKey), [drawKey]);
    const animate = drawnKey !== drawKey && !reducedMotion();
    const id = useId().replace(/:/g, "");
    const points = useMemo<ChartPoint[]>(() => {
        // The booked balance, as beside the chart; the forecast adds the pending bookings
        const past = (series.data?.points ?? []).map((p) => ({ date: p.date, balance: p.booked }));
        if (group && group !== "day") return groupSeries(past, group).map((g) => ({ date: g.date, balance: g.balance, group: g }));
        const last = past.at(-1);
        // Only a forecast that starts where the line ends: after a fetch one of the two may be newer
        if (group || !forecast || !expected?.points.length || last?.date !== expected.start.date || last.balance !== expected.start.balance) return past;
        // It continues the line: its first point is the last day of the past
        return [...past.slice(0, -1), { ...last, forecast: last.balance }, ...expected.points.map((p): ChartPoint => ({ date: p.date, forecast: p.balance }))];
    }, [series.data, expected, forecast, group]);
    const amounts = useMemo(() => axisWidth(points.map((p) => p.balance ?? p.forecast ?? 0)), [points]);
    const hasForecast = points.some((p) => p.forecast !== undefined);
    const style = height === "fill" ? undefined : ({ "--ch": `${height}px` } as React.CSSProperties);

    if (group) {
        return (
            <div className={`chart-wrap amt ${onPick ? "pick" : ""}`} style={style}>
                {points.length > 0 && <ScrollingChart id={id} points={points} group={group} chartStyle={chartStyle} onPick={onPick} />}
            </div>
        );
    }

    // Over more than about a year the axis shows months with the year
    const tick = points.length > 400 ? monthYear : shortDate;
    return (
        <div className={`chart-wrap amt ${height === "fill" ? "fill" : ""} ${onPick ? "pick" : ""}`} style={style}>
            {points.length > 0 && !waiting && (
                <ResponsiveContainer width="100%" height="100%">
                    {/* No accessibility layer: it makes the chart a tab stop (tabIndex 0) that takes focus on click */}
                    <AreaChart key={drawKey} data={points} margin={hasForecast ? MARGIN_TODAY : MARGIN} accessibilityLayer={false} onClick={onPick && pickFrom(points, "day", onPick)}>
                        {chartDefs(id)}
                        <ZeroGradient id={id} />
                        <CartesianGrid vertical={false} stroke="var(--line-soft)" />
                        <XAxis dataKey="date" tickFormatter={tick} tickLine={false} axisLine={false} minTickGap={40} tick={TICK} />
                        <YAxis orientation="right" tickFormatter={shortEuro} tickLine={false} axisLine={false} width={amounts} domain={["auto", "auto"]} tick={TICK} />
                        {chartTooltip("day", { stroke: "var(--faint)" })}
                        {balanceArea(id, "day", "z", animate, onDrawn)}
                        {hasForecast && forecastArea(id, animate)}
                        {/* Where the balance turns negative, if it does */}
                        <ReferenceLine y={0} ifOverflow="discard" stroke="var(--faint)" strokeOpacity={0.6} strokeWidth={1} />
                        {hasForecast && (
                            <ReferenceLine
                                x={series.data?.points.at(-1)?.date}
                                stroke="var(--faint)"
                                strokeOpacity={0.6}
                                strokeWidth={1}
                                label={{ value: "Heute", position: "top", fill: "var(--muted)", fontSize: TICK.fontSize, fontWeight: 500 }}
                            />
                        )}
                    </AreaChart>
                </ResponsiveContainer>
            )}
        </div>
    );
}

/** Bars or a line with fixed room per value in a sideways scroller, the amount axis beside it; starts at the newest value. */
function ScrollingChart({
    id,
    points,
    group,
    chartStyle,
    measure = "balance",
    onPick,
}: {
    id: string;
    points: ChartPoint[];
    group: SeriesGroup;
    chartStyle: ChartStyle;
    measure?: ChartMeasure;
    onPick?: PickHandler;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const [box, setBox] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el) return;
        // The content box leaves out a scrollbar that takes room
        const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Narrow values name only some of them (days the 1st and 15th, months each quarter, quarters each year)
    const { slot, edge, sparse, tick: tickText } = useMemo(() => axisLayout(group, points.map((p) => p.date)), [group, points]);
    const radius: [number, number, number, number] = sparse ? [2, 2, 0, 0] : [4, 4, 0, 0];
    const width = Math.max(box.width, points.length * slot + 2 * edge);
    // A low chart gets fewer lines, so that every one of them keeps its amount
    const lines = Math.min(5, Math.max(3, Math.floor(box.height / 40)));
    const scale = useMemo(() => {
        const values = points.flatMap((p) => [p.balance, p.income, p.expenses, p.net]).filter((v): v is number => v !== undefined);
        // Bars stand on zero: their scale always holds it
        return chartStyle === "line" ? niceScale(Math.min(...values), Math.max(...values), lines) : niceScale(Math.min(0, ...values), Math.max(0, ...values), lines);
    }, [points, chartStyle, lines]);

    const amounts = axisWidth(scale.ticks);

    // Show the newest values whenever the grouping or the period changes
    const ready = box.width > 0;
    const endKey = `${group}|${chartStyle}|${points.length}|${points[0]?.date}|${points.at(-1)?.date}`;
    useLayoutEffect(() => {
        const el = scroller.current;
        if (el && ready) el.scrollLeft = el.scrollWidth;
    }, [endKey, ready, width]);

    const chartHeight = Math.max(0, box.height);
    const size = { width, height: chartHeight, data: points, margin: MARGIN, accessibilityLayer: false, onClick: onPick && pickFrom(points, group, onPick) };
    // Bars fill their band; points of the line sit in the middle of their room
    const pad = chartStyle === "line" ? edge + slot / 2 : edge;
    const xAxis = <XAxis dataKey="date" tickFormatter={tickText} tickLine={false} axisLine={false} interval={0} padding={{ left: pad, right: pad }} tick={TICK} />;
    const yAxis = <YAxis hide domain={scale.domain} ticks={scale.ticks} allowDataOverflow />;
    // Thin dim lines at the values of the amount axis, behind the values
    const grid = <CartesianGrid vertical={false} horizontalValues={scale.ticks} stroke="var(--line-soft)" strokeWidth={1} />;
    const zero = scale.domain[0] < 0 && scale.domain[1] > 0 && <ReferenceLine y={0} stroke="var(--faint)" />;
    return (
        <div className="chart-scroll-wrap" style={{ "--axis": `${amounts}px` } as React.CSSProperties}>
            <div className="chart-scroll" ref={scroller}>
                {ready && chartHeight > 0 && chartStyle === "line" && (
                    <AreaChart {...size}>
                        {chartDefs(id)}
                        {xAxis}
                        {yAxis}
                        {grid}
                        {chartTooltip(group, { stroke: "var(--faint)" }, measure)}
                        {zero}
                        {balanceArea(id, group)}
                    </AreaChart>
                )}
                {ready && chartHeight > 0 && chartStyle === "flow" && (
                    <ComposedChart {...size} barCategoryGap="10%" maxBarSize={47} stackOffset="sign">
                        {chartDefs(id)}
                        {xAxis}
                        {yAxis}
                        {grid}
                        {flowTooltip(group)}
                        {zero}
                        {(["income", "expenses"] as const).map((key) => (
                            <Bar key={key} dataKey={key} stackId="f" radius={radius} fill={key === "income" ? "var(--pos)" : "var(--faint)"} isAnimationActive={!reducedMotion()}>
                                {points.map((p) => (
                                    // A period cut by the range (the running month) paler
                                    <Cell key={p.date} fillOpacity={p.flow?.partial ? 0.45 : 0.85} />
                                ))}
                            </Bar>
                        ))}
                        <Line
                            type="monotone"
                            dataKey="net"
                            stroke={`url(#s${id})`}
                            strokeWidth={2.4}
                            isAnimationActive={!reducedMotion()}
                            dot={false}
                            activeDot={{ r: 5, fill: "var(--glacier)", stroke: "var(--surface)", strokeWidth: 2 }}
                        />
                    </ComposedChart>
                )}
                {ready && chartHeight > 0 && chartStyle === "bar" && (
                    <BarChart {...size} barCategoryGap="10%" maxBarSize={47}>
                        {chartDefs(id)}
                        {xAxis}
                        {yAxis}
                        {grid}
                        {chartTooltip(group, { fill: "var(--hover)" }, measure)}
                        {zero}
                        <Bar dataKey="balance" stackId="b" radius={radius} isAnimationActive={!reducedMotion()}>
                            {points.map((p) => (
                                // Negative values hang below zero; red is kept for real problems. A period cut by the range (the running month) paler
                                <Cell key={p.date} fill={`url(#s${id})`} fillOpacity={p.group?.partial ? 0.5 : 1} />
                            ))}
                        </Bar>
                    </BarChart>
                )}
            </div>
            <div className="chart-axis" aria-hidden="true">
                {ready && chartHeight > 0 && (
                    // Same height, margins and x-axis room as the plot, so the ticks line up with it
                    <BarChart width={amounts} height={chartHeight} data={points} margin={MARGIN} accessibilityLayer={false}>
                        <XAxis dataKey="date" tick={false} tickLine={false} axisLine={false} />
                        <YAxis orientation="right" tickFormatter={shortEuro} tickLine={false} axisLine={false} width={amounts} domain={scale.domain} ticks={scale.ticks} tick={TICK} />
                        <Bar dataKey={chartStyle === "flow" ? "net" : "balance"} fill="none" isAnimationActive={false} />
                    </BarChart>
                )}
            </div>
        </div>
    );
}

/** Click handler of a chart: the whole period of the value under the pointer, none for a value of the forecast. */
function pickFrom(points: readonly ChartPoint[], group: SeriesGroup, onPick: PickHandler) {
    return (state: MouseHandlerDataParam) => {
        const p = state.activeTooltipIndex == null ? undefined : points[Number(state.activeTooltipIndex)];
        if (!p || (p.balance === undefined && !p.flow)) return;
        if (group === "day") return onPick({ from: p.date, to: p.date });
        const { start, end } = periodOf(p.date, group);
        onPick({ from: start, to: end });
    };
}

/** Strongest tint of the fill. */
const TINT = 0.34;

/** `z`: the fill between a line and zero, transparent at zero, shared by past and forecast so that they meet. */
function ZeroGradient({ id }: { id: string }) {
    const plot = usePlotArea();
    const domain = useYAxisDomain();
    if (!plot || !domain) return null;
    const [low, high] = [Number(domain[0]), Number(domain.at(-1))];
    if (!(high > low)) return null;
    // Outside the plot, the edge next to zero stands for it
    const zero = Math.min(1, Math.max(0, high / (high - low)));
    // The same amount above and below zero is equally strong
    const tintAt = (part: number) => (TINT * Math.abs(part - zero)) / Math.max(zero, 1 - zero);
    return (
        <defs>
            <linearGradient id={`z${id}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={plot.y} y2={plot.y + plot.height}>
                {[0, zero, 1].map((part, i) => (
                    <stop key={i} offset={part} stopColor="var(--act)" stopOpacity={tintAt(part)} />
                ))}
            </linearGradient>
        </defs>
    );
}

// Plain functions, not components: Recharts reads its own elements among the chart's children

function chartDefs(id: string) {
    return (
        <defs>
            {/* Measured on the chart, not the line: a flat line has no height and would not be painted at all */}
            <linearGradient id={`s${id}`} gradientUnits="userSpaceOnUse" x1="0%" y1="0" x2="100%" y2="0">
                <stop offset="0%" stopColor="var(--act)" />
                <stop offset="100%" stopColor="var(--glacier)" />
            </linearGradient>
            <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--act)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--act)" stopOpacity={0} />
            </linearGradient>
        </defs>
    );
}

/** Tooltip of bars and line: a sum names its period alone, an average with "Ø". */
function chartTooltip(group: SeriesGroup, cursor: React.SVGProps<SVGElement>, measure: ChartMeasure = "balance") {
    return (
        <Tooltip
            cursor={cursor}
            content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as ChartPoint | undefined) : undefined;
                if (!p) return null;
                const label = p.group && group !== "day" ? (measure === "sum" ? periodLabel(p.group, group) : groupPointLabel(p.group, group)) : p.balance === undefined ? `${dateText(p.date)} · Prognose` : dayLabel(p.date);
                return (
                    <div className="chart-tip">
                        <span className="muted">{label}</span>
                        <b className="amt">{p.balance === undefined && p.forecast !== undefined ? `ca. ${roughly(p.forecast)}` : fmt(p.balance ?? 0)}</b>
                    </div>
                );
            }}
        />
    );
}

function flowTooltip(group: SeriesGroup) {
    return (
        <Tooltip
            cursor={{ fill: "var(--hover)" }}
            content={({ active, payload }) => {
                const f = active ? (payload?.[0]?.payload as ChartPoint | undefined)?.flow : undefined;
                if (!f) return null;
                return (
                    <div className="chart-tip">
                        <span className="muted">{group === "day" ? dayLabel(f.date) : periodLabel(f, group)}</span>
                        <dl className="chart-tip-rows">
                            <dt>Eingänge</dt>
                            <dd className="pos">{fmt(f.income)}</dd>
                            <dt>Ausgaben</dt>
                            <dd>{fmt(f.expenses)}</dd>
                            <dt>Saldo</dt>
                            <dd>
                                <b>{fmt(f.net)}</b>
                            </dd>
                        </dl>
                    </div>
                );
            }}
        />
    );
}

/** `fill`: the gradient of the area; it always reaches to the zero line, or to the edge next to it. */
function balanceArea(id: string, group: SeriesGroup, fill = "f", animate = !reducedMotion(), onDrawn?: () => void) {
    return (
        <Area
            type="monotone"
            dataKey="balance"
            stroke={`url(#s${id})`}
            strokeWidth={2.4}
            fill={`url(#${fill}${id})`}
            fillOpacity={fill === "f" ? undefined : 1}
            isAnimationActive={animate}
            onAnimationEnd={onDrawn}
            // Averages are few: each one gets a visible point
            dot={group === "day" ? false : { r: 3, fill: "var(--glacier)", stroke: "var(--surface)", strokeWidth: 1.5 }}
            activeDot={{ r: 5, fill: "var(--glacier)", stroke: "var(--surface)", strokeWidth: 2 }}
        />
    );
}

// Every area spans all days, the past ones of the forecast without a value. Revealed with the same timing (the default),
// they are uncovered by one edge that moves from the first day to the last.

/**
 * Continues the balance in its colors, through the balance of every day and without swinging beyond it; its fill is
 * the same gradient at half strength, so that past and forecast part at the line of today.
 */
function forecastArea(id: string, animate: boolean) {
    return (
        <Area
            type="monotone"
            dataKey="forecast"
            stroke={`url(#s${id})`}
            strokeWidth={2}
            strokeDasharray="6 5"
            fill={`url(#z${id})`}
            fillOpacity={0.45}
            isAnimationActive={animate}
            activeDot={{ r: 5, fill: "var(--glacier)", stroke: "var(--surface)", strokeWidth: 2 }}
        />
    );
}
