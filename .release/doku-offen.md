<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Abruf: Freigabe in der App als bleibende Meldung mit „Abbrechen“ statt kurzem Hinweis (guide/konten.md, kein Bild)
- `npm run check` (Tests, Typprüfung, Lint gleichzeitig) und migrierte Vorlage der Test-Datenbank, `testing/testVault.ts` (development.md, Tests; README.md, Befehle; kein Bild)
- Umsätze: Bilder weichen vom jetzigen Stand ab, neu aufnehmen und ansehen (abgleich, bargeld, einstellungen-versionen, filter-angepinnt, herkunft, herkunft-festlegen, herkunft-gelernt, kategorien, paypal, suche, umsaetze hell und dunkel, umsaetze-auswahl, umsaetze-verlauf, umsatz-abgelehnt, umsatz-andere-quelle, umsatz-details, umsatz-herkunft)
