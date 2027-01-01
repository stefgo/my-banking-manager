import { Popover } from "radix-ui";
import { Info } from "lucide-react";
import { queryAllows, type QueryMode, type QueryPart } from "../lib/queryMode";
import { Ic } from "./icons";
import { Tip } from "./Tip";

/** "own": a search that knows the own names and groups of the user; "stored": one stored for all users. */
type RowPart = QueryPart | "own" | "stored";
type Block = { title: string; rows: [string, string, RowPart?][] };

// A row with a part shows only where the field can use it (lib/queryMode.ts)
const HELP: Block[] = [
    {
        title: "Gegenseite",
        rows: [
            ["betrag:gegen", "genau der entgegengesetzte Betrag", "counter"],
            ["abstand:3", "höchstens 3 Tage davor oder danach", "counter"],
            ["abstand>=-2  ·  abstand<=8", "Tage zum Umsatz: negativ davor, positiv danach", "counter"],
            ["konto:gleich  ·  konto:anders", "dasselbe Konto wie der Umsatz / ein anderes", "counter"],
            ["iban:gegen", "einer nennt die IBAN des anderen Kontos, der andere keine fremde", "counter"],
            ["referenz:gegen", "beide tragen dieselbe Referenz", "counter"],
            ["zweck:{haendler}  ·  {gegenseite}", "Ausschnitt der Regel, so wie er ist", "counter"],
        ],
    },
    {
        title: "Verknüpfen",
        rows: [
            ["rewe edeka", "beide Wörter (Leerzeichen = UND)"],
            ["rewe ODER edeka", "eines der Wörter"],
            ["(rewe ODER edeka) >50", "Klammern; UND vor ODER"],
            ["NICHT paypal  ·  -paypal", "ohne dieses Wort"],
            ['"rewe markt"', "genau diese Zeichenfolge"],
            ["Test*strasse  ·  M??er", "* beliebig viele, ? genau ein Zeichen"],
        ],
    },
    {
        title: "Felder",
        rows: [
            ["gegenseite:rewe  ·  name:", "nur Gegenseite"],
            ["zweck:miete", "nur Verwendungszweck"],
            ["umsatzart:lastschrift  ·  art:", "nur Umsatzart"],
            ["iban:DE89*", "nur IBAN der Gegenseite"],
            ["mandat:PP-1234*", "nur Mandat einer Lastschrift", "mandate"],
            ["konto:giro", "Name, Ident, IBAN oder Kontonummer, Kontogruppe", "own"],
            ["konto:4830175926", "Ident, IBAN oder Kontonummer; tippe den Namen und wähle den Vorschlag", "stored"],
            ["kategorie:Haushalt  ·  kat:", "Kategorie samt Unterkategorien", "category"],
            ["kat=Haushalt", "nur diese Kategorie, ohne Unterkategorien", "category"],
            ["kat:-", "ohne Kategorie", "category"],
            ["ist:neu", "nur neue Umsätze", "flag"],
            ["ist:verknüpft", "nur Umsätze mit Gegenbuchung", "flag"],
            ["ist:autoverknüpft", "nur automatisch verknüpfte", "flag"],
            ["ist:handverknüpft", "nur von Hand verknüpfte", "flag"],
            ["ist:gegenbuchung", "nur angelegte Gegenbuchungen und die Umsätze dazu", "flag"],
            ["ist:ausgeglichen", "nur ausgeglichene und ihre Ausgleiche", "flag"],
            ["ist:abgelehnt", "nur Zahlungen, die die Bank als abgelehnt oder abgebrochen gemeldet hat", "flag"],
            ["ist:vorgemerkt", "nur vorgemerkte, noch nicht gebuchte Umsätze", "flag"],
            ["ist:bezahlt", "Gegenbuchungen, die einer Zahlung zugeordnet sind, und diese Zahlungen", "flag"],
            ["regel:umbuchung", "Gegenbuchungen, die eine Regel mit diesem Namen verknüpft oder angelegt hat", "flag"],
            ['regel="Umbuchung mit IBAN"', "nur die Regel mit genau diesem Namen", "flag"],
        ],
    },
    {
        title: "Betrag und Datum",
        rows: [
            [">50  ·  <=12,99  ·  =12,99", "Betrag, Eingänge und Ausgaben"],
            ["<-100  ·  >+1000", "nur Ausgaben / nur Eingänge"],
            ["<0  ·  >0", "alle Ausgaben / alle Eingänge"],
            ["datum:3.2026  ·  datum:2026", "im März 2026 / im Jahr 2026"],
            ["datum>=1.3.2026  ·  datum<2026", "ab dem Tag / vor 2026"],
            ["datum:-30t  ·  -2w  ·  -3m  ·  -1j", "letzte 30 Tage, 2 Wochen, 3 Monate, 1 Jahr", "relative"],
            ["datum:vormonat  ·  datum<-1j", "letzter Monat / älter als ein Jahr", "relative"],
            ["heute gestern woche monat quartal jahr", "auch mit vor…: vorwoche, vormonat …", "relative"],
            ["today  ·  lastmonth  ·  -30d  ·  -1y", "auch englisch: yesterday, lastweek …", "relative"],
        ],
    },
];

