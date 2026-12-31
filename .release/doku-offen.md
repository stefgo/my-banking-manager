<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- `npm run check` prüft jetzt auch die Erwartungen für MBMCore (`parity:check`) (development.md, Absatz zu `npm run check` und Abschnitt „Apps für iOS“)
- Einstellungen → Regeln: Themen beim Öffnen eingeklappt (guide/kategorien-regeln.md, Abschnitt zu den Themen; Bilder einstellungen-regeln, einstellungen-regel-bearbeiten, einstellungen-regel-gegenbuchung, einstellungen-regel-anlegen: in capture.ts vorher die Themen aufklappen, sonst findet `ruleMenu` die Regel nicht)
- „Regel ausführen“ und „Thema ausführen“: keine Auswahl der Regeln mehr auf der Seite, Regel oder Thema steht mit dem Start fest, „Alle aktiven Regeln“ entfällt (guide/kategorien-regeln.md, Abschnitt „Regeln ausführen“: Absatz zur Auswahl und Satz zum Lauf über alle aktiven Regeln)
- Regel anlegen und bearbeiten: Treffer zeigen Konto, Buchungsdatum und Betrag (guide/kategorien-regeln.md, Abschnitt zur Probe; Bilder einstellungen-regel-bearbeiten, einstellungen-regel-gegenbuchung, einstellungen-regel-anlegen; fixtures.ts schon ergänzt)
