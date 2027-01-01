// Invented data for the screenshots in docs/. Every answer the web client gets during a capture
// comes from here (see capture.ts), and capture.ts checks each one against the response schema of
// its route in shared/src/api.ts.
//
// Nothing here is real: names, IBANs (examples from documentation and test data), amounts. The
// figures are not written out but derived from one list of bookings, so the balance in the header,
// the chart, the group sums and the cashflow card agree with each other the way they do in MBM.
//
// The clock is fixed: TODAY is the day the screenshots show, and every date below is relative to
// it. capture.ts freezes the browser's clock to FIXED_NOW, so "Heute" and "seit 30 Tagen" stay
// the same from run to run.

import {
    BUILTIN_IMPORT_FORMATS,
    formatIsoDay,
    formatSignedCents,
    type ActivityAction,
    type ActivityChange,
    type ActivityEntry,
    type ActivityRef,
    type ActivityRefKind,
    type ActivitySnapshot,
    type ActivityValue,
    ACTIVITY_REFS_INLINE,
    columnsFromFormat,
    addDaysIso,
    ibanProblem,
    CARD_CONFIGS,
    DEFAULT_CARDS,
    DEFAULT_CATEGORIES,
    nextStandingOrderDate,
    parseTxQuery,
    forecast as workForecast,
    scopeParts,
    FORECAST_DAYS,
    seriesKey,
    type ForecastKnown,
    standingOrderDates,
    toTxQueryTarget,
    matchTxQuery,
    isAutoLinked,
    isCounterCreated,
    isHandLinked,
    madeInMbm,
    settlementOf,
    compileRule,
    compileTopics,
    evaluateRule,
    evaluateTopics,
    ruleConditionHits,
    ruleHasAction,
    type CompiledTopic,
    type RuleBooking,
    type RuleCounterSide,
    type RulePath,
    type RulePathCounter,
    type RuleStep,
    type SuppliedRuleKey,
    type RuleCounterMatch,
    type RuleCreateMatch,
    type Mandate,
    type PaypalTemplates,
    DEFAULT_FUNDING_SETTINGS,
    FUNDING_FEATURES,
    FUNDING_MODEL_VERSION,
    type FundingCaseView,
    type FundingModelView,
    type FundingOverview,
    type FundingSettingsData,
    type FundingSummary,
    type Reconciliation,
    reconcile,
    reconcileTotals,
    type TxFunding,
    type RuleResult,
    type RuleEdit,
    type RuleExtract,
    type RuleSample,
    type RuleTestResult,
    type RuleTopic,
    type AccessGrant,
    type Account,
    type AccountGroup,
    type BankConnection,
    type Category,
    type Order,
    type Rule,
    type Transaction,
    type TxRange,
    type ImportPreview,
} from "@mbm/shared";

export const TODAY = "2026-11-20";
/** Mid-morning in Berlin, so "Heute" and "Gestern" fall on the days of the bookings. */
export const FIXED_NOW = new Date("2026-11-20T10:30:00+01:00");
export const TIMEZONE = "Europe/Berlin";

const at = (date: string, time = "08:00:00") => `${date}T${time}.000Z`;
const NO_INFO = { attributes: [], notes: "" };
/** Accounts and groups also hold dates. */
const NO_ACCOUNT_INFO = { ...NO_INFO, dates: [] };

// ---------- Users and the signed-in session ----------

export const me = { id: 1, name: "Alex", role: "admin" as const, deviceId: 1, sessionLocked: false, sessionIdleMinutes: 10 };

export const users = [
    { id: 1, name: "Alex", role: "admin" as const, totpActive: true, createdAt: at("2026-05-02", "17:12:00"), lastLoginAt: at(TODAY, "09:28:00") },
    { id: 2, name: "Sam", role: "member" as const, totpActive: true, createdAt: at("2026-05-02", "17:40:00"), lastLoginAt: at("2026-11-19", "19:05:00") },
];

export const passkeys = [
    { id: 1, name: "MacBook", createdAt: at("2026-11-02", "18:20:00"), lastUsedAt: at(TODAY, "09:28:00"), userKey: true },
    { id: 2, name: "iPhone", createdAt: at("2026-11-02", "18:24:00"), lastUsedAt: null, userKey: true },
];

/** How the server sees the browser: from the home network, with passwordNetworks set. */
export const connection = { restricted: true, internal: true, address: "192.168.1.20" };

/** Three daily backups and one by hand (GET /api/system/backups). */
export const backups = {
    hours: 24,
    keep: 7,
    backups: [
        { name: "2026-11-20-084100", at: at(TODAY, "08:41:00"), bytes: 6_214_800 },
        { name: "2026-11-20-020500", at: at(TODAY, "02:05:00"), bytes: 6_210_704 },
        { name: "2026-11-19-020500", at: at("2026-11-19", "02:05:00"), bytes: 6_186_128 },
        { name: "2026-11-18-020500", at: at("2026-11-18", "02:05:00"), bytes: 6_161_552 },
    ],
};

export const devices = [
    { id: 1, userId: 1, name: "Firefox auf macOS", kind: "web", createdAt: at("2026-10-30", "18:02:00"), lastSeenAt: at(TODAY, "09:28:00"), current: true },
    { id: 2, userId: 1, name: "Safari auf iPhone", kind: "web", createdAt: at("2026-09-14", "07:45:00"), lastSeenAt: at("2026-11-19", "07:51:00"), current: false },
    { id: 3, userId: 2, name: "Chrome auf Windows", kind: "web", createdAt: at("2026-08-03", "20:10:00"), lastSeenAt: at("2026-11-19", "19:05:00"), current: false },
    { id: 4, userId: 1, name: "MacBook", kind: "device", createdAt: at("2026-11-01", "12:00:00"), lastSeenAt: at(TODAY, "08:15:00"), current: false },
    { id: 5, userId: 1, name: "iPhone", kind: "device", createdAt: at("2026-11-12", "18:30:00"), lastSeenAt: at(TODAY, "07:40:00"), current: false },
];

// ---------- Account groups and accounts ----------

export const groups: AccountGroup[] = [
    { id: 1, parentId: null, name: "Privat", icon: "user", color: "neutral", position: 0, info: NO_ACCOUNT_INFO },
    { id: 2, parentId: 1, name: "Alltag", icon: "wallet-cards", color: "neutral", position: 0, info: NO_ACCOUNT_INFO },
    { id: 3, parentId: 1, name: "Rücklagen", icon: "layers", color: "neutral", position: 1, info: NO_ACCOUNT_INFO },
];

interface AccountSeed {
    id: number;
    kind: Account["kind"];
    connectionId: number | null;
    name: string;
    icon: Account["icon"];
    color: Account["color"];
    groupId: number;
    position: number;
    iban: string | null;
    cardNumber: string | null;
    /** Balance before the first booking below. */
    start: number;
}

const ACCOUNT_SEEDS: AccountSeed[] = [
    { id: 1, kind: "giro", connectionId: 1, name: "Girokonto", icon: "landmark", color: "blue", groupId: 2, position: 0, iban: "DE02120300000000202051", cardNumber: null, start: 215000 },
    { id: 2, kind: "credit_card", connectionId: 1, name: "Kreditkarte", icon: "credit-card", color: "violet", groupId: 2, position: 1, iban: null, cardNumber: "4910 •••• •••• 1234", start: 0 },
    // Most PayPal payments come from the current account. The purchase with "Später bezahlen" has no
    // booking for its credit yet, so the opening balance holds it, as the server's alignment does;
    // less the payment at Bohnenglück from another source, which the server moves out of it
    { id: 6, kind: "giro", connectionId: 2, name: "PayPal", icon: "wallet", color: "sky", groupId: 2, position: 2, iban: null, cardNumber: null, start: 8900 - 1290 },
    { id: 4, kind: "other", connectionId: null, name: "Bargeld", icon: "banknote", color: "green", groupId: 2, position: 3, iban: null, cardNumber: null, start: 15000 },
    { id: 3, kind: "savings", connectionId: 1, name: "Tagesgeld", icon: "piggy-bank", color: "teal", groupId: 3, position: 0, iban: "DE89370400440532013000", cardNumber: null, start: 1200000 },
    { id: 5, kind: "other", connectionId: null, name: "Urlaubskasse", icon: "tree-palm", color: "amber", groupId: 3, position: 1, iban: null, cardNumber: null, start: 60000 },
];

export const GIRO = 1;
export const CARD = 2;
export const SAVINGS = 3;
export const CASH = 4;
export const HOLIDAY = 5;
export const PAYPAL = 6;

/** What Sam, a member, may do (GET /api/access); Alex is an administrator and has no levels. */
export const access: AccessGrant[] = [
    { userId: 2, accountId: GIRO, level: "edit" },
    { userId: 2, accountId: CASH, level: "edit" },
    { userId: 2, accountId: SAVINGS, level: "read" },
    { userId: 2, accountId: HOLIDAY, level: "manage" },
];

// ---------- Bank access ----------

const LAST_SYNC = at(TODAY, "09:29:12");

export const connections: BankConnection[] = [
    {
        id: 1,
        kind: "fints",
        name: "Sparkasse",
        bankName: "Sparkasse Musterstadt",
        fints: { blz: "12030000", fintsUrl: "https://banking.example.org/fints", bic: "BYLADEM1001" },
        icon: "landmark",
        color: "red",
        myLogin: {
            id: 1,
            loginHint: "alex•••",
            status: "ready",
            lastSyncAt: LAST_SYNC,
            lastError: null,
            kind: "fints",
            inFetchAll: true,
            fints: { tanMethod: { id: "923", name: "pushTAN" }, tanMedium: "iPhone von Alex", savePin: true },
        },
        otherLogins: [{ userName: "Sam", status: "ready" }],
        accountCount: 3,
    },
    {
        id: 2,
        kind: "psd2",
        name: "PayPal",
        bankName: "PayPal",
        psd2: { aspsp: "PayPal", country: "DE" },
        icon: "wallet",
        color: "sky",
        myLogin: {
            id: 2,
            loginHint: "App ••••5d6e",
            status: "ready",
            lastSyncAt: LAST_SYNC,
            lastError: null,
            kind: "psd2",
            inFetchAll: true,
            psd2: { consentUntil: "2027-05-14T09:31:00.000Z", accountConsents: [{ accountId: PAYPAL, until: "2027-05-14T09:31:00.000Z" }] },
        },
        otherLogins: [],
        accountCount: 1,
    },
    {
        id: 3,
        kind: "web",
        name: "VW Bank",
        bankName: "Volkswagen Bank",
        web: { site: "vwbank" },
        icon: "car",
        color: "indigo",
        myLogin: {
            id: 3,
            loginHint: "••••piel",
            status: "ready",
            lastSyncAt: LAST_SYNC,
            lastError: null,
            kind: "web",
            // Asks for an approval in the app at every fetch, so Alex fetches it on its own
            inFetchAll: false,
        },
        otherLogins: [],
        accountCount: 1,
    },
];

export const connectorStatus = [
    { name: "fints", embedded: true, reachable: true, version: null as string | null, productConfigured: true },
    { name: "enablebanking", embedded: true, reachable: true, version: null as string | null, productConfigured: true },
    { name: "vwbank", embedded: true, reachable: true, version: null as string | null, productConfigured: true },
];

/** „Einstellungen → Versionen“; server and connectors get the version of the package. */
export const versions = {
    webBuild: "3f9a2c71d04b8e65",
    node: "26.13.1",
    sqlite: "3.53.4",
    sqliteCiphers: "2.4.0",
    schema: "0018-psd2-account-consents",
};

export const bankDirectory = {
    banks: 3412,
    generated: "2026-11-02",
    origin: "download" as const,
    autoUpdate: true,
    checkedAt: at(TODAY, "06:00:04"),
    lastError: null,
};

// ---------- Categories ----------

/** The start tree of a new installation (shared/src/defaults.ts), numbered in its order. */
const baseCategories: Omit<Category, "count">[] = [];
{
    let id = 0;
    DEFAULT_CATEGORIES.forEach((c, i) => {
        const parentId = ++id;
        const flow = c.flow ?? "sign";
        baseCategories.push({ id: parentId, parentId: null, name: c.name, icon: c.icon, color: c.color ?? null, position: i, flow: c.flow ?? null, effectiveFlow: flow, info: NO_INFO });
        c.children?.forEach((ch, j) =>
            baseCategories.push({ id: ++id, parentId, name: ch.name, icon: ch.icon, color: null, position: j, flow: ch.flow ?? null, effectiveFlow: ch.flow ?? flow, info: NO_INFO }),
        );
    });
}

