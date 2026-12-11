// Texts of the origin of payments (plans/herkunft-zuordner.md): the names of the sources and
// levels, what MBM books for each source, the features of "Warum?" and the hint at the account.
// The matcher knows no bank; only these texts name what PayPal calls things.

import { todayIso, type FundingCaseView, type FundingLevel, type FundingSource, type FundingSummary, type FundingTask, type TxFunding } from "@mbm/shared";
import { dateText, fmt, plural } from "./format";

export const SOURCE_NAME: Record<FundingSource, string> = {
    credit: "Später bezahlen",
    balance: "Guthaben",
    debit: "Abbuchung",
    external: "Andere Quelle",
    settled: "Erstattet, Herkunft offen",
};

/** What the source means and what MBM books for it, for the choice in "Herkunft ändern". */
export const SOURCE_TEXT: Record<FundingSource, string> = {
    credit: "Bezahlt mit „Später bezahlen“. MBM bucht am Kauf einen Kredit über den Betrag, die Rückzahlung tilgt ihn. Erstattungen tilgen den Kredit, MBM gleicht sie aus.",
    balance: "Bezahlt aus dem Guthaben. MBM bucht nichts dazu: Zahlung und Erstattungen bewegen das Guthaben wirklich.",
    debit: "Abgebucht vom Girokonto oder von der Karte. Die Gegenbuchung kommt von der Regel für die Abbuchung, MBM bucht nichts dazu.",
    external:
        "Bezahlt aus einer Quelle, die MBM nicht abruft: ein Gutschein, eine andere Karte, ein Konto außerhalb von MBM oder die Zeit vor deinen ersten Umsätzen. MBM gleicht die Zahlung und jede Erstattung im Saldo aus.",
    settled: "Das Geld kam zurück, woher es kam, ist offen. MBM gleicht die Zahlung und jede Erstattung im Saldo aus, wie bisher.",
};

/** One line each in "Herkunft festlegen": where the money came from, not what MBM books (the choice picked shows `SOURCE_TEXT`). */
export const SOURCE_SHORT: Record<FundingSource, string> = {
    credit: "Mit „Später bezahlen“ gekauft, die Rückzahlung folgt.",
    balance: "Aus dem Guthaben bezahlt.",
    debit: "Vom Girokonto oder von der Karte abgebucht.",
    external: "Gutschein, andere Karte, Konto außerhalb von MBM oder vor deinen Umsätzen.",
    settled: "Das Geld kam zurück, woher es kam, ist offen.",
};

/** The choice "Abbuchung und Guthaben" (plans/herkunft-guthaben-und-abbuchung.md): a debit for part of the payment, the rest from the balance. */
export const MIXED_NAME = "Abbuchung und Guthaben";
export const MIXED_TEXT = "Ein Teil kam aus dem Guthaben, der Rest wurde vom Girokonto oder von der Karte abgebucht. Wähle die Gegenbuchung der Abbuchung, MBM bucht nichts dazu.";
export const MIXED_SHORT = "Teils aus dem Guthaben, der Rest abgebucht.";

/** "Abbuchung 70,00 € und Guthaben 30,00 €" for a payment of `amount` (negative) a counter booking of `paid` paid in part. */
export const mixedText = (amount: number, paid: number): string => `Abbuchung ${fmt(paid)} und Guthaben ${fmt(-amount - paid)}`;

export const LEVEL_NAME: Record<FundingLevel, string> = { sure: "sicher", likely: "wahrscheinlich", possible: "möglich", low: "unsicher" };

export const percent = (p: number): string => `${Math.round(p * 100)} %`;

/** "dir" for the signed-in user, else the name; null for a removed user. */
const userName = (name: string | null, me: string | undefined): string | null => (name === null ? null : name === me ? "dir" : name);

/**
 * Who decided and how sure: "automatisch, sicher (97 %)", "von dir", "offen, Vorschlag möglich".
 * `who`: the user's decision with the name of who made it ("von Ben"); without it "von dir".
 */
