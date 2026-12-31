<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Regeln: Themen mit Einstellung, Schalter, Ziehen, „Thema ausführen“, Zeile „Thema“ im Formular (guide/kategorien-regeln.md, guide/einstellungen.md; Bilder einstellungen-regeln, einstellungen-regel-gegenbuchung, einstellungen-regel-anlegen, einstellungen-regel-bearbeiten; fixtures.ts mit mehreren Themen)
- development.md: Reihenfolge der Regeln je Thema (evaluateTopics), wo dort „erste passende Regel“ steht
