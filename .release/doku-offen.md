<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Seitenleiste: Umschalter mit Seitenleisten-Symbol statt ☰, eingeklappt ohne Logo (docs/development.md Abschnitt Seitenleiste „☰ links neben dem Logo“; alle Bilder mit Seitenleiste, npm run screenshots)
- Einstellungen: flacher Titel über der Bereichsliste, Kopf je Bereich mit Beschreibung und Aktion (docs/guide/einstellungen.md „Rechts im Kopf der Seite stehen die Aktionen des Bereichs“; alle Bilder einstellungen-*, npm run screenshots)
