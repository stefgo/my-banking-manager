import { addDaysIso, todayIso, toIsoDate, type TxRange } from "@mbm/shared";

export type Period = "month" | "lastMonth" | "30" | "90";

export const PERIOD_LABELS: Record<Period, string> = {
    month: "Dieser Monat",
    lastMonth: "Letzter Monat",
    "30": "Letzte 30 Tage",
    "90": "Letzte 90 Tage",
};

/** The link of a card to its bookings: says what opens. */
export const PERIOD_LINKS: Record<Period, string> = {
    month: "Umsätze des Monats",
    lastMonth: "Umsätze des Monats",
    "30": "Umsätze der 30 Tage",
    "90": "Umsätze der 90 Tage",
};

/** A card's period as the range filter of the transaction list. */
export const PERIOD_RANGES: Record<Period, TxRange> = { month: "month", lastMonth: "last", "30": "30", "90": "90" };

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
    }
}
