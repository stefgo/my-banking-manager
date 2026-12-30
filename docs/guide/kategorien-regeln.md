# Kategorien und Regeln

Jeder Umsatz kann eine **Kategorie** haben. Kategorien bilden einen Baum, etwa
„Lebensmittel › Supermarkt“. Eine neue Installation startet mit einem Vorschlag, den du frei
änderst.

!!! note "Kategorien und Regeln pflegen Verwalter"
    Beides wirkt auf alle Konten. [Mitglieder](einstellungen.md#rollen-und-rechte) ordnen Umsätzen die vorhandenen
    Kategorien zu, auf Konten mit der Stufe „Bearbeiten“. Regeln sehen sie nicht.

## Kategorien

Ein Klick auf eine Kategorie im Kategorienbaum zeigt ihre Umsätze mit der Summe, samt
Unterkategorien. **Verlauf** im Kopf blendet die Summe je Tag, Monat, Quartal oder Jahr als
Diagramm ein (siehe [Verlauf](umsaetze.md#verlauf)).

![Die Umsätze der Kategorie Lebensmittel mit Summe und Verlauf je Monat](../assets/screenshots/kategorien-dark.png)

*Die Kategorie „Lebensmittel“ mit ihren Unterkategorien Supermarkt und Bäckerei, über alle Konten; darüber die Summe je Monat der letzten zwölf Monate.*

- **Anlegen, umbenennen, verschieben:** über das Stift-Symbol über dem Baum oder das Menü einer
  Kategorie. Auch „Ohne Kategorie“ lässt sich an einen anderen Platz im Baum ziehen.
- **Symbol und Farbe:** Eine Unterkategorie ohne eigene Farbe nimmt die ihrer Oberkategorie.
- **Auswertungen:** Wie eine Kategorie in [Eingängen und Ausgaben](uebersicht.md#die-karten) zählt,
  wählst du im Menü der Kategorie unter **Auswertungen** oder im Kopf ihrer Ansicht über die
  Schaltfläche neben **Regeln**, etwa „Zählt als Ausgabe“. Auf dem Handy steht die Wahl im Menü „…“.
  Siehe [Wie Kategorien zählen](#wie-kategorien-zählen).
- **Löschen:** Die Umsätze wandern in eine andere Kategorie oder werden „Ohne Kategorie“.

### Wie Kategorien zählen

Jede Kategorie zählt auf eine von vier Arten in Eingängen und Ausgaben:

| Einstellung | Gutschrift | Belastung |
|---|---|---|
| **Nach Vorzeichen** | Eingang | Ausgabe |
| **Als Einnahme** | Eingang | senkt die Eingänge, etwa eine Rückforderung des Gehalts |
| **Als Ausgabe** | senkt die Ausgaben, etwa eine Erstattung für eine Rücksendung | Ausgabe |
| **Nicht zählen** | zählt nicht | zählt nicht |

Zählt „Einkaufen“ als Ausgabe, steht ein Einkauf über 80 € mit seiner Erstattung über 30 € als
Ausgabe von 50 € in der Übersicht, nicht als Eingang von 30 € und Ausgabe von 80 €. Erstattet ein
Händler in einem Zeitraum mehr, als du dort ausgegeben hast, werden die Ausgaben positiv. Damit eine
Erstattung so zählt, braucht sie die Kategorie des Einkaufs oder eine andere Ausgaben-Kategorie, am
einfachsten über eine [Regel](#regeln).

„Nicht zählen“ passt zu einer Kategorie wie „Umbuchung“: Geld, das du zwischen eigenen Konten
verschiebst, ist weder Eingang noch Ausgabe.

Eine Unterkategorie zählt **wie übergeordnet**, bis du für sie etwas anderes wählst. Das Menü zeigt
dann etwa „Auswertungen: als Ausgabe (übernommen)“. Verschiebst du sie, zählt sie wie ihr neuer Platz.
Eine Kategorie oben im Baum ohne eigene Wahl zählt nach Vorzeichen. Umsätze ohne Kategorie zählen
immer nach Vorzeichen, gleich wo „Ohne Kategorie“ im Baum steht.

Eine neue Installation beginnt mit „Einkommen“ als Einnahme, „Umbuchung“ als „Nicht zählen“ und den
übrigen Kategorien als Ausgabe; auch „Einkommen › Erstattungen“ zählt als Ausgabe.

## Regeln

Eine **Regel** liest sich als „Wenn … dann …“: **Wenn** ein Umsatz zu ihrer [Suche](umsaetze.md#suche)
passt, **dann** führt sie ihre Aktionen aus. Die Daten der Bank bleiben dabei unverändert.

| Aktion | Was sie tut |
|---|---|
| **Ausschnitte bilden** | löst Teile aus einem Text der Buchung heraus, die spätere Aktionen einsetzen (siehe [Ausschnitte aus Texten](#ausschnitte-aus-texten)) |
| **Gegenseite ändern** | setzt die angezeigte Gegenseite neu, entfernt oder ersetzt einen Text darin |
| **Zweck ändern** | dasselbe für den angezeigten Verwendungszweck |
| **Kategorie setzen** | gibt dem Umsatz eine Kategorie; höchstens einmal je Regel |
| **Mit Gegenbuchung verknüpfen** | sucht die andere Seite des Umsatzes und verknüpft beide (siehe [Gegenbuchungen verknüpfen](#gegenbuchungen-verknüpfen)); höchstens einmal je Regel |
| **Gegenbuchung anlegen** | bucht den entgegengesetzten Betrag in einem gewählten Konto und verknüpft beide (siehe [Gegenbuchungen anlegen](#gegenbuchungen-anlegen)); höchstens einmal je Regel, nicht zusammen mit „Mit Gegenbuchung verknüpfen“ |

Die Aktionen stehen nummeriert untereinander, immer in dieser Reihenfolge: erst die Ausschnitte, dann die
Änderungen an Gegenseite und Zweck, dann die Kategorie, zuletzt die Gegenbuchung. So wirkt die Regel auch. Hinweise im Formular
nennen die Nummer der Aktion.

Je Umsatz wirkt **genau eine Regel: die erste passende aktive**. Neue Umsätze von der Bank und aus
CSV-Dateien durchlaufen die Regeln einmal, wenn sie ankommen, und bekommen nur Werte für leere Felder.
Buchungen von Hand durchlaufen sie nie von selbst.

![Einstellungen, Regeln: Suche, Kategorie und Trefferzahl jeder Regel](../assets/screenshots/einstellungen-regeln-dark.png)

*Einstellungen → Regeln: jede Regel mit ihrer Suche, ihren Ausschnitten und Aktionen und wie viele Umsätze sie trifft.*

- **Anlegen:** „Regel hinzufügen“ oben rechts, unter „Wenn“ die Suche eingeben, unter „Dann“ über
  „Aktion hinzufügen“ die Aktionen wählen, etwa „Kategorie setzen“, dann „Speichern“. Mit × entfernst
  du eine Aktion wieder. Schneller geht es in den
  Details eines Umsatzes: Setzt du dort eine Kategorie, bietet MBM an, sie für alle Umsätze
  dieser Gegenseite zu merken. „Daraus eine Regel machen“ unter **Weitere** in den Details füllt das
  Formular mit den Werten des Umsatzes.
- **Gilt für:** alle Konten oder ausgewählte. Die Liste nennt zu jedem Konto seinen
  [Ident](konten.md#name-und-ident). Ein Klick auf eine deiner Kontogruppen wählt die Konten, die gerade in ihr
  und ihren Untergruppen liegen. Die Regel merkt sich die Konten, nicht die Gruppe: Legst du später ein Konto in
  die Gruppe, gilt die Regel dafür erst, wenn du es hier auswählst. Umbenennen und Verschieben ändern nichts an
  der Wahl. Ist kein gewähltes Konto mehr da, schaltet MBM die Regel ab, und sie zeigt „Konto fehlt“.
- **Reihenfolge:** Die erste passende Regel gewinnt. Ziehe genauere Regeln nach oben. Die Liste zeigt
  je Regel ihre Treffer und wie viele davon eine Regel weiter oben erfasst. Eine neue Regel kommt ans
  Ende. Erfasst eine Regel weiter oben Treffer der neuen, bietet das Formular unter der Probe **Vor diese
  Regeln setzen** an; eingeschaltet kommt die neue Regel beim Speichern vor die erste davon.
- **Ändern:** Im Menü „…“ auf „Bearbeiten“, dann „Speichern“. Das ändert nur die Regel. Mit
  „Speichern & ausführen“ wendest du sie direkt danach auf vorhandene Umsätze an.
- **Aus- und einschalten** mit dem Schalter, ohne die Regel zu löschen.
- **Wenn etwas verschwindet, auf das eine Regel zeigt:** Die Regel bleibt, nur der Teil, der fehlt, entfällt.

    | Du löschst | Mit der Regel geschieht |
    | --- | --- |
    | eine Kategorie und wählst ein Ziel | Sie setzt die Zielkategorie. |
    | eine Kategorie ohne Ziel | „Kategorie setzen“ entfällt, die anderen Aktionen bleiben. |
    | ein Konto | Es fällt aus „Gilt für“, „Gegenbuchung anlegen“ in dieses Konto entfällt. |

    Bleibt danach keine Aktion oder kein Konto in „Gilt für“, schaltet MBM die Regel ab. Du findest sie in
    der Liste, kannst sie ansehen, ergänzen und wieder einschalten.
- **Menü „…“:** In jeder Zeile stehen dort alle Aktionen der Regel: bearbeiten, in den Umsätzen
  zeigen, ausführen, verschieben und löschen.

In Regeln gibt es kein `kategorie:`, kein `ist:` und keine relativen Daten wie `-30t`, denn Regeln
lesen nur die Werte der Bank.

### Konten in Regeln

Regeln gelten für alle Benutzer, aber jeder nennt und ordnet seine Konten anders. Deshalb findet `konto:` in Regeln
ein Konto nur über seinen [Ident](konten.md#name-und-ident), seine IBAN, Kartennummer oder Kontonummer oder die
Konto-ID von PayPal, nie über Namen oder Gruppen.

- **Eingeben:** Tippe nach `konto:` wie gewohnt den Namen und wähle den Vorschlag. MBM setzt den Ident ein.
- **Lesen:** Unter dem Feld und in der Liste der Regeln steht, welches Konto gemeint ist, etwa
  `konto:8660351858` (Kreditkarte).
- **Name stehen gelassen:** Das Formular sagt, dass `konto:` hier keine Namen findet, und nennt den passenden Ident.
- **Ausschnitt:** `konto:{ziel}` in der [Suche der Gegenseite](#gegenbuchungen-verknüpfen) findet nur etwas, wenn der
  Ausschnitt einen Ident, eine IBAN oder eine Kontonummer liefert.

### Ausschnitte aus Texten

Die Aktion **Ausschnitte bilden** löst Teile aus einem Text der Buchung heraus, damit spätere Aktionen sie
einsetzen. Eine Regel kann bis zu fünf davon haben. Jede liest einen Text der Buchung oder einen
Ausschnitt einer früheren Aktion („Aus Aktion 1“), auch deren Rest. Sie nutzt ein **Muster**,
**Trennzeichen** oder **Trennwörter**, die beiden letzten wie im [CSV-Import](import.md).

![Eine Regel in Bearbeitung: Ausschnitte bilden, Zweck ändern und Kategorie setzen mit der Probe darunter](../assets/screenshots/einstellungen-regel-bearbeiten-dark.png)

*Wenn die Gegenseite „Hausverwaltung“ enthält, dann: 1. Ausschnitte „monat“ und „wohnung“ aus dem Verwendungszweck bilden, 2. den Zweck auf „Miete {monat}“ setzen, 3. die Kategorie „Miete“ setzen. Darunter die Probe an echten Umsätzen.*

| Teil des Musters | Bedeutung |
|---|---|
| fester Text | muss vorkommen; Groß- und Kleinschreibung, Akzente und die Zahl der Leerzeichen sind egal |
| `{name}` | Text bis zum nächsten festen Text oder bis zum Ende |
| `{name:wort}` | Text bis zum nächsten Leerzeichen |
| `{name:zahl}` | zusammenhängende Ziffern |
| `*` | Text überspringen |
| `\*`, `\{`, `\}` | das Zeichen selbst |

Aus `VISA Debit REWE MARKT//MUENCHEN/DE` macht das Muster `VISA Debit {haendler}//{ort}/` die
Ausschnitte „REWE MARKT“ und „MUENCHEN“. Als Gegenseite ergibt `{haendler:titel}` dann „Rewe Markt“.

In Aktionen setzt `{name}` den Ausschnitt ein, `{name:titel}`, `{name:gross}` und `{name:klein}` ändern
die Schreibweise. `{gegenseite}`, `{zweck}` und `{umsatzart}` stehen immer bereit. **Fehlt ein
Ausschnitt, den eine Aktion braucht, trifft die Regel nicht**, und die nächste wird geprüft. Die Probe
im Formular zeigt das an echten Umsätzen, ohne etwas zu speichern. Ausschnitte allein ändern nichts: Eine
Regel braucht dazu eine Aktion, die sie einsetzt, oder eine Kategorie.

### Gegenbuchungen verknüpfen

Die Aktion **Mit Gegenbuchung verknüpfen** [verknüpft](umsaetze.md#umsätze-verknüpfen) den Umsatz mit
seiner anderen Seite, etwa die Abrechnung der Kreditkarte auf dem Girokonto mit dem Ausgleich auf der
Karte. **Wenn** beschreibt den Umsatz, die Aktion enthält eine eigene **Suche der Gegenseite**. Die andere
Seite hat immer genau den entgegengesetzten Betrag. Alles Weitere legt die Suche fest, auch das Konto und
den Abstand der Tage. Eine neue Aktion beginnt mit `betrag:gegen abstand:3`, du kannst die Suche frei ändern.
Eine Regel kann allein aus dieser Aktion bestehen.

![Eine Regel mit Kategorie und Gegenbuchung, darunter die Probe mit der gefundenen Gegenbuchung je Umsatz](../assets/screenshots/einstellungen-regel-gegenbuchung-dark.png)

*Wenn die Gegenseite „Kreditkartenabrechnung“ enthält, dann: 1. die Kategorie „Umbuchung“ setzen, 2. mit dem Umsatz der Kreditkarte verknüpfen, der höchstens 3 Tage entfernt ist. Die Probe zeigt unter jedem Umsatz die gefundene Gegenbuchung.*

Neben den Feldern der [Suche](umsaetze.md#suche) kennt die Suche der Gegenseite diese Begriffe:

| Begriff | Bedeutung |
|---|---|
| `betrag:gegen` | genau der entgegengesetzte Betrag; gilt ohnehin immer |
| `abstand:3` | höchstens 3 Tage vor oder nach dem Umsatz |
| `abstand>=-2`, `abstand<=8`, `abstand:0` | Tage zum Umsatz: negativ davor, positiv danach, 0 am selben Tag |
| `konto:gleich`, `konto:anders` | dasselbe Konto wie der Umsatz oder ein anderes; `konto:3490527787` nennt ein bestimmtes über seinen [Ident](#konten-in-regeln) |
| `zweck:{haendler}`, `{gegenseite}` | ein [Ausschnitt](#ausschnitte-aus-texten) der Regel, so wie er ist |

Gezählt wird nach dem Tag der Bank: Hast du einen Buchungstag geändert, zählt der Tag, den die Bank
geliefert hat. Englisch heißen die Begriffe `amount:opposite`, `distance:` und `account:same` bzw.
`account:other`. Fehlt ein Ausschnitt, den die Suche braucht, trifft die Regel nicht.

| Wenn | Suche der Gegenseite | Verknüpft |
|---|---|---|
| `gegenseite:Kreditkartenabrechnung` | `betrag:gegen abstand:3 konto:8660351858` | die Abrechnung auf dem Girokonto mit dem Ausgleich auf der Karte |
| `konto:3490527787 zweck:Sparrate` | `abstand:2 konto:4830175929 zweck:Sparrate` | die Sparrate auf dem Tagesgeld mit der Überweisung vom Girokonto |
| `zweck:"Erstattung"` mit Ausschnitt `{bestellung:zahl}` | `konto:gleich abstand<=0 abstand>=-60 zweck:{bestellung}` | eine Erstattung mit der früheren Zahlung derselben Bestellung im selben Konto |

In den Beispielen ist `8660351858` der Ident der Kreditkarte, `3490527787` der des Tagesgelds und `4830175929` der des
Girokontos.

**MBM verknüpft nur, wenn die Zuordnung eindeutig ist.** Findet die Suche mehr als einen Umsatz, verknüpft
MBM keinen. Dasselbe gilt, wenn ein anderer Umsatz denselben Umsatz findet oder die Regel der anderen Seite
woanders hinzeigt. Auch hier wirkt nur die erste passende Regel. Vorgemerkte Umsätze, solche mit einer
Gegenbuchung und Rückbuchungen nimmt die Aktion nicht.

Neue Umsätze von der Bank prüft MBM einmal, wenn sie gebucht ankommen: erst
[Gegenbuchungen anlegen](#gegenbuchungen-anlegen), dann die festen Merkmale des
[automatischen Verknüpfens](umsaetze.md#automatisch-beim-abruf), dann die Regeln. Vorhandene Umsätze verknüpfst du mit
[Regeln ausführen](#regeln-ausführen). Die Probe im Formular zeigt je Umsatz die gefundene Gegenbuchung
oder wie viele Treffer es gab. In den Details steht dann „verknüpft durch Regel …“; ein Klick auf den
Namen öffnet die Regel.

### Gegenbuchungen anlegen

Die Aktion **Gegenbuchung anlegen** sucht keine andere Seite, sie bucht sie: den entgegengesetzten Betrag
in dem Konto, das du in der Aktion wählst, verknüpft mit dem Umsatz. Das passt für Geld, das in ein Konto
geht, das keine Bank meldet, etwa eine Abhebung am Geldautomaten in dein Offline-Konto „Bargeld“.

![Eine Regel mit Kategorie und der Aktion „Gegenbuchung anlegen“ in das Konto Bargeld, darunter die Probe](../assets/screenshots/einstellungen-regel-anlegen-dark.png)

*Wenn der Zweck „Bargeldauszahlung“ enthält, dann: 1. die Kategorie „Bargeld“ setzen, 2. die Gegenbuchung im Konto „Bargeld“ anlegen. Die Probe nennt je Umsatz das Konto oder den Grund, warum keine Gegenbuchung entsteht.*

- **Zielkonten** sind Offline-Konten. Bankkonten nur, wo MBM es erlaubt: Bei einem Konto, das die Bank
  vollständig liefert, stünde die Buchung sonst doppelt da. Erlaubt ist es bei PayPal-Konten, denn PayPal
  meldet die Abbuchungen von Girokonto und Karte nicht. Fertige Regeln dafür bietet [Regeln für
  PayPal](konten.md#abbuchungen-von-girokonto-und-karte).
- **Die Gegenbuchung** hat denselben Tag, als Gegenseite den Namen deines Kontos und den Zweck des
  Umsatzes. Die **Kategorie der Regel bekommen beide Seiten**. Ohne Kategorie bleiben beide ohne. Für Geld
  zwischen eigenen Konten passt eine Kategorie, die nicht in Auswertungen zählt (siehe
  [Umbuchungen](#umbuchungen)).
- **Danach** verhält sie sich wie eine [Gegenbuchung, die du von Hand anlegst](konten.md#offline-konten):
  Änderst du Betrag oder Tag des Umsatzes, zieht sie mit. Löschst du den Umsatz, geht sie mit. In den
  Details steht „angelegt durch Regel …“.
- **Nicht angelegt** wird bei vorgemerkten Umsätzen, bei Umsätzen, die schon eine Gegenbuchung haben, bei
  Rücklastschriften und den Umsätzen, die sie zurückgeben, und wenn das Zielkonto an diesem Tag schon
  aufgelöst war. Eine angelegte Gegenbuchung bekommt nie selbst eine.
- **Rücklastschrift:** Gibt die Bank den Umsatz später zurück, entfernt MBM die angelegte Gegenbuchung,
  denn das Geld ist nie angekommen. Mehr unter [Details eines Umsatzes](umsaetze.md#details-eines-umsatzes).
- **Zahlung suchen** (optional): Bucht die Regel Abbuchungen gegen, die eine Zahlung im Zielkonto
  bezahlt haben, etwa die Lastschriften von PayPal, findet diese Suche die Zahlung. Sie folgt den
  Regeln der [Suche nach der anderen Seite](#gegenbuchungen-verknüpfen), immer im Zielkonto und mit dem
  entgegengesetzten Betrag der Gegenbuchung. Findet sie genau eine Zahlung, die keine andere
  Gegenbuchung schon gefunden hat, ordnet MBM beide einander zu: Die Gegenbuchung rückt auf den Tag
  der Zahlung, die Wertstellung bleibt der Tag der Abbuchung. Findet sie keine oder mehrere, bleibt
  alles, wie es ist. Die Probe zeigt je Umsatz, was die Suche findet.

Neue Umsätze von der Bank bekommen ihre Gegenbuchung einmal, wenn sie gebucht ankommen, noch vor dem
Verknüpfen. Die Zahlung sucht MBM bei jedem Abruf für Gegenbuchungen der letzten 30 Tage, die noch
keine haben, denn PayPal meldet sie manchmal erst nach der Abbuchung. Für vorhandene Umsätze nutzt du [Regeln ausführen](#regeln-ausführen). Löschst du das
Zielkonto, verliert die Regel die Aktion; bleibt ihr keine andere, schaltet MBM sie ab.

### Umbuchungen

MBM vergibt Kategorien nur über Regeln, auch für Geld, das du zwischen eigenen Konten verschiebst. Lege
dafür Regeln mit einer Kategorie an, die nicht in Auswertungen zählt, etwa „Umbuchung“. Sonst zählt jede
Überweisung auf ein eigenes Konto als Ausgabe und als Einnahme.

| Suche der Regel | Trifft |
|---|---|
| `iban:DE89370400440532013000` | Überweisungen auf oder von diesem eigenen Konto; je Konto eine Regel |
| `gegenseite:paypal` | Lastschriften und Auszahlungen von PayPal auf deinem Bankkonto, wenn du dein PayPal-Konto in MBM hast; die [Regeln für PayPal](konten.md#abbuchungen-von-girokonto-und-karte) setzen die Kategorie schon |
| `umsatzart:"rückzahlung später bezahlen" ODER umsatzart:"auszahlung auf bankkonto"` | [Buchungen des PayPal-Kontos](konten.md#was-bei-paypal-nicht-zählen-soll), die nur Geld zwischen deinen Töpfen bewegen |

Allgemeinere Regeln, die dieselben Umsätze treffen, gehören darunter. Nennt die Bank auf einer Seite keine
IBAN, braucht diese Seite eine Regel mit Gegenseite oder Zweck.

### Regeln ausführen

Eine neue oder geänderte Regel ändert **keinen vorhandenen Umsatz von selbst**. Starte eine aktive
Regel über „Regel ausführen“ in ihrem Menü „…“. Sie ändert nur Umsätze, bei denen sie die erste passende ist.
Die folgende Seite zeigt, was die Regel tut und wie viele Umsätze sie trifft. Unter „Regel“ kannst du
stattdessen „Alle aktiven Regeln“ wählen und festlegen, welche Werte sich ändern dürfen:

- **Nur leere Felder füllen** lässt vorhandene Werte unverändert.
- **Alles neu berechnen** aktualisiert auch frühere Ergebnisse von Regeln. Beim Lauf über alle aktiven
  Regeln setzt es Anpassungen zurück, die nicht mehr greifen. Kategorien entfernt es nie.

Der Schritt **Änderungen prüfen** zeigt jede Änderung mit Vorher und Nachher und ihrer Art als Punkt mit
Text: „Ergänzen“, „Ändern“, „Ersetzen“, „Zurücksetzen“, „Anlegen“ oder „Nicht eindeutig“. Erst „Übernehmen“ schreibt die
gewählten Änderungen. Eine [Gegenbuchung](#gegenbuchungen-verknüpfen) erscheint als eigenes Feld, eindeutige
Paare sind vorausgewählt und stehen nur einmal in der Liste. Gegenbuchungen, die eine Regel
[anlegt](#gegenbuchungen-anlegen), zeigt der Filter **Gegenbuchung anlegen**. Umsätze mit mehreren Treffern zeigt der Filter
**Mehrere Treffer**. Sie lassen sich nicht wählen; über den Hinweis springst du zum Umsatz und verknüpfst
von Hand. Gibt es nichts zu ändern oder ist nichts gewählt, beendest du den Lauf ohne
Änderung. Werte von Hand, aus CSV-Dateien oder Gegenbuchungen und alle Buchungen von Hand
sind anfangs abgewählt. Ersetzte Werte lassen sich nicht wiederherstellen. Hat sich seit der Prüfung
etwas geändert, speichert MBM nichts und zeigt den neuen Stand.

Die Regeln eines Kategorie-Knotens erreichst du auch über „Regeln“ im Kopf der Kategorie
(++g++ dann ++r++ führt direkt zur Liste).
