import { describe, expect, it } from "vitest";
import {
    dateBounds,
    foldText,
    isDateOnly,
    matchTxQuery,
    matchTxQueryAny,
    parseDateSpec,
    parseTxQuery,
    quoteTxQueryValue,
    toTxQueryTarget,
    TX_QUERY_FIELDS,
    TX_QUERY_FIELDS_EN,
    txQueryField,
    txQueryParts,
    type TxQueryInput,
    txQueryDays,
    type TxQueryRef,
    txQueryTerms,
} from "./txquery.js";

const TODAY = "2026-11-14"; // a Saturday

const base: TxQueryInput = {
    counterparty: "REWE Markt GmbH",
    remittance: "Kartenzahlung Teststraße 12",
    iban: "DE89370400440532013000",
    amount: -1299,
    category: "Lebensmittel",
    categoryPath: ["Lebensmittel", "Haushalt"],
    uncategorized: false,
    accountPath: ["Girokonto", "Alltag", "Privat"],
    accountNumber: "DE12 5001 0517 0000 1234 56",
    bookingDate: "2026-03-14",
};

const salary: TxQueryInput = {
    counterparty: "Arbeitgeber AG",
    remittance: "Gehalt März und Bonus",
    iban: null,
    amount: 250000,
    category: "",
    categoryPath: [],
    uncategorized: true,
    accountPath: ["Bargeld"],
    accountNumber: null,
    bookingDate: "2026-02-27",
};

function matches(q: string, tx: TxQueryInput = base): boolean {
    const r = parseTxQuery(q, { today: TODAY });
    if (!r.ok) throw new Error(`${q}: ${r.error}`);
    return matchTxQuery(r.query, toTxQueryTarget(tx));
}

function error(q: string, mode: "search" | "rule" = "search"): string {
    const r = parseTxQuery(q, { today: TODAY, mode });
    if (r.ok) throw new Error(`${q} should not parse`);
    return r.error;
}

describe("foldText", () => {
    it("ignores case, accents, ß and runs of whitespace", () => {
        expect(foldText("Café  Müller Straße")).toBe("cafe muller strasse");
    });
});

describe("text search", () => {
    it("finds a word in any field, as before", () => {
        expect(matches("")).toBe(true);
        expect(matches("rewe")).toBe(true);
        expect(matches("markt gmbh")).toBe(true);
        expect(matches("kartenzahlung")).toBe(true);
        expect(matches("de8937")).toBe(true);
        expect(matches("12,99")).toBe(true);
        expect(matches("2,99")).toBe(true);
        expect(matches("lebensmittel")).toBe(true);
        expect(matches("haushalt")).toBe(false);
        expect(matches("edeka")).toBe(false);
    });

    it("treats spaces as UND and quotes as a phrase", () => {
        expect(matches("rewe kartenzahlung")).toBe(true);
        expect(matches("rewe edeka")).toBe(false);
        expect(matches('"rewe markt"')).toBe(true);
        expect(matches('"markt rewe"')).toBe(false);
    });

    it("knows wildcards and ß as ss", () => {
        expect(matches("Test*strasse")).toBe(true);
        expect(matches("test*12")).toBe(true);
        expect(matches("r?we")).toBe(true);
        expect(matches("r??we")).toBe(false);
        expect(matches("rewe*kartenzahlung")).toBe(false); // wildcards stay within one field
        expect(matches("teststrasse")).toBe(true);
        expect(matches("TESTSTRAẞE")).toBe(true);
        expect(matches("a.b")).toBe(false);
    });

    it("takes lower-case und / oder as words", () => {
        expect(matches("märz und bonus", salary)).toBe(true);
        expect(matches("gehalt oder", salary)).toBe(false);
    });
});

describe("operators", () => {
    it("combines with UND, ODER, NICHT and parentheses", () => {
        expect(matches("rewe UND edeka")).toBe(false);
        expect(matches("rewe ODER edeka")).toBe(true);
        expect(matches("edeka OR aldi")).toBe(false);
        expect(matches("NICHT edeka")).toBe(true);
        expect(matches("NOT rewe")).toBe(false);
        expect(matches("-rewe")).toBe(false);
        expect(matches("-edeka rewe")).toBe(true);
        expect(matches("(edeka ODER rewe) >10")).toBe(true);
        expect(matches("(edeka ODER rewe) >20")).toBe(false);
        expect(matches("-(edeka ODER aldi)")).toBe(true);
    });

    it("binds UND stronger than ODER", () => {
        // rewe ODER (edeka UND aldi)
        expect(matches("rewe ODER edeka aldi")).toBe(true);
        // (edeka ODER rewe) is not what this means: edeka ODER (rewe UND aldi)
        expect(matches("edeka ODER rewe aldi")).toBe(false);
        expect(matches("(edeka ODER rewe) lebensmittel")).toBe(true);
    });
});

