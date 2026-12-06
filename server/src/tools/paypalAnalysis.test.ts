import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, openDatabaseReadOnly } from "../db/database.js";
import { analyse, PAYPAL_CREDITOR_ID, PAYPAL_IBAN, sameShop, shopOf, type AccountInfo, type Input, type Row, type RuleHit } from "./paypalAnalysis.js";

const PAYPAL = 1;
const GIRO = 2;
const CARD = 3;
const accounts: AccountInfo[] = [
    { id: PAYPAL, kind: "paypal" },
    { id: GIRO, kind: "giro" },
    { id: CARD, kind: "card" },
];

let nextId = 1;
/** Day `n` after 2026-03-01. */
const d = (n: number) => new Date(Date.UTC(2026, 2, 1 + n)).toISOString().slice(0, 10);

function row(accountId: number, day: number, amount: number, over: Partial<Row> = {}): Row {
    return {
        id: nextId++,
        accountId,
        date: d(day),
        amount,
        valueDate: null,
        counterparty: "",
        ultimateParty: "",
        iban: "",
        remittance: "",
        bookingText: "",
        mandateId: "",
        creditorId: "",
        isReturn: false,
        transfer: null,
        declined: null,
        refund: false,
        bankReference: "",
        fundingOfId: null,
        counterId: null,
        counterAuto: false,
        counterRuleId: null,
        counterCreated: false,
        categoryCounts: null,
        source: "bank",
        createdBy: null,
        ...over,
    };
}

const payment = (day: number, amount: number, shop: string, over: Partial<Row> = {}) => row(PAYPAL, day, amount, { counterparty: shop, bookingText: "Zahlung", ...over });
const debit = (day: number, amount: number, shop: string, over: Partial<Row> = {}) =>
    row(GIRO, day, amount, {
        counterparty: "PayPal Europe S.a.r.l. et Cie S.C.A",
        iban: PAYPAL_IBAN,
        creditorId: PAYPAL_CREDITOR_ID,
        mandateId: "MANDAT-GEHEIM-4711",
        remittance: `1040868239785 PP.8086.PP . ${shop}, Ihr Einkauf bei ${shop}`,
        bookingText: "Lastschrift",
        ...over,
    });
const card = (day: number, amount: number, shop: string, over: Partial<Row> = {}) => row(CARD, day, amount, { counterparty: `PAYPAL *${shop}`, bookingText: "Kartenumsatz", ...over });

const run = (rows: Row[], ruleHits: ReadonlyMap<number, RuleHit> = new Map()) => analyse({ accounts, rows, ruleHits } satisfies Input);
const text = (rows: Row[], ruleHits?: ReadonlyMap<number, RuleHit>) => run(rows, ruleHits).join("\n");
const value = (lines: string[], label: string) => lines.find((l) => l.trimStart().startsWith(label))?.slice(48).trim();

afterEach(() => {
    nextId = 1;
});

