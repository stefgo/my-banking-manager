<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- iOS-App: neue Seite (Einrichtung mit Xcode, Koppeln per QR-Code, Anmelden mit Passwort, Face ID, Sperren), in mkdocs.yml aufnehmen; Bilder der App aus dem Simulator (docs/guide/, neue Seite)
- Profil: Geräte-Token mit QR-Code zum Koppeln, Geräteklasse iOS, Hinweis „Browser und Apps sperren sich“ (docs/guide/ Einstellungen/Profil, Bild einstellungen-profil, fixtures.ts)
- Sitzungssperre gilt jetzt auch für Geräte-Tokens (docs/sicherheit.md, Sperren bei Inaktivität)
- Konfiguration: profileDefaults.ios (docs/konfiguration.md, docs/operations.md)
- Entwicklung: clients/apple (MBMCore, iOS-App), npm run test:apple und dev:apple-server, Vertrag mit benannten Schemas und type-Listen statt anyOf null (docs/development.md)