const cat = (name: string): number => {
    const c = baseCategories.find((x) => x.name === name);
    if (!c) throw new Error(`fixtures: no category "${name}"`);
    return c.id;
};

// ---------- Bookings ----------

/** A small deterministic generator, so amounts vary without changing between runs. */
let seed = 20261120;
const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
};
const between = (lo: number, hi: number) => Math.round(lo + rand() * (hi - lo));

export const transactions: Transaction[] = [];
let nextTxId = 1;

interface Booking {
    account: number;
    date: string;
    amount: number;
    name: string;
    remittance: string;
    category: string | null;
    iban?: string | null;
    pending?: boolean;
    counterOf?: number;
    /** SEPA mandate and creditor of a direct debit. */
    mandate?: { mandateId: string; creditorId: string };
    /** Booking text of the bank; by default guessed from the booking. */
    bookingText?: string;
    /** References the bank sent; none by default. */
    refs?: Partial<Pick<Transaction, "reference" | "customerReference" | "bankReference">>;
    /** The bank reported this payment as rejected or cancelled. */
    declined?: Transaction["marks"]["declined"];
    /** The bank reported this booking as a refund. */
    refund?: boolean;
}

function bookingTextOf(b: Booking, kind: string): string {
    if (b.bookingText) return b.bookingText;
    if (kind === "credit_card") return "Kartenumsatz";
    if (b.amount > 0) return "Gutschrift";
    if (b.category === "Umbuchung") return "Überweisung";
    return b.remittance.includes("Kartenzahlung") ? "Kartenzahlung" : "Lastschrift";
}

function book(b: Booking): Transaction | null {
    if (b.date > TODAY) return null;
    const seedAccount = ACCOUNT_SEEDS.find((a) => a.id === b.account)!;
    const bank = seedAccount.connectionId !== null;
    // The booking a counter booking or settlement is made for; MBM settles what the bank reported as rejected or as a refund
    const origin = b.counterOf ? transactions.find((x) => x.id === b.counterOf)! : undefined;
    const byMatcher = !!origin && origin.accountId === b.account && (origin.marks.declined !== null || origin.marks.refund);
    const pairOrigin = byMatcher ? ("matcher" as const) : ("user" as const);
    const t: Transaction = {
        id: nextTxId++,
        accountId: b.account,
        bookingDate: b.date,
        valueDate: bank ? b.date : null,
        amount: b.amount,
        counterpartyName: b.name,
        ultimateParty: "",
        counterpartyIban: b.iban ?? null,
        remittance: b.remittance,
        bookingText: bank ? bookingTextOf(b, seedAccount.kind) : (b.bookingText ?? ""),
        reference: "",
        customerReference: "",
        bankReference: "",
        ...b.refs,
        mandateId: b.mandate?.mandateId ?? "",
        creditorId: b.mandate?.creditorId ?? "",
        counterpartyBic: "",
        counterpartyAccount: "",
        counterpartyBankCode: "",
        status: b.pending ? "pending" : "booked",
        source: bank ? "bank" : !origin ? "manual" : byMatcher ? "matcher" : "counter",
        importId: null,
        marks: { declined: b.declined ?? null, refund: b.refund ?? false, transfer: null },
        // A counter booking made in the same account settles the other side
        counter: origin ? { transactionId: origin.id, accountId: origin.accountId, made: "self", origin: pairOrigin, rule: null, edited: false, paidReleased: false } : null,
        funding: null,
        paidId: null,
        paidById: null,
        counterDropped: null,
        isReturn: false,
        returnReason: "",
        returnOfId: null,
        returnedById: null,
        categoryId: b.category ? cat(b.category) : null,
        categorySource: b.category ? (bank ? "rule" : "manual") : null,
        firstSeenAt: at(b.date, "09:29:12"),
        // What the last fetches brought is new for Alex
        unread: bank && b.date >= "2026-11-18",
        edits: { counterparty: null, remittance: null },
        original: null,
        deletedAt: null,
    };
    transactions.push(t);
    if (origin) origin.counter = { transactionId: t.id, accountId: t.accountId, made: "other", origin: pairOrigin, rule: null, edited: false, paidReleased: false };
    return t;
}

/** A booking and its counter booking in another own account. */
function transfer(from: number, to: number, date: string, amount: number, remittance: string, fromName: string, toName: string) {
    const out = book({ account: from, date, amount: -amount, name: toName, remittance, category: "Umbuchung" });
    if (out) book({ account: to, date, amount, name: fromName, remittance, category: "Umbuchung", counterOf: ACCOUNT_SEEDS.find((a) => a.id === to)!.connectionId === null ? out.id : undefined });
}

/** Pairs not linked yet: what "Umsätze verknüpfen" suggests. */
const unlinked: [Transaction, Transaction][] = [];

/** The two sides of a move between accounts of a bank. */
function pair(out: Transaction | null, back: Transaction | null, auto: boolean) {
    if (!out || !back) return;
    if (!auto) {
        unlinked.push([out, back]);
        return;
    }
    const link = { made: null, origin: "auto", rule: null, edited: false, paidReleased: false } as const;
    out.counter = { ...link, transactionId: back.id, accountId: back.accountId };
    back.counter = { ...link, transactionId: out.id, accountId: out.accountId };
}

const IBAN = {
    landlord: "DE75512108001245126199",
    utility: "DE02500105170137075030",
    employer: "DE12500105170648489890",
    insurance: "DE02300209000106531065",
    sam: "DE91100000000123456789",
};

/** What the bank writes before the purpose of a card payment; a rule of the topic "Texte" takes it away. */
const CARD_PREFIX = "VISA Debit ";

const MONTHS = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
let cardSum = 0;
for (const m of MONTHS) {
    const d = (day: number) => `${m}-${String(day).padStart(2, "0")}`;
    const [, mm] = m.split("-");
    const month = `${mm}/2026`;

    book({ account: GIRO, date: d(1), amount: -112000, name: "Hausverwaltung Lindenhof GmbH", remittance: `Miete ${month} Whg. 3. OG links`, category: "Miete", iban: IBAN.landlord });
    book({ account: GIRO, date: d(2), amount: -8900, name: "Stadtwerke Musterstadt", remittance: "Abschlag Strom und Gas, Vertrag 4471-22", category: "Energie", iban: IBAN.utility });
    book({ account: GIRO, date: d(2), amount: 40000, name: "Sam Beispiel", remittance: "Haushalt", category: "Haushaltsbeitrag", iban: IBAN.sam });
    book({ account: GIRO, date: d(5), amount: -4210, name: "Versicherung Zuversicht AG", remittance: "Haftpflicht und Hausrat", category: "Versicherungen", iban: IBAN.insurance });
    for (const day of [4, 11, 18, 25]) book({ account: GIRO, date: d(day), amount: -between(3800, 9600), name: "Frischemarkt Sonnenhof", remittance: "Kartenzahlung", category: "Supermarkt" });
    for (const day of [6, 13, 20]) book({ account: GIRO, date: d(day), amount: -between(320, 890), name: "Bäckerei Kornblume", remittance: "Kartenzahlung", category: "Bäckerei" });
    for (const day of [8, 23]) book({ account: GIRO, date: d(day), amount: -between(5200, 7400), name: "Tankstelle am Ring", remittance: "Kartenzahlung", category: "Tanken" });
    book({ account: GIRO, date: d(12), amount: -between(1400, 3200), name: "Drogerie Blau", remittance: "Kartenzahlung", category: "Drogerie" });

    // Cash: taken from the giro account, spent at the market
    const cash = book({ account: GIRO, date: d(14), amount: -20000, name: "Geldautomat Hauptstraße", remittance: `${CARD_PREFIX}Bargeldauszahlung`, category: "Bargeld" });
    if (cash) book({ account: CASH, date: d(14), amount: 20000, name: "Girokonto", remittance: "Abhebung", category: "Umbuchung", counterOf: cash.id });
    for (const day of [15, 22, 29]) book({ account: CASH, date: d(day), amount: -between(900, 2400), name: "Wochenmarkt", remittance: "Obst und Gemüse", category: "Lebensmittel" });
    book({ account: CASH, date: d(17), amount: -between(2500, 4500), name: "Eiscafé Venezia", remittance: "", category: "Freizeit" });

    // Credit card: subscriptions and online orders, settled from the giro account the next month
    if (cardSum) {
        book({ account: GIRO, date: d(10), amount: -cardSum, name: "Kreditkartenabrechnung", remittance: `Abrechnung Kreditkarte`, category: "Umbuchung" });
        book({ account: CARD, date: d(10), amount: cardSum, name: "Ausgleich vom Girokonto", remittance: "Abrechnung", category: "Umbuchung" });
    }
    cardSum = 0;
    const card = (day: number, amount: number, name: string, remittance: string, category: string) => {
        if (book({ account: CARD, date: d(day), amount: -amount, name, remittance, category })) cardSum += amount;
    };
    card(3, 1299, "Streamio Europe", "Monatsabo Familie", "Streaming & Musik");
    card(9, between(2400, 8900), "Versandhaus Nordlicht", `${CARD_PREFIX}Bestellung 4711-${mm}`, "Online-Handel");
    card(21, 999, "Klangwelle Music", "Premium", "Streaming & Musik");

    pair(
        book({ account: GIRO, date: d(16), amount: -50000, name: "Tagesgeld", remittance: "Sparrate", category: "Umbuchung", iban: "DE89370400440532013000" }),
        book({ account: SAVINGS, date: d(16), amount: 50000, name: "Alex Beispiel", remittance: "Sparrate", category: "Umbuchung" }),
        m >= "2026-10",
    );
    book({ account: GIRO, date: d(27), amount: 348750, name: "Beispiel Werke GmbH", remittance: `Gehalt ${month}`, category: "Gehalt", iban: IBAN.employer });
    book({ account: SAVINGS, date: d(30), amount: between(380, 460), name: "Sparkasse Musterstadt", remittance: "Zinsgutschrift", category: "Zinsen" });
    transfer(GIRO, HOLIDAY, d(28), 10000, "Sparrate Urlaub", "Girokonto", "Urlaubskasse");
}

// A few bookings that are not monthly
book({ account: GIRO, date: "2026-07-18", amount: -38900, name: "Reisebüro Fernweh", remittance: "Anzahlung Ferienwohnung Ostsee", category: "Urlaub" });
book({ account: HOLIDAY, date: "2026-08-12", amount: -64000, name: "Ferienwohnung Dünenblick", remittance: "Restzahlung 2 Wochen", category: "Urlaub" });
book({ account: GIRO, date: "2026-09-26", amount: -24900, name: "Möbelhaus Eiche", remittance: "Regal Wohnzimmer", category: "Einrichtung" });
book({ account: CARD, date: "2026-10-21", amount: -6400, name: "Konzerthaus Musterstadt", remittance: "2 Karten Jazzabend", category: "Konzerte & Events" });
book({
    account: GIRO,
    date: "2026-11-17",
    amount: 2490,
    name: "Versandhaus Nordlicht",
    remittance: "Erstattung Rücksendung 4711-11",
    category: "Erstattungen",
    refs: { reference: "RT-4711-11-0042", customerReference: "GUTSCHRIFT-2026-11", bankReference: "2026111700381" },
});
book({ account: GIRO, date: "2026-11-19", amount: -1890, name: "Pizzeria Da Marco", remittance: "Kartenzahlung", category: "Freizeit" });
// PayPal over PSD2: no purpose, the counterparty's e-mail in its place, the PayPal transaction number as bank reference
const paypal = (date: string, amount: number, name: string, email: string, category: string | null, bookingText: string, ref: string, marks: Pick<Booking, "declined" | "refund"> = {}) =>
    book({ account: PAYPAL, date, amount, name, remittance: email, category, bookingText, refs: { bankReference: ref }, ...marks });
// A payment PayPal reported as rejected, or a refund: MBM settles it in the balance, with the counterparty of the booking and without a category
const settle = (t: Transaction | null) =>
    t && book({ account: PAYPAL, date: t.bookingDate, amount: -t.amount, name: t.counterpartyName, remittance: t.remittance, category: null, bookingText: "Ausgleich", counterOf: t.id });
