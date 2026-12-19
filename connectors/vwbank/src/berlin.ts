// Days in Europe/Berlin. The bank sends a day as the UTC instant of its midnight in Berlin
// ("2026-01-14T23:00:00Z" in winter, "2026-07-14T22:00:00Z" in summer) and expects it so.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i;
const LOCAL = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

const FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });

function berlinParts(ms: number): { day: string; hour: number } {
    const parts = Object.fromEntries(FORMAT.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** The day in Berlin of a date or instant the bank sent; null if it is neither. */
export function berlinDay(value: string | null | undefined): string | null {
    if (typeof value !== "string") return null;
    const v = value.trim();
    if (DAY.test(v)) return v;
    // Without a zone it is a local time already.
    const local = LOCAL.exec(v);
    if (local) return local[1]!;
    if (!INSTANT.test(v)) return null;
    const ms = Date.parse(v);
    return Number.isNaN(ms) ? null : berlinParts(ms).day;
}

/** The UTC instant of midnight in Berlin at the start of `day` (JJJJ-MM-TT), as the bank expects it. */
export function berlinMidnight(day: string): string {
    const m = DAY.exec(day);
    if (!m) throw new Error("Not a day");
    const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    // Berlin is one hour ahead of UTC in winter and two in summer; midnight never falls in a switch.
    for (const hours of [1, 2]) {
        const ms = utc - hours * 3_600_000;
        const p = berlinParts(ms);
        if (p.day === day && p.hour === 0) return new Date(ms).toISOString();
    }
    throw new Error("No midnight in Berlin");
}

/** The day `n` days after `day` (JJJJ-MM-TT), by the calendar. */
export function addDays(day: string, n: number): string {
    const m = DAY.exec(day);
    if (!m) throw new Error("Not a day");
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n)).toISOString().slice(0, 10);
}
