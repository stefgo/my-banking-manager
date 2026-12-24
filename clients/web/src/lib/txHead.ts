import { z } from "zod";
import { MAX_KEPT_VIEWS, TxViewKey, withView } from "./search";
import { CHART_STYLE_IDS, SERIES_GROUP_IDS } from "./seriesGroups";

/** What the head of the transaction list shows; each view (see `TxViewKey`) has its own. */
export const TxHead = z.object({
    /** "Verlauf" (chart). */
    chart: z.boolean(),
    /** Grouping of that chart: days or values per month, quarter or year. */
    chartGroup: z.enum(SERIES_GROUP_IDS),
    /** How that chart is drawn. */
    chartStyle: z.enum(CHART_STYLE_IDS),
    /** "Infos" (own information of the node). */
    info: z.boolean(),
});
export type TxHead = z.infer<typeof TxHead>;

export const DEFAULT_TX_HEAD: TxHead = { chart: false, chartGroup: "day", chartStyle: "line", info: false };

/** The heads this browser keeps per view: only what differs from the default. */
export const TxHeads = z
    .record(TxViewKey, TxHead.partial())
    .refine((r) => Object.keys(r).length <= MAX_KEPT_VIEWS);
export type TxHeads = z.infer<typeof TxHeads>;

export function headOf(all: TxHeads, view: TxViewKey): TxHead {
    return { ...DEFAULT_TX_HEAD, ...all[view] };
}

/** The kept heads with a change to that of one view. */
export function withHead(all: TxHeads, view: TxViewKey, patch: Partial<TxHead>): TxHeads {
    const head = { ...headOf(all, view), ...patch };
    const own = Object.fromEntries(Object.entries(head).filter(([k, v]) => v !== DEFAULT_TX_HEAD[k as keyof TxHead])) as Partial<TxHead>;
    return withView(all, view, Object.keys(own).length ? own : undefined);
}
