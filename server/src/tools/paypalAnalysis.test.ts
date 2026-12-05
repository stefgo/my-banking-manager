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
        voided: false,
        fundingOfId: null,
        counterId: null,
        counterAuto: false,
        counterRuleId: null,
        counterCreated: false,
        categoryCounts: null,
        source: "bank",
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

describe("refunds of rejected payments (E9)", () => {
    /** The lines of one section, so that labels it shares with others are its own. */
    const section = (lines: string[], title: string) => {
        const from = lines.findIndex((l) => l.startsWith(`-- ${title}`));
        const to = lines.findIndex((l, i) => i > from && l.startsWith("-- "));
        return lines.slice(from, to < 0 ? undefined : to);
    };
    const voided = (day: number, amount: number, shop: string, over: Partial<Row> = {}) =>
        row(PAYPAL, day, amount, { counterparty: shop, voided: true, bookingText: "Erstattung zu abgelehnter Zahlung", ...over });

    it("tells where their money came from: a debit with a counter booking MBM made, forwarded, or neither", () => {
        // Debit on the current account, and the counter booking the template made in PayPal
        const counter = row(PAYPAL, 12, 1500, { counterparty: "Girokonto", counterCreated: true });
        const fromGiro = debit(12, -1500, "Shop A", { counterId: counter.id });
        counter.counterId = fromGiro.id;
        const rows = [
            voided(20, 1500, "Shop A", { categoryCounts: false }),
            counter,
            fromGiro,
            voided(30, 800, "Shop B", { bookingText: "Erstattung" }),
            voided(40, 600, "Shop C"),
            card(41, 600, "Shop C"),
            // A booked payment to the same shop with its own debit: that debit is not the money of the refund
            payment(47, -2000, "Shop D"),
            debit(48, -2000, "Shop D"),
            voided(50, 2000, "Shop D"),
        ];
        const lines = run(rows);
        const n = section(lines, "N —");
        expect(value(n, "Erstattungen zu abgelehnten Zahlungen")).toBe("4");
        expect(value(n, "Verbleib")).toBe("im Guthaben geblieben 3, an die Karte weitergeleitet 1");
        expect(value(n, "Belastung gleichen Betrags")).toBe("keiner 3, genau einer (Girokonto) 1");
        expect(value(n, "Tage der Belastung nach der Erstattung")).toBe("−8: 1");
        expect(value(n, "diese Belastungen")).toBe("mit angelegter Gegenbuchung im PayPal-Konto 1");
        expect(value(n, "nur Belastungen mit eigener Zahlung")).toBe("1");
        expect(value(n, "gebuchte Zahlung gleicher Gegenseite davor")).toBe("1");
        expect(value(n, "Kategorie der Erstattung")).toBe("ohne Kategorie 3, zählt nicht in Auswertungen 1");
        expect(value(n, "Erstattung selbst")).toBe("unverknüpft 4");
        expect(value(n, "Buchungstext")).toBe("3");
        expect(value(section(lines, "Ergebnis"), "E9")).toBe("im Guthaben, ohne Belastung 2, Belastung mit angelegter Gegenbuchung 1, weitergeleitet 1");
    });

    it("keeps bookings MBM made out of PayPal's own and still shows no amounts or names", () => {
        const counter = row(PAYPAL, 3, 4711, { counterparty: "Zauberladen Quaxel", counterCreated: true });
        const lines = run([payment(1, -4711, "Zauberladen Quaxel"), counter, voided(9, 4711, "Zauberladen Quaxel")]);
        expect(value(lines, "PayPal-Buchungen nach Art")).toBe("Erstattung zu abgelehnter Zahlung 1, von MBM angelegt 1, Zahlung 1");
        const all = lines.join("\n");
        expect(all).not.toMatch(/4711|47,11|Quaxel|Zauberladen/);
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

    it("finds a payment of the same amount before a refund of a rejected payment, whatever its name and source", () => {
        const lines = run([
            row(PAYPAL, 0, -1500, { counterparty: "LADEN GMBH", source: "import" }),
            payment(10, -1500, "Laden"),
            row(PAYPAL, 20, 1500, { counterparty: "Laden", transfer: "refund" }),
            row(PAYPAL, 70, 800, { counterparty: "Anderer", transfer: "refund" }),
        ]);
        expect(value(lines, "gebuchte Zahlung gleicher Gegenseite davor")).toBe("1");
        expect(value(lines, "Zahlung gleichen Betrags davor, ohne Name")).toBe("keiner 1, mehrere (Abruf und Import) 1");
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
