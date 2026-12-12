<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Kategorien: Art je Kategorie („Zählt als Ausgabe / Einnahme / nach Vorzeichen“, Vererbung, Ohne Kategorie) im Menü der Kategorie (guide/kategorien-regeln.md, Bild des Kategorie-Menüs, fixtures.ts: Art an den Kategorien)
- Übersicht: Karte Eingänge und Ausgaben verrechnet Erstattungen in Ausgaben-Kategorien, Ausgaben können positiv werden (guide/uebersicht.md, Bild uebersicht)
- Umsätze: Filter Eingänge/Ausgaben und Diagramm folgen der Art der Kategorie, Kopf zeigt „zählt als Ausgabe“ (guide/umsaetze.md)