describe("paypal-info analysis", () => {
    it("shows no names, shops, purposes, amounts, dates, IBANs, mandates or references", () => {
        const rows = [
            payment(0, -4711, "Zauberladen Quaxel"),
            debit(2, -4711, "Zauberladen Quaxel", { counterparty: "PayPal Quaxel Holder" }),
            payment(5, -12345, "Wunderhaus Plimbo", { remittance: "Bestellung 998877" }),
            card(6, -12345, "Wunderhaus Plimbo", { valueDate: d(5) }),
            row(PAYPAL, 9, 2500, { counterparty: "Erna Zwirbel", bookingText: "Zahlung", iban: "DE02120300000000202051" }),
        ];
        const out = text(rows);
        for (const secret of ["Quaxel", "Plimbo", "Zwirbel", "998877", "4711", "47,11", "47.11", "12345", "123,45", "123.45", "2500", "25,00", "2026", "03-0", "DE02120300000000202051", PAYPAL_CREDITOR_ID, "MANDAT", "1040868239785", "8086"]) {
            expect(out).not.toContain(secret);
        }
    });

    it("counts the features of PayPal's debits on the current account, one by one and together", () => {
        const lines = run([
            debit(1, -1000, "Shop Eins"),
            debit(2, -2000, "Shop Zwei", { creditorId: "", iban: "" }),
            debit(3, -3000, "Shop Drei", { creditorId: "DE98ZZZ09999999999", remittance: "Ihr Einkauf" }),
            row(GIRO, 4, -500, { counterparty: "Stadtwerke", remittance: "Abschlag" }),
        ]);
        expect(value(lines, "Belastungen mit einem der Merkmale")).toBe("3");
        expect(value(lines, "Gläubiger-ID")).toBe("1 (33 %)");
        expect(value(lines, "IBAN")).toBe("2 (67 %)");
        expect(value(lines, "Merkmale zusammen")).toBe("Gläubiger-ID + IBAN + Name + Zweck 1, IBAN + Name 1, Name + Zweck 1");
        expect(value(lines, "andere Gläubiger-ID")).toBe("1 Buchungen, 1 verschiedene");
        expect(value(lines, "Mandate")).toBe("1 verschiedene; Buchungen je Mandat: 3; ohne Mandat 0");
        expect(value(lines, "Vorlage Girokonto")).toBe("gegenseite:paypal <0");
    });

    it("finds the payment by shop and amount, tells apart several and partial amounts", () => {
        const lines = run([
            payment(0, -1999, "Spotify AB"),
            debit(2, -1999, "SPOTIFY"),
            // Two equal payments to the same shop: no unique pair
            payment(10, -500, "Kiosk"),
            payment(11, -500, "Kiosk"),
            debit(13, -500, "Kiosk"),
            // Part from the balance
            payment(20, -8000, "Baumarkt"),
            debit(22, -3000, "Baumarkt"),
        ]);
        expect(value(lines, "Girokonto: Belastungen mit Händler")).toBe("3 von 3 (100 %)");
        expect(value(lines, "Händler und Betrag passen")).toBe("genau einer 1, keiner 1, mehrere 1");
        expect(value(lines, "Händler passt, Betrag kleiner")).toBe("1");
        expect(value(lines, "eindeutige Paare")).toMatch(/^1 \(Händler und Betrag 1\)/);
    });

    it("pairs a bank booking one day before PayPal's UTC day, and derives the waiting time", () => {
        const lines = run([payment(5, -700, "Bäckerei"), debit(4, -700, "Baeckerei"), payment(10, -900, "Laden"), card(13, -900, "Laden")]);
        expect(value(lines, "Girokonto: Tage nach PayPal")).toBe("−1: 1");
        expect(value(lines, "Kreditkarte: Tage nach PayPal")).toBe("3: 1");
        expect(value(lines, "Vorschlag Wartezeit")).toBe("5 Tage");
        expect(value(lines, "Vorlage Karte")).toBe("gegenseite:paypal");
    });

    it("finds how repayments of Pay in 30 days are fetched", () => {
        const lines = run([
            row(PAYPAL, 0, -2500, { transfer: "repayment", bookingText: "Rückzahlung Später bezahlen", counterparty: "PayPal" }),
            debit(2, -2500, "PayPal", { remittance: "PP.1234.PP Rückzahlung Später Bezahlen" }),
            row(PAYPAL, 20, -4000, { transfer: "repayment", bookingText: "Rückzahlung Später bezahlen", counterparty: "PayPal" }),
            card(21, -4000, "PayPal"),
            row(PAYPAL, 40, -100, { transfer: "repayment", bookingText: "Rückzahlung Später bezahlen", counterparty: "PayPal" }),
        ]);
        expect(value(lines, "Rückzahlungen")).toBe("3");
        expect(value(lines, "Belastung über denselben Betrag")).toBe("genau einer (Girokonto) 1, genau einer (Karte) 1, keiner 1");
        expect(value(lines, "Tage nach der Rückzahlung")).toBe("1: 1, 2: 1");
        expect(value(lines, "Stichwörter in diesen Belastungen")).toBe("PayPal 2, Rückzahlung 1, Später 1 (von 2)");
        // Repayments are not "without payment"
        expect(value(lines, "im gemeinsamen Zeitraum")).toBe("0 von 2");
    });

    it("tells where refunds go: card, current account or balance", () => {
        const lines = run([
            row(PAYPAL, 0, 1500, { bookingText: "Erstattung", counterparty: "Shop A" }),
            card(2, 1500, "Shop A"),
            row(PAYPAL, 5, 800, { bookingText: "Erstattung", counterparty: "Shop B" }),
            debit(6, 800, "Shop B"),
            row(PAYPAL, 9, 300, { bookingText: "Erstattung", counterparty: "Shop C" }),
        ]);
        expect(value(lines, "Verbleib")).toBe("an die Karte weitergeleitet 1, aufs Girokonto weitergeleitet 1, im Guthaben geblieben 1");
    });

    it("takes a credit with „Rückzahlung“ from a German file as a refund, a debit with it as a payment", () => {
        const lines = run([
            row(PAYPAL, 0, 1500, { bookingText: "Rückzahlung", source: "import" }),
            row(PAYPAL, 1, -900, { bookingText: "Rückzahlung", source: "import" }),
            row(PAYPAL, 2, 700, { bookingText: "Allgemeine Zahlung", source: "import" }),
        ]);
        expect(value(lines, "PayPal-Buchungen nach Art")).toBe("Eingang 1, Erstattung 1, Zahlung 1");
    });

    it("counts the links to bookings MBM worked out, by how they came about", () => {
        const p = payment(0, -1000, "Shop");
        const derivedAuto = row(PAYPAL, 0, 1000, { fundingOfId: p.id });
        const derivedRule = row(PAYPAL, 1, 2000, { fundingOfId: p.id });
        const derivedHand = row(PAYPAL, 2, 3000, { fundingOfId: p.id });
        const a = debit(2, -1000, "Shop", { counterId: derivedAuto.id, counterAuto: true });
        const b = debit(3, -2000, "Shop", { counterId: derivedRule.id, counterRuleId: 7 });
        const c = debit(4, -3000, "Shop", { counterId: derivedHand.id });
        derivedAuto.counterId = a.id;
        derivedRule.counterId = b.id;
        derivedHand.counterId = c.id;
        const lines = run([p, derivedAuto, derivedRule, derivedHand, a, b, c, debit(5, -50, "Shop")]);
        expect(value(lines, "von MBM errechnete Abbuchungen")).toBe("3, davon verknüpft 3");
        expect(value(lines, "PayPal-Belastungen in Girokonto und Karte")).toBe(
            "mit errechneter Abbuchung, automatisch 1, mit errechneter Abbuchung, durch Regel 1, mit errechneter Abbuchung, von Hand 1, unverknüpft 1",
        );
        expect(value(lines, "Umfang E6")).toBe("3 errechnete Abbuchungen, 3 Verknüpfungen zu lösen");
    });

    it("names the first rule that hits each booking, by rank", () => {
        const a = debit(1, -1000, "Shop");
        const b = debit(2, -2000, "Shop");
        const c = debit(3, -3000, "Shop");
        const hits = new Map<number, RuleHit>([
            [a.id, { ruleId: 12, rank: 2, actions: ["Kategorie"] }],
            [b.id, { ruleId: 12, rank: 2, actions: ["Kategorie"] }],
            [c.id, { ruleId: 4, rank: 1, actions: ["Kategorie", "Verknüpfen"] }],
        ]);
        const lines = run([a, b, c, debit(4, -10, "Shop")], hits);
        expect(value(lines, "Regel 4 (Rang 1; Kategorie, Verknüpfen)")).toBe("Girokonto Belastung 1");
        expect(value(lines, "Regel 12 (Rang 2; Kategorie)")).toBe("Girokonto Belastung 2");
        expect(value(lines, "von keiner Regel getroffen")).toBe("Girokonto Belastung 1");
        expect(value(lines, "Regeln vor der Vorlage (IDs)")).toBe("4, 12");
    });
});

