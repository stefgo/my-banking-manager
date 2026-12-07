// Step 0 of plans/paypal-belege.md: how PayPal shows in the other accounts MBM fetches. Takes the
// bookings of the PayPal accounts and of the FinTS current accounts and credit cards, and tells
// which features find PayPal's debits there, how far they lie from the payment, how repayments of
// "Pay in 30 days" are fetched, where refunds go, what is linked already, which rules hit these
// bookings and which PayPal account each mandate and card belongs to; which payments PayPal reported
// as rejected and what lies around them (plans/paypal-abgelehnte-zahlungen.md); and what came from a
// fetch and what from a CSV import. The output holds counts, day spans,
// shares and ids only: never names, shops, purposes, amounts, dates, IBANs, mandates or references.
// Used by paypal-info; reads nothing itself.

import { foldText, reconcile, runFunding, todayIso, type FundingBooking, type FundingCase, type FundingSource } from "@mbm/shared";

export type AccountKind = "paypal" | "giro" | "card";

export interface AccountInfo {
    id: number;
    kind: AccountKind;
    /** When the bookings were last fetched (ISO time); null: never. */
    fetchedAt?: string | null;
}

export interface Row {
    id: number;
    accountId: number;
    /** The bank's day (YYYY-MM-DD), also where the user changed it. */
    date: string;
    /** The bank's amount in cents, also where the user changed it. */
    amount: number;
    valueDate: string | null;
    counterparty: string;
    ultimateParty: string;
    iban: string;
    remittance: string;
    bookingText: string;
    mandateId: string;
    creditorId: string;
    isReturn: boolean;
    /** The connector's mark of a move of PayPal's own: repayment, credit, payout; refund from older connectors. */
    transfer: string | null;
    /** The connector's mark of a payment the bank reported as rejected or cancelled. */
    declined: "rejected" | "cancelled" | null;
    /** The connector's mark of a refund. */
    refund: boolean;
    /** The bank's reference (PayPal: its transaction number); "" without one. */
    bankReference: string;
    /** Set on a booking MBM worked out for a PayPal payment. */
    fundingOfId: number | null;
    counterId: number | null;
    counterAuto: boolean;
    counterRuleId: number | null;
    /** Made by MBM: a counter booking it created (by rule or by hand) or a settlement. */
    counterCreated: boolean;
    /** null: no category; true: a share counts in figures; false: all shares are left out of figures. */
    categoryCounts: boolean | null;
    /** bank: from a fetch (also an imported one a fetch took over); import: from a CSV file; manual: by hand. */
    source: string;
    /** The user who made it by hand (a settlement by hand); null for the bank's and MBM's own. */
    createdBy: number | null;
}

/** The balance the bank reported on a day (balance_points). */
export interface BalanceDay {
    accountId: number;
    day: string;
    amount: number;
}

/** The first active rule that hits a booking. */
export interface RuleHit {
    ruleId: number;
    /** 1 for the first rule in the order. */
    rank: number;
    actions: string[];
}

export interface Input {
    accounts: AccountInfo[];
    rows: Row[];
    ruleHits: ReadonlyMap<number, RuleHit>;
    /** Balances per day of the PayPal accounts. */
    balances?: BalanceDay[];
    /** Today, YYYY-MM-DD; the real day where left out. */
    today?: string;
}

// ---------- Settings ----------

/** PayPal (Europe) S.à r.l. et Cie, S.C.A.: creditor id of its direct debits and its IBAN. Public. */
export const PAYPAL_CREDITOR_ID = "LU96ZZZ0000000000000000058";
export const PAYPAL_IBAN = "LU89751000135104200E";

/**
 * Days from PayPal's day to the bank's day. PayPal sends the UTC day, so the bank's day may lie one
 * before it.
 */
export const WINDOWS = {
    payment: { min: -1, max: 14 },
    repayment: { min: -2, max: 10 },
    refund: { min: 0, max: 14 },
    /** From a rejected payment to a refund of the same amount, as the connector used to look. */
    declinedRefund: { min: 0, max: 45 },
    /** From a rejected payment to a booked one of the same amount: the one a refund gives back, or a new try. */
    declinedBooked: { min: -45, max: 14 },
} as const;

/** Days added to the longest distance seen for the waiting time of Baustein 3. */
export const WAIT_MARGIN = 2;

/** Words in the texts of a bank booking for a repayment; shown, folded for the comparison. */
export const REPAYMENT_WORDS = ["Einkauf bei", "Später", "Rückzahlung", "Rate", "30 Tage", "PayPal"];
/** Words of a top-up of the PayPal balance. */
export const TOPUP_WORDS = ["Aufladung", "Guthaben"];
const OTHER_CURRENCY = /\b(USD|GBP|CHF|SEK|NOK|DKK|PLN|CZK|HUF|JPY|CNY|CAD|AUD|TRY)\b/;
/** A shop name shorter than this is not compared. */
const MIN_SHOP = 3;

// ---------- Helpers ----------