describe("fields", () => {
    it("searches in one field only", () => {
        expect(matches("gegenseite:rewe")).toBe(true);
        expect(matches("name:kartenzahlung")).toBe(false);
        expect(matches("zweck:kartenzahlung")).toBe(true);
        expect(matches("verwendungszweck:rewe")).toBe(false);
        expect(matches('gegenseite:"rewe markt"')).toBe(true);
        expect(matches("Gegenseite: rewe")).toBe(true);
        expect(matches("betrag:12,99")).toBe(true);
        expect(matches("betrag:rewe")).toBe(false);
    });

    it("finds the kind of booking only with umsatzart:", () => {
        const card = { ...base, bookingText: "SEPA-Lastschrift" };
        expect(matches("umsatzart:lastschrift", card)).toBe(true);
        expect(matches("art:sepa*", card)).toBe(true);
        expect(matches("type:Lastschrift", card)).toBe(true);
        expect(matches("umsatzart:kartenzahlung", card)).toBe(false);
        expect(matches("umsatzart:lastschrift")).toBe(false);
        // Plain words leave it out, so rules written before keep their hits
        expect(matches("lastschrift", card)).toBe(false);
        expect(matches("-umsatzart:lastschrift rewe", card)).toBe(false);
    });

    it("compares IBANs without spaces", () => {
        expect(matches("iban:DE89*")).toBe(true);
        expect(matches('iban:"DE89 3704"')).toBe(true);
        expect(matches("iban:rewe")).toBe(false);
        expect(matches("iban:DE89*", salary)).toBe(false);
    });

    it("finds a category with its parents and bookings without one", () => {
        expect(matches("kategorie:lebensmittel")).toBe(true);
        expect(matches("kat:haushalt")).toBe(true);
        expect(matches("kat:-")).toBe(false);
        expect(matches("kat:-", salary)).toBe(true);
        expect(matches('kat:"ohne kategorie"', salary)).toBe(true);
        expect(matches("kat:haus*")).toBe(true);
    });

    it("finds a category without its subcategories with kategorie=", () => {
        expect(matches("kategorie=lebensmittel")).toBe(true);
        expect(matches("kat=haushalt")).toBe(false);
        expect(matches("kat=haushalt", { ...base, category: "Haushalt", categoryPath: ["Haushalt"] })).toBe(true);
        expect(matches("-kat=haushalt kat:haushalt")).toBe(true);
        expect(matches('Category="Lebens*"')).toBe(true);
        expect(matches("cat=leb*")).toBe(true);
        expect(matches("kat=-")).toBe(false);
        expect(matches("kat=-", salary)).toBe(true);
        expect(matches('kat="ohne kategorie"', salary)).toBe(true);
        // "Ohne Kategorie" below Haushalt belongs to kat:haushalt, never to kat=haushalt
        const slot = { ...salary, categoryPath: ["Haushalt"] };
        expect(matches("kat:haushalt", slot)).toBe(true);
        expect(matches("kat=haushalt", slot)).toBe(false);
        expect(error("kat=haushalt", "rule")).toMatch(/^kategorie: geht in Regeln nicht/);
        expect(error("kat>haushalt")).toBe("Vergleiche gehen nur bei betrag und datum, nicht bei kat; nur die Kategorie ohne Unterkategorien: kat=…");
        expect(error("kat=")).toBe("Nach „kat=“ fehlt ein Wert");
    });

    it("finds bookings with a counter booking with ist:verknüpft", () => {
        const linked = { ...base, linked: true };
        for (const q of ["ist:verknüpft", "ist:VERKNÜPFT", "ist:verknuepft", "is:linked", "ist:linked"]) {
            expect(matches(q), q).toBe(false);
            expect(matches(q, linked), q).toBe(true);
        }
        expect(matches("-ist:verknüpft", linked)).toBe(false);
        expect(matches("NICHT ist:verknüpft")).toBe(true);
        expect(matches("ist:neu ist:verknüpft", linked)).toBe(false);
        expect(matches("ist:neu ODER ist:verknüpft", linked)).toBe(true);
        expect(matches("ist:neu ist:verknüpft", { ...linked, unread: true })).toBe(true);
        expect(error("ist:verknüpft", "rule")).toMatch(/^ist: geht in Regeln nicht/);
    });

    it("finds bookings MBM linked itself with ist:autoverknüpft", () => {
        const auto = { ...base, linked: true, autoLinked: true };
        for (const q of ["ist:autoverknüpft", "ist:autoverknuepft", "is:autolinked"]) {
            expect(matches(q, { ...base, linked: true }), q).toBe(false);
            expect(matches(q, auto), q).toBe(true);
        }
        expect(matches("ist:verknüpft -ist:autoverknüpft", auto)).toBe(false);
    });

    it("finds bookings linked by hand with ist:handverknüpft, created pairs with ist:gegenbuchung", () => {
        for (const q of ["ist:handverknüpft", "ist:handverknuepft", "is:handlinked"]) {
            expect(matches(q, { ...base, linked: true }), q).toBe(false);
            expect(matches(q, { ...base, linked: true, handLinked: true }), q).toBe(true);
        }
        for (const q of ["ist:gegenbuchung", "is:created"]) {
            expect(matches(q, { ...base, linked: true }), q).toBe(false);
            expect(matches(q, { ...base, linked: true, counterCreated: true }), q).toBe(true);
        }
    });

    it("finds new bookings with ist:neu", () => {
        expect(matches("ist:neu")).toBe(false);
        expect(matches("ist:neu", { ...base, unread: true })).toBe(true);
        expect(matches("Ist:Neu rewe", { ...base, unread: true })).toBe(true);
        expect(matches("-ist:neu", { ...base, unread: true })).toBe(false);
        expect(matches("ist:bezahlt", { ...base, paid: true })).toBe(true);
        expect(matches("is:paid", base)).toBe(false);
        expect(error("ist:alt")).toBe("„alt“ gibt es bei ist: nicht – möglich sind ist:neu, ist:verknüpft, ist:autoverknüpft, ist:handverknüpft, ist:gegenbuchung, ist:ausgeglichen, ist:abgelehnt, ist:vorgemerkt, ist:bezahlt und ist:herkunft-offen");
    });

    it("finds bookings by the origin of their payment with herkunft:, and open cases with ist:herkunft-offen", () => {
        expect(matches("herkunft:kredit", base)).toBe(false);
        expect(matches("herkunft:kredit", { ...base, origin: "credit" })).toBe(true);
        expect(matches("herkunft:guthaben", { ...base, origin: "credit" })).toBe(false);
        expect(matches("Herkunft:Erstattet", { ...base, origin: "settled" })).toBe(true);
        expect(matches("origin:debit", { ...base, origin: "debit" })).toBe(true);
        // Paid by a counter booking: from a debit, a part of it with the rest from the balance
        expect(matches("herkunft:abbuchung", { ...base, paidShare: "whole" })).toBe(true);
        expect(matches("herkunft:guthaben", { ...base, paidShare: "whole" })).toBe(false);
        expect(matches("herkunft:abbuchung", { ...base, paidShare: "part" })).toBe(true);
        expect(matches("herkunft:guthaben", { ...base, paidShare: "part" })).toBe(true);
        expect(matches("herkunft:kredit", { ...base, paidShare: "part" })).toBe(false);
        expect(matches("ist:herkunft-offen", { ...base, origin: "settled" })).toBe(false);
        expect(matches("ist:herkunft-offen", { ...base, fundingOpen: true })).toBe(true);
        expect(error("herkunft:karte")).toBe("„karte“ gibt es bei herkunft: nicht – möglich sind herkunft:kredit, herkunft:guthaben, herkunft:abbuchung und herkunft:erstattet");
        expect(error("herkunft:kredit", "rule")).toMatch(/^herkunft: geht in Regeln nicht/);
    });

    it("finds the pairs of a rule by its name with regel:, only the whole name with regel=", () => {
        const linked = { ...base, linked: true, counterRule: "PayPal: Auszahlungen (neu)" };
        for (const q of ["regel:auszahlung", 'Regel:"paypal: aus"', "rule:PayPal", "regel:pay*neu", 'regel="PayPal: Auszahlungen (neu)"', "-regel:umbuchung"]) expect(matches(q, linked), q).toBe(true);
        for (const q of ["regel:umbuchung", "regel=PayPal", "regel=pay*"]) expect(matches(q, linked), q).toBe(false);
        expect(matches("regel:*", base)).toBe(false);
        expect(error("regel:")).toBe("Nach „regel:“ fehlt ein Wert");
        expect(error("regel>x")).toMatch(/^Vergleiche gehen nur bei betrag und datum/);
        expect(error("regel:x", "rule")).toMatch(/^regel: geht in Regeln nicht/);
    });

    it("finds payments the bank reported as rejected with ist:abgelehnt, also in English", () => {
        expect(matches("ist:abgelehnt", base)).toBe(false);
        expect(matches("ist:abgelehnt", { ...base, declined: true })).toBe(true);
        expect(matches("is:declined", { ...base, declined: true })).toBe(true);
        expect(error("ist:abgelehnt", "rule")).toMatch(/^ist: geht in Regeln nicht/);
    });

    it("finds pending bookings with ist:vorgemerkt, also in English", () => {
        expect(matches("ist:vorgemerkt", base)).toBe(false);
        expect(matches("ist:vorgemerkt", { ...base, pending: true })).toBe(true);
        expect(matches("Ist:Vorgemerkt rewe", { ...base, pending: true })).toBe(true);
        expect(matches("is:pending", { ...base, pending: true })).toBe(true);
        expect(matches("-ist:vorgemerkt", { ...base, pending: true })).toBe(false);
        expect(error("ist:vorgemerkt", "rule")).toMatch(/^ist: geht in Regeln nicht/);
    });

    it("finds settled bookings with ist:ausgeglichen, also in English", () => {
        expect(matches("ist:ausgeglichen", { ...base, linked: true })).toBe(false);
        expect(matches("ist:ausgeglichen", { ...base, linked: true, settled: true })).toBe(true);
        expect(matches("is:settled", { ...base, linked: true, settled: true })).toBe(true);
        expect(error("ist:ausgeglichen", "rule")).toMatch(/^ist: geht in Regeln nicht/);
        expect(error("ist:")).toBe("Nach „ist:“ fehlt ein Wert");
    });

    it("searches unknown fields as text", () => {
        expect(matches("foo:bar")).toBe(false);
        expect(matches("Teststraße:12", { ...base, remittance: "Teststraße:12" })).toBe(true);
    });
});