describe("payments reported as rejected", () => {
    /** The lines of one section, so that labels it shares with others are its own. */
    const section = (lines: string[], title: string) => {
        const from = lines.findIndex((l) => l.startsWith(`-- ${title}`));
        const to = lines.findIndex((l, i) => i > from && l.startsWith("-- "));
        return lines.slice(from, to < 0 ? undefined : to);
    };
    const declined = (day: number, amount: number, shop: string, over: Partial<Row> = {}) => payment(day, amount, shop, { declined: "rejected", ...over });
    const refund = (day: number, amount: number, shop: string, over: Partial<Row> = {}) => row(PAYPAL, day, amount, { counterparty: shop, bookingText: "Erstattung", ...over });

    it("tells what lies around each: a refund, a booked payment, both or neither, and a debit at the bank", () => {
        const rows = [
            // Paid by card and refunded on the same day; the card shows nothing
            declined(10, -1500, "Shop A"),
            refund(10, 1500, "Shop A", { categoryCounts: false }),
            // Refund of a booked payment, next to a rejected try
            payment(18, -800, "Shop B"),
            declined(20, -800, "Shop B", { declined: "cancelled" }),
            refund(30, 800, "Shop B"),
            // Rejected, then paid again
            declined(40, -600, "Shop C"),
            payment(41, -600, "Shop C"),
            // Rejected and nothing else, but the card was charged
            declined(50, -2000, "Shop D", { categoryCounts: true }),
            card(51, -2000, "Shop D"),
        ];
        const lines = run(rows);
        const n = section(lines, "N —");
        expect(value(n, "Zahlungen")).toBe("4");
        expect(value(n, "Status")).toBe("abgelehnt 3, abgebrochen 1");
        expect(value(n, "Was dabei liegt")).toBe(
            "Erstattung und gebuchte Zahlung (doppelt?) 1, Erstattung, keine gebuchte Zahlung 1, gebuchte Zahlung, keine Erstattung (neuer Versuch?) 1, weder noch (kein Geld bewegt?) 1",
        );
        expect(value(n, "Tage bis zur Erstattung")).toBe("0: 1, 10: 1");
        expect(value(n, "Belastung gleichen Betrags")).toBe("keine 3, auf der Karte 1");
        expect(value(n, "Kategorie")).toBe("ohne Kategorie 3, zählt in Auswertungen 1");
        expect(value(section(lines, "Ergebnis"), "Als abgelehnt gemeldet")).toBe(value(n, "Was dabei liegt"));
        // Its refunds count as ordinary ones
        expect(value(section(lines, "G —"), "Erstattungen")).toBe("2");
    });

    it("counts those settled and those without, and transaction numbers stored twice", () => {
        const settling = (id: number, of: number, amount: number) => row(PAYPAL, 10, amount, { id, counterId: of, counterCreated: true, source: "manual" });
        const lines = run([
            declined(10, -2000, "Shop A", { id: 1, counterId: 11, bankReference: "A1" }),
            settling(11, 1, 2000),
            refund(12, 2000, "Shop A", { id: 2, refund: true, counterId: 12, bankReference: "A2" }),
            settling(12, 2, -2000),
            declined(13, -900, "Shop B", { id: 3, bankReference: "B1" }),
            payment(13, -900, "Shop B", { id: 4, bankReference: "B1" }),
        ]);
        const p = section(lines, "P —");
        expect(value(p, "abgelehnt oder abgebrochen")).toBe("1 ausgeglichen, 1 ohne");
        expect(value(p, "Erstattungen (Marke)")).toBe("1 ausgeglichen, 0 ohne");
        expect(value(p, "Transaktionsnummer doppelt")).toBe("1");
        expect(value(section(lines, "Ergebnis"), "Ohne Ausgleich")).toBe("1, 0");
    });

    it("counts them apart from payments and still shows no amounts or names", () => {
        const lines = run([payment(1, -4711, "Zauberladen Quaxel"), declined(2, -4711, "Zauberladen Quaxel"), refund(9, 4711, "Zauberladen Quaxel")]);
        expect(value(lines, "PayPal-Buchungen nach Art")).toBe("als abgelehnt gemeldete Zahlung 1, Erstattung 1, Zahlung 1");
        expect(lines.join("\n")).not.toMatch(/4711|47,11|Quaxel|Zauberladen/);
    });
});

