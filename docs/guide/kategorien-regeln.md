# Kategorien und Regeln

Jeder Umsatz kann eine **Kategorie** haben. Kategorien bilden einen Baum, etwa
„Lebensmittel › Supermarkt“. Eine neue Installation startet mit einem Vorschlag, den du frei
änderst.

## Kategorien

Ein Klick auf eine Kategorie im Kategorienbaum zeigt ihre Umsätze mit der Summe, samt
Unterkategorien. **Verlauf** im Kopf blendet die Summe je Tag, Monat, Quartal oder Jahr als
Diagramm ein (siehe [Verlauf](umsaetze.md#verlauf)).

![Die Umsätze der Kategorie Lebensmittel mit Summe und Verlauf je Monat](../assets/screenshots/kategorien-dark.png)

*Die Kategorie „Lebensmittel“ mit ihren Unterkategorien Supermarkt und Bäckerei, über alle Konten; darüber die Summe je Monat der letzten zwölf Monate.*

- **Anlegen, umbenennen, verschieben:** über das Stift-Symbol über dem Baum oder das Menü einer
  Kategorie. Auch „Ohne Kategorie“ lässt sich an einen anderen Platz im Baum ziehen.
- **Symbol und Farbe:** Eine Unterkategorie ohne eigene Farbe nimmt die ihrer Oberkategorie.
- **Nicht in Auswertungen:** Eine Kategorie wie „Umbuchung“ zählt nicht zu Eingängen und
  Ausgaben. So zählt Geld, das du zwischen eigenen Konten verschiebst, nicht als Ausgabe. Die
  Einstellung gilt nur für die Kategorie selbst, jede Unterkategorie hat ihre eigene. Umsätze ohne
  Kategorie zählen immer.
- **Löschen:** Die Umsätze wandern in eine andere Kategorie oder werden „Ohne Kategorie“.

## Regeln

Eine **Regel** liest sich als „Wenn … dann …“: **Wenn** ein Umsatz zu ihrer [Suche](umsaetze.md#suche)
passt, **dann** führt sie ihre Aktionen aus. Die Daten der Bank bleiben dabei unverändert.

| Aktion | Was sie tut |
|---|---|
| **Ausschnitte bilden** | löst Teile aus einem Text der Buchung heraus, die spätere Aktionen einsetzen (siehe [Ausschnitte aus Texten](#ausschnitte-aus-texten)) |
| **Gegenseite ändern** | setzt die angezeigte Gegenseite neu, entfernt oder ersetzt einen Text darin |
| **Zweck ändern** | dasselbe für den angezeigten Verwendungszweck |
| **Kategorie setzen** | gibt dem Umsatz eine Kategorie; höchstens einmal je Regel |

Die Aktionen stehen nummeriert untereinander, immer in dieser Reihenfolge: erst die Ausschnitte, dann die
Änderungen an Gegenseite und Zweck, zuletzt die Kategorie. So wirkt die Regel auch. Hinweise im Formular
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
  dieser Gegenseite zu merken. „Daraus eine Regel machen“ füllt das Formular mit den Werten des Umsatzes.
- **Gilt für:** alle Konten oder eine Auswahl aus Konten und Kontogruppen. Eine Gruppe steht für alle
  Konten, die gerade in ihr und ihren Untergruppen liegen: Verschiebst du ein Konto hinein oder heraus,
  gilt die Regel dort ab dann auch oder nicht mehr. Vorhandene Umsätze ändern sich dadurch nicht. Was in
  einer gewählten Gruppe liegt, trägt in der Liste den Hinweis „über Gruppe“. Die Wahl bleibt nach dem
  Umbenennen und Verschieben gültig. Löst du eine Gruppe auf, nehmen ihre Konten und Untergruppen in der
  Regel ihren Platz ein. Ist nichts Gewähltes mehr da, zeigt die Regel „Konto oder Gruppe fehlt“ und
  trifft nichts mehr.
- **Reihenfolge:** Die erste passende Regel gewinnt. Ziehe genauere Regeln nach oben. Die Liste zeigt
  je Regel ihre Treffer und wie viele davon eine Regel weiter oben erfasst.
- **Ändern:** Im Menü „…“ auf „Bearbeiten“, dann „Speichern“. Das ändert nur die Regel. Mit
  „Speichern & ausführen“ wendest du sie direkt danach auf vorhandene Umsätze an.
- **Aus- und einschalten** mit dem Schalter, ohne die Regel zu löschen.
- **Menü „…“:** In jeder Zeile stehen dort alle Aktionen der Regel: bearbeiten, in den Umsätzen
  zeigen, ausführen, verschieben und löschen.

In Regeln gibt es kein `kategorie:`, kein `ist:` und keine relativen Daten wie `-30t`, denn Regeln
lesen nur die Werte der Bank.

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

### Umbuchungen

MBM vergibt Kategorien nur über Regeln, auch für Geld, das du zwischen eigenen Konten verschiebst. Lege
dafür Regeln mit einer Kategorie an, die nicht in Auswertungen zählt, etwa „Umbuchung“. Sonst zählt jede
Überweisung auf ein eigenes Konto als Ausgabe und als Einnahme.

| Suche der Regel | Trifft |
|---|---|
| `iban:DE89370400440532013000` | Überweisungen auf oder von diesem eigenen Konto; je Konto eine Regel |
| `gegenseite:paypal` | Lastschriften und Auszahlungen von PayPal auf deinem Bankkonto, wenn du dein PayPal-Konto in MBM hast |
| `gegenseite:"Bankkonto oder Karte" ODER umsatzart:"später bezahlen" ODER umsatzart:"auszahlung auf bankkonto" ODER umsatzart:"erstattung zu abgelehnter"` | [Buchungen des PayPal-Kontos](konten.md#was-bei-paypal-nicht-zählen-soll), die nur Geld zwischen deinen Töpfen bewegen |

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

Der Schritt **Änderungen prüfen** zeigt jede Änderung mit Vorher und Nachher. Erst „Übernehmen“ schreibt die
gewählten Änderungen. Gibt es nichts zu ändern oder ist nichts gewählt, beendest du den Lauf ohne
Änderung. Werte von Hand, aus CSV-Dateien oder Gegenbuchungen und alle Buchungen von Hand
sind anfangs abgewählt. Ersetzte Werte lassen sich nicht wiederherstellen. Hat sich seit der Prüfung
etwas geändert, speichert MBM nichts und zeigt den neuen Stand.

Die Regeln eines Kategorie-Knotens erreichst du auch über „Regeln“ im Kopf der Kategorie
(++g++ dann ++r++ führt direkt zur Liste).