describe("amounts", () => {
    it("compares the amount without sign unless the value has one", () => {
        expect(matches(">10")).toBe(true);
        expect(matches("betrag>10", salary)).toBe(true);
        expect(matches("betrag:>10")).toBe(true);
        expect(matches("> 10")).toBe(true);
        expect(matches("<12,99")).toBe(false);
        expect(matches("<=12,99")).toBe(true);
        expect(matches("=12,99")).toBe(true);
        expect(matches("=12.99")).toBe(true);
        expect(matches(">10 <20")).toBe(true);
        expect(matches("<-10")).toBe(true);
        expect(matches("<-10", salary)).toBe(false);
        expect(matches(">+1000", salary)).toBe(true);
        expect(matches(">+1000")).toBe(false);
        expect(matches(">1.000", salary)).toBe(true);
        expect(matches(">2.500,01", salary)).toBe(false);
        // The size alone, in both directions
        expect(matches("<5000")).toBe(true);
        expect(matches("<5000", salary)).toBe(true);
    });

    it("parts debits and credits at 0, with and without a sign", () => {
        const zero = { ...base, amount: 0 };
        const hits = (q: string) => [base, zero, salary].map((b) => matches(q, b));
        for (const q of ["<0", "betrag<0", "betrag:<0", "betrag<0,00", "betrag<-0", "betrag<+0"]) expect(hits(q), q).toEqual([true, false, false]);
        for (const q of [">0", "betrag>0", "betrag>+0"]) expect(hits(q), q).toEqual([false, false, true]);
        expect(hits("betrag<=0")).toEqual([true, true, false]);
        expect(hits("betrag>=0")).toEqual([false, true, true]);
        expect(hits("betrag=0")).toEqual([false, true, false]);
    });
});

