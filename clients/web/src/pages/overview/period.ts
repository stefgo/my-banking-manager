import { addDaysIso, todayIso, toIsoDate, type TxRange } from "@mbm/shared";

export type Period = "month" | "lastMonth" | "30" | "90" | "365";

export const PERIOD_LABELS: Record<Period, string> = {
    month: "Dieser Monat",
    lastMonth: "Letzter Monat",
    "30": "Letzte 30 Tage",
    "90": "Letzte 90 Tage",
    "365": "Letzte 12 Monate",
};

/** The link of a card to its bookings: says what opens. */
export const PERIOD_LINKS: Record<Period, string> = {
    month: "Umsätze des Monats",
    lastMonth: "Umsätze des Monats",
    "30": "Umsätze der 30 Tage",
    "90": "Umsätze der 90 Tage",
    "365": "Umsätze der 12 Monate",
};

/** A card's period as the range filter of the transaction list. */
export const PERIOD_RANGES: Record<Period, TxRange> = { month: "month", lastMonth: "last", "30": "30", "90": "90", "365": "365" };

/** First and last day of a card's period. */
export function periodBounds(p: Period, today = todayIso()): { from: string; to: string } {
    const [y, m] = today.split("-").map(Number) as [number, number];
    switch (p) {
        case "month":
            return { from: toIsoDate(new Date(y, m - 1, 1)), to: today };
        case "lastMonth":
            return { from: toIsoDate(new Date(y, m - 2, 1)), to: toIsoDate(new Date(y, m - 1, 0)) };
        case "30":
            return { from: addDaysIso(today, -29), to: today };
        case "90":
            return { from: addDaysIso(today, -89), to: today };
        case "365":
            return { from: addDaysIso(today, -364), to: today };
    }
}

/**
 * The day the change "seit 30 Tagen" (or 90) counts from: the day before the first day of the balance card's chart,
 * so that the change holds the bookings of exactly those days, as "Letzte 30 Tage" in the transaction list.
 */
export function changeBaseDay(days: number, today = todayIso()): string {
    return addDaysIso(today, -days);
}