describe("where bookings came from: fetch or CSV import", () => {
    it("splits each account by source, finds imported bookings next to fetched ones and where PayPal's type went", () => {
        const imp = (day: number, amount: number, over: Partial<Row> = {}) => row(PAYPAL, day, amount, { source: "import", counterparty: "Laden", ...over });
        const lines = run([
            imp(0, -1000, { remittance: "Allgemeine Zahlung" }),
            imp(5, 500, { remittance: "Rückzahlung" }),
            imp(6, -700, { remittance: "Zahlung storniert" }),
            imp(9, -300, { bookingText: "Erstattung" }),
            // The same booking as the import a day apart (UTC day), and one on the same day
            imp(20, -250),
            payment(19, -250, "Laden"),
            imp(22, -400),
            payment(22, -400, "Laden"),
            payment(30, -900, "Laden"),
            row(PAYPAL, 31, 900, { counterparty: "Girokonto", counterCreated: true, source: "manual" }),
        ]);
        // The lines of the PayPal account in section A, after the empty card and current account
        const own = lines.slice(lines.findIndex((l) => l.trimStart().startsWith("Konto 1 (PayPal)")));
        expect(value(own, "Herkunft")).toBe("Import 6 (von vor 31 bis vor 9 Tagen), Abruf 3 (von vor 12 bis vor 1 Tagen), von Hand 1 (von vor 0 bis vor 0 Tagen)");
        expect(value(lines, "Abruf und Import überschneiden sich")).toBe("4 Tage");
        expect(value(lines, "Import neben Abruf, gleicher Betrag")).toBe("am selben Tag 1, einen Tag auseinander 1");
        expect(value(lines, "davon Import")).toBe("Zahlung 5, Eingang 1");
        expect(value(lines, "davon von Hand")).toBe("von MBM angelegt 1");
        expect(value(lines, "importiert, vom Abruf nicht übernommen")).toBe("6");
        expect(value(lines, "mit Buchungstext")).toBe("1 (17 %)");
        expect(value(lines, "„Erstattung“ oder „Rückzahlung“")).toBe("im Buchungstext 1, nur im Zweck 1");
        expect(value(lines, "„Storniert“, „Abgelehnt“ oder „Abgebrochen“")).toBe("im Buchungstext 0, nur im Zweck 1");
        expect(value(lines, "als Erstattung erkannt (Art)")).toBe("0");
        expect(value(lines, "Gutschriften / Belastungen")).toBe("1 / 5");
        expect(value(lines, "Herkunft der PayPal-Buchungen")).toBe("Import 6, Abruf 3, von Hand 1");
    });
});