export function decidedText(f: Pick<TxFunding, "madeBy" | "level" | "open">, probability?: number, who?: { name: string | null; me: string | undefined }): string {
    if (f.madeBy === "user") {
        if (!who) return "von dir";
        const name = userName(who.name, who.me);
        return name ? `von ${name}` : "von Hand";
    }
    const level = `${LEVEL_NAME[f.level]}${probability !== undefined ? ` (${percent(probability)})` : ""}`;
    return f.open ? `offen, Vorschlag ${level}` : `automatisch, ${level}`;
}

/** Who confirmed a decision of the matcher and when (plans/herkunft-bestaetigen.md): "bestätigt von Ben am 11.12.2026". */
export function confirmationText(c: NonNullable<FundingCaseView["confirmation"]>, me: string | undefined): string {
    const name = userName(c.by, me);
    return `bestätigt${name ? ` von ${name}` : ""} am ${dateText(todayIso(new Date(c.at)))}`;
}

export const STALE_TEXT = "würde heute anders zuordnen";

const FEATURE_NAME: Record<string, string> = {
    R: "Rückzahlung",
    M1: "Rest zur Rückzahlung",
    M2: "Abstand Kauf → Rückzahlung",
    M3: "Abbuchung in der Nähe",
    M4: "Erstattungen",
    M5: "Saldo der Bank",
    M6: "Gegenseite früher",
    M7: "Status",
    M8: "Erstattung weitergeleitet",
    P1: "Gegenseite",
    P2: "Betrag",
    P3: "Abstand Zahlung → Erstattung",
    P4: "Status der Zahlung",
};

const STATUS: Record<string, string> = { declined: "abgelehnt oder abgebrochen", booked: "gebucht", unknown: "unbekannt (Import)" };

const VALUE_TEXT: Record<string, Record<string, string>> = {
    R: { yes: "passende gefunden", no: "keine", pending: "kann noch kommen" },
    M1: { "0": "kein Rest", le1: "höchstens 1 €", tol: "innerhalb der Toleranz" },
    M3: { shop: "mit Händler und Betrag", amount: "nur der Betrag", none: "keine, Wartezeit vorbei", pending: "Wartezeit läuft noch" },
    M4: { none: "keine", partial: "teilweise", full: "voll" },
    M5: { drop: "erklärt die Zahlung", nodrop: "Lücke über den Betrag" },
    M7: STATUS,
    M8: { yes: "ja", no: "nein" },
    P1: { same: "gleich", similar: "ähnlich", other: "anders" },
    P2: { full: "voller Betrag", part: "Teilbetrag" },
    P3: { "0-7": "0–7 Tage", "8-30": "8–30 Tage", "31-90": "31–90 Tage", "91-365": "91–365 Tage" },
    P4: STATUS,
};

export const featureName = (key: string): string => FEATURE_NAME[key] ?? key;

export function featureValue(key: string, value: string): string {
    if (key === "M2") return value === "1" ? "1 Tag" : `${value} Tage`;
    if (key === "M6") return `zuletzt ${SOURCE_NAME[value as FundingSource] ?? value}`;
    return VALUE_TEXT[key]?.[value] ?? value;
}

/** What a learnt distribution is about: a source, or whether a pairing fits. */
export function labelName(task: FundingTask, label: string): string {
    if (task === "source") return SOURCE_NAME[label as FundingSource] ?? label;
    const what = task === "refundPair" ? "Erstattung" : "Rückzahlung";
    return label === "yes" ? `${what} gehört dazu` : `${what} gehört nicht dazu`;
}

/** Points of a feature, signed with one decimal: "+2,3", "−0,4". */
export function pointsText(p: number): string {
    const v = Math.round(p * 10) / 10;
    if (v === 0) return "0";
    return `${v > 0 ? "+" : "−"}${Math.abs(v).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

/** The hint at the account, e.g. "Herkunft: 3 neu, 1 geändert, 2 offen"; null with nothing to see. */
export function fundingHint(s: FundingSummary[number] | undefined): string | null {
    if (!s) return null;
    const parts = [
        s.fresh && `${s.fresh} neu`,
        s.changed && `${s.changed} geändert`,
        s.open && `${s.open} offen`,
        s.stale && `${plural(s.stale, "würde", "würden")} heute anders`,
        s.overdue && `${s.overdue} ohne Rückzahlung`,
    ].filter(Boolean);
    return parts.length ? `Herkunft: ${parts.join(", ")}` : null;
}
