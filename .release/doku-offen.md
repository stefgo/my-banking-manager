<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Bankzugänge: Menüpunkt „Bei ‚Alle abrufen‘ mitnehmen“ und Statuszeile „nicht bei ‚Alle abrufen‘“ (guide/einstellungen.md; guide/konten.md, VW-Bank-Abschnitt um Zeile 444; fixtures.ts: `inFetchAll` an den Anmeldungen)
- Abruf: Freigabe in der App ohne Dialog, Hinweis und Punkt am Knopf „Alle abrufen“, Ablauf als Hinweis (guide/konten.md, Abschnitt Abruf/Freigabe)
- Protokoll: Änderungen je Umsatz mit Verweis, „Alle … Datensätze zeigen“, Einstellung „Einträge aufbewahren“ mit Passwort (guide/einstellungen.md, Abschnitt Protokoll; Bild des Reiters Protokoll; fixtures.ts: `activity` mit `refCount`/`refs`, `activitySettings`)
- Umsatzdetails: aufklappbarer Abschnitt „Protokoll“ (guide/umsaetze.md, Abschnitt Details; fixtures.ts: `activity` mit `kind`/`ref`)
- Datenbankmodell: Übersichtsbild hat `activity_refs` und `instance_settings` schon (für den Test nötig); Bild ansehen, `datenbank-schluessel.svg` prüfen
