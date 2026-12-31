<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Suche: `ist:handverknüpft` und `ist:gegenbuchung`, Knopf „Umsätze“ dazu unter Einstellungen → Verknüpfungen (guide/umsaetze.md, Tabelle der Suche; guide/einstellungen.md, Verknüpfungen; Bild einstellungen-verknuepfungen, fixtures.ts: handLinked und counterCreated im Suchziel)
- Sperren: Nach dem Neuladen am gesperrten Server bleibt „Angemeldet als …“; der Server behält dafür die Namen der Browser-Sitzungen im Arbeitsspeicher, nach einem Neustart nicht (sicherheit.md, Sperren)