paypal("2026-08-14", -1999, "Spielwerkstatt Holzwurm", "verkauf@holzwurm.example", "Online-Handel", "Zahlung", "1AB23456CD789012E");
paypal("2026-09-03", -4590, "Kartenhaus Tickets", "tickets@kartenhaus.example", "Konzerte & Events", "Zahlung", "2BC34567DE890123F");
paypal("2026-10-05", -8900, "Möbelhaus Eichenhain", "kontakt@eichenhain.example", "Online-Handel", "Zahlung", "6FA78901BC234567K");
// Refunded: PayPal reports the payment as rejected from then on; MBM settles payment and refund
settle(paypal("2026-10-12", -2750, "Gartenwelt Online", "shop@gartenwelt.example", "Online-Handel", "Zahlung", "3CD45678EF901234G", { declined: "rejected" }));
settle(paypal("2026-10-20", 2750, "Gartenwelt Online", "shop@gartenwelt.example", "Erstattungen", "Erstattung", "4DE56789FA012345H", { refund: true }));
// Paid by card and refunded on the same day: the card shows neither
settle(paypal("2026-10-28", 1650, "Buchladen Seitenwind", "info@seitenwind.example", null, "Erstattung", "8BC90123DE456789M", { refund: true }));
settle(paypal("2026-10-28", -1650, "Buchladen Seitenwind", "info@seitenwind.example", null, "Zahlung", "9CD01234EF567890N", { declined: "rejected" }));
// The purchase at Eichenhain with "Pay in 30 days": its repayment, a move between own pockets
book({ account: PAYPAL, date: "2026-11-04", amount: -8900, name: "PayPal (Europe) S.à r.l. et Cie, S.C.A.", remittance: "", category: "Umbuchung", bookingText: "Rückzahlung Später bezahlen", refs: { bankReference: "7AB89012CD345678L" } });
const roastery = paypal("2026-11-15", -1290, "Rösterei Bohnenglück", "hallo@bohnenglueck.example", "Freizeit", "Zahlung", "5EF67890AB123456J");
// Paid later, but neither the repayment nor a credit is there yet: the bank's balance lacks it (see reconciliation)
paypal("2026-10-30", -3480, "Fahrradladen Speiche", "service@speiche.example", "Freizeit", "Zahlung", "AB12CD34EF56GH78P");
// Paid with a voucher: no debit anywhere; the user set the origin "Andere Quelle", MBM settles it
const voucher = roastery && book({ account: PAYPAL, date: "2026-11-15", amount: 1290, name: roastery.counterpartyName, remittance: roastery.remittance, category: null, bookingText: "Ausgleich", counterOf: roastery.id });
if (voucher && roastery) {
    voucher.source = "matcher";
    for (const t of [voucher, roastery]) t.counter = { ...t.counter!, origin: "matcher" };
}

// ---------- Origin of payments ----------
// What the matcher decided about the PayPal bookings: the two refunded
// payments stay at the start knowledge (settled, as before); the purchase at Eichenhain was paid
// later, so it gets a credit and its repayment belongs to it.
const byRef = (ref: string) => transactions.find((t) => t.bankReference === ref);
const settlingOf = (t: Transaction | undefined) => transactions.find((x) => x.counter?.transactionId === t?.id && x.accountId === t?.accountId && settlementOf(x) === "entry");
const eichenhain = byRef("6FA78901BC234567K");
const credit = eichenhain && book({ account: PAYPAL, date: eichenhain.bookingDate, amount: -eichenhain.amount, name: eichenhain.counterpartyName, remittance: eichenhain.remittance, category: null, bookingText: "Kredit", counterOf: eichenhain.id });
// The matcher booked the credit
if (credit && eichenhain) {
    credit.source = "matcher";
    for (const t of [credit, eichenhain]) t.counter = { ...t.counter!, origin: "matcher" };
}
interface FundingFixture {
    id: number;
    payment: Transaction | undefined;
    refunds: Transaction[];
    repayment: Transaction | undefined;
    source: FundingCaseView["source"];
    probability: number;
    priorOnly: boolean;
    fresh: FundingCaseView["fresh"];
    points: FundingCaseView["points"];
    repaymentPoints: FundingCaseView["repaymentPoints"];
    alternatives: FundingCaseView["alternatives"];
    /** A proposal the matcher left open. */
    open?: boolean;
    /** Decided by the user; by default the matcher. */
    madeBy?: "auto" | "user";
}
const fundingFixtures: FundingFixture[] = [
    {
        id: 1,
        payment: byRef("3CD45678EF901234G"),
        refunds: [byRef("4DE56789FA012345H")].filter((t) => !!t),
        repayment: undefined,
        source: "settled",
        probability: 0.97,
        priorOnly: true,
        fresh: null,
        points: [
            { key: "M7", value: "declined", points: 3.4 },
            { key: "M4", value: "full", points: 0.3 },
            { key: "R", value: "no", points: 0 },
        ],
        repaymentPoints: [],
        alternatives: [
            { source: "settled", probability: 0.97 },
            { source: "balance", probability: 0.02 },
            { source: "debit", probability: 0.01 },
            { source: "credit", probability: 0 },
        ],
    },
    {
        id: 2,
        payment: byRef("9CD01234EF567890N"),
        refunds: [byRef("8BC90123DE456789M")].filter((t) => !!t),
        repayment: undefined,
        source: "settled",
        probability: 0.97,
        priorOnly: true,
        fresh: null,
        points: [
            { key: "M7", value: "declined", points: 3.4 },
            { key: "M4", value: "full", points: 0.3 },
            { key: "R", value: "no", points: 0 },
        ],
        repaymentPoints: [],
        alternatives: [
            { source: "settled", probability: 0.97 },
            { source: "balance", probability: 0.02 },
            { source: "debit", probability: 0.01 },
            { source: "credit", probability: 0 },
        ],
    },
    {
        id: 3,
        payment: eichenhain,
        refunds: [],
        repayment: byRef("7AB89012CD345678L"),
        source: "credit",
        probability: 0.99,
        priorOnly: false,
        fresh: "new",
        points: [
            { key: "R", value: "yes", points: 6.9 },
            { key: "M7", value: "booked", points: 0.2 },
            { key: "M4", value: "none", points: 0.4 },
            { key: "M3", value: "none", points: 0.1 },
        ],
        repaymentPoints: [
            { key: "M1", value: "0", points: 0.7 },
            { key: "M2", value: "30", points: 2.6 },
            { key: "M3", value: "none", points: 0.8 },
        ],
        alternatives: [
            { source: "credit", probability: 0.99 },
            { source: "balance", probability: 0.01 },
            { source: "debit", probability: 0 },
            { source: "settled", probability: 0 },
        ],
    },
    {
        // The gap in the balance over its amount: pay later, a proposal ("Kredit aus dem Saldo schließen" is off)
        id: 4,
        payment: byRef("AB12CD34EF56GH78P"),
        refunds: [],
        repayment: undefined,
        source: "credit",
        probability: 0.96,
        priorOnly: false,
        fresh: null,
        open: true,
        points: [
            { key: "M5", value: "nodrop", points: 3 },
            { key: "M4", value: "none", points: 0.4 },
            { key: "M7", value: "booked", points: 0.2 },
            { key: "M3", value: "none", points: 0.1 },
            { key: "R", value: "pending", points: 0 },
        ],
        repaymentPoints: [],
        alternatives: [
            { source: "balance", probability: 0.03 },
            { source: "debit", probability: 0.01 },
        ],
    },
    {
        // Paid with a voucher: the user said so ("Andere Quelle"), MBM settles the payment
        id: 5,
        payment: byRef("5EF67890AB123456J"),
        refunds: [],
        repayment: undefined,
        source: "external",
        probability: 1,
        priorOnly: false,
        fresh: null,
        madeBy: "user",
        points: [],
        repaymentPoints: [],
        alternatives: [],
    },
];
for (const d of fundingFixtures) {
    const common: Omit<TxFunding, "role"> = {
        decisionId: d.id,
        source: d.source,
        madeBy: d.madeBy ?? "auto",
        level: "sure",
        open: d.open ?? false,
        stale: false,
        paymentId: d.payment?.id ?? null,
        repaymentId: d.repayment?.id ?? null,
        refundIds: d.refunds.map((t) => t.id),
        overdueDays: null,
    };
    if (d.payment) d.payment.funding = { ...common, role: "payment" };
    if (d.repayment) d.repayment.funding = { ...common, role: "repayment" };
    for (const r of d.refunds) r.funding = { ...common, role: "refund" };
    for (const e of [d.payment, ...d.refunds].map(settlingOf)) if (e) e.funding = { ...common, role: "entry" };
}

/** GET /api/accounts/:id/funding of the PayPal account. */
export function fundingOverview(accountId: number): FundingOverview {
    const own = accountId === PAYPAL ? fundingFixtures : [];
    const cases = own.map((d) => ({
        decisionId: d.id,
        paymentId: d.payment?.id ?? null,
        refundIds: d.refunds.map((t) => t.id),
        repaymentId: d.repayment?.id ?? null,
        source: d.source,
        madeBy: d.madeBy ?? ("auto" as const),
        level: "sure" as const,
        probability: d.probability,
        open: d.open ?? false,
        stale: false,
        priorOnly: d.priorOnly,
        fresh: d.fresh,
        madeByName: d.madeBy === "user" ? me.name : null,
        confirmation: null,
        createdAt: at(d.payment?.bookingDate ?? TODAY, "09:29:12"),
        points: d.points,
        repaymentPoints: d.repaymentPoints,
        alternatives: d.alternatives,
        neverCredit: false,
        paidBy: null,
        paidAmount: null,
        overdue: false,
    }));
    const bookings = own.flatMap((d) => [d.payment, ...d.refunds, d.repayment]).filter((t) => !!t);
    return { enabled: true, cases, unpaired: [], bookings };
}

/** GET /api/funding: the PayPal account, with the credit at Eichenhain as new. */
export const fundingSummary: FundingSummary = [{ accountId: PAYPAL, fresh: fundingFixtures.filter((d) => d.fresh === "new").length, changed: 0, open: fundingFixtures.filter((d) => d.open).length, stale: 0, overdue: 0 }];

export const fundingSettings: FundingSettingsData = {
    enabled: true,
    repaymentDays: DEFAULT_FUNDING_SETTINGS.repaymentDays,
    refundDays: DEFAULT_FUNDING_SETTINGS.refundDays,
    toleranceCents: DEFAULT_FUNDING_SETTINGS.toleranceCents,
    waitDays: DEFAULT_FUNDING_SETTINGS.waitDays,
    quietDays: DEFAULT_FUNDING_SETTINGS.quietDays,
    assignLevel: DEFAULT_FUNDING_SETTINGS.assignLevel,
    levels: DEFAULT_FUNDING_SETTINGS.levels,
    neverCreditQuery: null,
    creditFromGap: DEFAULT_FUNDING_SETTINGS.creditFromGap,
};

/** What two corrections moved: per feature and label, the values that gained weight. */
const LEARNT: Record<string, Record<string, number>> = { "M7:balance": { declined: 0.12 }, "M6:balance": { balance: 0.15 }, "M6:settled": { balance: 0.1 } };
/** GET /api/accounts/:id/funding-model: two corrections, a few values moved from the start knowledge. */
export const fundingModel: FundingModelView = {
    modelVersion: FUNDING_MODEL_VERSION,
    examples: 2,
    corrections: 2,
    kept: { left: 1, of: 1 },
    priorOnly: fundingFixtures.filter((d) => d.priorOnly).length,
    features: FUNDING_FEATURES.flatMap((f) =>
        Object.entries(f.start).map(([label, dist]) => {
            const gain = LEARNT[`${f.key}:${label}`] ?? {};
            const raw = f.values.map((value) => (dist[value] ?? 0) + (gain[value] ?? 0));
            const sum = raw.reduce((s, x) => s + x, 0);
            return { key: f.key, task: f.task, label, values: f.values.map((value, i) => ({ value, start: dist[value] ?? 0, now: raw[i]! / sum })) };
        }),
    ),
    corrected: [],
};

