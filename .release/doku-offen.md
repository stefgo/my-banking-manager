<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Passkeys: ausführlicherer Fehlertext ohne PRF (Hinweis auf Passwort-Manager, wo stattdessen anlegen, angelegten löschen); in operations.md bei Passkeys erwähnen, dass nicht jeder Passwort-Manager PRF kann (kein Bild)
- Übersicht: Saldo-Karte zeigt die Änderung „seit 30/90 Tagen“ statt „seit Monatsbeginn“ (guide/uebersicht.md, Kommentar in fixtures.ts; Bild uebersicht neu aufnehmen)
- Infos: Termine können statt eines Betrags den aktuellen Saldo zeigen (Umschalter im Dialog Infos; im Infos-Feld und in der Karte Termine wie ein Betrag); guide/konten.md und guide/uebersicht.md, in fixtures.ts einen Termin mit balance: true und allen Terminen balance ergänzen, Bilder mit Infos und Termine-Karte neu aufnehmen
