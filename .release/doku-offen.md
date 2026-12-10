<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Tests: jede Test-App prüft nach jeder schreibenden Anfrage, dass der Zuordner aktuell ist (`testing/fundingCheck.ts`); Abschnitt Tests in development.md
- Sicherheit: Benutzerschlüssel wird nach jeder Anfrage genullt, Abruf und Überweisung halten eine eigene Kopie (sicherheit.md, Abschnitt „Verschlüsselt gespeichert“)
- Architektur: Routen melden keine Themen mehr selbst (Architekturtest zählt changed), BLZ-Verzeichnis meldet nach jeder Prüfung, usecases/transfers.ts (development.md, Schichten des Servers)
- Protokoll: jedes Löschen, Umsätze von Hand, eigene Texte, Kategorien von Hand (guide/einstellungen.md Abschnitt Protokoll, guide/umsaetze.md Zeilen 213 und 256, Bild einstellungen-protokoll, fixtures.ts)