describe("mandates, cards and PayPal accounts", () => {
    it("tells which PayPal account each mandate and card belongs to", () => {
        const PAYPAL_2 = 4;
        const two: AccountInfo[] = [...accounts, { id: PAYPAL_2, kind: "paypal" }];
        const rows = [
            payment(0, -1000, "Shop A"),
            debit(2, -1000, "Shop A", { mandateId: "M-EINS" }),
            payment(3, -1100, "Shop B"),
            debit(5, -1100, "Shop B", { mandateId: "M-EINS" }),
            payment(6, -1200, "Shop C", { accountId: PAYPAL_2 }),
            debit(8, -1200, "Shop C", { mandateId: "M-ZWEI" }),
            debit(9, -777, "Unbekannt", { mandateId: "", creditorId: "", bookingText: "Lastschrift" }),
            // The card pays for both PayPal accounts
            payment(10, -1300, "Shop D"),
            card(10, -1300, "Shop D"),
            payment(11, -1400, "Shop E", { accountId: PAYPAL_2 }),
            card(11, -1400, "Shop E"),
        ];
        const lines = analyse({ accounts: two, rows, ruleHits: new Map() });
        expect(value(lines, "Mandat 1 (2)")).toBe("Girokonto 2 2; Paare: PayPal 1 2; von vor 9 bis vor 6 Tagen");
        expect(value(lines, "Mandat 2 (1)")).toBe("Girokonto 2 1; Paare: PayPal 4 1; von vor 3 bis vor 3 Tagen");
        expect(value(lines, "ohne Mandat (1)")).toBe("Girokonto 2 1; Paare: ohne Paar 1; von vor 2 bis vor 2 Tagen");
        expect(value(lines, "ohne Mandat nach Umsatzart")).toBe("Lastschrift 1");
        expect(value(lines, "Kreditkarte 3 (2)")).toBe("Karte 3 2; Paare: PayPal 1 1, PayPal 4 1; von vor 1 bis vor 0 Tagen");
        expect(value(lines, "Zielkonto der Gegenbuchung")).toBe("Mandat 1 → eindeutig PayPal 1; Mandat 2 → eindeutig PayPal 4; ohne Mandat → ohne Paar; Kreditkarte 3 → gemischt");
        expect(lines.join("\n")).not.toContain("M-EINS");
    });
});