describe("dates", () => {
    it("reads full and partial dates as intervals", () => {
        expect(parseDateSpec("2026")).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
        expect(parseDateSpec("2026-02")).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
        expect(parseDateSpec("2.2028")).toMatchObject({ from: "2028-02-01", to: "2028-02-29" });
        expect(parseDateSpec("1.3.2026")).toMatchObject({ from: "2026-03-01", to: "2026-03-01" });
        expect(parseDateSpec("2026-3-1")).toMatchObject({ from: "2026-03-01", to: "2026-03-01" });
        expect(parseDateSpec("31.2.2026")).toBeNull();
        expect(parseDateSpec("13.2026")).toBeNull();
        expect(parseDateSpec("morgen")).toBeNull();
    });

    it("compares the booking date", () => {
        expect(matches("datum:2026-03")).toBe(true);
        expect(matches("datum:3.2026")).toBe(true);
        expect(matches("datum:2026")).toBe(true);
        expect(matches("datum:14.03.2026")).toBe(true);
        expect(matches("datum=2026-03-13")).toBe(false);
        expect(matches("datum>=1.3.2026")).toBe(true);
        expect(matches("datum>2026-03")).toBe(false);
        expect(matches("datum>2026-02")).toBe(true);
        expect(matches("datum<2026-03")).toBe(false);
        expect(matches("datum<=2026-03")).toBe(true);
        expect(matches("datum<2026")).toBe(false);
        expect(matches("datum>=2026-01 datum<=2026-03")).toBe(true);
        expect(matches("datum:>=2026-03-15")).toBe(false);
    });

    it("tells whether a query holds a date condition", () => {
        expect(parseTxQuery("rewe")).toMatchObject({ ok: true, hasDate: false });
        expect(parseTxQuery("rewe ODER -datum:2026")).toMatchObject({ ok: true, hasDate: true });
    });
});

describe("errors", () => {
    it("names what is wrong and where", () => {
        expect(parseTxQuery("rewe (edeka")).toEqual({ ok: false, error: "Schließende Klammer fehlt", at: 5 });
        expect(error("rewe)")).toBe("Öffnende Klammer fehlt");
        expect(error("()")).toBe("Leere Klammer");
        expect(error("rewe ODER")).toBe("Nach „ODER“ fehlt ein Suchbegriff");
        expect(error("rewe UND ODER edeka")).toBe("Nach „UND“ fehlt ein Suchbegriff");
        expect(error("ODER rewe")).toBe("Vor „ODER“ fehlt ein Suchbegriff");
        expect(error("NICHT")).toBe("Nach „NICHT“ fehlt ein Suchbegriff");
        expect(error('"rewe')).toBe("Anführungszeichen nicht geschlossen");
        expect(error(">")).toBe("Nach „>“ fehlt ein Wert");
        expect(error("zweck:")).toBe("Nach „zweck:“ fehlt ein Wert");
        expect(error(">abc")).toBe("„abc“ ist kein gültiger Betrag");
        expect(error(">2026-03")).toBe("„2026-03“ ist kein gültiger Betrag – für ein Datum: datum>2026-03");
        expect(error(">1.3.2026")).toBe("„1.3.2026“ ist kein gültiger Betrag – für ein Datum: datum>1.3.2026");
        expect(error("datum:31.2.2026")).toMatch(/^„31.2.2026“ ist kein gültiges Datum/);
        expect(error("datum>morgen")).toMatch(/kein gültiges Datum/);
        expect(error("zweck>5")).toBe("Vergleiche gehen nur bei betrag und datum, nicht bei zweck");
    });

    it("limits length, terms and depth", () => {
        expect(error("x".repeat(201))).toMatch(/zu lang/);
        expect(error(Array.from({ length: 51 }, (_, i) => `w${i}`).join(" "))).toMatch(/Zu viele Suchbegriffe/);
        expect(parseTxQuery(Array.from({ length: 50 }, (_, i) => `w${i}`).join(" ")).ok).toBe(true);
        expect(error(`${"(".repeat(11)}a${")".repeat(11)}`)).toMatch(/verschachtelte Klammern/);
        expect(parseTxQuery(`${"(".repeat(10)}a${")".repeat(10)}`).ok).toBe(true);
    });
});

describe("account field", () => {
    it("searches the account name, its groups and its IBAN, but not in free text", () => {
        expect(matches("konto:giro")).toBe(true);
        expect(matches("konto:alltag")).toBe(true);
        expect(matches("konto:privat")).toBe(true);
        expect(matches("konto:DE12*")).toBe(true);
        expect(matches('konto:"DE12 5001"')).toBe(true);
        // The ident only as a whole, a pattern does not find it
        const input: TxQueryInput = { ...base, accountIdent: "4830175926" };
        expect(["konto:4830175926", 'konto:"4830 175 926"', "konto:483017592", "konto:830175926", "konto:4830*"].map((q) => matches(q, input))).toEqual([true, true, false, false, false]);
        expect(matches("4830175926", input)).toBe(false);
        expect(matches("konto:bargeld")).toBe(false);
        expect(matches("NICHT konto:bargeld")).toBe(true);
        expect(matches("konto:bargeld", salary)).toBe(true);
        expect(matches("girokonto")).toBe(false);
    });
});

