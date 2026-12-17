<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Tastenkürzel G Ü für die Überweisungsseite, Punkt an „Überweisen“ in der Tableiste (guide/uebersicht.md, ggf. Bilder der schmalen Ansicht)
- Einrichten: „Start-Kontengruppen“ heißt jetzt „Start-Kontogruppen“ (docs/schnellstart.md:55)
- Leerer Zustand ohne Bank: „Noch kein Bankzugang“, Knopf „Bankzugang einrichten“ statt „Bankverbindung“; Seiten und Screenshots mit diesem Zustand prüfen (npm run screenshots)
- Einstellungen → Importe: Rückgängig, Entfernen und Löschen sind rot (Bild einstellungen-importe, npm run screenshots)
