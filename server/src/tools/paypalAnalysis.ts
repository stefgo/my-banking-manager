// Step 0 of plans/paypal-belege.md: how PayPal shows in the other accounts MBM fetches. Takes the
// bookings of the PayPal accounts and of the FinTS current accounts and credit cards, and tells
// which features find PayPal's debits there, how far they lie from the payment, how repayments of
// "Pay in 30 days" are fetched, where refunds go, what is linked already, which rules hit these
// bookings and which PayPal account each mandate and card belongs to; for E9 (plans/paypal-e9.md)
// where the money of the refunds of rejected payments came from; and what came from a fetch and
// what from a CSV import. The output holds counts, day spans,
// shares and ids only: never names, shops, purposes, amounts, dates, IBANs, mandates or references.
// Used by paypal-info; reads nothing itself.

import { foldText } from "@mbm/shared";

export type AccountKind = "paypal" | "giro" | "card";

export interface AccountInfo {
    id: number;
    kind: AccountKind;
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
    /** The connector's hint at a rejected or cancelled payment this credit may give back. */
    voided: boolean;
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
    /**
     * From the refund of a rejected payment to a bank debit of the same amount: the payment lies up to
     * 45 days before the refund (as the connector looks), its debit up to 14 days after the payment.
     */
    voided: { min: -45, max: 14 },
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

type PaypalKind = "payment" | "refund" | "income" | "repayment" | "credit" | "payout" | "refund_rejected" | "derived" | "created";

const PAYPAL_KIND_TEXT: Record<PaypalKind, string> = {
    payment: "Zahlung",
    refund: "Erstattung",
    income: "Eingang",
    repayment: "Rückzahlung „Später bezahlen“",
    credit: "Kredit „Später bezahlen“",
    payout: "Auszahlung",
    refund_rejected: "Erstattung zu abgelehnter Zahlung",
    derived: "von MBM errechnet",
    created: "von MBM angelegt",
};

function paypalKind(r: Row): PaypalKind {
    if (r.fundingOfId !== null) return "derived";
    if (r.counterCreated) return "created";
    if (r.transfer === "repayment" || r.transfer === "credit" || r.transfer === "payout") return r.transfer;
    if (r.voided || r.transfer === "refund") return "refund_rejected";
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
    line("Erstattungen zu abgelehnten Zahlungen", real.filter((p) => p.kind === "refund_rejected").length);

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
    head("N — Erstattungen zu abgelehnten Zahlungen (E9)");
    const voidedRefunds = real.filter((p) => p.kind === "refund_rejected");
    line("Erstattungen zu abgelehnten Zahlungen", voidedRefunds.length);
    /** Bank debits that belong to something else: a booked payment (pair) or a repayment. */
    const taken = new Set([...pairs.map((p) => p.bank.row.id), ...repaymentBank]);
    const voidedWhere = new Map<string, number>();
    const voidedVerdict = new Map<string, number>();
    const voidedDebits = new Map<string, number>();
    const voidedLags: number[] = [];
    const voidedLinks = new Map<string, number>();
    const voidedCategory = new Map<string, number>();
    const voidedOwnLink = new Map<string, number>();
    const voidedAnyName = new Map<string, number>();
    let otherPayment = 0;
    let takenOnly = 0;
    for (const r of voidedRefunds) {
        // Forwarded to the card or the current account, as other refunds
        const found = credits.filter((b) => b.row.amount === r.row.amount && inWindow(b.day - r.day, WINDOWS.refund) && !forwarded.has(b.row.id));
        const to = found.find((b) => b.kind === "card") ?? found.find((b) => b.kind === "giro");
        if (to) forwarded.add(to.row.id);
        bump(voidedWhere, to ? (to.kind === "card" ? "an die Karte weitergeleitet" : "aufs Girokonto weitergeleitet") : "im Guthaben geblieben");
        // A debit of the same amount around it: the money of the rejected payment taken from the bank?
        const near = debits.filter((b) => -b.row.amount === r.row.amount && inWindow(b.day - r.day, WINDOWS.voided));
        const free = near.filter((b) => !taken.has(b.row.id));
        if (near.length && !free.length) takenOnly++;
        bump(voidedDebits, `${oneOrMore(free.length)}${free.length ? ` (${[...new Set(free.map((b) => (b.kind === "giro" ? "Girokonto" : "Karte")))].join("/")})` : ""}`);
        const linkOf = (b: BankBooking) => {
            const partner = b.row.counterId === null ? undefined : byId.get(b.row.counterId);
            return !partner ? "unverknüpft" : partner.counterCreated && kindOf.get(partner.accountId) === "paypal" ? "mit angelegter Gegenbuchung im PayPal-Konto" : "mit etwas anderem verknüpft";
        };
        for (const b of free) {
            voidedLags.push(b.day - r.day);
            bump(voidedLinks, linkOf(b));
        }
        const created = free.some((b) => linkOf(b) === "mit angelegter Gegenbuchung im PayPal-Konto");
        bump(voidedVerdict, to ? "weitergeleitet" : created ? "Belastung mit angelegter Gegenbuchung" : free.length ? "Belastung ohne angelegte Gegenbuchung" : "im Guthaben, ohne Belastung");
        // A booked payment to the same counterparty and amount before it: then the payment was not rejected after all
        if (payments.some((p) => p.party && p.party === compact(r.row.counterparty || r.row.ultimateParty) && -p.row.amount === r.row.amount && inWindow(r.day - p.day, { min: 0, max: -WINDOWS.voided.min }))) otherPayment++;
        // What the button of E9 would show: debits of the same amount in the account, up to 45 days before, whatever the name
        const sameAmount = payments.filter((p) => p.row.accountId === r.row.accountId && -p.row.amount === r.row.amount && inWindow(r.day - p.day, { min: 0, max: -WINDOWS.voided.min }));
        const sources = [...new Set(sameAmount.map((p) => sourceText(p.row.source)))].sort();
        bump(voidedAnyName, sameAmount.length ? `${oneOrMore(sameAmount.length)} (${sources.join(" und ")})` : "keiner");
        bump(voidedCategory, r.row.categoryCounts === null ? "ohne Kategorie" : r.row.categoryCounts ? "zählt in Auswertungen" : "zählt nicht in Auswertungen");
        const own = r.row.counterId === null ? undefined : byId.get(r.row.counterId);
        bump(voidedOwnLink, !own ? "unverknüpft" : own.counterCreated ? "mit von MBM angelegter Buchung" : "mit vorhandener Buchung");
    }
    line("Verbleib", listing(voidedWhere));
    line(`Belastung gleichen Betrags (${WINDOWS.voided.min} bis +${WINDOWS.voided.max} Tage)`, listing(voidedDebits));
    line("  Tage der Belastung nach der Erstattung", distribution(voidedLags));
    line("  diese Belastungen", listing(voidedLinks));
    line("  nur Belastungen mit eigener Zahlung", takenOnly);
    line("gebuchte Zahlung gleicher Gegenseite davor", otherPayment);
    line("Zahlung gleichen Betrags davor, ohne Name", listing(voidedAnyName));
    line("Kategorie der Erstattung", listing(voidedCategory));
    line("Erstattung selbst", listing(voidedOwnLink));
    line("Buchungstext „Erstattung zu abgelehnter …“", voidedRefunds.filter((p) => /zu abgelehnter/i.test(p.row.bookingText)).length);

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
    line("E9", listing(voidedVerdict));
    const ppSources = new Map<string, number>();
    for (const p of paypal) bump(ppSources, sourceText(p.row.source));
    line("Herkunft der PayPal-Buchungen", listing(ppSources));
    line("Regeln vor der Vorlage (IDs)", [...perRule.values()].sort((a, b) => a.hit.rank - b.hit.rank).map((e) => e.hit.ruleId).join(", ") || "keine");
    return out;
}
