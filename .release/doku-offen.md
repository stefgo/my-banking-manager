<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Umsätze: „Abrufen“ im Kopf nur mit eigener nutzbarer Anmeldung (guide/umsaetze.md, Abschnitt Kopf)
- Herkunft von Zahlungen: Reiter „Zu bestätigen“, „Bestätigen“/„Alle bestätigen“, „bestätigt von … am …“; Öffnen erledigt „neu“ nicht mehr (guide/konten.md bzw. guide/umsaetze.md, Abschnitt Herkunft; Bild des Fensters, fixtures.ts: Fälle mit `fresh` und `confirmation`)
- Datenbank: neuer Fremdschlüssel funding_decisions.confirmed_by → users (scripts/diagrams/figures.ts, npm run diagrams)
- Seitenleiste: fester Eintrag „Einstellungen“ und Zahnrad der Symbolleiste entfernt, Einstellungen über das Benutzermenü (guide/einstellungen.md, Einleitung; docs/development.md, Seitenleiste; Screenshots mit Seitenleiste)