const dayOf = (date: string): number => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
const fold = (s: string): string => foldText(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const compact = (s: string): string => fold(s).replace(/ /g, "");
const clean = (s: string): string => s.replace(/\s/g, "").toUpperCase();
const bump = <K>(m: Map<K, number>, k: K, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const sorted = <K>(m: Map<K, number>) => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
const listing = (m: Map<string, number>) => sorted(m).map(([k, n]) => `${k} ${n}`).join(", ") || "–";
/** A share of `whole`, rounded; amounts themselves are never shown. */
const share = (part: number, whole: number) => (whole === 0 ? "–" : `${Math.round((100 * part) / whole)} %`);
const inWindow = (lag: number, w: { min: number; max: number }) => lag >= w.min && lag <= w.max;
const oneOrMore = (n: number) => (n === 0 ? "keiner" : n === 1 ? "genau einer" : "mehrere");
const SOURCE_TEXT: Record<string, string> = { bank: "Abruf", import: "Import", manual: "von Hand" };
const sourceText = (source: string) => SOURCE_TEXT[source] ?? source;

/** The value at `p` (0–1) of numbers sorted ascending. */
function percentile(values: number[], p: number): number {
    const s = [...values].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] ?? 0;
}

/** Days as a distribution: "−1: 2, 0: 5, 1: 12 …". */
function distribution(lags: number[]): string {
    if (!lags.length) return "–";
    const m = new Map<number, number>();
    for (const l of lags) bump(m, l);
    return [...m]
        .sort((a, b) => a[0] - b[0])
        .map(([d, n]) => `${d < 0 ? "−" : ""}${Math.abs(d)}: ${n}`)
        .join(", ");
}

// ---------- Kinds ----------

type PaypalKind = "payment" | "refund" | "income" | "repayment" | "credit" | "payout" | "declined" | "derived" | "created";

const PAYPAL_KIND_TEXT: Record<PaypalKind, string> = {
    payment: "Zahlung",
    refund: "Erstattung",
    income: "Eingang",
    repayment: "Rückzahlung „Später bezahlen“",
    credit: "Kredit „Später bezahlen“",
    payout: "Auszahlung",
    declined: "als abgelehnt gemeldete Zahlung",
    derived: "von MBM errechnet",
    created: "von MBM angelegt",
};

function paypalKind(r: Row): PaypalKind {
    if (r.fundingOfId !== null) return "derived";
    if (r.counterCreated) return "created";
    if (r.transfer === "repayment" || r.transfer === "credit" || r.transfer === "payout") return r.transfer;
    if (r.declined) return "declined";
    if (r.amount < 0) return "payment";
    // PayPal's German files call a refund received "Rückzahlung" as well; its repayments of Pay in 30 days carry the mark above
    return /erstattung|rückzahlung|refund/i.test(r.bookingText) ? "refund" : "income";
}

interface Features {
    creditor: boolean;
    iban: boolean;
    name: boolean;
    purpose: boolean;
}

function giroFeatures(r: Row): Features {
    return {
        creditor: clean(r.creditorId) === PAYPAL_CREDITOR_ID,
        iban: clean(r.iban) === PAYPAL_IBAN,
        name: /paypal/i.test(r.counterparty) || /paypal/i.test(r.ultimateParty),
        purpose: /PP\.[0-9A-Z]*\.PP/i.test(r.remittance),
    };
}

const anyFeature = (f: Features) => f.creditor || f.iban || f.name || f.purpose;
const featureKey = (f: Features) => [f.creditor && "Gläubiger-ID", f.iban && "IBAN", f.name && "Name", f.purpose && "Zweck"].filter(Boolean).join(" + ");
const isPaypalCard = (r: Row) => /paypal/i.test(r.counterparty) || /paypal/i.test(r.ultimateParty) || /paypal/i.test(r.remittance);

/** The shop a bank booking names: "Ihr Einkauf bei X" on the current account, "PAYPAL *X" on the card. */
export function shopOf(r: Row, kind: "giro" | "card"): string {
    const m = kind === "giro" ? /ihr einkauf bei\s+(.+)$/i.exec(r.remittance) : (/paypal\s*\*\s*(.+)$/i.exec(r.counterparty) ?? /paypal\s*\*\s*(.+)$/i.exec(r.remittance));
    const shop = compact((m?.[1] ?? "").slice(0, 40));
    return shop.length >= MIN_SHOP ? shop : "";
}

/** The shorter of the two names lies in the longer one. */
export function sameShop(a: string, b: string): boolean {
    if (a.length < MIN_SHOP || b.length < MIN_SHOP) return false;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    return long.includes(short);
}

interface PaypalBooking {
    row: Row;
    kind: PaypalKind;
    day: number;
    party: string;
}

interface BankBooking {
    row: Row;
    kind: "giro" | "card";
    day: number;
    shop: string;
    debit: boolean;
}

interface Pair {
    bank: BankBooking;
    paypal: PaypalBooking;
    lag: number;
    how: "Händler und Betrag" | "nur Betrag";
}

// ---------- Analysis ----------

export function analyse(input: Input): string[] {
    const out: string[] = [];
    const head = (title: string) => out.push("", `-- ${title} --`);
    const line = (label: string, text: string | number) => out.push(`  ${label.padEnd(46)} ${text}`);

    const kindOf = new Map(input.accounts.map((a) => [a.id, a.kind]));
    const byId = new Map(input.rows.map((r) => [r.id, r]));
    const ofKind = (k: AccountKind) => input.rows.filter((r) => kindOf.get(r.accountId) === k);

    const paypal: PaypalBooking[] = ofKind("paypal").map((r) => ({ row: r, kind: paypalKind(r), day: dayOf(r.date), party: compact(r.counterparty || r.ultimateParty) }));
    // Only what PayPal sent: no bookings MBM worked out or made (counter bookings of rules, settlements)
    const real = paypal.filter((p) => p.kind !== "derived" && p.kind !== "created");
    const giroRows = ofKind("giro");
    const cardRows = ofKind("card");
    const giroPaypal = giroRows.filter((r) => anyFeature(giroFeatures(r)));
    const cardPaypal = cardRows.filter(isPaypalCard);
    const bank: BankBooking[] = [
        ...giroPaypal.map((r): BankBooking => ({ row: r, kind: "giro", day: dayOf(r.date), shop: shopOf(r, "giro"), debit: r.amount < 0 && !r.isReturn })),
        ...cardPaypal.map((r): BankBooking => ({ row: r, kind: "card", day: dayOf(r.date), shop: shopOf(r, "card"), debit: r.amount < 0 && !r.isReturn })),
    ];
    const debits = bank.filter((b) => b.debit);
    const credits = bank.filter((b) => !b.debit && b.row.amount > 0 && !b.row.isReturn);
    const payments = real.filter((p) => p.kind === "payment");
    const repayments = real.filter((p) => p.kind === "repayment");

    // The time PayPal and the other accounts have in common
    const span = (rows: Row[]) => (rows.length ? { from: Math.min(...rows.map((r) => dayOf(r.date))), to: Math.max(...rows.map((r) => dayOf(r.date))) } : null);
    const paypalSpan = span(real.map((p) => p.row));
    const bankSpan = span([...giroRows, ...cardRows]);
    const common = paypalSpan && bankSpan ? { from: Math.max(paypalSpan.from, bankSpan.from), to: Math.min(paypalSpan.to, bankSpan.to) } : null;
    const inCommon = (d: number) => common !== null && d >= common.from && d <= common.to;
    /** Where bookings lie, counted back from the latest booking of all: no dates. */
    const latest = input.rows.length ? Math.max(...input.rows.map((r) => dayOf(r.date))) : 0;
    const agoText = (rows: Row[]) => {
        const s = span(rows);
        return s ? `von vor ${latest - s.from} bis vor ${latest - s.to} Tagen` : "–";
    };
    const overlapDays = (x: Row[], y: Row[]) => {
        const a = span(x);
        const b = span(y);
        return a && b ? Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from) + 1) : 0;
    };

    // ---------- A ----------
    head("A — Konten");
    for (const a of [...input.accounts].sort((x, y) => x.kind.localeCompare(y.kind) || x.id - y.id)) {
        const rows = input.rows.filter((r) => r.accountId === a.id);
        const s = span(rows);
        const overlap = s && paypalSpan ? Math.max(0, Math.min(s.to, paypalSpan.to) - Math.max(s.from, paypalSpan.from) + 1) : 0;
        const kind = a.kind === "paypal" ? "PayPal" : a.kind === "giro" ? "Girokonto" : "Kreditkarte";
        line(`Konto ${a.id} (${kind})`, `${rows.length} Buchungen, ${s ? s.to - s.from + 1 : 0} Tage${a.kind === "paypal" ? "" : `, mit PayPal gemeinsam ${overlap} Tage`}`);
        const bySource = new Map<string, Row[]>();
        for (const r of rows) bySource.set(r.source, [...(bySource.get(r.source) ?? []), r]);
        line(
            "  Herkunft",
            [...bySource]
                .sort((x, y) => y[1].length - x[1].length)
                .map(([src, list]) => `${sourceText(src)} ${list.length} (${agoText(list)})`)
                .join(", ") || "–",
        );
        if (a.kind === "paypal") {
            const lastFetch = a.fetchedAt ? dayOf((input.today ?? todayIso()).slice(0, 10)) - dayOf(a.fetchedAt.slice(0, 10)) : null;
            line("  letzter Abruf der Buchungen", lastFetch === null ? "nie" : `vor ${lastFetch} Tagen`);
            // An imported booking a fetch did not take over, next to a fetched one of the same amount 0 or 1 day apart: the same booking twice?
            const fetched = rows.filter((r) => r.source === "bank" && !r.counterCreated);
            const imported = rows.filter((r) => r.source === "import");
            const twice = new Map<string, number>();
            for (const r of imported) {
                const near = fetched.filter((f) => f.amount === r.amount && Math.abs(dayOf(f.date) - dayOf(r.date)) <= 1);
                if (near.length) bump(twice, near.some((f) => f.date === r.date) ? "am selben Tag" : "einen Tag auseinander");
            }
            const both = bySource.has("bank") && bySource.has("import") ? overlapDays(bySource.get("bank")!, bySource.get("import")!) : 0;
            line("  Abruf und Import überschneiden sich", `${both} Tage`);
            line("  Import neben Abruf, gleicher Betrag", listing(twice));
        }
    }
    if (!paypalSpan) out.push("  Kein PayPal-Konto mit Buchungen.");
    line("gemeinsamer Zeitraum", common && common.to >= common.from ? `${common.to - common.from + 1} Tage` : "keiner");
    const kinds = new Map<string, number>();
    for (const p of paypal) bump(kinds, PAYPAL_KIND_TEXT[p.kind]);
    line("PayPal-Buchungen nach Art", listing(kinds));
    for (const src of [...new Set(paypal.map((p) => p.row.source))].sort()) {
        const k = new Map<string, number>();
        for (const p of paypal.filter((x) => x.row.source === src)) bump(k, PAYPAL_KIND_TEXT[p.kind]);
        line(`  davon ${sourceText(src)}`, listing(k));
    }

    // ---------- B ----------
    head("B — PayPal im Girokonto erkennen");
    const giroDebits = debits.filter((b) => b.kind === "giro");
    const feats = giroDebits.map((b) => giroFeatures(b.row));
    line("Belastungen mit einem der Merkmale", giroDebits.length);
    line("  Gläubiger-ID", `${feats.filter((f) => f.creditor).length} (${share(feats.filter((f) => f.creditor).length, feats.length)})`);
    line("  IBAN", `${feats.filter((f) => f.iban).length} (${share(feats.filter((f) => f.iban).length, feats.length)})`);
    line("  Name", `${feats.filter((f) => f.name).length} (${share(feats.filter((f) => f.name).length, feats.length)})`);
    line("  Zweck (PP.….PP)", `${feats.filter((f) => f.purpose).length} (${share(feats.filter((f) => f.purpose).length, feats.length)})`);
    const combos = new Map<string, number>();
    for (const f of feats) bump(combos, featureKey(f));
    line("Merkmale zusammen", listing(combos));
    const texts = new Map<string, number>();
    for (const b of giroDebits) bump(texts, b.row.bookingText && b.row.bookingText.length <= 40 && !/\d/.test(b.row.bookingText) ? b.row.bookingText : "(andere)");
    line("Umsatzarten", listing(texts));
    const otherCreditor = giroDebits.filter((b) => b.row.creditorId && clean(b.row.creditorId) !== PAYPAL_CREDITOR_ID);
    line("andere Gläubiger-ID", `${otherCreditor.length} Buchungen, ${new Set(otherCreditor.map((b) => clean(b.row.creditorId))).size} verschiedene`);
    const mandates = new Map<string, number>();
    for (const b of giroDebits) if (b.row.mandateId) bump(mandates, b.row.mandateId);
    line("Mandate", `${mandates.size} verschiedene; Buchungen je Mandat: ${sorted(mandates).map(([, n]) => n).join(", ") || "–"}; ohne Mandat ${giroDebits.filter((b) => !b.row.mandateId).length}`);
    line("Gutschriften von PayPal", credits.filter((b) => b.kind === "giro").length);
    line("Rücklastschriften", giroPaypal.filter((r) => r.isReturn).length);

    // ---------- C ----------
    head("C — PayPal auf der Kreditkarte erkennen");
    const cardDebits = debits.filter((b) => b.kind === "card");
    line("Belastungen / Gutschriften", `${cardDebits.length} / ${credits.filter((b) => b.kind === "card").length}`);
    const star = (s: string) => /paypal\s*\*/i.test(s);
    line("„PAYPAL *“ in der Gegenseite", cardPaypal.filter((r) => star(r.counterparty)).length);
    line("„PAYPAL *“ nur im Zweck", cardPaypal.filter((r) => !star(r.counterparty) && star(r.remittance)).length);
    line("„paypal“ ohne Stern", cardPaypal.filter((r) => !star(r.counterparty) && !star(r.remittance)).length);
    const valueLags = cardPaypal.filter((r) => r.valueDate).map((r) => dayOf(r.date) - dayOf(r.valueDate!));
    line("mit Wertstellung", `${valueLags.length} von ${cardPaypal.length}`);
    line("Buchungstag minus Wertstellung (Tage)", distribution(valueLags));
    out.push("  Das Belegdatum der Karte speichert MBM nicht; es lässt sich hier nicht messen.");

    // ---------- D ----------
    head("D — Händler im Text und passende Zahlung");
    const pairsFound: Pair[] = [];
    for (const kind of ["giro", "card"] as const) {
        const list = debits.filter((b) => b.kind === kind);
        const withShop = list.filter((b) => b.shop);
        const label = kind === "giro" ? "Girokonto" : "Kreditkarte";
        line(`${label}: Belastungen mit Händler`, `${withShop.length} von ${list.length} (${share(withShop.length, list.length)})`);
        const both = new Map<string, number>();
        const amountOnly = new Map<string, number>();
        let partial = 0;
        for (const b of list) {
            const near = payments.filter((p) => inWindow(b.day - p.day, WINDOWS.payment));
            const sameAmount = near.filter((p) => p.row.amount === b.row.amount);
            bump(amountOnly, oneOrMore(sameAmount.length));
            if (b.shop) {
                const shop = near.filter((p) => sameShop(b.shop, p.party));
                const exact = shop.filter((p) => p.row.amount === b.row.amount);
                bump(both, oneOrMore(exact.length));
                if (!exact.length && shop.some((p) => p.row.amount < b.row.amount)) partial++;
                if (exact.length === 1) {
                    pairsFound.push({ bank: b, paypal: exact[0]!, lag: b.day - exact[0]!.day, how: "Händler und Betrag" });
                    continue;
                }
            }
            if (sameAmount.length === 1) pairsFound.push({ bank: b, paypal: sameAmount[0]!, lag: b.day - sameAmount[0]!.day, how: "nur Betrag" });
        }
        line("  Händler und Betrag passen", listing(both));
        line("  nur der Betrag passt", listing(amountOnly));
        line("  Händler passt, Betrag kleiner (Teilbetrag)", partial);
    }
    // A pair counts only where its payment has no other bank booking that found it
    const finders = new Map<number, number>();
    for (const p of pairsFound) bump(finders, p.paypal.row.id);
    const pairs = pairsFound.filter((p) => finders.get(p.paypal.row.id) === 1);
    const how = new Map<string, number>();
    for (const p of pairs) bump(how, p.how);
    line("eindeutige Paare", `${pairs.length} (${listing(how)}); verworfen, weil zwei Belastungen dieselbe Zahlung finden: ${pairsFound.length - pairs.length}`);
    const paidPayments = new Set(pairs.map((p) => p.paypal.row.id));
    const commonPayments = payments.filter((p) => inCommon(p.day));
    line("Zahlungen im gemeinsamen Zeitraum mit Paar", `${commonPayments.filter((p) => paidPayments.has(p.row.id)).length} von ${commonPayments.length}`);

    // ---------- E ----------
    head("E — Abstände und Wartezeit");
    const lags: number[] = [];
    for (const kind of ["giro", "card"] as const) {
        const l = pairs.filter((p) => p.bank.kind === kind).map((p) => p.lag);
        lags.push(...l);
        line(`${kind === "giro" ? "Girokonto" : "Kreditkarte"}: Tage nach PayPal`, distribution(l));
    }
    if (lags.length) {
        line("90 % / 95 % / höchstens", `${percentile(lags, 0.9)} / ${percentile(lags, 0.95)} / ${Math.max(...lags)} Tage`);
        line("Vorschlag Wartezeit", `${Math.max(...lags) + WAIT_MARGIN} Tage`);
    } else out.push("  Keine eindeutigen Paare, keine Wartezeit ableitbar.");

    // ---------- F ----------
    head("F — Rückzahlung „Später bezahlen“");
    line("Rückzahlungen", repayments.length);
    const repaymentHits = new Map<string, number>();
    const repaymentLags: number[] = [];
    const words = new Map<string, number>();
    const repaymentBank = new Set<number>();
    /** Bank bookings and the PayPal account of the booking they belong to, for section M. */
    const owner = new Map<number, number>();
    for (const p of pairs) owner.set(p.bank.row.id, p.paypal.row.accountId);
    for (const r of repayments) {
        const found = debits.filter((b) => b.row.amount === r.row.amount && inWindow(b.day - r.day, WINDOWS.repayment));
        bump(repaymentHits, `${oneOrMore(found.length)}${found.length ? ` (${[...new Set(found.map((b) => (b.kind === "giro" ? "Girokonto" : "Karte")))].join("/")})` : ""}`);
        if (found.length === 1) {
            repaymentLags.push(found[0]!.day - r.day);
            repaymentBank.add(found[0]!.row.id);
            if (!owner.has(found[0]!.row.id)) owner.set(found[0]!.row.id, r.row.accountId);
            const text = fold(`${found[0]!.row.counterparty} ${found[0]!.row.remittance}`);
            for (const w of REPAYMENT_WORDS) if (text.includes(fold(w))) bump(words, w);
        }
    }
    line("Belastung über denselben Betrag", listing(repaymentHits));
    line("Tage nach der Rückzahlung", distribution(repaymentLags));
    line("Stichwörter in diesen Belastungen", `${listing(words)} (von ${repaymentLags.length})`);
    const creditsPp = real.filter((p) => p.kind === "credit");
    line("Kredite (LOAN/CRDT)", creditsPp.length);
    for (const c of creditsPp) {
        const same = payments.filter((p) => -p.row.amount === c.row.amount && Math.abs(p.day - c.day) <= 60);
        const where = same.length ? same.map((p) => (p.day === c.day ? "am selben Tag" : p.day < c.day ? `${c.day - p.day} Tage davor` : `${p.day - c.day} Tage danach`)).join(", ") : "keine";
        line("  Zahlung über denselben Betrag", where);
    }

    // ---------- G ----------
    head("G — Erstattungen");
    const refunds = real.filter((p) => p.kind === "refund");
    const refundTo = new Map<string, number>();
    const forwarded = new Set<number>();
    for (const r of refunds) {
        const found = credits.filter((b) => b.row.amount === r.row.amount && inWindow(b.day - r.day, WINDOWS.refund) && !forwarded.has(b.row.id));
        const card = found.find((b) => b.kind === "card");
        const giro = found.find((b) => b.kind === "giro");
        const to = card ?? giro;
        if (to) {
            forwarded.add(to.row.id);
            owner.set(to.row.id, r.row.accountId);
        }
        bump(refundTo, card ? "an die Karte weitergeleitet" : giro ? "aufs Girokonto weitergeleitet" : "im Guthaben geblieben");
    }
    line("Erstattungen", refunds.length);
    line("Verbleib", listing(refundTo));

    // ---------- H ----------
    head("H — Belastungen ohne passende Zahlung");
    const without = debits.filter((b) => {
        if (repaymentBank.has(b.row.id)) return false;
        const pay = payments.some((p) => -p.row.amount >= -b.row.amount && inWindow(b.day - p.day, WINDOWS.payment));
        const rep = repayments.some((p) => p.row.amount === b.row.amount && inWindow(b.day - p.day, WINDOWS.repayment));
        return !pay && !rep && inCommon(b.day);
    });
    const why = new Map<string, number>();
    for (const b of without) {
        const text = fold(`${b.row.counterparty} ${b.row.remittance}`);
        const word = TOPUP_WORDS.find((w) => text.includes(fold(w)));
        bump(why, word ? `Stichwort ${word}` : OTHER_CURRENCY.test(`${b.row.remittance} ${b.row.counterparty}`) ? "andere Währung im Text" : "ohne Hinweis");
    }
    line("im gemeinsamen Zeitraum", `${without.length} von ${debits.filter((b) => inCommon(b.day)).length}`);
    line("nach Hinweis", listing(why));

    // ---------- I ----------
    head(`I — Abdeckung durch Belege (Richtwert, gemeinsamer Zeitraum ohne je ${WINDOWS.payment.max} Tage am Rand)`);
    // Away from the edges of the common time, so that a payment and its bank booking fall in together
    const edge = WINDOWS.payment.max;
    const paypalIn = (day: number) => common !== null && day >= common.from + edge && day <= common.to - edge;
    const bankIn = (day: number) => common !== null && day >= common.from + edge + WINDOWS.payment.min && day <= common.to - edge + WINDOWS.payment.max;
    const sum = (xs: { row: Row }[]) => xs.reduce((s, x) => s + Math.abs(x.row.amount), 0);
    const owed = sum([...payments, ...repayments].filter((p) => paypalIn(p.day)));
    const proven = sum(debits.filter((b) => bankIn(b.day))) - sum(credits.filter((b) => bankIn(b.day) && forwarded.has(b.row.id)));
    const payouts = sum(real.filter((p) => p.kind === "payout" && paypalIn(p.day)));
    line("Belege (Belastungen − Weiterleitungen)", `${share(proven, owed)} der Zahlungen und Rückzahlungen`);
    line("Auszahlungen", `${share(payouts, owed)} der Zahlungen und Rückzahlungen`);
    out.push("  Der Rest kam aus dem Guthaben oder „Später bezahlen“, oder ein Beleg fehlt.");

    // ---------- K ----------
    head("K — Vorhandene Verknüpfungen (Umfang von E6)");
    const derived = paypal.filter((p) => p.kind === "derived");
    line("von MBM errechnete Abbuchungen", `${derived.length}, davon verknüpft ${derived.filter((p) => p.row.counterId !== null).length}`);
    const linkKinds = new Map<string, number>();
    for (const b of debits) {
        const partner = b.row.counterId === null ? undefined : byId.get(b.row.counterId);
        const k =
            b.row.counterId === null
                ? "unverknüpft"
                : partner?.fundingOfId != null
                  ? b.row.counterRuleId !== null
                      ? "mit errechneter Abbuchung, durch Regel"
                      : b.row.counterAuto
                        ? "mit errechneter Abbuchung, automatisch"
                        : "mit errechneter Abbuchung, von Hand"
                  : "mit etwas anderem";
        bump(linkKinds, k);
    }
    line("PayPal-Belastungen in Girokonto und Karte", listing(linkKinds));
    const payoutRows = real.filter((p) => p.kind === "payout");
    line("Auszahlungen verknüpft", `${payoutRows.filter((p) => p.row.counterId !== null).length} von ${payoutRows.length}`);

    // ---------- L ----------
    head("L — Regeln, die diese Buchungen als erste treffen");
    const groups: [string, Row[]][] = [
        ["Girokonto Belastung", debits.filter((b) => b.kind === "giro").map((b) => b.row)],
        ["Girokonto Gutschrift", credits.filter((b) => b.kind === "giro").map((b) => b.row)],
        ["Karte Belastung", debits.filter((b) => b.kind === "card").map((b) => b.row)],
        ["Karte Gutschrift", credits.filter((b) => b.kind === "card").map((b) => b.row)],
        ["Rückzahlung", repayments.map((p) => p.row)],
        ["Auszahlung", payoutRows.map((p) => p.row)],
    ];
    const perRule = new Map<number, { hit: RuleHit; counts: Map<string, number> }>();
    const noRule = new Map<string, number>();
    for (const [label, rows] of groups) {
        for (const r of rows) {
            const hit = input.ruleHits.get(r.id);
            if (!hit) {
                bump(noRule, label);
                continue;
            }
            const entry = perRule.get(hit.ruleId) ?? { hit, counts: new Map<string, number>() };
            bump(entry.counts, label);
            perRule.set(hit.ruleId, entry);
        }
    }
    if (!perRule.size) out.push("  keine");
    for (const { hit, counts } of [...perRule.values()].sort((a, b) => a.hit.rank - b.hit.rank)) {
        line(`Regel ${hit.ruleId} (Rang ${hit.rank}; ${hit.actions.join(", ") || "ohne Aktion"})`, listing(counts));
    }
    line("von keiner Regel getroffen", listing(noRule));

    // ---------- M ----------
    head("M — Mandate, Karten und PayPal-Konten");
    const spanText = agoText;
    for (const a of input.accounts.filter((x) => x.kind === "paypal")) {
        line(`PayPal-Konto ${a.id}`, spanText(real.filter((p) => p.row.accountId === a.id).map((p) => p.row)));
    }
    /** Where the bookings lie and which PayPal account their pairs belong to; "eindeutig" if only one. */
    const verdicts: string[] = [];
    const describe = (label: string, list: BankBooking[], accountWord: string) => {
        const where = new Map<string, number>();
        for (const b of list) bump(where, `${accountWord} ${b.row.accountId}`);
        const to = new Map<string, number>();
        for (const b of list) bump(to, owner.has(b.row.id) ? `PayPal ${owner.get(b.row.id)}` : "ohne Paar");
        const targets = [...to.keys()].filter((k) => k !== "ohne Paar");
        const verdict = targets.length === 0 ? "ohne Paar" : targets.length === 1 ? `eindeutig ${targets[0]}` : "gemischt";
        verdicts.push(`${label} → ${verdict}`);
        line(`${label} (${list.length})`, `${listing(where)}; Paare: ${listing(to)}; ${spanText(list.map((b) => b.row))}`);
    };
    const giroBank = debits.filter((b) => b.kind === "giro");
    sorted(mandates).forEach(([m], i) => describe(`Mandat ${i + 1}`, giroBank.filter((b) => b.row.mandateId === m), "Girokonto"));
    const noMandate = giroBank.filter((b) => !b.row.mandateId);
    if (noMandate.length) {
        describe("ohne Mandat", noMandate, "Girokonto");
        const types = new Map<string, number>();
        for (const b of noMandate) bump(types, `${b.row.bookingText && b.row.bookingText.length <= 40 && !/\d/.test(b.row.bookingText) ? b.row.bookingText : "(andere)"}`);
        line("  ohne Mandat nach Umsatzart", listing(types));
    }
    const giroCredits = credits.filter((b) => b.kind === "giro");
    if (giroCredits.length) describe("Gutschriften im Girokonto", giroCredits, "Girokonto");
    for (const a of input.accounts.filter((x) => x.kind === "card")) {
        describe(`Kreditkarte ${a.id}`, bank.filter((b) => b.kind === "card" && b.row.accountId === a.id && !b.row.isReturn), "Karte");
    }
    line("Zuordnung", verdicts.join("; ") || "–");

    // ---------- N ----------
    head("N — Als abgelehnt gemeldete Zahlungen");
    const declined = real.filter((p) => p.kind === "declined");
    const declinedStatus = new Map<string, number>();
    const declinedVerdict = new Map<string, number>();
    const declinedDebits = new Map<string, number>();
    const declinedCategory = new Map<string, number>();
    const declinedRefundLags: number[] = [];
    const usedRefunds = new Set<number>();
    for (const d of declined) {
        bump(declinedStatus, d.row.declined === "cancelled" ? "abgebrochen" : "abgelehnt");
        // A refund of the same amount in the account after it, whatever the name (file and fetch write names apart)
        const refund = refunds.find((r) => r.row.accountId === d.row.accountId && r.row.amount === -d.row.amount && inWindow(r.day - d.day, WINDOWS.declinedRefund) && !usedRefunds.has(r.row.id));
        if (refund) {
            usedRefunds.add(refund.row.id);
            declinedRefundLags.push(refund.day - d.day);
        }
        // A booked payment of the same amount around it: the one the refund gives back, or a new try
        const booked = payments.some((p) => p.row.accountId === d.row.accountId && p.row.amount === d.row.amount && inWindow(p.day - d.day, WINDOWS.declinedBooked));
        bump(declinedVerdict, refund ? (booked ? "Erstattung und gebuchte Zahlung (doppelt?)" : "Erstattung, keine gebuchte Zahlung") : booked ? "gebuchte Zahlung, keine Erstattung (neuer Versuch?)" : "weder noch (kein Geld bewegt?)");
        // A debit of the same amount at the bank: then money moved after all
        const debit = debits.find((b) => b.row.amount === d.row.amount && inWindow(b.day - d.day, WINDOWS.payment));
        bump(declinedDebits, debit ? (debit.kind === "card" ? "auf der Karte" : "im Girokonto") : "keine");
        bump(declinedCategory, d.row.categoryCounts === null ? "ohne Kategorie" : d.row.categoryCounts ? "zählt in Auswertungen" : "zählt nicht in Auswertungen");
    }
    line("Zahlungen", declined.length);
    line("Status", listing(declinedStatus));
    line("Was dabei liegt", listing(declinedVerdict));
    line(`  Tage bis zur Erstattung (${WINDOWS.declinedRefund.min} bis ${WINDOWS.declinedRefund.max})`, distribution(declinedRefundLags));
    line(`Belastung gleichen Betrags (${WINDOWS.payment.min} bis +${WINDOWS.payment.max} Tage)`, listing(declinedDebits));
    line("Kategorie", listing(declinedCategory));

    // ---------- O ----------
    head("O — Importierte PayPal-Buchungen: wo steht PayPals „Typ“?");
    const importedPp = paypal.filter((p) => p.row.source === "import");
    line("importiert, vom Abruf nicht übernommen", importedPp.length);
    if (importedPp.length) {
        const filled = importedPp.filter((p) => p.row.bookingText.trim()).length;
        line("mit Buchungstext", `${filled} (${share(filled, importedPp.length)})`);
        const word = (re: RegExp) => {
            const inText = importedPp.filter((p) => re.test(p.row.bookingText)).length;
            const inPurpose = importedPp.filter((p) => !re.test(p.row.bookingText) && re.test(p.row.remittance)).length;
            return `im Buchungstext ${inText}, nur im Zweck ${inPurpose}`;
        };
        line("„Erstattung“ oder „Rückzahlung“", word(/erstattung|rückzahlung|refund/i));
        line("„Storniert“, „Abgelehnt“ oder „Abgebrochen“", word(/storn|abgelehnt|abgebrochen|cancel|denied|reversed/i));
        line("„Bankgutschrift“ oder „Abbuchung“", word(/bankgutschrift|abbuchung|bank deposit|withdrawal/i));
        line("„Einbehaltung“ oder „Freigabe“", word(/einbehalt|freigabe|hold|release/i));
        line("„Währungsumrechnung“", word(/währungsumrechnung|currency conversion/i));
        line("als Erstattung erkannt (Art)", importedPp.filter((p) => p.kind === "refund").length);
        const positive = importedPp.filter((p) => p.row.amount > 0).length;
        line("Gutschriften / Belastungen", `${positive} / ${importedPp.length - positive}`);
    }

    // ---------- P ----------
    head("P — Ausgleich abgelehnter Zahlungen und Erstattungen");
    // Settled: the other side is a booking MBM made in the same account
    const settledOf = (r: Row) => r.counterId !== null && byId.get(r.counterId)?.accountId === r.accountId && byId.get(r.counterId)?.counterCreated === true;
    const marked = paypal.filter((p) => p.row.source === "bank" && (p.row.declined !== null || p.row.refund));
    const settleCount = (rows: typeof marked) => `${rows.filter((p) => settledOf(p.row)).length} ausgeglichen, ${rows.filter((p) => !settledOf(p.row)).length} ohne`;
    line("abgelehnt oder abgebrochen", settleCount(marked.filter((p) => p.row.declined !== null)));
    line("Erstattungen (Marke)", settleCount(marked.filter((p) => p.row.refund)));
    // The same transaction number twice in an account: a payment stored as booked and once more as rejected
    const refs = new Map<string, number>();
    for (const p of paypal) if (p.row.source === "bank" && p.row.bankReference) bump(refs, `${p.row.accountId}|${p.row.bankReference}`);
    const twice = [...refs.values()].filter((n) => n > 1).length;
    line("Transaktionsnummer doppelt", twice);

    // ---------- Q ----------
    head("Q — Zuordner: Herkunft von Zahlungen (plans/herkunft-zuordner.md), Vergleich mit heute");
    const ORIGIN_TEXT: Record<FundingSource, string> = { credit: "Später bezahlen", balance: "Guthaben", debit: "Abbuchung", external: "andere Quelle", settled: "erstattet, Herkunft offen" };
    const LEVEL_TEXT: Record<string, string> = { sure: "sicher", likely: "wahrscheinlich", possible: "möglich", low: "darunter" };
    const SECTION_TEXT: Record<string, string> = { pending: "vorläufig", proven: "belegt", unproven: "nicht belegt", overproven: "überbelegt" };
    const today = input.today ?? todayIso();
    const allCases: FundingCase[] = [];
    const repaymentPairings: ReturnType<typeof runFunding>["repayments"] = [];
    const refundPairings: ReturnType<typeof runFunding>["refunds"] = [];
    const paymentStatus = new Map<number, string>();
    let balanceDays = 0;
    const sectionState = new Map<string, number>();
    for (const a of input.accounts.filter((x) => x.kind === "paypal")) {
        const fb: FundingBooking[] = [];
        for (const { row: r } of paypal.filter((p) => p.row.accountId === a.id)) {
            if (r.fundingOfId !== null) continue;
            const partner = r.counterId === null ? undefined : byId.get(r.counterId);
            if (r.counterCreated) {
                // MBM's own: a settlement in the same account is left out, a counter booking of a debit elsewhere is a feature
                if (partner?.accountId === r.accountId) continue;
                fb.push({ id: r.id, date: r.date, amount: r.amount, counterparty: r.counterparty, text: `${r.counterparty} ${r.remittance}`, role: "debitCounter", declined: false, statusKnown: true, settledByHand: false });
                continue;
            }
            const role: FundingBooking["role"] = r.transfer === "repayment" ? "repayment" : r.refund ? "refund" : r.amount < 0 && r.transfer === null ? "payment" : "other";
            const byHand = partner !== undefined && partner.accountId === r.accountId && partner.counterCreated && partner.createdBy !== null;
            fb.push({
                id: r.id,
                date: r.date,
                amount: r.amount,
                counterparty: r.counterparty || r.ultimateParty,
                text: `${r.counterparty} ${r.remittance} ${r.bookingText}`,
                role,
                declined: r.declined !== null,
                statusKnown: r.source === "bank",
                settledByHand: byHand,
            });
            if (role === "payment") paymentStatus.set(r.id, r.declined !== null ? "abgelehnt" : r.source === "bank" ? "gebucht" : "Import");
        }
        const balances = (input.balances ?? []).filter((b) => b.accountId === a.id);
        balanceDays += balances.length;
        // The reconciliation with the balance, without MBM's settlements (as the matcher reads M5)
        const mbmOwn = (r: Row) => r.fundingOfId !== null || (r.counterCreated && r.createdBy === null && byId.get(r.counterId ?? -1)?.accountId === r.accountId);
        const own = paypal.filter((p) => p.row.accountId === a.id && !mbmOwn(p.row)).map((p) => ({ date: p.row.date, amount: p.row.amount }));
        const sections = reconcile(balances, own, today);
        for (const sec of sections) bump(sectionState, SECTION_TEXT[sec.status]);
        const res = runFunding({ bookings: fb, sections, today });
        allCases.push(...res.cases);
        repaymentPairings.push(...res.repayments);
        refundPairings.push(...res.refunds);
    }
    const origins = new Map<string, number>();
    const caseState = new Map<string, number>();
    const caseLevels = new Map<string, number>();
    for (const c of allCases) {
        bump(origins, ORIGIN_TEXT[c.source]);
        bump(caseState, c.priorOnly ? "beim Startwissen" : c.assigned ? "zugeordnet" : "offen");
        if (!c.priorOnly) bump(caseLevels, LEVEL_TEXT[c.level] ?? c.level);
    }
    line("Fälle", allCases.length);
    line("  nach Herkunft", listing(origins));
    line("  zugeordnet / offen / beim Startwissen", listing(caseState));
    line("  Stufe (ohne Startwissen)", listing(caseLevels));

    const caseOfPayment = new Map(allCases.filter((c) => c.paymentId !== null).map((c) => [c.paymentId!, c]));
    const repState = new Map<string, number>();
    const repLags: number[] = [];
    for (const r of repaymentPairings) {
        if (r.paymentId !== null) {
            bump(repState, caseOfPayment.get(r.paymentId)?.values.M4 === "partial" ? "zugeordnet, nach Erstattungen" : "zugeordnet, gleicher Betrag");
            const lag = r.points.find((p) => p.key === "M2")?.value;
            if (lag !== undefined) repLags.push(Number(lag));
        } else bump(repState, r.best && r.best.probability >= 0.3 ? "offen, mit Vorschlag" : r.candidates ? "ohne Kauf (Kandidaten zu unsicher)" : "ohne Kauf (kein Kandidat)");
    }
    line("Rückzahlungen", `${repaymentPairings.length}: ${listing(repState)}`);
    line("  Tage vom Kauf bis zur Rückzahlung", distribution(repLags));
    // Instalments: a repayment without a purchase next to another of the same amount about a month apart
    const repRows = repaymentPairings.map((r) => byId.get(r.id)!);
    const instalments = repaymentPairings.filter((r) => {
        if (r.paymentId !== null) return false;
        const me = byId.get(r.id)!;
        return repRows.some((o) => o.id !== me.id && o.accountId === me.accountId && o.amount === me.amount && Math.abs(Math.abs(dayOf(o.date) - dayOf(me.date)) - 30) <= 5);
    }).length;
    line("  ohne Kauf, gleicher Betrag im Monatsabstand", `${instalments} (Hinweis auf Ratenzahlung)`);
    // Repayments without a candidate: what of the same amount lies around them
    const noCandidate = new Map<string, number>();
    for (const r of repaymentPairings.filter((x) => x.candidates === 0)) {
        const me = byId.get(r.id)!;
        const same = paypal.filter((p) => p.row.accountId === me.accountId && p.row.id !== me.id && p.row.amount === me.amount && !p.row.counterCreated);
        const lags = same.map((p) => dayOf(me.date) - p.day);
        const payments = same.filter((p) => p.row.transfer === null);
        const k = payments.some((p) => inWindow(dayOf(me.date) - p.day, { min: 0, max: 60 }))
            ? "Zahlung 0–60 Tage davor (zu den Erstattungen passt der Rest nicht)"
            : payments.some((p) => inWindow(dayOf(me.date) - p.day, { min: 61, max: 365 }))
              ? "Zahlung 61–365 Tage davor"
              : payments.some((p) => p.day > dayOf(me.date))
                ? "Zahlung nur danach"
                : lags.length
                  ? `nur andere Art (${[...new Set(same.map((p) => PAYPAL_KIND_TEXT[p.kind]))].join(", ")})`
                  : "nichts über denselben Betrag";
        bump(noCandidate, k);
    }
    line("  ohne Kandidat: über denselben Betrag liegt", listing(noCandidate));

    const refState = new Map<string, number>();
    for (const r of refundPairings) {
        if (r.paymentId !== null) bump(refState, `zur Zahlung (${paymentStatus.get(r.paymentId) ?? "?"})`);
        else bump(refState, r.best && r.best.probability >= 0.3 ? "ohne Zahlung, mit Vorschlag" : "ohne Zahlung");
    }
    line("Erstattungen (Marke)", `${refundPairings.length}: ${listing(refState)}`);

    const featureData = (key: string) => {
        const m = new Map<string, number>();
        for (const c of allCases) if (c.paymentId !== null && c.values.M7 !== undefined) bump(m, c.values[key] ?? "keine Daten");
        return listing(m);
    };
    line("Merkmal M3 Abbuchung in der Nähe", featureData("M3"));
    line("Abschnitte je Status (ohne MBM)", `${listing(sectionState) || "keine"} (${balanceDays} Tage mit Saldo)`);
    line("Merkmal M5 Saldo des Abschnitts", featureData("M5"));
    line("  Fälle allein aus einer Lücke (ohne Marke)", allCases.filter((c) => c.paymentId !== null && c.values.M5 === "nodrop" && !c.refundIds.length && c.repaymentId === null && c.values.M7 === "booked").length);
    line("Merkmal M8 weitergeleitet", featureData("M8"));

    // Compared with today: what MBM booked (settlements by MBM, not by hand) and what the matcher would book
    const settledNow = (id: number) => {
        const r = byId.get(id);
        const partner = r?.counterId == null ? undefined : byId.get(r.counterId);
        return partner !== undefined && partner.accountId === r!.accountId && partner.counterCreated && partner.createdBy === null;
    };
    const compare = new Map<string, number>();
    const changeWhy = new Map<string, number>();
    for (const c of allCases) {
        let changed = false;
        for (const id of [...(c.paymentId !== null ? [c.paymentId] : []), ...c.refundIds]) {
            const target = c.entries.find((e) => e.forId === id)?.kind;
            const k = settledNow(id)
                ? target === "settle"
                    ? "Ausgleich bleibt"
                    : target === "credit"
                      ? "Ausgleich wird Kredit"
                      : "Ausgleich entfällt"
                : target === "settle"
                  ? "Ausgleich neu"
                  : target === "credit"
                    ? "Kredit neu"
                    : "nichts, wie heute";
            bump(compare, k);
            if (k === "Ausgleich entfällt" || k === "Ausgleich neu" || k === "Kredit neu") changed = true;
        }
        if (changed) {
            const top = [...c.points].sort((x, y) => y.points - x.points)[0];
            bump(changeWhy, c.repaymentId !== null ? "Rückzahlung" : top ? `${top.key}=${top.value}` : "Zuordnung der Erstattung");
        }
    }
    // A settlement of today whose booking is in no case would go without a word: count it
    const covered = new Set(allCases.flatMap((c) => [...(c.paymentId !== null ? [c.paymentId] : []), ...c.refundIds]));
    for (const p of paypal) if (!covered.has(p.row.id) && !p.row.counterCreated && settledNow(p.row.id)) bump(compare, "Ausgleich entfällt (ohne Fall)");
    line("Vergleich mit heute (je Buchung)", listing(compare));
    line("  Grund der Änderungen (je Fall)", listing(changeWhy));

    // ---------- Result ----------
    head("Ergebnis");
    const covers = (pick: (f: Features) => boolean) => feats.length > 0 && feats.every(pick);
    const giroSearch = covers((f) => f.iban)
        ? `iban:${PAYPAL_IBAN} <0`
        : covers((f) => f.name)
          ? "gegenseite:paypal <0"
          : covers((f) => f.iban || f.name)
            ? `(iban:${PAYPAL_IBAN} ODER gegenseite:paypal) <0`
            : feats.length
              ? `kein suchbares Merkmal trifft alle; die Gläubiger-ID (nicht suchbar) trifft ${share(feats.filter((f) => f.creditor).length, feats.length)}`
              : "keine Belastungen gefunden";
    line("Vorlage Girokonto (dazu konto:<Girokonto>)", giroSearch);
    const cardSearch = !cardPaypal.length
        ? "keine Buchungen gefunden"
        : cardPaypal.every((r) => /paypal/i.test(r.counterparty))
          ? "gegenseite:paypal"
          : cardPaypal.every((r) => /paypal/i.test(r.remittance))
            ? "zweck:paypal"
            : "paypal";
    line("Vorlage Karte (dazu konto:<Kreditkarte>)", cardSearch);
    line("Wartezeit", lags.length ? `${Math.max(...lags) + WAIT_MARGIN} Tage` : "nicht ableitbar");
    line("Erstattungen", listing(refundTo));
    line("Umfang E6", `${derived.length} errechnete Abbuchungen, ${debits.filter((b) => b.row.counterId !== null && byId.get(b.row.counterId)?.fundingOfId != null).length} Verknüpfungen zu lösen`);
    line("Zielkonto der Gegenbuchung", verdicts.join("; ") || "–");
    line("Als abgelehnt gemeldet", listing(declinedVerdict));
    line("Ohne Ausgleich (abgelehnt, Erstattung)", `${marked.filter((p) => p.row.declined !== null && !settledOf(p.row)).length}, ${marked.filter((p) => p.row.refund && !settledOf(p.row)).length}`);
    line("Transaktionsnummer doppelt", twice);
    line("Zuordner: Herkunft", listing(origins));
    line("Zuordner: Vergleich mit heute", listing(compare));
    const ppSources = new Map<string, number>();
    for (const p of paypal) bump(ppSources, sourceText(p.row.source));
    line("Herkunft der PayPal-Buchungen", listing(ppSources));
    line("Regeln vor der Vorlage (IDs)", [...perRule.values()].sort((a, b) => a.hit.rank - b.hit.rank).map((e) => e.hit.ruleId).join(", ") || "keine");
    return out;
}