/** GET /api/transactions/:id/funding/candidates: the payments of the PayPal account before it. */
export function fundingCandidates(txId: number): Transaction[] {
    const t = transactions.find((x) => x.id === txId);
    if (!t) return [];
    return transactions
        .filter((x) => x.accountId === t.accountId && x.id !== t.id && x.amount < 0 && x.source === "bank" && !x.bookingText.startsWith("Rückzahlung") && x.bookingDate <= t.bookingDate && -x.amount >= Math.abs(t.amount) * (t.marks.refund ? 1 : 0))
        .sort((a, b) => Math.abs(Math.abs(a.amount) - Math.abs(t.amount)) - Math.abs(Math.abs(b.amount) - Math.abs(t.amount)) || b.bookingDate.localeCompare(a.bookingDate))
        .slice(0, 50);
}
// What PayPal does not report: its direct debits on the current account. The rule saved from "Regeln
// für PayPal" books each of them in the PayPal account (see PAYPAL_RULE below)
export const PAYPAL_MANDATE = { mandateId: "5RT22X9JQ3KLP", creditorId: "LU96ZZZ0000000000000000058" };
const paypalDebit = (date: string, amount: number, shop: string, n: string) => {
    const origin = book({
        account: GIRO,
        date,
        amount: -amount,
        name: "PayPal Europe S.a.r.l. et Cie S.C.A",
        remittance: `PP.${n}.PP . ${shop}, Ihr Einkauf bei ${shop}`,
        category: "Umbuchung",
        bookingText: "Lastschrift",
        iban: "LU89751000135104200E",
        mandate: PAYPAL_MANDATE,
    });
    if (origin) book({ account: PAYPAL, date, amount, name: "Girokonto", remittance: origin.remittance, category: "Umbuchung", counterOf: origin.id });
};
paypalDebit("2026-08-17", 1999, "Spielwerkstatt Holzwurm", "4821");
paypalDebit("2026-09-05", 4590, "Kartenhaus Tickets", "5932");
paypalDebit("2026-10-14", 2750, "Gartenwelt Online", "6043");
paypalDebit("2026-11-06", 8900, "Möbelhaus Eichenhain", "7154");
book({ account: GIRO, date: "2026-11-20", amount: -2499, name: "Buchhandlung Seitenweise", remittance: "Kartenzahlung", category: null });
book({ account: GIRO, date: "2026-11-20", amount: -3745, name: "Frischemarkt Sonnenhof", remittance: "Kartenzahlung", category: "Supermarkt", pending: true });

transactions.sort((a, b) => b.bookingDate.localeCompare(a.bookingDate) || b.id - a.id);

/** A booking the user deleted: kept apart from the others, so that it counts nowhere, as on the server. */
function deleted(b: Booking, when: string, from: Partial<Transaction> = {}): Transaction {
    const t = book(b)!;
    transactions.pop();
    return { ...t, ...from, unread: false, deletedAt: when };
}

/** For the deleted bookings in the settings: those of the bank and one from the import; one entered by hand goes for good. */
export const deletedTransactions: Transaction[] = [
    deleted({ account: GIRO, date: "2026-11-14", amount: -3745, name: "Frischemarkt Sonnenhof", remittance: "Kartenzahlung", category: "Supermarkt" }, at("2026-11-15", "17:42:08")),
    deleted({ account: GIRO, date: "2026-10-02", amount: -1999, name: "Streamingdienst Flimmer", remittance: "Lastschrift Probeabo", category: null }, at("2026-10-05", "08:12:40")),
    deleted({ account: CARD, date: "2026-11-09", amount: -12900, name: "Hotel Seeblick", remittance: "Reservierung, storniert", category: null }, at("2026-11-11", "19:03:51")),
    deleted({ account: PAYPAL, date: "2026-11-03", amount: -2450, name: "Kleinanzeigen Versand", remittance: "Doppelt gebucht", category: null }, at("2026-11-04", "09:27:15")),
    deleted({ account: CASH, date: "2026-04-18", amount: -1200, name: "Flohmarkt", remittance: "Doppelt erfasst", category: null }, at("2026-11-12", "20:14:33"), { source: "import", importId: 1 }),
].sort((a, b) => b.bookingDate.localeCompare(a.bookingDate) || b.id - a.id);

// ---------- Derived: accounts, categories ----------

const sumOf = (list: Transaction[]) => list.reduce((s, t) => s + t.amount, 0);

// The bank's balance of the PayPal account on the days it was fetched (balance_history): it did not drop
// for the purchase at the bicycle shop, whose credit MBM has not booked (a proposal, see fundingFixtures)
const PAYPAL_FETCH_DAYS = ["2026-08-08", "2026-08-22", "2026-09-05", "2026-09-19", "2026-10-03", "2026-10-17", "2026-10-31", "2026-11-07", "2026-11-14", "2026-11-19"];
const PAYPAL_GAP = { day: "2026-10-30", amount: 3480 };

/** GET /api/accounts/:id/reconciliation, worked out as the server does: the PayPal account has a history. */
export function reconciliation(accountId: number): Reconciliation {
    const booked = transactions.filter((t) => t.accountId === accountId && t.status === "booked");
    const now = sumOf(booked);
    const history =
        accountId === PAYPAL
            ? PAYPAL_FETCH_DAYS.map((day) => ({ day, amount: now - sumOf(booked.filter((t) => t.bookingDate > day)) - (day < PAYPAL_GAP.day ? PAYPAL_GAP.amount : 0) }))
            : [];
    const sections = reconcile(history, booked.map((t) => ({ date: t.bookingDate, amount: t.amount })), TODAY);
    const gap = (from: string, to: string) => accountId === PAYPAL && from < PAYPAL_GAP.day && PAYPAL_GAP.day <= to;
    return {
        accountId,
        sections: sections.map((x) => ({ ...x, gap: gap(x.from, x.to) })).reverse(),
        ...reconcileTotals(sections),
        pending: sections.filter((x) => x.status === "pending").length,
    };
}

/** Made-up idents that look random and stay the same from run to run. */
const identOf = (id: number) => String(1_000_000_000 + ((id * 3_830_175_929) % 9_000_000_000));

export const accounts: Account[] = ACCOUNT_SEEDS.map((s) => {
    const own = transactions.filter((t) => t.accountId === s.id);
    const pending = own.filter((t) => t.status === "pending");
    return {
        id: s.id,
        ident: identOf(s.id),
        kind: s.kind,
        connectionId: s.connectionId,
        name: s.name,
        accountName: s.name,
        bankId: s.id === PAYPAL ? "PPX7R2M4K9QTL" : s.cardNumber,
        icon: s.icon,
        color: s.color,
        groupId: s.groupId,
        position: s.position,
        access: "manage" as const,
        hidden: false,
        closedOn: null,
        iban: s.iban,
        cardNumber: s.cardNumber,
        // The holder the bank reports; offline accounts have none
        owner: s.connectionId === null ? null : s.id === GIRO ? "Alex und Sam Beispiel" : "Alex Beispiel",
        currency: "EUR",
        openingBalance: s.connectionId === null ? s.start : null,
        balance: s.start + sumOf(own),
        bookedBalance: s.start + sumOf(own) - sumOf(pending),
        pendingSum: sumOf(pending),
        pendingCount: pending.length,
        transactionCount: own.length,
        createdAt: at("2026-05-02", "17:30:00"),
        info:
            s.id === GIRO
                ? { attributes: [{ key: "Kontoinhaber", value: "Alex und Sam Beispiel" }], notes: "", dates: [{ key: "Kontoführung", date: "2026-12-30", amount: -1290, balance: false }] }
                : s.id === SAVINGS
                  ? { ...NO_ACCOUNT_INFO, dates: [{ key: "Zinsaktion endet", date: "2027-01-31", amount: null, balance: true }] }
                  : NO_ACCOUNT_INFO,
        // Offline accounts, and PayPal: the server lets its accounts take counter bookings
        acceptsCounters: s.connectionId === null || s.id === PAYPAL,
        unproven: reconciliation(s.id).unproven,
        // The matcher works on PayPal: it decided there (and its balance has a gap)
        fundingActive: s.connectionId !== null && (s.id === PAYPAL || reconciliation(s.id).unproven > 0),
        // Fetched this morning
        fetchedAt: s.connectionId === null ? null : at(TODAY, "07:45:00"),
        // Every fetch brought a balance: nothing booked since
        bankBalance: s.connectionId === null ? null : { day: TODAY, fetchedAt: at(TODAY), laterCount: 0, laterSum: 0 },
    };
});

const startOf = (id: number) => ACCOUNT_SEEDS.find((a) => a.id === id)!.start;

export const categories: Category[] = baseCategories.map((c) => ({ ...c, count: transactions.filter((t) => t.categoryId === c.id).length }));

export const categoryList = {
    items: categories,
    uncategorized: transactions.filter((t) => t.categoryId === null).length,
    none: { parentId: null, position: null },
};

// ---------- The search syntax, for the list, the rules and their hit counts ----------

function groupPath(id: number | null): string[] {
    const names: string[] = [];
    for (let g = groups.find((x) => x.id === id); g; g = groups.find((x) => x.id === g!.parentId)) names.push(g.name);
    return names;
}
function categoryPath(id: number | null): string[] {
    const names: string[] = [];
    for (let c = categories.find((x) => x.id === id); c; c = categories.find((x) => x.id === c!.parentId)) names.push(c.name);
    return names;
}
function targetOf(t: Transaction) {
    const a = accounts.find((x) => x.id === t.accountId)!;
    return toTxQueryTarget({
        counterparty: t.counterpartyName,
        ultimateParty: t.ultimateParty,
        remittance: t.remittance,
        bookingText: t.bookingText,
        iban: t.counterpartyIban,
        amount: t.amount,
        category: categories.find((c) => c.id === t.categoryId)?.name ?? "",
        categoryPath: categoryPath(t.categoryId),
        uncategorized: t.categoryId === null,
        accountPath: [a.name, ...groupPath(a.groupId)],
        accountNumber: a.iban ?? a.bankId,
        accountIdent: a.ident,
        accountIban: a.iban,
        reference: t.reference,
        mandateId: t.mandateId,
        bookingDate: t.bookingDate,
        bankDate: t.bookingDate,
        accountId: t.accountId,
        unread: t.unread,
        linked: t.counter !== null,
        autoLinked: isAutoLinked(t.counter),
        handLinked: isHandLinked(t.counter),
        counterCreated: isCounterCreated(t),
        settled: settlementOf(t) !== null,
        declined: t.marks.declined !== null,
        origin: t.funding?.source ?? null,
        fundingOpen: !!t.funding && (t.funding.open || t.funding.stale),
    });
}

export const ruleTopics: RuleTopic[] = (
    [
        ["Umbuchungen", "all"],
        ["Texte", "all"],
        ["Allgemein", "first"],
    ] as const
).map(([name, mode], i) => ({ id: i + 1, name, mode, active: true, position: i }));
const topicId = (name: string) => ruleTopics.find((t) => t.name === name)!.id;

interface RuleSeed {
    name?: string;
    extracts?: RuleExtract[];
    edits?: RuleEdit[];
    link?: string;
    create?: number;
    /** "Allgemein" by default. */
    topic?: string;
    supplied?: SuppliedRuleKey;
}

/** Query, category and, for some rules, further actions. In the order of the topics. */
const RULES: [string, string | null, RuleSeed?][] = [
    // As services/suppliedrules.ts has them
    ["betrag<0", null, { name: "Umbuchung mit gleicher Referenz", link: "konto:anders iban:gegen referenz:gegen abstand:10", topic: "Umbuchungen", supplied: "transfer-reference" }],
    ["betrag<0", null, { name: "Umbuchung mit IBAN", link: "konto:anders iban:gegen abstand:5", topic: "Umbuchungen", supplied: "transfer-iban" }],
    ['zweck:"VISA Debit"', null, { name: "Kartenzahlung kürzen", edits: [{ op: "remove", field: "remittance", text: CARD_PREFIX }], topic: "Texte" }],
    ["gegenseite:Frischemarkt", "Supermarkt"],
    [
        "gegenseite:Hausverwaltung",
        "Miete",
        {
            extracts: [{ id: "s1", input: { field: "remittance" }, type: "pattern", pattern: "Miete {monat} Whg. {wohnung}" }],
            edits: [{ op: "set", field: "remittance", value: "Miete {monat}" }],
        },
    ],
    ['gegenseite:"Stadtwerke Musterstadt"', "Energie"],
    ["zweck:Gehalt iban:DE12500105170648489890", "Gehalt"],
    ["gegenseite:Tankstelle", "Tanken"],
    ["gegenseite:Bäckerei", "Bäckerei"],
    ["gegenseite:Streamio ODER gegenseite:Klangwelle", "Streaming & Musik"],
    ["zweck:Zinsgutschrift", "Zinsen"],
    ['gegenseite:"Versandhaus Nordlicht" betrag<0', "Online-Handel"],
    [`gegenseite:paypal <-0 mandat:${PAYPAL_MANDATE.mandateId}`, "Umbuchung", { name: "PayPal: Lastschriften", create: PAYPAL }],
    ["zweck:Bargeldauszahlung", "Bargeld", { create: CASH }],
    ["gegenseite:Kreditkartenabrechnung", "Umbuchung", { link: `betrag:gegen abstand:3 konto:${identOf(CARD)}` }],
];

