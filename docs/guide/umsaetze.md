# Umsätze und Suche

Unter **Umsätze** stehen alle Buchungen. Links wählst du im **Kontenbaum** ein Konto oder eine
Gruppe, auch [mehrere zusammen](#mehrere-konten-und-gruppen), im **Kategorienbaum** eine Kategorie. Oben stehen das [Suchfeld](#suche) und die
[Filter](#filter), darunter der Kopf und die Liste. Der Kopf zeigt Kontostand, IBAN, den
[Ident](konten.md#name-und-ident) (ein Klick kopiert ihn) und die
Aktionen dazu: Abrufen, Überweisen, Verlauf und Infos. **Abrufen** steht nur da, wenn du für das Konto eine
nutzbare eigene Bank-Anmeldung hast, bei einer Gruppe oder Auswahl für mindestens ein Konto darin. Das Menü „…“ daneben hält die übrigen Aktionen
des Kontos oder der Gruppe; **Anzeigename ändern** (bei einer Gruppe **Umbenennen**) darin öffnet das Namensfeld direkt im Kopf.
Hat ein Konto keine IBAN, steht dort seine Kartennummer oder Kontonummer, bei PayPal die Konto-ID. Bei einem Bankkonto steht unter dem Kontostand,
wann MBM die Umsätze zuletzt abgerufen hat, etwa „zuletzt abgerufen 09.12.2026, 07:45“.

Der Kopf richtet sich nach der Breite der Liste: Ist viel Platz, stehen die Knöpfe neben dem Namen und der
Kontostand links neben dem Diagramm. Ist weniger Platz, etwa neben geöffneten Details, steht der Kontostand rechts
neben dem Namen und das Diagramm darunter. In sehr schmalen Fenstern und am Handy stehen Name und Betrag in einer
Zeile.

Scrollst du die Liste nach unten, bleiben Suchfeld und Filter oben stehen. Vom Kopf bleibt darunter
eine schmale Leiste mit Symbol, Name und Betrag. Fährst du mit der Maus darüber, gleitet der ganze Kopf
mit seinen Aktionen herein. Verlässt du ihn, gleitet er wieder hinaus. Am Handy tippst du die Leiste
an, und Scrollen blendet den Kopf wieder aus.

![Die Umsätze des Girokontos, nach Monaten mit dem Tag am Rand und dem Saldo](../assets/screenshots/umsaetze-dark.png)

*Die Umsätze eines Kontos. Vorgemerkte stehen oben, darunter die gebuchten nach Monaten, mit dem Tag am Rand, dem Saldo am Ende des Tages und der Tagessumme, wenn es mehrere sind.*

Ein vorgemerkter Umsatz der Bank steht unter dem Tag seiner Wertstellung, wenn die Bank einen nennt, sonst unter dem
Buchungstag. Ist er gebucht, gilt der Buchungstag.

Bucht die Bank einen vorgemerkten Umsatz, bleibt er derselbe Umsatz: Kategorie, Verknüpfungen, die
Herkunft der Zahlung und offene Details bleiben. Schickt die Bank einen vorgemerkten Umsatz nicht
mehr, verschwindet er.

Die Liste ist nach Monaten gegliedert, der Name des Monats bleibt beim Scrollen oben stehen. Der Tag steht am
Rand, neben seinem ersten Umsatz. Ist die Liste breit genug, stehen Name, Konto, Kategorie und Zweck, Betrag und
Saldo in Spalten; ist sie schmaler, rücken Konto, Kategorie und Zweck unter den Namen.

Am ersten Umsatz eines Tages steht der **Saldo** am Ende dieses Tages, solange du nicht suchst oder filterst oder
nur einen Zeitraum gewählt hast. Mit einer Suche, einer Kategorie, einer Richtung oder einer Auswertung ergeben die
gefundenen Umsätze den Saldo nicht, deshalb entfällt er. Auch bei einer Kategorie gibt es keinen; ein Saldo gehört zu Konten. An Tagen mit
mehreren Umsätzen steht am letzten die **Tagessumme**, etwa „Tag −82,40 €“. Tagessaldo und Tagessumme zählen nur
gebuchte Umsätze, wie der Saldo im [Kopf](#betrag-im-kopf) und der [Verlauf](#verlauf).

Bei einer Gruppe, bei „Alle Konten“ oder einer Kategorie nennt jeder Umsatz sein Konto mit Symbol. Zeigt die
Liste nur ein einzelnes Konto, entfällt es.

Die Liste zeigt höchstens die neuesten 20.000 Umsätze. Passen mehr zur Ansicht, etwa bei „Alle Konten“
über viele Jahre, steht darüber ein Hinweis wie „Gezeigt werden die neuesten 20.000 von 23.412
Umsätzen.“ Grenzt du Zeitraum, Filter oder Suche ein, siehst du die älteren. Summe und Saldo im Kopf
zählen immer alle.

## Mehrere Konten und Gruppen

Klickst du im Kontenbaum mit gedrückter ++ctrl++-Taste (Mac: ++cmd++) auf ein Konto oder eine Gruppe, kommt es
zur Auswahl dazu. Ein weiterer solcher Klick nimmt es wieder heraus. Ein Klick ohne Taste wählt wie gewohnt nur
dieses eine. Was in einer gewählten Gruppe liegt, ist schon dabei.

Der Kopf heißt dann **Auswahl** und zeigt den Saldo, das Vorgemerkte und den Verlauf aller gewählten Konten.
**Abrufen** ruft ihre Bankkonten ab, soweit du sie mit eigener Anmeldung abrufen kannst. Symbol, Farbe und **Infos** gehören zu einem Konto oder einer Gruppe und
fehlen hier.

![Die Umsätze von Girokonto und Tagesgeld zusammen, beide in der Seitenleiste markiert](../assets/screenshots/umsaetze-auswahl-dark.png)

*Girokonto und Tagesgeld als Auswahl: ein Saldo für beide, bei jedem Umsatz das Konto.*

Eine Auswahl erreichst du auch über eine Karte der [Übersicht](uebersicht.md#konten-einer-karte) und in der
Ansicht einer Kategorie oder in der [Liste ohne gewähltes Konto](#filter) über den Kontofilter, der ebenfalls
mehrere Konten und Gruppen nimmt. Am Handy geht es nur auf diesen Wegen.

## Betrag im Kopf

Der Betrag im Kopf folgt der Suche und den Filtern:

| Aktiv | Der Kopf zeigt |
|---|---|
| nichts | den **Kontostand**, bei einer Gruppe oder Auswahl den **Saldo** |
| nur ein Zeitraum bis heute | wie ohne Zeitraum den **Kontostand** bzw. **Saldo** |
| nur ein Zeitraum, der früher endet | **Saldo zum …**: den Stand am Ende des Zeitraums |
| Suche, Kategorie, Richtung oder Auswertung | die **Summe** und Anzahl der gefundenen Umsätze |
| Suche, Kategorie, Richtung oder Auswertung mit Zeitraum | die **Summe** und Anzahl, klein darunter **Kontostand** bzw. **Saldo zum …** |

Kontostand und Saldo im Kopf zählen nur gebuchte Umsätze. Gibt es vorgemerkte, stehen sie getrennt darunter, etwa
„vorgemerkt −37,45 € · 1 Buchung“. Auch die Seitenleiste, der [Verlauf](#verlauf) und die Salden der
[Übersicht](uebersicht.md) zählen nur gebuchte. Die vorgemerkten rechnet die [Prognose](uebersicht.md#prognose) ein.

Einen Zeitraum wählst du im Filter oder mit einem Datum in der Suche, etwa `datum:3.2026`. „Letzter
Monat“ zeigt den Saldo zum Monatsletzten, „Vorjahr“ den zum 31. Dezember. Ein Zeitraum bis heute, etwa
„Dieser Monat“ oder „12 Monate“, endet jetzt: Er zeigt den Kontostand wie die Bank. Liegt er ganz in der
Zukunft, zeigt der Kopf keinen Betrag. `NICHT datum:…` zählt als Suche, nicht als Zeitraum.

!!! note "Umsätze mit einem Datum nach heute"

    Eine Überweisung von heute bucht die Bank oft erst mit dem Datum von morgen, ihr Kontostand enthält
    sie aber schon. Ein Zeitraum bis heute zeigt solche Umsätze mit, in der Liste mit ihrem Tagessaldo, im
    Verlauf und in „Eingänge und Ausgaben“. Ein Zeitraum, der ausdrücklich heute endet, etwa
    `datum<=9.12.2026`, lässt sie weg und zeigt den Saldo zum Ende des Tages. Sind sie erst vorgemerkt, zählt
    die Karte „Eingänge und Ausgaben“ der [Übersicht](uebersicht.md#die-karten) sie nur bei „Dieser Monat“, nicht
    bei „Letzte 30 Tage“, „Letzte 90 Tage“ und „Letzte 12 Monate“.

Hat ein Abruf keinen Saldo der Bank gebracht, steht neben den Knöpfen im Kopf **„Saldo der Bank vom … ·
seitdem … Umsätze“**: Der Kontostand beruht auf einem älteren Saldo (siehe [Abruf ohne
Saldo](konten.md#abruf-ohne-saldo)).

Bei einer **Kategorie** steht immer die Summe. Ein
[aufgelöstes Konto](konten.md#konto-auflösen) zeigt „Saldo zum …“ nur, wenn der Zeitraum vor der
Auflösung endet.

## Neue Umsätze

Was ein Abruf von der Bank bringt, ist für alle Benutzer mit Zugriff auf das Konto **neu**; was jemand
importiert, für alle anderen davon. Neue Umsätze haben einen Punkt, und ihre Anzahl steht an „Umsätze“ in der Seitenleiste
an jedem Konto und an jeder Kontogruppe. Eine Gruppe zählt die Umsätze aller Konten darin zusammen, auch in ihren
Untergruppen.

Ein Umsatz gilt als gelesen, sobald du seine Details öffnest. Von Hand geht das mit
**Als neu markieren** unter **Weitere** in den Details, mit „Gelesen“ / „Als neu“ für mehrere ausgewählte Umsätze
oder mit **Alle als gelesen markieren** im Menü eines Kontos oder einer Kontogruppe. Bei einer Gruppe gilt das für alle
Konten darin, auch in ihren Untergruppen.

## Details eines Umsatzes

Ein Klick auf einen Umsatz öffnet die Details daneben. Oben stehen **Bearbeiten** und **Weitere**:
Weitere sammelt die übrigen Aktionen, soweit sie zum Umsatz passen: Daraus eine Regel machen,
Überweisen an …, Gegenbuchung anlegen …, Mit Umsatz verknüpfen …, Herkunft festlegen …, Als neu oder
als gelesen markieren, Kopieren und Löschen. [Mitglieder](einstellungen.md#rollen-und-rechte) sehen nur die Aktionen, die
ihre Stufe für das Konto erlaubt. Darunter stehen Name, Tag, Konto und Betrag, dann Kategorie und
Verwendungszweck.

Was die Bank dazu geliefert hat, steht gesammelt unter **Angaben der Bank**: Umsatzart (etwa „Kartenzahlung“ oder
„Lastschrift“), Referenz, Kundenreferenz, Bankreferenz, Mandat, Gläubiger-ID, Wertstellung, IBAN
oder Kontonummer und BLZ, BIC und Quelle, soweit die Bank oder die
[importierte Datei](import.md#umsatzart-und-weitere-angaben) sie nennt. Bei einem importierten Umsatz heißt der
Abschnitt **Angaben der Datei**, bei einer selbst erfassten Buchung **Weitere Angaben**.

Die **Referenz** ist die End-to-End-Referenz, die der Auftraggeber der Zahlung mitgibt. Die
**Kundenreferenz** nennt den Auftrag beim Auftraggeber, bei einer Sammelzahlung oft für alle Posten
gleich. Die **Bankreferenz** vergibt deine Bank selbst für die Buchung. Kunden- und Bankreferenz
liefert der Abruf von der Bank, beim [CSV-Import](import.md#referenzen) auch eine Datei, wenn du
sie im Format zuordnest. Umsätze, die schon vorher gespeichert waren, bekommen ihre
Kundenreferenz, wenn ein [Abruf](konten.md#abrufen) sie noch einmal holt, also ab zwei Wochen vor
dem letzten Abruf. Ältere Umsätze behalten sie leer.

Die Details sind nur offen, solange der Umsatz in der gezeigten Liste steht und dort ausgewählt ist.
Fällt er heraus, schließen sie sich: wenn du das Konto wechselst oder Suche oder Filter änderst, aber
auch wenn du in einer Kategorieansicht die Kategorie änderst, eine Bearbeitung die Suche nicht mehr
trifft oder ein Abruf die Liste ändert. Springst du in den Details zu einer anderen Buchung, etwa zur
Gegenbuchung oder zur Rückgabe, wechselt die Liste zu deren Konto, mit Zeitraum „Alle“ und ohne Suche
und Filter, und wählt sie dort aus. Steht die Buchung schon in der gezeigten Liste, bleibt diese.

Bei Kartenzahlungen meldet die Bank als Gegenseite oft nur den Abwickler, etwa eine Landesbank, und
den Händler als **abweichenden Empfänger**. MBM zeigt dann in Liste und Titel den Händler. In den
Details steht der Abwickler als „Kontoinhaber“, ihm gehört die IBAN. Die Suche mit `gegenseite:` und
Regeln finden den Umsatz unter beiden Namen.

Haben [Regeln](kategorien-regeln.md#regeln) oder du Gegenseite oder Zweck angepasst, zeigen Liste und
Details das Ergebnis. **Originaldaten** klappt die Werte der Bank auf. Dort zeigt „Verwenden“ für
dieses Feld wieder das Original und merkt sich das, „Wieder automatisch“ nimmt diese Entscheidung
zurück. Einen eigenen Text setzt du mit [Bearbeiten](#buchungen-erfassen-ändern-und-löschen).
Überweisungen nutzen immer Name, IBAN und Zweck der Bank. Die Suche findet angepasste und originale
Werte.

**Welche Regeln wirken?** zeigt Verwaltern, welche Regeln auf den Umsatz passen, was jede liefert und welche schneller war.
Mehr unter [Nachvollziehen, welche Regeln wirken](kategorien-regeln.md#nachvollziehen-welche-regeln-wirken).

**Protokoll** klappt alle Einträge des [Protokolls](einstellungen.md#protokoll) zu diesem Umsatz auf,
die neuesten oben: wer wann was getan hat und was sich dabei an diesem Umsatz geändert hat, etwa
„Betrag −40,00 € → −45,00 €“. Betraf ein Eintrag weitere Umsätze, etwa die Gegenbuchung oder alle
Umsätze bei „Regeln anwenden“, steht ihre Zahl dabei. Abrufe und Importe stehen dort nicht, sie
nennen im Protokoll keine einzelnen Umsätze.

Ein Umsatz **ohne IBAN** ist normal und zählt wie jeder andere. Das betrifft etwa Entgelte, Zinsen,
Bargeld und manche Kartenzahlungen. Nennt die Bank stattdessen eine Kontonummer oder BLZ, stehen sie
in den Details. „Überweisen an …“ gibt es nur mit IBAN. Fasst die Bank mehrere Zahlungen in einer
**Sammelbuchung** zusammen, zeigt MBM die Gesamtsumme mit der Anzahl der Posten und ohne Gegenseite.
Die einzelnen Posten zeigt MBM nicht.

Gibt die Bank eine Lastschrift zurück, etwa mangels Deckung oder nach deinem Widerspruch, erscheint
eine **Rückbuchung** als eigener Umsatz. MBM verknüpft sie mit der ursprünglichen Buchung, wenn
Referenz, Mandat mit Gläubiger-ID oder die IBAN der Gegenseite passen, und gibt ihr deren Kategorie.
In den Details siehst du den Rückgabegrund und springst zur anderen Buchung. Beide bleiben in der
Liste und im Saldo, zählen aber nicht in „Eingänge und Ausgaben“ und in den Kategoriesummen. Die
Forderung ist damit meist nicht erledigt: Zieht der Gläubiger erneut ein, zählt das als neue Ausgabe.

Hat MBM für die zurückgegebene Lastschrift eine **Gegenbuchung angelegt** (von Hand oder per
[Regel](kategorien-regeln.md#gegenbuchungen-anlegen)), ist sie falsch, denn das Geld ist nie angekommen.
MBM entfernt sie, sobald die Rückbuchung verknüpft ist. In den Details steht dann „entfernt wegen
Rücklastschrift“. Hast du die Gegenbuchung inzwischen geändert (Betrag, Tag, Text oder Kategorie), bleibt
sie stehen. Die Details nennen das, und **Gegenbuchung entfernen** löscht sie. Zieht der Gläubiger erneut
ein, legt die Regel für die neue Lastschrift wieder eine Gegenbuchung an.

![Die Details eines Umsatzes neben der Liste](../assets/screenshots/umsatz-details-dark.png)

*Die Details: Kategorie ändern, bearbeiten und unter „Weitere“ alles andere, etwa eine Gegenbuchung anlegen oder mit einem anderen Umsatz verknüpfen.*

**Mehrere Umsätze** wählst du mit ++x++, ++cmd++-Klick oder ++shift++-Klick aus. Die Auswahlleiste
unten nennt ihre Anzahl und die Summe ihrer Beträge. ++c++ weist ihnen eine Kategorie zu. Mit ++j++ und ++k++ gehst du durch die Liste, ++enter++ öffnet einen
Umsatz.

### Technische Werte

Hast du unter [Einstellungen → Profil](einstellungen.md#profil) **Technische Werte zeigen**
eingeschaltet, steht unter „Originaldaten“ der Abschnitt **Technische Werte**. Aufgeklappt zeigt er
alles, was MBM zu der Buchung gespeichert hat, Tabelle für Tabelle mit den Namen der Datenbank. Zuerst
die Zeile aus `transactions` mit Betrag und Buchungstag, die zählen, dann ihr Datensatz aus
`transaction_records`: was die Bank, die Datei oder deine Eingabe geliefert hat, mit jeder Spalte, auch
leeren („leer“) und nicht gesetzten („NULL“), etwa Fingerprint, End-to-End-ID und wann MBM die Buchung
zuerst gesehen hat. `source` sagt, wer sie geliefert hat.
Darunter steht `raw`: was die Bank oder die CSV-Datei zu der Buchung geliefert hat, unverändert und
mit dem Format, in dem es kam. Bei PSD2 (etwa PayPal) ist das der Umsatz, wie Enable Banking ihn
schickt, bei FinTS die Zeilen `:61:` und `:86:` aus MT940, der Eintrag aus camt oder die Angaben der
Kreditkartenbuchung, bei einem Import die Zeile der Datei mit ihren Spaltenköpfen. Buchungen von vor
dieser Version bekommen `raw` beim nächsten Abruf, solange die Bank sie noch liefert. Früher
importierte und von Hand erfasste Buchungen haben keins. Bei ausgeblendeten Beträgen ist `raw`
unscharf, denn es enthält auch den Betrag. Es folgen die Verknüpfungen (Gegenbuchung, Rückgabe,
Zahlung), die Entscheidungen des Zuordners, zu denen die Buchung gehört, die Anteile an Kategorien
und was du oder eine Regel an Gegenseite und Zweck geändert habt. **Als JSON kopieren** legt alles in
die Zwischenablage. Ändern lässt sich hier nichts. Die Bedeutung der Spalten steht im
[Datenbankmodell](../datenbankmodell.md#transactions).

## Buchungen erfassen, ändern und löschen

**Buchung erfassen** gibt es bei jedem Konto: im Menü des Kontos oder mit ++b++, bei einem
Offline-Konto auch im Kopf der Umsatzliste. Bei einem Bankkonto bleibt der Kontostand der Bank. Die Buchung verschiebt nur den
Saldoverlauf vor ihrem Datum, wie ein [CSV-Import](import.md). Liefert die Bank später dieselbe
Buchung (gleicher Tag, gleicher Betrag, gleiche Gegenseite), übernimmt sie deine. Deine Buchung
behält dann ihre Kategorie und kommt nicht doppelt. Eine vorgemerkte Buchung der Bank steht bis
dahin daneben.

**Bearbeiten** in den Details öffnet bei jedem Umsatz denselben Dialog. Eine Buchung, die du selbst
erfasst hast, änderst du darin ganz. Bei einem Umsatz von der Bank oder aus einem Import änderst du
Betrag, Datum, Gegenseite und Verwendungszweck:

- **Betrag und Datum** zählen dann statt der Werte der Bank. Ein geänderter Umsatz trägt in der
  Liste „geändert“, die Details zeigen den ursprünglichen Wert („Laut Bank“). **Ursprüngliche
  Werte** im Dialog nimmt die Änderung zurück. Bei vorgemerkten Umsätzen geht das erst, wenn sie
  gebucht sind. Den Umsatz erkennt MBM beim nächsten Abruf und beim Import trotzdem, denn es
  vergleicht mit den Werten der Bank.
- **Gegenseite und Verwendungszweck** zeigt MBM statt der Texte der Bank, auch statt der Texte
  einer Regel. Leerst du ein Feld, zeigt es wieder den Text der Bank. Unter **Originaldaten** bleibt
  stehen, was die Bank geliefert hat.

Alles andere bleibt, wie die Bank es geliefert hat.

Den Betrag darfst du unvollständig eingeben: Aus „1“ wird beim Verlassen des Felds „1,00“, aus „1,1“
„1,10“. Eine neue Buchung braucht einen Betrag über 0, eine bestehende kannst du auf 0,00 setzen.

Das [Protokoll](einstellungen.md#protokoll) hält Erfassen und Ändern fest, mit jedem geänderten
Feld, altem und neuem Wert, eigene Texte eingeschlossen. Gehört der Umsatz zu einer Zahlung
mit [Herkunft](#herkunft-in-den-details), schätzt MBM die Herkunft nach jeder Änderung sofort neu ein.

**Löschen** unter **Weitere** geht bei jedem Umsatz. Eine Buchung, die du selbst erfasst hast, ist danach weg. Alle
anderen blendet MBM nur aus: Sie verschwinden aus Liste und Auswertungen, kommen aber auch beim
nächsten Abruf oder Import nicht wieder. Das gilt auch für einen vorgemerkten Umsatz, sobald die
Bank ihn bucht. Eine Gegenbuchung, die MBM zu ihm angelegt hat, entfernt MBM; ein von Hand
[verknüpfter](#umsätze-verknüpfen) Umsatz bleibt. Unter
[Einstellungen → Gelöschte](einstellungen.md#gelöschte) findest du ausgeblendete Umsätze wieder,
**Wiederherstellen** dort oder in ihren Details holt sie zurück. Einen gelöschten Umsatz aus
einem Import kannst du dort auch [endgültig löschen](einstellungen.md#endgültig-löschen). Das
[Protokoll](einstellungen.md#protokoll) hält Löschen, Wiederherstellen und endgültiges Löschen fest.

!!! note "Der Kontostand bleibt der der Bank"

    Bei einem Bankkonto ändern Erfassen, Ändern und Löschen den Kontostand nicht, denn den meldet die
    Bank. Es verschiebt nur den Saldoverlauf vor dem Umsatz. Vorgemerkte Umsätze der Bank zählen
    erst zum Kontostand, wenn die Bank sie bucht; bis dahin stehen sie im Kopf und in der Prognose. Löschst du
    einen, fehlt er dort sofort. Bei einem Offline-Konto ändert sich der Kontostand wie erwartet.

## Umsätze verknüpfen

Überweist du Geld von einem eigenen Konto auf ein anderes, gibt es zwei Umsätze. **Mit Umsatz
verknüpfen …** unter **Weitere** in den Details verbindet sie als Gegenbuchung, auch zwischen zwei Bankkonten. Auch zwei
Umsätze desselben Kontos lassen sich
verknüpfen, etwa eine Zahlung und ihre Erstattung. In den Details beider Umsätze springst du dann unter
„Gegenbuchung“ zur anderen Seite. In der Liste tragen Umsätze mit Gegenbuchung ein **Verknüpfungssymbol**,
sein Hinweis nennt das andere Konto oder „im selben Konto“. Fehlt dir für das andere Konto der
[Zugriff](einstellungen.md#rollen-und-rechte), steht dort „in einem Konto ohne Zugriff“. `ist:verknüpft` in der [Suche](#suche) findet sie alle.

MBM schlägt Umsätze auf allen deinen Konten vor, deren Betrag **genau entgegengesetzt** ist: zuerst die,
bei denen die IBAN zum anderen Konto passt, dann die mit dem nächsten Datum. Über der Liste wählst du,
wie viele Tage vor oder nach dem Umsatz gesucht wird: **3**, **7**, **15**, **30** oder **Alle**. Am
Anfang sind es 7 Tage. Gezählt wird nach dem Tag der Bank: Hast du bei einem der beiden Umsätze den
Buchungstag geändert, zählt der Tag, den die Bank geliefert hat, wie beim [automatischen
Verknüpfen](#automatisch-beim-abruf). Dieselben Vorschläge zeigt [Umsätze
verknüpfen](einstellungen.md#verknüpfungen) unter **Erweitert** für alle Umsätze auf einmal. Deine Wahl merkt sich der Browser. Vorgemerkte Umsätze,
solche mit einer Gegenbuchung und Rückbuchungen lassen sich nicht verknüpfen. Hast du in der Liste
genau zwei passende Umsätze ausgewählt, verknüpfst du sie auch über die Auswahlleiste.

Verknüpfen ändert **keine Kategorie**. Ob ein Umsatz in Auswertungen zählt, entscheidet weiter nur seine
[Kategorie](kategorien-regeln.md); für [Umbuchungen](kategorien-regeln.md#umbuchungen) legst du
dafür Regeln an. Änderst du später Betrag oder Datum eines verknüpften Umsatzes, bleibt der andere, wie er
ist.

**Lösen** neben der Gegenbuchung fragt immer, was geschehen soll:

- **Nur die Verbindung trennen:** Beide Umsätze bleiben mit Betrag, Datum und Kategorie. Eine
  Gegenbuchung, die MBM in einem [Offline-Konto](konten.md#offline-konten) angelegt hat, ist danach eine
  Buchung wie von Hand erfasst.
- **Gegenbuchung löschen:** Der Dialog nennt den Umsatz, der gelöscht wird. Hat MBM eine Seite angelegt,
  ist es immer diese, sonst der andere Umsatz, nicht der geöffnete. Eine von Hand erfasste Buchung ist
  danach weg, alle anderen stehen unter [Einstellungen → Gelöschte](einstellungen.md#gelöschte).
  Wiederherstellen verknüpft nicht wieder.

Verknüpfen und Lösen von Hand hält das [Protokoll](einstellungen.md#protokoll) fest. Danach
schätzt MBM die [Herkunft](#herkunft-in-den-details) der beteiligten Zahlungen sofort neu ein.

### Automatisch beim Abruf

Bringt ein [Abruf](konten.md#abrufen) einen gebuchten Umsatz, sucht MBM die andere Seite und verknüpft beide, wenn die
Zuordnung sicher ist. Wonach es sucht, legen die [Regeln](kategorien-regeln.md#gegenbuchungen-verknüpfen) mit der Aktion „Mit
Gegenbuchung verknüpfen“ fest. Der Betrag muss immer genau entgegengesetzt sein. Zwei Regeln für Umbuchungen zwischen
deinen Konten bringt MBM mit:

| Mitgelieferte Regel | Was passen muss | Abstand der Buchungstage |
|---|---|---|
| **Umbuchung mit gleicher Referenz** | Einer der beiden nennt die IBAN des anderen Kontos, der andere nennt keine fremde. Beide tragen dieselbe Referenz. | höchstens 10 Tage |
| **Umbuchung mit IBAN** | Einer der beiden nennt die IBAN des anderen Kontos, der andere nennt keine fremde. | höchstens 5 Tage |

Gleicher Betrag und Tag allein genügen diesen Regeln nie. Passen mehrere Umsätze, gewinnt der mit dem nächsten Tag; sind
zwei gleich nah, verknüpft MBM keinen. Verwalter können beide Regeln [ändern oder um eigene
ergänzen](kategorien-regeln.md#mitgelieferte-regeln-für-umbuchungen), auch für Umsätze im selben Konto. So verknüpfen etwa
die [Regeln für PayPal](konten.md#abbuchungen-von-girokonto-und-karte) eine Auszahlung mit ihrer Gutschrift,
denn PayPal nennt keine IBAN.

Vorgemerkte Umsätze prüft MBM, sobald sie gebucht sind. Jeder Umsatz wird einmal
geprüft: Ein Paar, das du löst, verknüpft kein Abruf wieder. Seine Kategorie behält ein Umsatz beim Verknüpfen.

Vorhandene Umsätze verknüpfst du unter [Einstellungen → Verknüpfungen](einstellungen.md#verknüpfungen). In den
Details steht „verknüpft durch Regel …“. Bei Paaren ohne Regel, etwa älteren oder solchen
aus der erweiterten Suche, steht „automatisch verknüpft“. `ist:autoverknüpft` in der [Suche](#suche) findet alle diese
Umsätze.

## Abgelehnte Zahlung und Erstattung

Wird eine Zahlung erstattet, ganz oder teilweise, meldet PayPal die Erstattung als Gutschrift und die
Zahlung von da an als **abgelehnt**. MBM übernimmt beide als gebuchte Umsätze. In den Details der
Zahlung steht **Als abgelehnt gemeldet** (bzw. **Als abgebrochen gemeldet**), bei der Erstattung **Als
Erstattung gemeldet**.

Was MBM dazu bucht, hängt davon ab, woher das Geld kam ([Herkunft von
Zahlungen](konten.md#herkunft-von-zahlungen)). Meist ist das offen; dann **gleicht MBM jede im Saldo
aus**: Im selben Konto steht eine Buchung über den umgekehrten Betrag, am selben Tag, mit derselben
Gegenseite und der Umsatzart „Ausgleich“. Lief der Kauf über „Später bezahlen“, bucht MBM an ihm
stattdessen einen Kredit; kam das Geld aus dem Guthaben oder per Abbuchung, bucht es nichts dazu.

![Details einer Zahlung mit dem Abschnitt „Als abgelehnt gemeldet“](../assets/screenshots/umsatz-abgelehnt-dark.png)

- **Im Saldo** zählen ausgeglichene Zahlungen und Erstattungen danach nicht mehr. Der Kontostand bleibt der von PayPal.
- **In Auswertungen** zählen beide mit ihrer Kategorie. Der Ausgleich hat keine Kategorie und zählt
  nie mit. Gib Zahlung und Erstattung dieselbe Kategorie, dann bleibt nur der Betrag, den du behalten
  hast.

Zwei Beispiele:

| Was geschah | Zahlung | Erstattung | Saldo | Auswertung |
|---|---|---|---|---|
| Kauf über 80 €, ganz erstattet | −80 € und Ausgleich +80 € | +80 € und Ausgleich −80 € | 0 € | 0 € |
| Kauf über 500 € mit „Später bezahlen“, Ware für 400 € zurück, nach 30 Tagen 100 € Rückzahlung | −500 € und Kredit +500 € | +400 € und Ausgleich −400 € (tilgt den Kredit) | 0 €, die Rückzahlung bucht die Vorlage für das Girokonto | 100 € Ausgabe |

**Hat MBM die Zahlung schon als gebucht**, weil die Erstattung erst später kam, wird aus ihr die
abgelehnte: Sie behält Kategorie und Lesestatus und steht nicht doppelt da. MBM erkennt PayPal-Umsätze
dafür an ihrer Transaktionsnummer, so geraten auch zwei gleiche Zahlungen am selben Tag nicht
durcheinander. Betrag und Tag bleiben, wie MBM sie zuerst bekam. Damit MBM die Änderung mitbekommt,
holt jeder Abruf bei PayPal alles ab dem ältesten abgerufenen Umsatz.

**Ausgleich entfernen** geht in den Details mit **entfernen** in der Zeile „Ausgeglichen“, ebenso
beim Kredit. Er kommt beim nächsten Abruf nicht wieder, und MBM lernt daraus. Löschst du die Zahlung oder die Erstattung, geht ihr Ausgleich mit.

**Wo der Ausgleich nicht ganz stimmt:** Hast du aus dem Guthaben, per Karte oder per Lastschrift
bezahlt und nur einen Teil erstattet bekommen, gehört kein Ausgleich dazu. MBM erkennt das am Saldo je
Abruf, an der Abbuchung oder an einer weitergeleiteten Erstattung. Fehlt so ein Hinweis, bleibt es beim
Ausgleich, und der Saldoverlauf vor dem Kauf zeigt den behaltenen Betrag zu wenig. Kontostand und
Auswertungen stimmen trotzdem; mit „Herkunft ändern …“ in den Details stellst du es richtig.

`ist:abgelehnt` in der [Suche](#suche) findet alle Zahlungen, die die Bank so gemeldet hat,
`ist:ausgeglichen` auch ihre Ausgleiche. In Regeln geht das wie jedes `ist:` nicht. Umsätze aus einem
[CSV-Import](import.md) haben die Markierungen nie, die Datei sagt darüber nichts.

### Herkunft in den Details

Hat MBM über einen Umsatz entschieden, steht in seinen Details die Zeile **Herkunft**: woher das Geld
kam, die Buchungen, die dazugehören (als Link), und ob MBM automatisch entschieden hat und wie sicher
oder ob du es festgelegt hast. Darunter stehen die Korrekturen. Jede legt den Fall fest; MBM ändert
ihn danach nicht mehr und lernt aus ihr ([Herkunft von Zahlungen](konten.md#herkunft-von-zahlungen)).

![Details eines Kaufs mit „Später bezahlen“: Herkunft mit Rückzahlung und den Korrekturen](../assets/screenshots/umsatz-herkunft-dark.png)

| Umsatz | Die Zeile zeigt | Korrekturen |
|---|---|---|
| Zahlung | die Herkunft, bei „Später bezahlen“ den Tag der Rückzahlung oder „Rückzahlung steht aus“, nach dem Suchfenster mit „seit n Tagen. Fehlt ein Beleg?“ | **Herkunft ändern …**, bei einem offenen Fall **Herkunft festlegen …** (bei der gewählten Herkunft mit dem, was MBM dazu bucht), **Rückzahlung …** (eine andere oder keine), **Falsch zugeordnet** (MBM sucht Herkunft und Rückzahlung neu, ohne diese) |
| Zahlung ohne Fall | keine Zeile | **Herkunft festlegen …** unter **Weitere** in den Details, etwa [„Andere Quelle“](konten.md#andere-quelle) |
| Erstattung | die Zahlung, zu der sie gehört | **Andere Zahlung …**, **Keine** |
| Rückzahlung | den Kauf, den sie bezahlt | **Anderer Kauf …**, **Kein Kauf** |
| Kredit oder Ausgleich von MBM | „angelegt vom Zuordner“ und die Zahlung; an der Kategorie „zählt nicht in Auswertungen“ | **entfernen** in der Zeile „Ausgleich für“ (kommt nicht wieder) |

**Alle Fälle** öffnet [Herkunft von Zahlungen](konten.md#herkunft-von-zahlungen) des Kontos. Woher ein
Umsatz selbst stammt (Abruf von der Bank, CSV-Import, von Hand, als Gegenbuchung angelegt, vom Zuordner
gebucht oder Saldo-Abgleich), steht in der Zeile **Quelle**.

**Bezahlt mit** und **Bezahlt:** Hat die [Suche einer Regel](kategorien-regeln.md#gegenbuchungen-anlegen)
die Zahlung zu einer Abbuchung gefunden oder hast du die Gegenbuchung in „Herkunft ändern …“ gewählt
([Abbuchung und Guthaben](konten.md#abbuchung-und-guthaben)), nennt die Zahlung in **Bezahlt mit** die
Gegenbuchung der Abbuchung, die Gegenbuchung in **Bezahlt** die Zahlung, je als Link. In der Liste tragen
beide das **Verknüpfungssymbol**, sein Hinweis nennt „Bezahlt mit einer Abbuchung“ bzw. „bezahlt eine Zahlung“. Hat sie nur einen
Teil bezahlt, steht dabei der Rest aus dem Guthaben. Die Herkunft der Zahlung ist dann „Abbuchung,
belegt“ bzw. „Abbuchung … und Guthaben …“; „Herkunft ändern …“ wählt eine andere. **Lösen** in einer der
beiden Zeilen hebt die Zuordnung auf: Die Gegenbuchung kehrt auf den Tag der Abbuchung zurück, MBM ordnet
die Zahlung wieder selbst zu, und die Suche ordnet die beiden nie wieder einander zu. Von selbst geht die
Zuordnung, wenn du die Zahlung löschst, ihr Betrag sich ändert oder du Tag oder Betrag der Gegenbuchung
änderst.

## Filter

Unter dem Suchfeld stehen vier Filter: **Kategorie**, **Auswertung**, **Richtung** (Eingänge oder Ausgaben)
und **Zeitraum** (Dieser Monat, Letzter Monat, Aktuelles Jahr, Vorjahr, 30 Tage, 90 Tage, 12 Monate, Alle
oder Benutzerdefiniert …). Ohne Wahl heißen sie „Kategorie: alle“, „Auswertung: alle“, „Richtung: alle“ und
„Zeitraum: alle“; ein gesetzter Filter ist hervorgehoben und zeigt seine Wahl. Gelöschte Umsätze zeigt die Liste nie; sie
stehen unter [Einstellungen → Gelöschte](einstellungen.md#gelöschte).
Betrag und Diagramm im Kopf richten sich nach ihnen. In der Ansicht einer Kategorie wählst du statt der
Kategorien das **Konto**.

Hast du die Liste weder über ein Konto noch über eine Kategorie geöffnet, stehen **Konto** und **Kategorie** beide in
der Leiste. Das ist so bei „Alle Umsätze“ in der Befehlspalette, bei den Treffern einer Suche oder Regel und bei den
Karten „Eingänge und Ausgaben“ und „Letzte Umsätze“ der [Übersicht](uebersicht.md#die-karten). Gehört die Karte zu
einem Konto, ist es als Kontofilter gesetzt. Der Kopf zeigt das gefilterte Konto; in der Seitenleiste ist nichts
markiert.

**Richtung** zählt wie die Karte „Eingänge und Ausgaben“: Wohin ein Umsatz gehört, sagt seine
Kategorie ([Wie Kategorien zählen](kategorien-regeln.md#wie-kategorien-zählen)). Eine Erstattung in einer
Kategorie, die als Ausgabe zählt, steht unter **Ausgaben**, eine Rückforderung in einer Einnahmen-Kategorie
unter **Eingänge**. Umsätze ohne Kategorie gehen nach dem Vorzeichen.

**Auswertung** steht anfangs auf „Alle Umsätze“. **Auswertbar** zeigt nur, was die Karte „Eingänge und
Ausgaben“ der [Übersicht](uebersicht.md#die-karten) zählt. **Intern** zeigt den Rest: Umsätze in
Kategorien, die [nicht zählen](kategorien-regeln.md#wie-kategorien-zählen), etwa Umbuchungen, sowie zurückgegebene
Lastschriften samt Rückbuchung.

## Eigene Anzeige je Konto, Gruppe und Kategorie

Jedes Konto, jede Kontogruppe und jede Kategorie hat ihre eigene Anzeige: Suche, Filter, **Verlauf** mit
Darstellung und Gruppierung und **Infos**. Was du in einer Ansicht änderst, ändert keine andere. „Alle
Konten“, „Ohne Kategorie“ und jede [Auswahl](#mehrere-konten-und-gruppen) mehrerer Konten und Gruppen sind
eigene Ansichten. Zu „Alle Konten“ gehört jede Liste, die du weder über ein Konto noch über eine Kategorie geöffnet
hast, auch mit gesetztem Kontofilter.

Kommst du zurück, steht alles wie zuletzt. Filter, Verlauf und Infos merkt sich der Browser auch über das
Neuladen hinaus. Den Suchtext, auch einen Zeitraum über „Benutzerdefiniert …“, behält er nur bis zum
Neuladen oder Abmelden. Öffnest du eine Ansicht aus der Übersicht, beginnt sie ohne Suche.
Löschst du ein Konto, eine Gruppe oder eine Kategorie, verschwindet sie auch aus den gemerkten Filtern.

## Suche und Filter anpinnen

Willst du dieselbe Suche oder dieselben Filter in mehreren Konten sehen, etwa alle Umsätze bei einem Händler
oder nur „Auswertbar“ im Vormonat, klicke rechts in der Filterleiste auf die Stecknadel. Suche und Filter, die du
gerade siehst, gelten dann in jeder Ansicht: Wechselst du Konto, Gruppe oder Kategorie, bleiben sie stehen.
Was du jetzt änderst, ändert die angepinnten Werte; die eigenen Werte der Ansichten bleiben unberührt.

![Suche „Frischemarkt“ und Filter „Ausgaben“, auf dem Girokonto angepinnt, in der Kontogruppe „Alltag“](../assets/screenshots/filter-angepinnt-dark.png)

Der Kategoriefilter gilt in den Ansichten von Konten und Gruppen, der Kontofilter in denen von Kategorien.
In der Liste ohne gewähltes Konto oder Kategorie gelten beide. Beide bleiben angepinnt, auch wenn du zwischen den Arten wechselst.

Angepinnt steht die Stecknadel aufrecht, gefüllt und farbig. Ein weiterer Klick darauf löst Suche und Filter wieder. Die
Ansicht, die du gerade siehst, behält sie als ihre eigenen; alle anderen zeigen wieder ihre eigenen Werte wie vor
dem Anpinnen. Öffnest du die Liste mit einer eigenen Suche oder eigenen Filtern (Befehlspalette, Treffer einer
Regel, eine Karte der Übersicht, ein Sprung zu einem Umsatz), löst sich der Pin ebenfalls. Ein Hinweis sagt es dir dann.

Die angepinnten Filter merkt sich der Browser auch über das Neuladen hinaus, den angepinnten Suchtext nur bis
zum Neuladen oder Abmelden.

## Verlauf

**Verlauf** im Kopf blendet ein Diagramm für das gewählte Konto, die Gruppe oder die Kategorie ein. Es deckt den
Zeitraum des Filters ab, bei einer Datumsbedingung in der Suche deren Tage. Rechts daneben wählst du
die Darstellung und gruppierst nach **T**ag, **M**onat, **Q**uartal oder **J**ahr. Ohne eigene Wahl ist es eine
Linie je Tag:

- **Balken** und **Linie** zeigen den Kontostand: je Tag den Stand am Abend, je Monat, Quartal oder
  Jahr den Durchschnitt (Ø) der Tage. Vorgemerkte Umsätze zählen nicht mit.
- **Eingänge und Ausgaben** zeigt je Zeitraum die Summe der Eingänge als grünen Balken nach oben
  und die Summe der Ausgaben als grauen Balken nach unten. Die Linie ist der Saldo des Zeitraums,
  also Eingänge minus Ausgaben. Gezählt wird wie bei der Karte „Eingänge und Ausgaben“ der
  Übersicht: ohne Umbuchungen und andere Kategorien, die [nicht zählen](kategorien-regeln.md#wie-kategorien-zählen), ohne
  zurückgegebene Lastschriften; eine Erstattung in einer Ausgaben-Kategorie senkt die Ausgaben.

Mit einer **Suche**, einer Kategorie, einer Richtung oder einer Auswertung zählt das Diagramm genau die
Umsätze, die in der Liste stehen, auch Umbuchungen:

- **Balken** und **Linie** zeigen ihre **Summe** je Zeitraum, eine negative Summe unter der Nulllinie.
  Zusammen ergeben die Werte die Summe im Kopf. Der Wert eines Monats, Quartals oder Jahres ist hier
  die Summe seiner Tage, nicht ihr Durchschnitt; deshalb fehlt das Ø.
- **Eingänge und Ausgaben** zeigt ihre Eingänge und Ausgaben, ohne zurückgegebene Lastschriften und
  deren Rückbuchungen.

Ein Zeitraum allein ändert daran nichts: **Balken** und **Linie** zeigen dann den Kontostand an seinen
Tagen.

Bei einer **Kategorie** gibt es keinen Kontostand. Das Diagramm zählt dort immer die Umsätze der Liste,
samt Unterkategorien.

Ein [aufgelöstes Konto](konten.md#konto-auflösen) zählt im Kontostand bis zum Tag vor der Auflösung.
Sind alle Konten der Ansicht aufgelöst, enden **Balken** und **Linie** dort, und die Liste zeigt keinen
Saldo. **Eingänge und Ausgaben** zählt auch die Umsätze danach.

Ein Zeitraum, den der Filter anschneidet (etwa der laufende Monat), ist blasser. Fährst du über
einen Wert, zeigt MBM die Beträge.

Klickst du auf einen Wert, scrollt die Umsatzliste zu seinem Zeitraum: Oben steht der jüngste Tag
darin mit Buchungen, darunter folgen die älteren Tage. Hat der Zeitraum keine Buchungen, etwa wegen
eines Filters, scrollt sie zum nächsten älteren Tag; liegt er vor der ersten Buchung, ans Ende der
Liste. Die Werte der Vorschau führen nirgendwohin.

![Eingänge und Ausgaben des Girokontos je Monat, mit dem Saldo als Linie](../assets/screenshots/umsaetze-verlauf-dark.png)

*Eingänge und Ausgaben der letzten zwölf Monate; der laufende November ist blasser.*

## Suche

Das Suchfeld über der Liste (++slash++) durchsucht nur diese Liste: Gegenseite, Verwendungszweck, IBAN,
Betrag und Kategorie. Sein Tipp sagt das („Nur in dieser Liste“). Das ⓘ daneben zeigt die ganze Syntax.
Konten, Kategorien, Umsätze und Befehle überall findest du mit **Suchen oder springen …** in der
Seitenleiste oder ++cmd+k++ (siehe [Tastenkürzel](uebersicht.md#tastenkürzel)).

![Eine Suche nach einer Gegenseite mit einem Mindestbetrag](../assets/screenshots/suche-dark.png)

*`gegenseite:Frischemarkt betrag:>50`: alle Einkäufe dort über 50 €.*

| Eingabe | Findet |
|---|---|
| `rewe edeka` | beide Wörter (Leerzeichen = UND) |
| `rewe ODER edeka` | eines der Wörter |
| `NICHT paypal` · `-paypal` | ohne dieses Wort |
| `"rewe markt"` | genau diese Zeichenfolge |
| `Test*strasse` · `M??er` | `*` beliebig viele, `?` genau ein Zeichen |
| `gegenseite:rewe` · `zweck:miete` · `iban:DE89*` | nur in diesem Feld (Gegenseite: auch der abweichende Empfänger) |
| `umsatzart:lastschrift` · `art:karten*` | nur in der Umsatzart der Bank; ohne Feld sucht MBM nicht darin |
| `mandat:PP-1234*` | nur im Mandat einer Lastschrift; Leerzeichen zählen nicht, ohne Feld sucht MBM nicht darin. Die Vorschläge nennen zu jedem Mandat Gegenseite, Konto, Anzahl und Zeitraum |
| `konto:giro` · `kategorie:Wohnen` | Konto (Name, [Ident](konten.md#name-und-ident), IBAN oder Kontonummer) oder Gruppe, Kategorie samt Unterkategorien. In Regeln findet `konto:` [keine Namen und Gruppen](kategorien-regeln.md#konten-in-regeln) |
| `kategorie=Wohnen` · `kat=Wohnen` | nur Umsätze direkt in dieser Kategorie, ohne Unterkategorien und ohne ein „Ohne Kategorie“ darunter; `-kat=Wohnen` lässt nur diese weg |
| `ist:neu` | nur neue Umsätze |
| `ist:verknüpft` | nur Umsätze mit [Gegenbuchung](#umsätze-verknüpfen) |
| `ist:autoverknüpft` | nur Umsätze, die MBM [selbst verknüpft](#automatisch-beim-abruf) hat |
| `ist:handverknüpft` | nur Umsätze, die jemand [von Hand verknüpft](#umsätze-verknüpfen) hat |
| `ist:gegenbuchung` | nur in einem anderen Konto angelegte Gegenbuchungen und die Umsätze dazu, gleich ob von Hand oder per Regel angelegt |
| `regel:umbuchung` · `regel="Umbuchung mit IBAN"` | nur für [Verwalter](einstellungen.md#rollen-und-rechte): Umsätze, deren Gegenbuchung eine Regel mit diesem Namen verknüpft oder angelegt hat; `regel=` nur die Regel mit genau diesem Namen |
| `ist:ausgeglichen` | nur ausgeglichene Umsätze und ihre Ausgleiche, etwa [abgelehnte Zahlungen und Erstattungen](#abgelehnte-zahlung-und-erstattung) oder Zahlungen aus einer [anderen Quelle](konten.md#andere-quelle) |
| `ist:abgelehnt` | nur Zahlungen, die die Bank [als abgelehnt oder abgebrochen](#abgelehnte-zahlung-und-erstattung) gemeldet hat |
| `ist:vorgemerkt` | nur vorgemerkte Umsätze, die die Bank noch nicht gebucht hat; `-ist:vorgemerkt` nur gebuchte |
| `herkunft:kredit` · `guthaben` · `abbuchung` · `erstattet` | Zahlungen mit dieser [Herkunft](konten.md#herkunft-von-zahlungen), dazu ihre Erstattungen, Rückzahlung, Kredit und Ausgleiche; `abbuchung` auch Zahlungen, die eine Gegenbuchung bezahlt hat, `guthaben` auch die, bei denen sie nur einen Teil bezahlt hat |
| `ist:bezahlt` | Zahlungen mit einer zugeordneten Abbuchung und deren Gegenbuchungen ([Bezahlt mit](#herkunft-in-den-details)) |
| `ist:herkunft-offen` | Fälle, die MBM offen gelassen hat oder heute anders zuordnen würde |
| `<0` · `>0` | alle Ausgaben, alle Eingänge |
| `>50` · `<=12,99` | Betrag ohne Vorzeichen: Ausgaben und Eingänge dieser Höhe |
| `<-100` · `>+100` | Betrag mit Vorzeichen: Ausgaben über 100 €, Eingänge über 100 € |
| `datum:3.2026` · `datum>=1.3.2026` | im März 2026, ab dem 1. März 2026 |
| `datum:-30t` · `-2w` · `-3m` · `-1j` | letzte 30 Tage, 2 Wochen, 3 Monate, 1 Jahr |
| `datum:vormonat` · `heute` · `woche` · `quartal` | relative Zeiträume, auch `vorwoche`, `vorjahr` … |

`UND`, `ODER` und `NICHT` (oder `AND`, `OR`, `NOT`) schreibst du in Großbuchstaben; Klammern
gruppieren. Die Felder gibt es auch mit englischen Namen: `counterparty:`, `purpose:`,
`type:`, `mandate:`, `account:`, `category:` (`cat:`), `amount:`, `date:`, `is:new`, `is:linked`,
`is:autolinked`, `is:handlinked`, `is:created`, `rule:` und `origin:` (`credit`, `balance`, `debit`, `refunded`). Ebenso die Zeiträume: `today`,
`yesterday`, `week`, `month`, `quarter`, `year`, mit `last…` davor (`lastmonth`), und `-30d`, `-1y`. Ein Datum in der Suche ersetzt den Zeitraum-Filter. ++esc++ leert das Feld.

Dieselbe Syntax gilt beim [Import](import.md) im Schritt „Prüfen“ und beim
[Verknüpfen vorhandener Umsätze](einstellungen.md#verknüpfungen), dort ohne `ist:`, `herkunft:` und `regel:`.

## Am Handy

![Die Umsätze des Girokontos am Handy](../assets/screenshots/handy-umsaetze-dark.png)

*Am Handy führt „Konten“ in der Tableiste zu Konten- und Kategorienbaum.*

Am Handy ist der Kopf kompakt: Symbol, Name und Saldo stehen in einer Zeile, darunter klein IBAN, Bank
und „vorgemerkt“. Den letzten Abruf siehst du hier unter [Einstellungen →
Konten](konten.md#bankzugang-einrichten) bei deiner Anmeldung. **Verlauf** und **Infos** liegen im Menü „…“ des Kopfs. Die Filter stehen in
einer Zeile, die du seitlich wischst. So steht die erste Buchung schon in der oberen Hälfte des
Bildschirms.
