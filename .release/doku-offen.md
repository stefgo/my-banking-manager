<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- iPhone-App: Tab „Überweisen“ mit Formular, Prüfung, Freigabe und Verlauf, dazu „Aufträge“ mit Details, Ändern und Löschen (Seite der iPhone-App, neue Bilder ios-ueberweisen und ios-auftraege; die übrigen ios-Bilder neu, weil die Tab-Leiste jetzt drei Tabs hat)
- CI: „Check Apple Client“ läuft auf `xcode-27` statt `macos-26` (development.md, Tabelle der Workflows; kein Bild)
- Sitzungen: nach einer Serversperre verlangen zu lange unbenutzte Sitzungen und spät gekoppelte Geräte-Tokens das Passwort; je Sitzung nur eine Prüfung gleichzeitig (429); begonnene TOTP-Einrichtungen enden mit neuem Passwort, Reset und Sperre (sicherheit.md „Sperren“, operations.md „Anmeldung“; kein Bild)
- Zugang wiederherstellen, „Telefon“: Passkeys werden mit der neuen Authenticator-App entfernt (sicherheit.md „Zugang wiederherstellen“, operations.md „Passkeys“; Text auf dem Anmeldebildschirm länger, Bild prüfen)
- Anmeldung: Grenze von zehn falschen Codes je Benutzer über alle Adressen, IPv6 zählt je /64 (operations.md, Tabelle „Grenzen für Anmeldeversuche“; sicherheit.md „Anmelden“; kein Bild)
