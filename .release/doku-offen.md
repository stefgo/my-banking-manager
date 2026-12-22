<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Warnung bei `http://`: iOS-App fragt vor Koppeln und Anmelden, Web-Client zeigt unter „Meine Geräte“ einen Hinweis (Seiten zur iOS-App und zum Profil, sicherheit.md; kein Bild, die Aufnahmen laufen über localhost)
- Zugang wiederherstellen, „Telefon“: Passkeys werden mit der neuen Authenticator-App entfernt (sicherheit.md „Zugang wiederherstellen“, operations.md „Passkeys“; Text auf dem Anmeldebildschirm länger, Bild prüfen)
- Anmeldung: Grenze von zehn falschen Codes je Benutzer über alle Adressen, IPv6 zählt je /64 (operations.md, Tabelle „Grenzen für Anmeldeversuche“; sicherheit.md „Anmelden“; kein Bild)
- Koppeln mit Einmalcode statt Geräte-Token: Abschnitt heißt „App koppeln (iOS)“, Code fünf Minuten und einmal gültig, Restzeit und Meldung nach dem Koppeln, Geräteliste sagt „App“ statt „Geräte-Token“, `POST /api/devices` entfällt, neu `POST /api/pairing` und `POST /api/auth/pair` (guide/ios-app.md, guide/einstellungen.md, sicherheit.md, operations.md, development.md, README.md; Bild des Profils neu)
- Fehlversuche am gesperrten Server: gesammelter Eintrag im Aktivitätsprotokoll, Zeile „sign-in failed while locked“ mit Adresse im Server-Log, auch als Quelle für CrowdSec; falscher Wiederherstellungsschlüssel wird protokolliert (operations.md „Anmeldung“, sicherheit.md; kein Bild)
- Geräte-Token „erst später koppeln“ gibt es nicht mehr: Sätze in operations.md (Zeit ohne Eingabe) und sicherheit.md (gesperrter Server) streichen