const parsedRules = RULES.map(([query, category, actions]) => {
    const parsed = parseTxQuery(query, { mode: "rule" });
    if (!parsed.ok) throw new Error(`fixtures: rule "${query}": ${parsed.error}`);
    return { query, category, actions, node: parsed.query };
});

const ruleRows: Rule[] = parsedRules.map((r, i) => ({
    id: i + 1,
    name: r.actions?.name ?? "",
    query: r.query,
    categoryId: r.category === null ? null : cat(r.category),
    accountIds: null,
    extracts: r.actions?.extracts ?? [],
    edits: r.actions?.edits ?? [],
    link: r.actions?.link ? { query: r.actions.link, several: r.actions.supplied ? "nearest" : "none" } : null,
    create: r.actions?.create ? { accountId: r.actions.create, matchQuery: null } : null,
    supplied: r.actions?.supplied ?? null,
    topicId: topicId(r.actions?.topic ?? "Allgemein"),
    position: i,
    active: true,
    hits: 0,
    wins: 0,
    given: { categories: 0, linked: 0, created: 0 },
}));
const compiledTopics = compileTopics(ruleTopics, ruleRows);
const IBAN_RULE = ruleRows.find((r) => r.supplied === "transfer-iban")!;

// The counter bookings a rule made name it, at both sides; so do the pairs a rule linked
for (const rule of ruleRows.filter((r) => r.create)) {
    for (const t of transactions.filter((x) => x.counter?.made === "self" && x.counter.origin === "user" && x.accountId === rule.create!.accountId && settlementOf(x) === null)) {
        const origin = transactions.find((x) => x.id === t.counter!.transactionId)!;
        for (const x of [t, origin]) x.counter = { ...x.counter!, origin: "rule", rule: { id: rule.id, name: rule.name || rule.query } };
    }
}
for (const t of transactions) if (t.counter?.origin === "auto") t.counter = { ...t.counter, origin: "rule", rule: { id: IBAN_RULE.id, name: IBAN_RULE.name } };

// A fetched booking has its category and texts from the rules; what no rule gives was set by hand
for (const t of transactions) {
    if (t.source !== "bank") continue;
    const outcome = evaluateTopics(compiledTopics, ruleBooking(t));
    if (t.categorySource === "rule" && !outcome?.category) t.categorySource = "manual";
    if (outcome?.remittance && outcome.remittance.rules.some((r) => r.topicId === topicId("Texte"))) t.edits = { ...t.edits, remittance: { value: outcome.remittance.value, source: "rule" } };
}

export const rules: Rule[] = ruleRows.map((r, i) => {
    const compiled = compileRule(r)!;
    const outcomes = transactions.map((t) => ({ t, outcome: evaluateTopics(compiledTopics, ruleBooking(t)) }));
    return {
        ...r,
        hits: outcomes.filter(({ t }) => ruleConditionHits(compiled, ruleBooking(t))).length,
        wins: outcomes.filter(({ outcome }) => outcome?.acting.includes(ruleRows[i]!)).length,
        given: {
            categories: outcomes.filter(({ t, outcome }) => t.categorySource === "rule" && outcome?.category?.rule.id === r.id).length,
            // Each pair counts once, at its debit
            linked: transactions.filter((t) => t.counter?.rule?.id === r.id && t.counter.made === null && t.amount < 0).length,
            created: transactions.filter((t) => t.counter?.rule?.id === r.id && t.counter.made === "self").length,
        },
    };
});

function ruleBooking(t: Transaction): RuleBooking {
    return { ...t, target: targetOf(t) };
}

/** A booking as the rule form shows the other side. */
const ruleSide = (t: Transaction): RuleCounterSide => ({ transactionId: t.id, accountId: t.accountId, bookingDate: t.bookingDate, amount: t.amount, counterparty: t.ultimateParty || t.counterpartyName, remittance: t.remittance });

/** What "Gegenbuchung anlegen" does with booking `t`, as the server works it out. */
function createOf(t: Transaction, create: RuleResult["create"], paid: RuleResult["paid"] = null): RuleCreateMatch | null {
    if (!create) return null;
    const skip = !accounts.find((a) => a.id === create.accountId)?.acceptsCounters
        ? "not_allowed"
        : t.counter !== null
          ? "has_counter"
          : t.status !== "booked"
            ? "pending"
            : t.accountId === create.accountId
              ? "same_account"
              : null;
    return { accountId: create.accountId, skip, paid: skip === null ? paidOf(t, create.accountId, paid) : null };
}

/** What "Zahlung suchen" finds for the counter booking of `t` in account `accountId`, as services/rulepaid.ts does. */
function paidOf(t: Transaction, accountId: number, paid: RuleResult["paid"]): RuleCounterMatch | null {
    if (!paid) return null;
    const ref = { amount: -t.amount, date: t.bookingDate, accountId, values: paid.values };
    const found = transactions.filter((c) => c.accountId === accountId && c.amount === t.amount && c.amount < 0 && !madeInMbm(c.source) && c.status === "booked" && matchTxQuery(paid.node, targetOf(c), ref));
    const side = found[0];
    return {
        matches: found.length,
        other:
            found.length === 1 && side
                ? ruleSide(side)
                : null,
    };
}

/** What the rule's search for the other side finds for booking `t`, as the server works it out. */
function counterOf(t: Transaction, link: RuleResult["link"]): RuleCounterMatch | null {
    if (!link || t.counter !== null) return null;
    const ref = { amount: t.amount, date: t.bookingDate, accountId: t.accountId, values: link.values };
    const found = transactions.filter((c) => c.id !== t.id && c.amount === -t.amount && matchTxQuery(link.node, targetOf(c), ref));
    const side = found[0];
    return {
        matches: found.length,
        other:
            found.length === 1 && side
                ? ruleSide(side)
                : null,
    };
}

/** The way of booking `t` through the rules, as services/rulepath.ts works it out: here no two rules compete for a pair. */
function pathOf(t: Transaction, topics: readonly CompiledTopic<Rule>[]): RulePath {
    const trace: RuleStep<Rule>[] = [];
    evaluateTopics(topics, ruleBooking(t), trace);
    const at = (rule: Rule | null) => (rule ? trace.findIndex((s) => s.rule === rule) : null);
    let decided: Rule | null = null;
    const counter = (s: RuleStep<Rule>): RulePathCounter | null => {
        if (!s.counter) return null;
        const { counter: c } = s;
        const base = { kind: c.kind, matches: 0, other: null, accountId: c.kind === "create" ? c.create.accountId : null, skip: null, takenBy: null };
        if (t.counter) return { ...base, state: t.counter.rule?.id === s.rule.id ? "stands" : "has_counter" };
        if (decided) return { ...base, state: "taken", takenBy: at(decided) };
        if (c.kind === "create") {
            const skip = createOf(t, c.create)!.skip;
            if (skip) return { ...base, state: "impossible", skip };
            decided = s.rule;
            return { ...base, state: "made" };
        }
        const found = counterOf(t, c.link);
        if (!found?.matches) return { ...base, state: "nothing" };
        decided = s.rule;
        return { ...base, state: found.other ? "linked" : "open", ...found };
    };
    const other = t.counter?.rule && !trace.some((s) => s.rule.id === t.counter!.rule!.id && s.counter) ? transactions.find((x) => x.id === t.counter!.transactionId) : undefined;
    return {
        steps: trace.map((s) => ({
            topicId: s.topicId,
            ruleId: s.rule.id || null,
            skippedBy: at(s.skippedBy),
            category: s.category && { id: s.category.id, takenBy: at(s.category.takenBy) },
            counterparty: s.counterparty,
            remittance: s.remittance,
            counter: counter(s),
        })),
        foundBy: other ? { ruleId: t.counter!.rule!.id, other: ruleSide(other) } : null,
    };
}

export const transaction = (id: number): Transaction | undefined => transactions.find((t) => t.id === id);

export const rulePath = (id: number): RulePath => pathOf(transactions.find((t) => t.id === id)!, compileTopics(ruleTopics, rules));

/** The sample in the rule form, worked out as the server does. */
export function testRule(draft: Omit<Rule, "id" | "topicId" | "position" | "active" | "supplied" | "hits" | "wins" | "given"> & { ruleId?: number; topicId?: number }): RuleTestResult {
    const stored = rules.find((r) => r.id === draft.ruleId);
    const topic = ruleTopics.find((t) => t.id === (draft.topicId ?? stored?.topicId ?? topicId("Allgemein")))!;
    const siblings = rules.filter((r) => r.topicId === topic.id && r !== stored);
    const above = stored?.topicId === topic.id ? siblings.filter((r) => rules.indexOf(r) < rules.indexOf(stored)) : siblings;
    const upper = compileTopics(ruleTopics.slice(0, ruleTopics.indexOf(topic) + 1), [...rules.filter((r) => r.topicId !== topic.id), ...above]);
    const compiled = compileRule({ ...draft, id: draft.ruleId ?? 0, categoryId: draft.categoryId ?? (draft.edits.length || draft.link || draft.create ? null : 0) });
    const result: RuleTestResult = { matches: 0, hits: 0, missed: 0, wins: 0, takenBy: [], samples: [] };
    if (!compiled) return result;
    const own: Rule = { ...(stored ?? rules[0]!), ...draft, id: draft.ruleId ?? 0, topicId: topic.id, active: true };
    const whole = ruleHasAction(own) ? compileTopics(ruleTopics, [...rules.filter((r) => r.topicId !== topic.id), ...above, own, ...siblings.filter((r) => !above.includes(r))]) : null;
    const samples: RuleSample[] = [];
    for (const t of [...transactions].sort((a, b) => b.bookingDate.localeCompare(a.bookingDate))) {
        const booking = ruleBooking(t);
        if (!ruleConditionHits(compiled, booking)) continue;
        result.matches++;
        const hit = evaluateRule(compiled, booking);
        if (!hit) {
            result.missed++;
            continue;
        }
        result.hits++;
        const first = topic.mode === "first" ? evaluateTopics(upper.slice(-1), booking)?.acting[0] : undefined;
        if (!first) result.wins++;
        if (samples.length < 5)
            samples.push({
                transactionId: t.id,
                accountId: t.accountId,
                bookingDate: t.bookingDate,
                amount: t.amount,
                counterparty: t.ultimateParty || t.counterpartyName,
                remittance: t.remittance,
                values: hit.values,
                newCounterparty: hit.counterparty,
                newRemittance: hit.remittance,
                hit: true,
                takenBy: first?.id ?? null,
                counter: counterOf(t, hit.link),
                create: createOf(t, hit.create, hit.paid),
                path: whole && pathOf(t, whole),
            });
    }
    return { ...result, samples };
}

// ---------- Queries the client sends ----------

/** Accounts of a scope: accounts, groups with their subgroups, or all. */
export function accountsInScope(scope: string): number[] {
    if (scope === "all") return accounts.map((a) => a.id);
    const parts = scopeParts(scope);
    const chosen = new Set(parts.filter((p) => p.kind === "account").map((p) => p.id));
    const below = new Set(parts.filter((p) => p.kind === "group").map((p) => p.id));
    for (let grew = true; grew; ) {
        grew = false;
        for (const g of groups) {
            if (g.parentId !== null && below.has(g.parentId) && !below.has(g.id)) {
                below.add(g.id);
                grew = true;
            }
        }
    }
    return accounts.filter((a) => chosen.has(a.id) || (a.groupId !== null && below.has(a.groupId))).map((a) => a.id);
}

/** First and last day of a range, as the server reckons them (server/src/services/transactions.ts). */
export function rangeBounds(range: TxRange): { from: string | null; to: string | null } {
    const [y, m] = TODAY.split("-").map(Number) as [number, number];
    const iso = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
    switch (range) {
        case "month":
            return { from: iso(y, m, 1), to: null };
        case "last":
            return { from: iso(y, m - 1, 1), to: iso(y, m, 0) };
        case "30":
            return { from: addDaysIso(TODAY, -29), to: null };
        case "90":
            return { from: addDaysIso(TODAY, -89), to: null };
        case "365":
            return { from: addDaysIso(TODAY, -364), to: null };
        case "all":
            return { from: null, to: null };
    }
}

