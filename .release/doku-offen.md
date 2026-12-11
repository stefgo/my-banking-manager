<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Oberfläche einheitlich (Paket 1: Schrift, Kontrast, Radien, Tipps, Auswahlfelder, runde Auswahl, Zustände): fast alle Bilder neu (npm run screenshots), fixtures.ts nicht nötig
- Zustände als Punkt mit großem Anfang, runde Einfachauswahl: Wortlaut in guide/import.md, guide/umsaetze.md, guide/ueberweisen.md, guide/einstellungen.md, guide/auftraege.md prüfen
- development.md: Bausteine Tip, Select, Choice, Status; Design-Werte (--fs-*, --r-*, Kontrast-Test tokens.test.ts); Datumsregel aus lib/format.ts; withKeys entfällt (Abschnitt Tastenkürzel)