describe("shops", () => {
    it("reads the shop from the texts of the bank and compares it loosely", () => {
        expect(shopOf(row(GIRO, 0, -1, { remittance: "PP.1.PP . X, Ihr Einkauf bei Spotify AB" }), "giro")).toBe("spotifyab");
        expect(shopOf(row(CARD, 0, -1, { counterparty: "PAYPAL *STEAM GAMES" }), "card")).toBe("steamgames");
        expect(shopOf(row(GIRO, 0, -1, { remittance: "Ihr Einkauf bei AB" }), "giro")).toBe("");
        expect(sameShop("spotify", "spotifyab")).toBe(true);
        expect(sameShop("rewe", "edeka")).toBe(false);
    });
});

describe("openDatabaseReadOnly", () => {
    let dir = "";
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("reads, refuses to write and leaves the file as it was", () => {
        dir = mkdtempSync(path.join(tmpdir(), "mbm-ro-"));
        const file = path.join(dir, "mbm.db");
        const key = randomBytes(32);
        const db = openDatabase(file, key);
        db.exec("CREATE TABLE t (x INTEGER)");
        db.prepare("INSERT INTO t VALUES (1)").run();
        db.close();
        const before = createHash("sha256").update(readFileSync(file)).digest("hex");

        const ro = openDatabaseReadOnly(file, key);
        expect(ro.prepare("SELECT x FROM t").get()).toEqual({ x: 1 });
        expect(() => ro.prepare("INSERT INTO t VALUES (2)").run()).toThrow();
        ro.close();
        expect(createHash("sha256").update(readFileSync(file)).digest("hex")).toBe(before);
        expect(() => openDatabaseReadOnly(file, randomBytes(32))).toThrow();
    });
});