function categorySubtree(id: number): number[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const c of categories) if (c.parentId === out[i]) out.push(c.id);
    return out;
}

export interface TxQuery {
    scope: string;
    range?: TxRange;
    from?: string;
    to?: string;
    q?: string;
    category: string;
    dir: "all" | "in" | "out";
    pending?: boolean;
    deleted?: boolean;
    limit: number;
}

export function listTransactions(f: TxQuery) {
    const ids = new Set(accountsInScope(f.scope));
    const bounds = f.range ? rangeBounds(f.range) : { from: null, to: null };
    const from = f.from ?? bounds.from;
    const to = f.to ?? bounds.to;
    let rows = (f.deleted ? deletedTransactions : transactions).filter((t) => ids.has(t.accountId) && (!from || t.bookingDate >= from) && (!to || t.bookingDate <= to));
    if (f.category !== "all") {
        const picked = f.category.split(",");
        const cats = new Set(picked.filter((x) => x !== "none").flatMap((x) => categorySubtree(Number(x))));
        rows = rows.filter((t) => (t.categoryId === null ? picked.includes("none") : cats.has(t.categoryId)));
    }
    if (f.dir === "in" || f.dir === "out") rows = rows.filter((t) => sideOf(t) === f.dir);
    if (f.stats !== "all") rows = rows.filter((t) => counts(t) === (f.stats === "reportable"));
    if (f.pending) rows = rows.filter((t) => t.status === "pending");
    if (f.q) {
        const parsed = parseTxQuery(f.q.trim());
        if (parsed.ok && parsed.query) rows = rows.filter((t) => matchTxQuery(parsed.query, targetOf(t)));
    }
    return { items: rows.slice(0, f.limit), total: sumOf(rows), count: rows.length, truncated: rows.length > f.limit };
}

export function unreadCounts() {
    const per = new Map<number, number>();
    for (const t of transactions) if (t.unread) per.set(t.accountId, (per.get(t.accountId) ?? 0) + 1);
    return { accounts: [...per].map(([accountId, count]) => ({ accountId, count })), total: [...per.values()].reduce((s, n) => s + n, 0) };
}

const SERIES_MAX_DAYS = 730;

export function series(q: { scope: string; days: number; range?: TxRange; from?: string; to?: string }) {
    const ids = new Set(accountsInScope(q.scope));
    const own = transactions.filter((t) => ids.has(t.accountId));
    const first = own.reduce<string | null>((m, t) => (m === null || t.bookingDate < m ? t.bookingDate : m), null);
    const firstBooking = () => (first && first < TODAY ? first : addDaysIso(TODAY, -29));
    let from = addDaysIso(TODAY, -(q.days - 1));
    let to = TODAY;
    if (q.from || q.to) {
        to = q.to && q.to < TODAY ? q.to : TODAY;
        from = q.from ?? firstBooking();
        if (from < addDaysIso(to, -(SERIES_MAX_DAYS - 1))) from = addDaysIso(to, -(SERIES_MAX_DAYS - 1));
    } else if (q.range) {
        const b = rangeBounds(q.range);
        to = b.to ?? TODAY;
        from = b.from ?? firstBooking();
    }
    const balanceAt = (date: string) => [...ids].reduce((s, id) => s + startOf(id), 0) + sumOf(own.filter((t) => t.bookingDate <= date));
    const points: { date: string; balance: number; booked: number }[] = [];
    for (let d = from; d <= to; d = addDaysIso(d, 1)) {
        const balance = balanceAt(d);
        points.push({ date: d, balance, booked: balance - sumOf(own.filter((t) => t.status === "pending" && t.bookingDate <= d)) });
    }
    return { points };
}

/** Income and expenses without own transfers (categories that do not count in figures). */
const counts = (t: Transaction) => categories.find((c) => c.id === t.categoryId)?.effectiveFlow !== "none";

/**
 * The side a booking counts on, as on the server (shareSide): that of a category counting as income or expenses,
 * else by sign, also for a category that does not count but was picked in a filter.
 */
const sideOf = (t: Transaction): "in" | "out" | null => {
    const flow = categories.find((c) => c.id === t.categoryId)?.effectiveFlow;
    if (flow === "income") return "in";
    if (flow === "expense") return "out";
    return t.amount > 0 ? "in" : t.amount < 0 ? "out" : null;
};

export function cashflow(q: { scope: string; from: string; to: string }) {
    const ids = new Set(accountsInScope(q.scope));
    const rows = transactions.filter((t) => ids.has(t.accountId) && t.bookingDate >= q.from && t.bookingDate <= q.to && counts(t));
    const sums = (list: Transaction[]) => ({ income: sumOf(list.filter((t) => sideOf(t) === "in")), expenses: sumOf(list.filter((t) => sideOf(t) === "out")), count: list.length });
    return { ...sums(rows), pendingAhead: sums(rows.filter((t) => t.status === "pending" && t.bookingDate > TODAY)) };
}

/** Income and expenses per day over the days of the balance series, counted like the cashflow. */
export function flows(q: { scope: string; days: number; range?: TxRange; from?: string; to?: string; category?: string; dir?: "all" | "in" | "out" }) {
    const ids = new Set(accountsInScope(q.scope));
    let rows = transactions.filter((t) => ids.has(t.accountId));
    // Picked categories count even when left out of figures otherwise, as on the server
    if (q.category && q.category !== "all") {
        const picked = q.category.split(",");
        const cats = new Set(picked.filter((x) => x !== "none").flatMap((x) => categorySubtree(Number(x))));
        rows = rows.filter((t) => (t.categoryId === null ? picked.includes("none") : cats.has(t.categoryId)));
    } else rows = rows.filter(counts);
    if (q.dir === "in" || q.dir === "out") rows = rows.filter((t) => sideOf(t) === q.dir);
    return {
        points: series(q).points.map(({ date }) => {
            const day = rows.filter((t) => t.bookingDate === date);
            return { date, income: sumOf(day.filter((t) => sideOf(t) === "in")), expenses: sumOf(day.filter((t) => sideOf(t) === "out")) };
        }),
    };
}

export function categorySums(q: { scope: string; from: string; to: string }) {
    const ids = new Set(accountsInScope(q.scope));
    const per = new Map<number | null, { amount: number; count: number }>();
    for (const t of transactions) {
        if (!ids.has(t.accountId) || t.bookingDate < q.from || t.bookingDate > q.to) continue;
        const e = per.get(t.categoryId) ?? { amount: 0, count: 0 };
        e.amount += t.amount;
        e.count += 1;
        per.set(t.categoryId, e);
    }
    return { sums: [...per].map(([categoryId, e]) => ({ categoryId, ...e })) };
}

// ---------- Orders ----------

const FETCHED = at(TODAY, "09:29:20");

interface StandingSeed {
    id: number;
    accountId: number;
    payeeName: string;
    payeeIban: string;
    amount: number;
    remittance: string;
    payeeAccountId: number | null;
    unit: "month" | "week";
    every: number;
    executionDay: number;
    firstDate: string;
    lastDate: string | null;
}

const STANDING: StandingSeed[] = [
    { id: 1, accountId: GIRO, payeeName: "Hausverwaltung Lindenhof GmbH", payeeIban: IBAN.landlord, amount: 112000, remittance: "Miete Whg. 3. OG links", payeeAccountId: null, unit: "month", every: 1, executionDay: 1, firstDate: "2024-03-01", lastDate: null },
    { id: 2, accountId: GIRO, payeeName: "Alex Beispiel", payeeIban: "DE89370400440532013000", amount: 50000, remittance: "Sparrate", payeeAccountId: SAVINGS, unit: "month", every: 1, executionDay: 16, firstDate: "2025-01-16", lastDate: null },
    { id: 3, accountId: GIRO, payeeName: "TSV Musterstadt e. V.", payeeIban: "DE68210501700012345678", amount: 4500, remittance: "Mitgliedsbeitrag Quartal", payeeAccountId: null, unit: "month", every: 3, executionDay: 1, firstDate: "2025-01-01", lastDate: null },
    { id: 4, accountId: GIRO, payeeName: "Bausparkasse Fundament", payeeIban: "DE27100777770209299700", amount: 15000, remittance: "Bausparvertrag 88 123 456", payeeAccountId: null, unit: "month", every: 1, executionDay: 99, firstDate: "2025-06-30", lastDate: null },
];

export const orders: Order[] = [
    ...STANDING.map((s) => ({
        id: s.id,
        accountId: s.accountId,
        payeeName: s.payeeName,
        payeeIban: s.payeeIban,
        payeeBic: null,
        amount: s.amount,
        remittance: s.remittance,
        payeeAccountId: s.payeeAccountId,
        nextDate: nextStandingOrderDate(s, TODAY),
        bankOrderId: `DA-${s.id}`,
        canChange: true,
        canDelete: true,
        fetchedAt: FETCHED,
        kind: "standing" as const,
        unit: s.unit,
        every: s.every,
        executionDay: s.executionDay,
        firstDate: s.firstDate,
        lastDate: s.lastDate,
    })),
    {
        id: 5,
        accountId: GIRO,
        payeeName: "Autohaus Weber",
        payeeIban: "DE44500105175407324931",
        payeeBic: null,
        amount: 38000,
        remittance: "Winterreifen Auftrag 2211",
        payeeAccountId: null,
        nextDate: "2026-12-03",
        bankOrderId: "TU-5",
        canChange: true,
        canDelete: true,
        fetchedAt: FETCHED,
        kind: "scheduled" as const,
        executionDate: "2026-12-03",
    },
];

/** The pick in the account tree of "Aufträge" for its pictures: without one the page asks for a pick. */
export const ORDERS_PICK = `account:${GIRO}`;

const writes = { createScheduled: true, changeScheduled: true, deleteScheduled: true, createStanding: true, changeStanding: true, deleteStanding: true };
export const orderAccounts = [GIRO, SAVINGS].map((accountId) => ({ accountId, standingOrders: true, scheduledTransfers: true, needsApproval: false, fetchedAt: FETCHED, ...writes }));

/** What a Sparkasse allows for orders: lead times, monthly rhythms only, every part but the unit changeable. */
const MONTH_DAYS = [...Array.from({ length: 30 }, (_, i) => i + 1), 99];
const ORDER_RULES = {
    scheduled: { minDays: 1, maxDays: 360 },
    scheduledChange: { minDays: 1, maxDays: 360 },
    standing: { minDays: 0, maxDays: 9999, months: [1, 2, 3, 6, 12], monthDays: MONTH_DAYS, weeks: [], weekDays: [] },
    standingChange: {
        minDays: 0, maxDays: 9999, months: [1, 2, 3, 6, 12], monthDays: MONTH_DAYS, weeks: [], weekDays: [],
        changeable: { payeeAccount: true, payeeName: true, amount: true, remittance: true, firstDate: true, unit: false, every: true, executionDay: true, lastDate: true },
    },
};

function runsOf(from: string, to: string) {
    const out: { date: string; order: Order }[] = [];
    for (const o of orders) {
        if (o.kind === "standing") for (const date of standingOrderDates(o, from, to)) out.push({ date, order: o });
        else if (o.executionDate >= from && o.executionDate <= to) out.push({ date: o.executionDate, order: o });
    }
    return out;
}

export function upcoming(q: { scope: string; days: number; count: number }) {
    const ids = new Set(accountsInScope(q.scope));
    const items = runsOf(TODAY, addDaysIso(TODAY, q.days))
        .filter((r) => ids.has(r.order.accountId))
        .map(({ date, order: o }) => ({ date, orderId: o.id, kind: o.kind, accountId: o.accountId, payeeName: o.payeeName, remittance: o.remittance, amount: o.amount, payeeAccountId: o.payeeAccountId }))
        .sort((a, b) => a.date.localeCompare(b.date) || a.payeeName.localeCompare(b.payeeName, "de") || a.orderId - b.orderId);
    return { items: items.slice(0, q.count) };
}

