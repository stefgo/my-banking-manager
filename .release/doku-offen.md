<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Fehleranzeige: Seite zeigt „Hier ist etwas schiefgegangen“, ein fehlerhaftes Fenster schließt sich mit Meldung (docs/operations.md oder Einstellungen, kein Screenshot)
- Umsätze: Hinweis über der Liste, wenn mehr als 20.000 Umsätze passen; ebenso bei den gelöschten Umsätzen (guide/umsaetze.md, guide/einstellungen.md, kein Screenshot)
- Entwicklung: Vitest-Projekt web-ui (jsdom, Testing Library), Hilfen in clients/web/src/testing/ (fakeApi mit Schemaprüfung, erfundene Daten, renderApp), Architekturtest des Web-Clients (docs/development.md, Abschnitt Tests)
- Entwicklung: Inline-Styles durch Klassen ersetzt; Tailwind-Utilities liegen in einer Ebene und verlieren gegen ungeschichtete Regeln aus app.css (z. B. `p { margin: 0 }`, `.form-grid`), dafür Modifikatoren `.form-grid.wide/.roomy`, `.actions.centered/.leading`, `.limit.full` (docs/development.md, Abschnitt Oberfläche)
- Screenshots: Bild auftrag-neu bricht ab, capture.ts sucht noch den IBAN-Platzhalter „DE00 0000 …“, den das Formular seit 7e3406a nicht mehr hat; der Lauf endet dort (scripts/screenshots/capture.ts)
