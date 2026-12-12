<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Überweisen: Überschriften „Überweisung“ und „Historie“ entfallen (guide/ueberweisen.md, Bild ueberweisen)
- Überweisen und Aufträge: Spaltenabstand wie zur Seitenleiste, 17 px statt 22 px (Bilder ueberweisen, auftraege)
- Aufträge: Überschriften „Aufträge“ und „Daueraufträge und Terminüberweisungen“ entfallen, über dem Kontenbaum steht „Konten“ wie in der Seitenleiste, der Baum nur so breit wie nötig (guide/auftraege.md, Bild auftraege)
- Aufträge: ohne Auswahl im Baum „Keine Ansicht gewählt“ statt aller Aufträge, schmal ohne „Alle Konten“ (guide/auftraege.md, Bild auftraege, fixtures.ts: Auswahl für das Bild)
- Aufträge: „Abrufen“ holt nur die Aufträge der Auswahl im Baum, ohne Auswahl alle (guide/auftraege.md, Abschnitt Abrufen)
- Aufträge: Kopf wie unter Umsätze mit Symbol, Name, IBAN und Bank, Zahl der Aufträge und letztem Abruf (guide/auftraege.md, Bild auftraege)
- Aufträge: Liste ohne Überschriften „Daueraufträge“ und „Terminüberweisungen“ und deren Anzahl (guide/auftraege.md, Bild auftraege)
- Aufträge und Demnächst: Umbuchungen nennen das eigene Zielkonto hinter ⇆ (guide/auftraege.md, Bilder auftraege, uebersicht)
- Aufträge: „Neuer Auftrag“ nicht mehr hervorgehoben (Bild auftraege)
- Umsätze: Kontenbaum neben eingeklappter Seitenleiste scrollt bis zur Unterkante des Fensters (nur Bilder mit eingeklappter Seitenleiste, Text unverändert)
- Oberfläche: Abstand oben einheitlich 16 px für Seitenleiste und Seite (bisher 22 und 26 px), Seitenleiste auch unten 16 px, Suchleiste der Umsätze haftet mit 16 px statt 10 px (alle Desktop-Bilder, Text unverändert)
- Übersicht: Eingänge und Ausgaben sowie Kategorie im Monat mit Zeitraum „Letzte 12 Monate“ (guide/uebersicht.md, Tabelle der Karten)