export function forecast(q: { scope: string }) {
    const ids = accountsInScope(q.scope).filter((id) => accounts.some((a) => a.id === id && a.closedOn === null));
    const own = new Map(accounts.flatMap((a) => (a.iban ? [[a.iban, a.id] as const] : [])));
    const ibanOf = (id: number) => accounts.find((a) => a.id === id)?.iban ?? null;
    const bookings = transactions.filter((t) => ids.includes(t.accountId));
    const known = runsOf(TODAY, addDaysIso(TODAY, FORECAST_DAYS)).flatMap(({ date, order: o }): ForecastKnown[] => {
        const base = { date, name: o.payeeName, source: o.kind };
        const out: ForecastKnown[] = [{ ...base, accountId: o.accountId, amount: -o.amount, iban: o.payeeIban, ownAccountId: o.payeeAccountId }];
        if (o.payeeAccountId !== null) out.push({ ...base, accountId: o.payeeAccountId, amount: o.amount, iban: ibanOf(o.accountId), ownAccountId: o.accountId });
        return out;
    });
    const f = workForecast({
        today: TODAY,
        accounts: ids.map((id) => {
            const dates = bookings.filter((t) => t.accountId === id).map((t) => t.bookingDate).sort();
            return { id, balance: startOf(id) + sumOf(bookings.filter((t) => t.accountId === id && t.status === "booked" && t.bookingDate <= TODAY)), asOf: TODAY, first: dates[0] ?? null };
        }),
        bookings: bookings.map((t) => ({
            id: t.id,
            accountId: t.accountId,
            date: t.bookingDate,
            amount: t.amount,
            pending: t.status === "pending",
            key: seriesKey({ creditorId: t.creditorId, mandateId: t.mandateId, iban: t.counterpartyIban, name: t.counterpartyName }),
            iban: t.counterpartyIban,
            name: t.counterpartyName,
            ownAccountId: t.counter?.accountId ?? (t.counterpartyIban ? (own.get(t.counterpartyIban) ?? null) : null),
        })),
        known,
    });
    const cents = (v: number | null) => (v === null ? null : Math.round(v));
    const { rest } = f;
    return {
        ...f,
        rest: { ...rest, perDay: Math.round(rest.perDay), mean: Math.round(rest.mean), pastYear: cents(rest.pastYear), pastYearPlain: cents(rest.pastYearPlain), pastYearOneOff: cents(rest.pastYearOneOff), total: Math.round(rest.total) },
        asOf: null,
    };
}

export function ordersInScope(scope: string) {
    const ids = new Set(accountsInScope(scope));
    return { orders: orders.filter((o) => ids.has(o.accountId)), accounts: orderAccounts.filter((a) => ids.has(a.accountId)) };
}

// ---------- Transfers ----------

export const transferAccounts = [
    { id: GIRO, name: "Girokonto", iban: "DE02120300000000202051", connectionName: "Sparkasse", instant: true, payeeVerification: true, pinRequired: false, transfer: true, scheduled: true, standing: true, orderRules: ORDER_RULES },
    { id: SAVINGS, name: "Tagesgeld", iban: "DE89370400440532013000", connectionName: "Sparkasse", instant: false, payeeVerification: true, pinRequired: false, transfer: true, scheduled: true, standing: true, orderRules: ORDER_RULES },
];

const transfer1 = (id: number, date: string, payeeName: string, payeeIban: string, amount: number, remittance: string, extra: object = {}) => ({
    id,
    accountId: GIRO,
    createdByName: "Alex",
    mine: true,
    payeeName,
    payeeIban,
    payeeBic: null,
    amount,
    remittance,
    endToEndId: `MBM${date.replace(/-/g, "")}${id}`,
    instant: false,
    execution: "now" as "now" | "date" | "standing",
    action: "create" as "create" | "change" | "delete",
    executionDate: null as string | null,
    recurrence: null as { firstDate: string; unit: "month" | "week"; every: number; executionDay: number; lastDate: string | null } | null,
    orderId: null as number | null,
    bankOrderId: null as string | null,
    previous: null,
    status: "executed" as const,
    vop: { result: "match" as const, payeeName: null, reason: null, explanation: "", structured: false },
    challenge: null,
    bankMessage: "Auftrag ausgeführt.",
    bankReference: null,
    unconfirmed: false,
    transactionId: null,
    createdAt: at(date, "18:12:00"),
    finishedAt: at(date, "18:12:40"),
    ...extra,
});

export const transfers = [
    transfer1(4, "2026-11-18", "Elektro Funke GmbH", "DE08500105175658541611", 14280, "Rechnung RE-2026-1187", { instant: true }),
    transfer1(5, "2026-11-12", "Autohaus Weber", "DE44500105175407324931", 38000, "Winterreifen Auftrag 2211", {
        execution: "date",
        executionDate: "2026-12-03",
        orderId: 5,
        bankOrderId: "TU-5",
        bankMessage: "Auftrag zur Ausführung vorgemerkt.",
    }),
    transfer1(3, "2026-11-03", "Kita Sonnenschein", "DE13500105179211312312", 6500, "Essensgeld November", { createdByName: "Sam", mine: false }),
    transfer1(2, "2026-10-21", "Mia Muster", "DE44500105179438371294", 3200, "Konzertkarte", { vop: { result: "close_match", payeeName: "Mia Mustermann", reason: null, explanation: "", structured: false } }),
    transfer1(1, "2026-10-02", "Zahnarztpraxis Dr. Lächeln", "DE06500105178386297562", 8915, "Rechnung 2026-0912"),
];

export const transferPayees = {
    payees: [
        { id: 1, name: "Elektro Funke GmbH", iban: "DE08500105175658541611", bic: null, lastUsedAt: at("2026-11-18", "18:12:00") },
        { id: 2, name: "Kita Sonnenschein", iban: "DE13500105179211312312", bic: null, lastUsedAt: at("2026-11-03", "18:12:00") },
        { id: 3, name: "Mia Muster", iban: "DE44500105179438371294", bic: null, lastUsedAt: at("2026-10-21", "18:12:00") },
        { id: 4, name: "Zahnarztpraxis Dr. Lächeln", iban: "DE06500105178386297562", bic: null, lastUsedAt: at("2026-10-02", "18:12:00") },
    ],
    suggestions: [
        { name: "Stadtwerke Musterstadt", iban: IBAN.utility, bic: null, lastDate: "2026-11-02" },
        { name: "Versicherung Zuversicht AG", iban: IBAN.insurance, bic: null, lastDate: "2026-11-05" },
    ],
};

/** The SEPA mandates for the suggestions after mandat:, as GET /api/mandates counts them. */
export function mandates(): Mandate[] {
    const debits = transactions.filter((t) => t.mandateId === PAYPAL_MANDATE.mandateId && t.deletedAt === null);
    const days = debits.map((t) => t.bookingDate).sort();
    return [{ ...PAYPAL_MANDATE, counterparty: debits[0]!.counterpartyName, accountId: GIRO, count: debits.length, first: days[0]!, last: days.at(-1)! }];
}

const PAID_SEARCH = "konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1";

/** The rule drafts of the PayPal account, as services/paypal.ts makes them. */
export function paypalTemplates(accountId: number): PaypalTemplates {
    const name = accounts.find((a) => a.id === accountId)!.name;
    return {
        templates: [
            {
                key: "debits",
                name: `${name}: Lastschriften`,
                query: "gegenseite:paypal <-0 mandat:",
                accountIds: null,
                extracts: [{ id: "a", input: { field: "remittance" }, type: "pattern", pattern: "Ihr Einkauf bei {haendler:wort}" }],
                link: null,
                create: { accountId, matchQuery: PAID_SEARCH },
                gap: "mandate",
            },
            {
                key: "card",
                name: `${name}: Kreditkarte`,
                query: "paypal",
                accountIds: [],
                extracts: [{ id: "a", input: { field: "party" }, type: "pattern", pattern: "PAYPAL \\*{haendler:wort}" }],
                link: null,
                create: { accountId, matchQuery: PAID_SEARCH },
                gap: "accounts",
            },
            { key: "payouts", name: `${name}: Auszahlungen`, query: 'umsatzart:"Auszahlung auf Bankkonto"', accountIds: [accountId], extracts: [], link: { query: "konto:anders gegenseite:paypal abstand>=0 abstand<=8", several: "none" as const }, create: null, gap: null },
        ],
        rules: rules.filter((r) => r.create?.accountId === accountId).map((r) => r.id),
    };
}

export function payees() {
    const seen = new Map<string, { name: string; iban: string | null; uses: number }>();
    for (const t of transactions) {
        const key = t.counterpartyName;
        const e = seen.get(key) ?? { name: t.counterpartyName, iban: t.counterpartyIban, uses: 0 };
        e.uses += 1;
        seen.set(key, e);
    }
    return [...seen.values()].sort((a, b) => b.uses - a.uses);
}

// ---------- Imports and activity ----------

export const importFormats = BUILTIN_IMPORT_FORMATS.map((f) => ({ key: f.key, id: null, name: f.name, builtin: true, definition: f.definition }));

// The invented file and preview of the import pictures
const SAMPLE_HEADER = ["Datum", "Wertstellung", "Kategorie", "Name", "Verwendungszweck", "Konto", "Bank", "Betrag", "Währung"];
const SAMPLE_IBAN = "DE02120300000000202051";
export const importSampleCsv = [
    SAMPLE_HEADER.join(";"),
    `18.11.2026;18.11.2026;;Hausverwaltung Lindenhof GmbH;Miete November, Umsatzart: Dauerauftrag, Referenz: MIETE-2026-11, Mandat: LH-4711;${SAMPLE_IBAN};BYLADEM1001;-950,00;EUR`,
    `17.11.2026;17.11.2026;;Frischemarkt;Umsatzart: Kartenzahlung;${SAMPLE_IBAN};BYLADEM1001;-42,18;EUR`,
    "",
].join("\n");

const previewRow = (line: number, date: string | null, amount: number | null, name: string, purpose: string, bookingText: string, over: Partial<ImportPreview["rows"][number]> = {}): ImportPreview["rows"][number] => ({
    line,
    date,
    amount,
    name,
    iban: SAMPLE_IBAN,
    counterpartyAccount: "",
    counterpartyBankCode: "",
    purpose,
    shownName: null,
    shownPurpose: null,
    bookingText,
    fillsBookingText: false,
    reference: "",
    customerReference: "",
    bankReference: "",
    mandateId: "",
    creditorId: "",
    counterpartyBic: "BYLADEM1001",
    fillsDetails: false,
    fills: [],
    pending: false,
    categoryId: null,
    newCategory: null,
    state: "new",
    storedCategoryId: null,
    categoryState: null,
    error: null,
    ...over,
});

const samplePreviewRows = [
    previewRow(1, "2026-11-18", -95000, "Hausverwaltung Lindenhof GmbH", "Miete November", "Dauerauftrag", { reference: "MIETE-2026-11", mandateId: "LH-4711" }),
    previewRow(2, "2026-11-17", -4218, "Frischemarkt", "", "Kartenzahlung"),
    previewRow(3, "2026-11-16", -1899, "Versandhaus Nordlicht", "Bestellung 20418", "Lastschrift"),
    previewRow(4, "2026-11-14", 320000, "Muster AG", "Gehalt November", "Lohn/Gehalt", { state: "duplicate", fillsBookingText: true, fills: ["bookingText"] }),
    previewRow(5, "2026-11-12", -6400, "Stadtwerke", "Abschlag November", "Lastschrift", { state: "duplicate", fillsDetails: true, fills: ["reference"], reference: "SW-2026-11" }),
    previewRow(6, "2026-11-10", -2750, "Buchhandlung am Markt", "Rechnung 881", "Überweisung", { state: "duplicate" }),
    previewRow(7, "2026-11-09", -1490, "Frischemarkt", "Wocheneinkauf", "Kartenzahlung", { state: "duplicate", categoryState: "empty", categoryId: cat("Supermarkt") }),
    previewRow(8, "2026-11-08", -3250, "Kaufhaus Mitte", "Bon 5521", "Kartenzahlung", { state: "duplicate", categoryState: "differs", storedCategoryId: cat("Supermarkt"), categoryId: cat("Miete") }),
    previewRow(9, null, -1200, "Unbekannt", "", "Lastschrift", { state: "invalid", error: "Datum „32.11.2026“ nicht lesbar" }),
];

const sampleFormat = BUILTIN_IMPORT_FORMATS.find((f) => f.key === "builtin:moneymoney")!.definition;

export const importPreview: ImportPreview = {
    header: SAMPLE_HEADER,
    columns: columnsFromFormat(sampleFormat, SAMPLE_HEADER),
    format: sampleFormat,
    formatKey: "builtin:moneymoney",
    rows: samplePreviewRows,
    newCategories: [],
    counts: { new: 3, duplicate: 5, invalid: 1, differs: 1, filled: 3 },
};

export const imports = [
    { id: 1, accountId: CASH, fileName: "kassenbuch-2026.csv", importedAt: at("2026-05-02", "17:52:00"), createdByName: "Alex", rows: 48, imported: 46, skipped: 2, remaining: 45, deleted: 1 },
];