describe("relative dates", () => {
    const span = (s: string) => {
        const d = parseDateSpec(s, TODAY);
        return d && [d.from, d.to];
    };

    it("reads the last days, weeks, months and years up to today", () => {
        expect(span("-30t")).toEqual(["2026-10-16", TODAY]);
        expect(span("-1t")).toEqual([TODAY, TODAY]);
        expect(span("-2w")).toEqual(["2026-11-01", TODAY]);
        expect(span("-3m")).toEqual(["2026-08-15", TODAY]);
        expect(span("-1J")).toEqual(["2025-11-15", TODAY]);
        expect(span("-0t")).toBeNull();
        expect(parseDateSpec("-3m", "2026-05-31")).toMatchObject({ from: "2026-03-01" });
        expect(parseDateSpec("-1m", "2024-03-31")).toMatchObject({ from: "2024-03-01" });
    });

    it("reads English units and names like the German ones", () => {
        expect(span("-30d")).toEqual(span("-30t"));
        expect(span("-1Y")).toEqual(span("-1j"));
        for (const [en, de] of [
            ["today", "heute"],
            ["Yesterday", "gestern"],
            ["week", "woche"],
            ["lastweek", "vorwoche"],
            ["month", "monat"],
            ["lastmonth", "vormonat"],
            ["quarter", "quartal"],
            ["lastquarter", "vorquartal"],
            ["year", "jahr"],
            ["lastyear", "vorjahr"],
        ]) {
            expect(span(en!), en).toEqual(span(de!));
            expect(span(en!), en).not.toBeNull();
        }
        expect(span("toString")).toBeNull();
        expect(span("constructor")).toBeNull();
        expect(parseTxQuery("date:lastmonth", { mode: "rule" })).toMatchObject({ ok: false });
    });

    it("knows calendar periods by name", () => {
        expect(span("heute")).toEqual([TODAY, TODAY]);
        expect(span("Gestern")).toEqual(["2026-11-13", "2026-11-13"]);
        expect(span("woche")).toEqual(["2026-11-09", "2026-11-15"]);
        expect(span("vorwoche")).toEqual(["2026-11-02", "2026-11-08"]);
        expect(span("monat")).toEqual(["2026-11-01", "2026-11-30"]);
        expect(span("vormonat")).toEqual(["2026-10-01", "2026-10-31"]);
        expect(span("quartal")).toEqual(["2026-10-01", "2026-12-31"]);
        expect(span("vorquartal")).toEqual(["2026-07-01", "2026-09-30"]);
        expect(span("jahr")).toEqual(["2026-01-01", "2026-12-31"]);
        expect(span("vorjahr")).toEqual(["2025-01-01", "2025-12-31"]);
        expect(parseDateSpec("vormonat", "2026-01-10")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
        expect(parseDateSpec("vorquartal", "2026-02-10")).toMatchObject({ from: "2025-10-01", to: "2025-12-31" });
        expect(parseDateSpec("woche", "2026-11-09")).toMatchObject({ from: "2026-11-09", to: "2026-11-15" });
        expect(parseDateSpec("vormonat", TODAY)?.relative).toBe(true);
        expect(parseDateSpec("2026", TODAY)?.relative).toBe(false);
    });

    it("compares like partial dates", () => {
        const recent = { ...base, bookingDate: "2026-11-01" };
        expect(matches("datum:-30t", recent)).toBe(true);
        expect(matches("datum:-30t")).toBe(false);
        expect(matches("datum<-1j")).toBe(false);
        expect(matches("datum<-6m")).toBe(true);
        expect(matches("datum:jahr")).toBe(true);
        expect(matches("datum<vorjahr")).toBe(false);
        expect(matches("datum>=quartal", recent)).toBe(true);
        expect(matches("datum:vormonat", { ...base, bookingDate: "2026-10-31" })).toBe(true);
    });
});

describe("rules", () => {
    it("allows no kategorie:, no relative dates and no empty rule", () => {
        expect(parseTxQuery("gegenseite:rewe >10 konto:giro datum>=2026", { mode: "rule" }).ok).toBe(true);
        expect(error("kat:haushalt", "rule")).toMatch(/^kategorie: geht in Regeln nicht/);
        expect(error("ist:neu", "rule")).toMatch(/^ist: geht in Regeln nicht/);
        expect(error("datum:vormonat", "rule")).toMatch(/^Relative Datumsangaben gehen in Regeln nicht/);
        expect(error("datum>-30t", "rule")).toMatch(/^Relative Datumsangaben/);
        expect(error("  ", "rule")).toBe("Die Regel braucht mindestens einen Suchbegriff");
        expect(parseTxQuery("", { mode: "search" }).ok).toBe(true);
    });
});

describe("quoting", () => {
    it("reads escaped quotes and backslashes and quotes any text safely", () => {
        const odd = { ...base, counterparty: 'Café "Am Eck" C:\\ GmbH\\' };
        expect(matches('gegenseite:"\\"am eck\\""', odd)).toBe(true);
        for (const text of ['Café "Am Eck"', "PAYPAL *SPOTIFY", "a\\b", "end\\", '"']) {
            const q = `gegenseite:${quoteTxQueryValue(text)}`;
            expect(parseTxQuery(q).ok, q).toBe(true);
            expect(matches(q, { ...base, counterparty: `x ${text} y` }), q).toBe(true);
        }
        expect(quoteTxQueryValue('a"b\\')).toBe('"a\\"b\\\\"');
    });
});

describe("dateBounds", () => {
    const bounds = (q: string) => {
        const r = parseTxQuery(q, { today: TODAY });
        if (!r.ok) throw new Error(r.error);
        return dateBounds(r.query);
    };

    it("finds the span of days a query can match", () => {
        expect(bounds("rewe")).toEqual({});
        expect(bounds("datum:2026-03")).toEqual({ from: "2026-03-01", to: "2026-03-31" });
        expect(bounds("datum>=2026-01 datum<=2026-03 rewe")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
        expect(bounds("datum:2025 ODER datum:2026")).toEqual({ from: "2025-01-01", to: "2026-12-31" });
        expect(bounds("datum:2025 ODER rewe")).toEqual({ from: undefined, to: undefined });
        expect(bounds("datum>2026-03")).toEqual({ from: "2026-04-01" });
        expect(bounds("datum<2026")).toEqual({ to: "2025-12-31" });
        expect(bounds("NICHT datum:2026")).toEqual({});
        expect(bounds("datum:-30t")).toEqual({ from: "2026-10-16", to: TODAY });
    });
});

describe("mandat:", () => {
    const debit = (mandateId: string | null) => toTxQueryTarget({ ...base, mandateId });
    const hit = (q: string, t: ReturnType<typeof debit>) => {
        const r = parseTxQuery(q);
        if (!r.ok) throw new Error(r.error);
        return matchTxQuery(r.query, t);
    };

    it("searches the mandate only, without spaces and with wildcards", () => {
        const t = debit("PP-4711 ABC");
        expect(hit("mandat:pp-4711abc", t)).toBe(true);
        expect(hit("mandat:\"PP-4711 ABC\"", t)).toBe(true);
        expect(hit("mandat:pp-47*", t)).toBe(true);
        expect(hit("mandate:4711", t)).toBe(true);
        expect(hit("mandat:4712", t)).toBe(false);
        expect(hit("4711", t)).toBe(false);
        expect(hit("mandat:4711", debit(null))).toBe(false);
        expect(parseTxQuery("mandat:x", { mode: "rule" }).ok).toBe(true);
    });
});

describe("field names", () => {
    const sample = (field: string) => (TX_QUERY_FIELDS[field] === "amount" ? "5" : TX_QUERY_FIELDS[field] === "date" ? "2026" : TX_QUERY_FIELDS[field] === "flag" ? "neu" : TX_QUERY_FIELDS[field] === "origin" ? "kredit" : "x");

    it("lists every field the parser reads", () => {
        expect(Object.keys(TX_QUERY_FIELDS).sort()).toEqual(["art", "betrag", "datum", "gegenseite", "herkunft", "iban", "ist", "kat", "kategorie", "konto", "mandat", "name", "regel", "umsatzart", "verwendungszweck", "zweck"]);
        for (const f of Object.keys(TX_QUERY_FIELDS)) expect(parseTxQuery(`${f}:${sample(f)}`).ok, f).toBe(true);
    });

    it("leaves the category and ist: out of rules", () => {
        for (const f of Object.keys(TX_QUERY_FIELDS)) {
            expect(parseTxQuery(`${f}:${sample(f)}`, { mode: "rule" }).ok, f).toBe(TX_QUERY_FIELDS[f] !== "category" && TX_QUERY_FIELDS[f] !== "flag" && TX_QUERY_FIELDS[f] !== "origin" && TX_QUERY_FIELDS[f] !== "rule");
        }
    });

    it("reads English field names like the German ones", () => {
        expect(TX_QUERY_FIELDS_EN).toEqual({
            counterparty: "counterparty",
            purpose: "remittance",
            type: "bookingText",
            mandate: "mandate",
            account: "account",
            category: "category",
            cat: "category",
            amount: "amount",
            date: "date",
            is: "flag",
            origin: "origin",
            rule: "rule",
        });
        const tree = (q: string, mode?: "rule") => {
            const r = parseTxQuery(q, { today: "2026-11-20", mode });
            return r.ok ? JSON.stringify(r.query) : r.error;
        };
        expect(tree("purpose:miete")).toEqual(tree("zweck:miete"));
        expect(tree("purpose:miete")).not.toEqual(tree("gegenseite:miete"));
        expect(tree("Counterparty:rewe")).toEqual(tree("gegenseite:rewe"));
        expect(tree("type:lastschrift")).toEqual(tree("umsatzart:lastschrift"));
        expect(tree("account:giro")).toEqual(tree("konto:giro"));
        expect(tree("category:haushalt")).toEqual(tree("kategorie:haushalt"));
        expect(tree("cat:-")).toEqual(tree("kat:-"));
        expect(tree("amount>50")).toEqual(tree("betrag>50"));
        expect(tree("amount:>=12,99")).toEqual(tree("betrag:>=12,99"));
        expect(tree("date:3.2026")).toEqual(tree("datum:3.2026"));
        expect(tree("is:new")).toEqual(tree("ist:neu"));
        expect(tree("ist:new")).toEqual(tree("ist:neu"));
        expect(tree("is:neu")).toEqual(tree("ist:neu"));
        expect(tree("category:x", "rule")).toMatch(/^kategorie: geht in Regeln nicht/);
        expect(tree("is:new", "rule")).toMatch(/^ist: geht in Regeln nicht/);
    });

    it("looks up field names of both languages, ignoring case", () => {
        expect(txQueryField("ZWECK")).toBe("remittance");
        expect(txQueryField("Purpose")).toBe("remittance");
        expect(txQueryField("toString")).toBeUndefined();
        expect(txQueryField("constructor")).toBeUndefined();
        expect(parseTxQuery("constructor:x")).toMatchObject({ ok: true });
    });
});

describe("isDateOnly", () => {
    const dateOnly = (q: string) => {
        const r = parseTxQuery(q, { today: TODAY });
        if (!r.ok) throw new Error(r.error);
        return isDateOnly(r.query);
    };

    it("tells a period from a search", () => {
        expect(dateOnly("datum:2026-03")).toBe(true);
        expect(dateOnly("datum>=2026-01 datum<=2026-03")).toBe(true);
        expect(dateOnly("(datum:2025 ODER datum:2026) datum:vorjahr")).toBe(true);
        expect(dateOnly("")).toBe(false);
        expect(dateOnly("rewe")).toBe(false);
        expect(dateOnly("rewe datum:2026")).toBe(false);
        expect(dateOnly("datum:2025 ODER rewe")).toBe(false);
        expect(dateOnly("NICHT datum:2026")).toBe(false);
    });
});

describe("extra texts", () => {
    const withRef = { ...base, extra: ["E2E-Ref 4711", ""] };

    it("are found by a word without field", () => {
        expect(matches("4711", withRef)).toBe(true);
        expect(matches("e2e-ref*", withRef)).toBe(true);
        expect(matches("4711", base)).toBe(false);
    });

    it("are not searched by a field", () => {
        expect(matches("zweck:4711", withRef)).toBe(false);
        expect(matches("gegenseite:4711", withRef)).toBe(false);
    });
});

describe("noFlags", () => {
    it("refuses ist: with the reason given", () => {
        const r = parseTxQuery("rewe ist:neu", { today: TODAY, noFlags: "ist: geht hier nicht" });
        expect(r).toEqual({ ok: false, error: "ist: geht hier nicht", at: 5 });
    });

    it("keeps everything else", () => {
        const r = parseTxQuery("kat:- datum:-30t >50", { today: TODAY, noFlags: "nein" });
        expect(r.ok).toBe(true);
    });
});

describe("matchTxQueryAny", () => {
    const paypal: TxQueryInput = { ...salary, counterparty: "PayPal Europe", remittance: "Zahlung an REWE", accountPath: ["PayPal"], amount: 1299 };
    const giro: TxQueryInput = { ...base, counterparty: "PayPal Europe", remittance: "PP.1234", accountPath: ["Girokonto"] };
    const plain: TxQueryInput = { ...base, counterparty: "Edeka", remittance: "Einkauf", accountPath: ["Girokonto"] };

    function pairMatches(q: string, sides: TxQueryInput[]): boolean {
        const r = parseTxQuery(q, { today: TODAY });
        if (!r.ok) throw new Error(`${q}: ${r.error}`);
        return matchTxQueryAny(r.query, sides.map(toTxQueryTarget));
    }

    it("takes each term from either side", () => {
        expect(pairMatches("konto:giro konto:paypal", [giro, paypal])).toBe(true);
        expect(pairMatches("konto:giro konto:paypal", [giro, plain])).toBe(false);
        expect(pairMatches("pp.1234 zweck:rewe", [giro, paypal])).toBe(true);
    });

    it("leaves out a pair when NICHT finds the word on either side", () => {
        expect(pairMatches("-paypal", [giro, paypal])).toBe(false);
        expect(pairMatches("-paypal", [plain, plain])).toBe(true);
        expect(pairMatches("NICHT konto:paypal", [plain, paypal])).toBe(false);
    });

    it("joins ODER and parentheses over both sides", () => {
        expect(pairMatches("(edeka ODER lidl) konto:paypal", [plain, paypal])).toBe(true);
        expect(pairMatches("edeka ODER lidl", [giro, paypal])).toBe(false);
    });

    it("compares amounts and dates on each side", () => {
        expect(pairMatches(">+10", [giro, paypal])).toBe(true);
        expect(pairMatches("<-10", [giro, paypal])).toBe(true);
        expect(pairMatches(">+10", [giro, giro])).toBe(false);
        expect(pairMatches("datum:2.2026", [giro, paypal])).toBe(true);
        expect(pairMatches("datum:1.2026", [giro, paypal])).toBe(false);
    });

    it("matches nothing without sides, everything without query", () => {
        expect(matchTxQueryAny(null, [])).toBe(true);
        expect(pairMatches("rewe", [])).toBe(false);
    });
});

describe("the search for the other side (counter mode)", () => {
    /** The booking a rule hit: a refund of 12,99 € on the Girokonto (account 1) on 20 March. */
    const ref: TxQueryRef = { amount: 1299, date: "2026-03-20", accountId: 1, values: { haendler: "rewe markt", ort: "" } };
    const purchase = { ...base, accountId: 1 };
    const counter = (q: string, tx: TxQueryInput = purchase, at: TxQueryRef = ref): boolean => {
        const r = parseTxQuery(q, { mode: "counter" });
        if (!r.ok) throw new Error(`${q}: ${r.error}`);
        return matchTxQuery(r.query, toTxQueryTarget(tx), at);
    };
    const counterError = (q: string): string => {
        const r = parseTxQuery(q, { mode: "counter" });
        if (r.ok) throw new Error(`${q} should not parse`);
        return r.error;
    };

    it("finds the opposite amount", () => {
        expect(counter("betrag:gegen")).toBe(true);
        expect(counter("amount:opposite")).toBe(true);
        expect(counter("betrag:gegen", { ...purchase, amount: 1299 })).toBe(false);
        expect(counter("NICHT betrag:gegen", { ...purchase, amount: -1300 })).toBe(true);
    });

    it("tells by the IBANs that one names the account of the other", () => {
        const [OWN, OTHER, FOREIGN] = ["DE02370502990001234567", "DE89370400440532013000", "DE75512108001245126199"];
        const self = (iban: string | null, accountIban: string | null = OWN) => ({ ...ref, self: toTxQueryTarget({ ...purchase, iban, accountIban }) });
        const other = (iban: string | null) => ({ ...purchase, accountId: 2, iban, accountIban: OTHER });
        expect(counter("iban:gegen", other(null), self("DE89 3704 0044 0532 0130 00"))).toBe(true);
        expect(counter("iban:opposite", other(OWN), self(null))).toBe(true);
        expect(counter("iban:gegen", other(FOREIGN), self(OTHER))).toBe(false);
        expect(counter("iban:gegen", other(FOREIGN), self(OTHER, null))).toBe(true);
        expect(counter("iban:gegen", other(null), self(null))).toBe(false);
        // Without the booking itself it finds nothing; quoted, it is text
        expect(counter("iban:gegen", other(OWN))).toBe(false);
        expect(counter('iban:"gegen"', other(OWN), self(OTHER))).toBe(false);
    });

    it("compares the end-to-end references", () => {
        const self = (reference: string) => ({ ...ref, self: toTxQueryTarget({ ...purchase, reference }) });
        expect(counter("referenz:gegen", { ...purchase, reference: " R1 " }, self("R1"))).toBe(true);
        expect(counter("reference:opposite", { ...purchase, reference: "r1" }, self("R1"))).toBe(false);
        for (const none of ["", "NOTPROVIDED", "notprovided "]) expect(counter("referenz:gegen", { ...purchase, reference: none }, self(none))).toBe(false);
        // Any other value is a word, here and in a search
        expect(counter("referenz:4711", { ...purchase, remittance: "Referenz:4711" })).toBe(true);
        for (const q of ["iban:gegen", "referenz:gegen"]) expect(parseTxQuery(q)).toMatchObject({ ok: false, error: expect.stringContaining("nur in der Suche der Gegenseite") });
    });

    it("tells the days a search can reach", () => {
        const days = (q: string) => {
            const r = parseTxQuery(q, { mode: "counter" });
            return r.ok ? txQueryDays(r.query) : null;
        };
        expect(days("abstand:5")).toEqual({ from: -5, to: 5 });
        expect(days("konto:anders abstand>=-2 abstand<=8")).toEqual({ from: -2, to: 8 });
        expect(days("abstand>1")).toEqual({ from: 1, to: null });
        expect(days("abstand:5 ODER konto:anders")).toEqual({ from: null, to: null });
        expect(days("-abstand:5 konto:anders")).toEqual({ from: null, to: null });
    });

    it("counts the distance in days from the booking, by the bank's day", () => {
        // The purchase is 6 days before the refund
        expect(counter("abstand:6")).toBe(true);
        expect(counter("abstand:5")).toBe(false);
        expect(counter("abstand<=-6")).toBe(true);
        expect(counter("abstand>=-5")).toBe(false);
        expect(counter("abstand:>=-6 abstand<=0")).toBe(true);
        expect(counter("abstand=-6")).toBe(true);
        expect(counter("distance:6")).toBe(true);
        expect(counter("abstand:0", { ...purchase, bookingDate: "2026-12-01", bankDate: "2026-03-20" })).toBe(true);
    });

    it("tells the same account from another", () => {
        expect(counter("konto:gleich")).toBe(true);
        expect(counter("konto:anders")).toBe(false);
        expect(counter("account:other", { ...purchase, accountId: 2 })).toBe(true);
        // Quoted, it is a name again
        expect(counter('konto:"gleich"')).toBe(false);
        expect(counter("konto:alltag")).toBe(true);
    });

    it("searches the values the rule extracted as they are", () => {
        const store = { ...purchase, remittance: "Kartenzahlung REWE MARKT*Berlin" };
        expect(counter("zweck:{haendler}", store)).toBe(true);
        expect(counter("{haendler}", store)).toBe(true);
        expect(counter("gegenseite:{haendler}", store)).toBe(true);
        expect(counter("zweck:{haendler}", store, { ...ref, values: { haendler: "rewe*berlin" } })).toBe(false);
        expect(counter("zweck:{haendler}", store, { ...ref, values: { haendler: "markt*berlin" } })).toBe(true);
        // Without a value nothing matches; in quotes the braces are text
        expect(counter("zweck:{ort}", store)).toBe(false);
        expect(counter('zweck:"{haendler}"', store)).toBe(false);
        const parts = parseTxQuery("zweck:{a} ODER (gegenseite:{b} -{a})", { mode: "counter" });
        expect(parts.ok && txQueryParts(parts.query)).toEqual(["a", "b"]);
    });

    it("matches nothing relative without the booking", () => {
        const r = parseTxQuery("betrag:gegen", { mode: "counter" });
        expect(r.ok && matchTxQuery(r.query, toTxQueryTarget(purchase))).toBe(false);
    });

    it("refuses what has no meaning here", () => {
        expect(counterError("")).toBe("Die Suche der Gegenseite braucht mindestens einen Suchbegriff");
        expect(counterError("abstand:-2")).toContain("abstand>=-2");
        expect(counterError("abstand:x")).toContain("kein gültiger Abstand");
        expect(counterError("abstand:{h}")).toContain("Ausschnitte gehen bei betrag, datum und abstand nicht");
        expect(counterError("betrag:{h}")).toContain("Ausschnitte gehen bei betrag");
        expect(counterError("zweck:{h:titel}")).toContain("Schreibe {h}");
        expect(counterError("zweck:{1x}")).toContain("kein gültiger Name");
        expect(counterError("kategorie:x")).toContain("kategorie:");
        expect(counterError("datum:-30t")).toContain("Relative Datumsangaben");
    });

    it("leaves the new terms to it", () => {
        expect(error("abstand:3")).toBe("abstand gibt es nur in der Suche der Gegenseite einer Regel");
        expect(error("betrag:gegen", "rule")).toBe("betrag:gegen gibt es nur in der Suche der Gegenseite einer Regel");
        // Elsewhere these are ordinary texts
        expect(matches("konto:gleich")).toBe(false);
        expect(matches("{haendler}", { ...base, remittance: "x {haendler} y" })).toBe(true);
    });
});

describe("txQueryTerms", () => {
    it("gives each term with its place in the text", () => {
        const text = 'gegenseite:"a b" -(konto: Giro ODER "c d") >5';
        expect(txQueryTerms(text, { mode: "rule" }).map((t) => text.slice(t.from, t.to))).toEqual(['gegenseite:"a b"', "konto: Giro", '"c d"', ">5"]);
        expect(txQueryTerms("konto:(", { mode: "rule" })).toEqual([]);
        expect(txQueryTerms("")).toEqual([]);
    });
});