const NOTES: Record<QueryMode, string> = {
    search: "UND, ODER und NICHT (auch AND, OR, NOT) nur in Großbuchstaben. Felder auch englisch: counterparty:, purpose:, account:, category:, amount:, date:, is:new. Ein Datum in der Suche ersetzt die Vorgabe im Menü „Zeitraum“. Esc leert das Feld.",
    rule: "UND, ODER und NICHT (auch AND, OR, NOT) nur in Großbuchstaben. Felder auch englisch: counterparty:, purpose:, account:, amount:, date:. Regeln lesen nur die Werte der Bank und sehen keine gespeicherten Kategorien, deshalb gibt es hier kein kategorie: und keine relativen Daten wie -30t oder vormonat.",
    counter:
        "Die Suche gilt den anderen Umsätzen und bezieht sich auf den, den die Regel trifft. Eine Gegenbuchung hat immer genau den entgegengesetzten Betrag; Umsätze mit anderem Betrag verknüpft MBM nie. Findet die Suche mehr als einen Umsatz, verknüpft MBM keinen. Gezählt wird nach dem Tag der Bank. Auch englisch: amount:opposite, distance:, account:same, account:other. Wie in Regeln kein kategorie: und keine relativen Daten.",
    import: "UND, ODER und NICHT (auch AND, OR, NOT) nur in Großbuchstaben. Felder auch englisch: counterparty:, purpose:, account:, category:, amount:, date:. Ein Wort ohne Feld findet auch die Referenzen der Zeile, kategorie: die Kategorie, die sie bekommt. Esc leert das Feld.",
    pairs: "UND, ODER und NICHT (auch AND, OR, NOT) nur in Großbuchstaben. Felder auch englisch: counterparty:, purpose:, account:, category:, amount:, date:. Jeder Begriff gilt, wenn er auf eine der beiden Buchungen passt: konto:giro konto:paypal findet Paare zwischen beiden Konten, -paypal keines mit PayPal. Esc leert das Feld.",
    transfers: "UND, ODER und NICHT (auch AND, OR, NOT) nur in Großbuchstaben. Felder auch englisch: counterparty:, purpose:, account:, amount:, date:. Gegenseite ist der Empfänger, das Datum der Tag, an dem die Überweisung erfasst wurde. Ein Wort ohne Feld findet auch den Stand, etwa abgelehnt, und wer sie gesendet hat. Esc leert das Feld.",
};

/** Overview of the search syntax behind an info button, with only what the field can use. */
export function QueryHelp({ mode = "search", stored = mode === "rule" || mode === "counter" }: { mode?: QueryMode; stored?: boolean }) {
    const fits = (part: RowPart | undefined) => !part || (part === "own" ? !stored : part === "stored" ? stored : queryAllows(mode, part));
    return (
        <Popover.Root>
            <Tip label="Suchsyntax">
                <Popover.Trigger asChild>
                    <button type="button" className="search-help" aria-label="Suchsyntax anzeigen">
                        <Ic icon={Info} size={16} />
                    </button>
                </Popover.Trigger>
            </Tip>
            <Popover.Portal>
                <Popover.Content className="pop-content" align="end" sideOffset={10} collisionPadding={12}>
                    <div className="pop qhelp" role="dialog" aria-label="Suchsyntax">
                        {HELP.map((block) => {
                            const rows = block.rows.filter(([, , part]) => fits(part));
                            return (
                                rows.length > 0 && (
                                    <section key={block.title}>
                                        <h3 className="label">{block.title}</h3>
                                        <dl>
                                            {rows.map(([code, text]) => (
                                                <div key={code}>
                                                    <dt className="mono">{code}</dt>
                                                    <dd>{text}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </section>
                                )
                            );
                        })}
                        <p className="muted small">{NOTES[mode]}</p>
                    </div>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