// Bookings the log names, with what changed; the values as the server writes them (raw, names for
// category and account)
const accountOfLog = (id: number) => ({ ident: identOf(id), name: ACCOUNT_SEEDS.find((a) => a.id === id)!.name });
const findTx = (account: number, date: string, name: string) => transactions.find((t) => t.accountId === account && t.bookingDate === date && t.counterpartyName === name)!;
const txRef = (t: Transaction, changes: ActivityChange[], snapshot: Partial<ActivitySnapshot> = {}): ActivityRef => ({
    kind: "transaction",
    id: t.id,
    accountId: t.accountId,
    state: "live",
    snapshot: { account: accountOfLog(t.accountId), bookingDate: t.bookingDate, amount: t.amount, counterparty: t.counterpartyName, ...snapshot },
    changes,
});
const change = (field: string, before: ActivityValue, after: ActivityValue): ActivityChange => ({ field, before, after });

const MARKET = ["2026-10-15", "2026-10-22", "2026-10-29"].map((day) => findTx(CASH, day, "Wochenmarkt"));
const MARKET_CHANGED = findTx(CASH, "2026-11-15", "Wochenmarkt");
const ATM = findTx(GIRO, "2026-11-14", "Geldautomat Hauptstraße");
const ATM_COUNTER = findTx(CASH, "2026-11-14", "Girokonto");
const created = (t: Transaction, category: string, counter: ActivityValue): ActivityChange[] => [
    change("bookingDate", null, t.bookingDate),
    change("amount", null, t.amount),
    change("status", null, t.status),
    change("counterparty", null, t.counterpartyName),
    change("remittance", null, t.remittance),
    change("category", null, category),
    change("counter", null, counter),
];

const ACTIVITY: [string, string, ActivityAction, string | null, string | null, ActivityRef[]][] = [
    [at(TODAY, "09:28:00"), "Alex", "login", null, "Firefox auf macOS", []],
    [at(TODAY, "06:58:00"), "Alex", "unlock", null, null, []],
    [at("2026-11-19", "19:12:00"), "Sam", "category_assigned", "Lebensmittel", "3 Umsätze", MARKET.map((t) => txRef(t, [change("category", null, "Lebensmittel")]))],
    [at("2026-11-19", "19:05:00"), "Sam", "login", null, "Chrome auf Windows", []],
    [at("2026-11-17", "21:40:00"), "Alex", "rule_deleted", "Parkhaus", null, []],
    [
        at("2026-11-15", "11:26:00"),
        "Alex",
        "transaction_changed",
        "Bargeld",
        `${formatIsoDay(MARKET_CHANGED.bookingDate)}, ${formatSignedCents(MARKET_CHANGED.amount)}`,
        [txRef(MARKET_CHANGED, [change("amount", MARKET_CHANGED.amount + 250, MARKET_CHANGED.amount), change("remittance", "Obst", "Obst und Gemüse")])],
    ],
    [at("2026-11-15", "11:20:00"), "Alex", "reconcile", "Bargeld", null, []],
    [
        at("2026-11-14", "16:02:00"),
        "Alex",
        "counter_booking",
        "Bargeld",
        formatSignedCents(ATM_COUNTER.amount),
        [txRef(ATM_COUNTER, created(ATM_COUNTER, "Umbuchung", accountOfLog(GIRO))), txRef(ATM, [change("counter", null, accountOfLog(CASH))])],
    ],
    [at("2026-11-01", "12:00:00"), "Alex", "device_created", "MacBook", null, []],
    [
        at("2026-05-02", "17:52:00"),
        "Alex",
        "import",
        "Bargeld",
        "kassenbuch-2026.csv: 46 neu, 2 schon vorhanden",
        [{ kind: "import", id: imports[0]!.id, accountId: CASH, state: "live", snapshot: { name: imports[0]!.fileName, account: accountOfLog(CASH) }, changes: [] }],
    ],
    [at("2026-05-02", "17:40:00"), "Alex", "user_created", "Sam", null, []],
    [at("2026-05-02", "17:12:00"), "Alex", "setup", null, null, []],
];

export const activity: ActivityEntry[] = ACTIVITY.map(([createdAt, userName, action, target, details, refs], i) => ({
    id: ACTIVITY.length - i,
    createdAt,
    userId: userName === "Alex" ? 1 : 2,
    userName,
    action,
    target,
    targetIdent: ACCOUNT_SEEDS.some((a) => a.name === target) ? identOf(ACCOUNT_SEEDS.find((a) => a.name === target)!.id) : null,
    details,
    refCount: refs.length,
    refs: refs.slice(0, ACTIVITY_REFS_INLINE),
}));

/** Entries that name a record, that record first (as the server answers `activity` with kind and ref). */
export function activityOf(kind: ActivityRefKind, id: number): ActivityEntry[] {
    return activity
        .filter((e) => e.refs.some((r) => r.kind === kind && r.id === id))
        .map((e) => ({ ...e, refs: [...e.refs].sort((a, b) => Number(b.kind === kind && b.id === id) - Number(a.kind === kind && a.id === id)) }));
}

export const activitySettings = { retention: null };

// ---------- Profile ----------

export function profile(theme: "dark" | "light") {
    return {
        settings: { theme, hideAmountsOnStart: false, maxWidth: 1460 as const, showTechnical: false, showClosedAccounts: false, transferFilter: { scope: "all", states: [], range: "all" as const }, transferFrom: "all" },
        // With every option written out, as the server stores a card
        cards: DEFAULT_CARDS.map((c, i) => ({ id: i + 1, position: i, type: c.type, width: c.width, height: null, title: null, config: CARD_CONFIGS[c.type].parse({}) })),
    };
}

// ---------- What the bank offered at the last account list ----------

const caps = (giro: boolean, card = false) => ({
    balance: true,
    transactions: !card,
    cardTransactions: card,
    transfer: giro,
    instantTransfer: giro,
    standingOrders: !card,
    scheduledTransfers: !card,
    standingOrdersTan: false,
    scheduledTransfersTan: false,
    payeeVerification: !card,
});

export const offeredAccounts = {
    accounts: [
        { externalId: "DE02120300000000202051", name: "Girokonto", iban: "DE02120300000000202051", cardNumber: null, owner: "Alex Beispiel", currency: "EUR", kind: "giro" as const, supported: true, noAccess: false, capabilities: caps(true), accountId: GIRO, linked: true, ignored: false, heldBy: null },
        { externalId: "4910123412341234", name: "Kreditkarte", iban: null, cardNumber: "4910 •••• •••• 1234", owner: "Alex Beispiel", currency: "EUR", kind: "credit_card" as const, supported: true, noAccess: false, capabilities: caps(false, true), accountId: CARD, linked: true, ignored: false, heldBy: null },
        { externalId: "DE89370400440532013000", name: "Tagesgeld", iban: "DE89370400440532013000", cardNumber: null, owner: "Alex Beispiel", currency: "EUR", kind: "savings" as const, supported: true, noAccess: false, capabilities: caps(true), accountId: SAVINGS, linked: true, ignored: false, heldBy: null },
        { externalId: "7001234567", name: "Depot", iban: null, cardNumber: null, owner: "Alex Beispiel", currency: "EUR", kind: "depot" as const, supported: false, noAccess: false, capabilities: { ...caps(false), transactions: false, standingOrders: false, scheduledTransfers: false, payeeVerification: false }, accountId: null, linked: false, ignored: true, heldBy: null },
    ],
    fetchedAt: at("2026-05-02", "17:25:00"),
};
/** The account list of the PayPal access (PSD2). */
export const paypalOfferedAccounts = {
    accounts: [
        { externalId: "PAYPALACCOUNT00000000000001", name: "PayPal", iban: null, cardNumber: null, owner: "Alex Beispiel", currency: "EUR", kind: "giro" as const, supported: true, noAccess: false, capabilities: caps(false), accountId: PAYPAL, linked: true, ignored: false, heldBy: null },
    ],
    fetchedAt: at("2026-11-15", "09:31:00"),
};


// Every IBAN above has to pass the client's own check, or a form in a screenshot shows an error
{
    const all = [...connections.map((c) => (c.kind === "fints" ? c.fints.blz : null)), ...accounts.map((a) => a.iban), ...transactions.map((t) => t.counterpartyIban), ...orders.map((o) => o.payeeIban), ...transferPayees.payees.map((p) => p.iban), ...transferPayees.suggestions.map((p) => p.iban), ...transfers.map((t) => t.payeeIban)];
    for (const iban of all.filter((x): x is string => !!x && x.startsWith("DE"))) {
        const problem = ibanProblem(iban);
        if (problem) throw new Error(`fixtures: IBAN ${iban}: ${problem}`);
    }
}

/** The bank directory, as far as the forms look a bank up: invented names for the codes above. */
export function searchBanks(q: string) {
    const blz = q.replace(/\s/g, "");
    return /^\d{8}$/.test(blz) ? [{ blz, name: "Beispielbank", place: "Musterstadt", bic: "BEISDEM1XXX" }] : [];
}

// ---------- Links ----------

export const counterLinkSummary = {
    auto: transactions.filter((t) => isAutoLinked(t.counter)).length / 2,
    rules: rules.filter((r) => r.given.linked > 0).map((r) => ({ id: r.id, name: r.name || r.query, pairs: r.given.linked })),
    manual: 0,
    created: transactions.filter((t) => t.counter?.made === "self" && settlementOf(t) === null).length,
    settled: transactions.filter((t) => settlementOf(t) === "entry").length,
};

export function counterLinks() {
    const side = (t: Transaction) => ({
        transactionId: t.id,
        accountId: t.accountId,
        bookingDate: t.bookingDate,
        bankDate: t.bookingDate,
        amount: t.amount,
        counterparty: t.counterpartyName,
        remittance: t.remittance,
        iban: t.counterpartyIban,
        bookingText: t.bookingText,
        reference: "",
        categoryId: t.categoryId,
    });
    const sure = unlinked.map(([out, back]) => ({ key: `${out.id}-${back.id}`, out: side(out), in: side(back), rule: { id: IBAN_RULE.id, name: IBAN_RULE.name }, sure: true }));
    // Two transfers of one amount around one credit
    const [a, b] = [unlinked[0]![0], unlinked[0]![1]];
    const open = [-1, -3].map((days, i) => ({
        key: `open-${i}`,
        out: { ...side(a), transactionId: 90000 + i, bookingDate: `2026-07-${20 + days}`, bankDate: `2026-07-${20 + days}`, amount: -15000, counterparty: "Tagesgeld", remittance: i ? "Rücklage Auto" : "Rücklage Urlaub" },
        in: { ...side(b), transactionId: 90010, bookingDate: "2026-07-20", bankDate: "2026-07-20", amount: 15000, remittance: "Rücklage" },
        rule: { id: IBAN_RULE.id, name: IBAN_RULE.name },
        sure: false,
    }));
    // The extended search: only amount and days fit. Two withdrawals around one deposit in cash, and the card's settlement
    const plain = { iban: null, reference: "", categoryId: null };
    const at = (id: number, accountId: number, date: string, amount: number, counterparty: string, remittance: string, bookingText: string) => ({ ...plain, transactionId: id, accountId, bookingDate: date, bankDate: date, amount, counterparty, remittance, bookingText });
    const deposit = at(90030, CASH, "2026-07-16", 10000, "Bargeld", "Einzahlung Geldbörse", "");
    const extended = [
        { key: "wide-0", out: at(90020, GIRO, "2026-07-15", -10000, "Geldautomat Bahnhof", "Bargeldauszahlung", "Auszahlung"), in: deposit },
        { key: "wide-1", out: at(90021, GIRO, "2026-07-18", -10000, "Geldautomat Hauptstraße", "Bargeldauszahlung", "Auszahlung"), in: deposit },
        {
            key: "wide-2",
            out: at(90022, GIRO, "2026-07-10", -48735, "Kartenabrechnung", "Abrechnung Kreditkarte 4910 •••• 1234, Juni", "Lastschrift"),
            in: at(90032, CARD, "2026-07-12", 48735, "Ausgleich", "Zahlung erhalten, vielen Dank", "Gutschrift"),
        },
    ].map((x) => ({ ...x, rule: null, sure: false }));
    const pairs = [...sure, ...open, ...extended].sort((x, y) => (x.out.bookingDate < y.out.bookingDate ? 1 : -1));
    return { pairs, planHash: "fixture" };
}