describe("the matcher (Q)", () => {
    const section = (lines: string[], title: string) => {
        const from = lines.findIndex((l) => l.startsWith(`-- ${title}`));
        const to = lines.findIndex((l, i) => i > from && l.startsWith("-- "));
        return lines.slice(from, to < 0 ? undefined : to);
    };
    const TODAY = d(200);
    /** A settlement MBM made for `of` in the same account. */
    const settling = (of: Row, over: Partial<Row> = {}) => row(PAYPAL, 0, -of.amount, { date: of.date, counterId: of.id, counterCreated: true, source: "manual", ...over });
    const linked = (a: Row, b: Row) => {
        a.counterId = b.id;
        return [a, b];
    };
    const q = (input: Omit<Input, "accounts" | "ruleHits">) => section(analyse({ accounts, ruleHits: new Map(), today: TODAY, ...input }), "Q —");

    it("finds pay later, keeps the settlements of 0033 and compares with today", () => {
        const later = payment(0, -8000, "Fancy Shop");
        const repay = row(PAYPAL, 30, -8000, { counterparty: "PayPal", transfer: "repayment", bookingText: "Rückzahlung Später bezahlen" });
        const rejected = payment(40, -2000, "Shop A", { declined: "rejected" });
        const back = row(PAYPAL, 45, 2000, { counterparty: "Shop A", refund: true, bookingText: "Erstattung" });
        const lines = q({ rows: [later, repay, ...linked(rejected, settling(rejected)), ...linked(back, settling(back))] });
        expect(value(lines, "Fälle")).toBe("2");
        expect(value(lines, "nach Herkunft")).toBe("erstattet, Herkunft offen 1, Später bezahlen 1");
        expect(value(lines, "zugeordnet / offen / beim Startwissen")).toBe("beim Startwissen 1, zugeordnet 1");
        expect(value(lines, "Rückzahlungen")).toBe("1: zugeordnet, gleicher Betrag 1");
        expect(value(lines, "Tage vom Kauf bis zur Rückzahlung")).toBe("30: 1");
        expect(value(lines, "Erstattungen (Marke)")).toBe("1: zur Zahlung (abgelehnt) 1");
        expect(value(lines, "Vergleich mit heute (je Buchung)")).toBe("Ausgleich bleibt 2, Kredit neu 1");
        expect(value(lines, "Grund der Änderungen")).toBe("Rückzahlung 1");
    });

    it("tells what lies around a repayment without a candidate, and when PayPal was last fetched", () => {
        const early = payment(0, -1200, "Shop A");
        const repay = row(PAYPAL, 100, -1200, { counterparty: "PayPal", transfer: "repayment" });
        const lone = row(PAYPAL, 120, -3300, { counterparty: "PayPal", transfer: "repayment" });
        const withFetch: AccountInfo[] = accounts.map((a) => (a.kind === "paypal" ? { ...a, fetchedAt: `${d(190)}T10:00:00.000Z` } : a));
        const lines = analyse({ accounts: withFetch, rows: [early, repay, lone], ruleHits: new Map(), today: TODAY });
        expect(value(section(lines, "Q —"), "ohne Kandidat")).toBe("nichts über denselben Betrag 1, Zahlung 61–365 Tage davor 1");
        expect(value(section(lines, "A —"), "letzter Abruf der Buchungen")).toBe("vor 10 Tagen");
    });

    it("drops the settlements where the balance shows the money came from it", () => {
        const rejected = payment(40, -2000, "Shop A", { declined: "rejected" });
        const back = row(PAYPAL, 45, 700, { counterparty: "Shop A", refund: true, bookingText: "Erstattung" });
        const balances = [
            { accountId: PAYPAL, day: d(39), amount: 10000 },
            { accountId: PAYPAL, day: d(41), amount: 8000 },
        ];
        const lines = q({ rows: [...linked(rejected, settling(rejected)), ...linked(back, settling(back))], balances });
        expect(value(lines, "nach Herkunft")).toBe("Guthaben 1");
        expect(value(lines, "Merkmal M5 Saldo des Abschnitts")).toBe("drop 1");
        expect(value(lines, "Abschnitte je Status (ohne MBM)")).toBe("belegt 1 (2 Tage mit Saldo)");
        expect(value(lines, "Vergleich mit heute (je Buchung)")).toBe("Ausgleich entfällt 2");
        expect(value(lines, "Grund der Änderungen")).toBe("M5=drop 1");
    });

    it("leaves out settlements by hand and counts a debit nearby", () => {
        const paid = payment(10, -3000, "Fancy Shop GmbH", { declined: "rejected" });
        const counter = row(PAYPAL, 12, 3000, { counterparty: "Girokonto", remittance: "Ihr Einkauf bei Fancy Shop", counterCreated: true, source: "manual", counterRuleId: 3 });
        const giro = debit(12, -3000, "Fancy Shop", { counterId: counter.id });
        counter.counterId = giro.id;
        const byHand = payment(20, -500, "Kiosk", { declined: "rejected" });
        const lines = q({ rows: [paid, counter, giro, ...linked(byHand, settling(byHand, { createdBy: 1, counterparty: "Unbekannt" }))] });
        expect(value(lines, "Merkmal M3 Abbuchung in der Nähe")).toBe("none 1, shop 1");
        expect(value(lines, "nach Herkunft")).toBe("Abbuchung 1, erstattet, Herkunft offen 1");
        // The one by hand stays as it is; the one with a debit gets no settlement (it had none)
        expect(value(lines, "Vergleich mit heute (je Buchung)")).toBe("nichts, wie heute 2");
    });

    it("keeps the settlement of a refund the user gave", () => {
        const given = row(PAYPAL, 10, -1500, { counterparty: "Käufer", refund: true, bookingText: "Erstattung" });
        const lines = q({ rows: linked(given, settling(given)) });
        expect(value(lines, "Vergleich mit heute (je Buchung)")).toBe("Ausgleich bleibt 1");
    });
});
