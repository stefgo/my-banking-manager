<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Übersicht: Prognose prüft das Vorjahr gegen das Vorvorjahr, Dialog „So entsteht die Prognose“ mit Zeile „Einmaliges im Vorjahr nicht gezählt“ (guide/uebersicht.md, falls die Prognose dort beschrieben wird; fixtures.ts liefert `pastYearOneOff`)
