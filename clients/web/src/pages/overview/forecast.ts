// What the card and the dialog say about a forecast.

import { addDaysIso, type ForecastResponse } from "@mbm/shared";
import { dateText, fmt, roughly } from "../../lib/format";

/** A fetch older than so many days is pointed out. */
const STALE_DAYS = 3;

export interface ForecastFlags {
    /** Everyday spending is missing, since no account has enough bookings for it. */
    withoutRest: boolean;
    tolerance: boolean;
    /** Day of the oldest fetch if it is too long ago. */
    stale: string | null;
}

export function forecastFlags(f: ForecastResponse): ForecastFlags {
    return {
        // A rest that is zero is one, too: then no account is missing
        withoutRest: f.rest.missing.length > 0 && f.rest.mean === 0 && f.rest.perDay === 0,
        tolerance: f.points.some((p) => p.low !== null),
        stale: f.asOf !== null && f.asOf < addDaysIso(f.start.date, -STALE_DAYS) ? f.asOf : null,
    };
}

/** The balance does not fall below today's. */
const lowestToday = (f: ForecastResponse): boolean => f.lowest.date === f.start.date;

export const lowestLabel = (f: ForecastResponse): string => (lowestToday(f) ? "Tiefster Stand heute," : `Tiefster Stand am ${dateText(f.lowest.date).slice(0, 6)} ca.`);
/** Today's balance is exact, a later one an estimate. */
export const lowestAmount = (f: ForecastResponse): string => (lowestToday(f) ? fmt(f.lowest.balance) : roughly(f.lowest.balance));

export const SOURCE_LABELS: Record<ForecastResponse["items"][number]["source"], string> = {
    booking: "schon gebucht",
    transfer: "gesendete Überweisung",
    scheduled: "Terminüberweisung",
    standing: "Dauerauftrag",
    series: "erwartet, kommt jeden Monat",
};

/** A growth as a change in percent: "+3 %"; null when there is none to speak of. */
export function growthLabel(f: ForecastResponse): string | null {
    const { pastYear, pastYearPlain } = f.rest;
    if (pastYear === null || !pastYearPlain) return null;
    const percent = Math.round((pastYear / pastYearPlain - 1) * 100);
    return percent === 0 ? null : `${percent > 0 ? "+" : "−"}${Math.abs(percent)} %`;
}
