<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Übersicht: Kartenüberschriften leiser (Web und iOS), iOS-Karten Demnächst/Termine mit Datumskachel (Bilder uebersicht, handy-uebersicht, ios-uebersicht)
- iOS-App: Farben wie im Web-Client (Hintergrund, Karten, Listen, Nebentexte; Bilder ios-uebersicht, ios-konten, ios-umsaetze)
- Anmeldung: Grenzen je Adresse (20 Fehlversuche, 2 gleichzeitig, 8 insgesamt) und Hinweis, dass ohne `trustProxy` alle die Adresse des Proxys teilen (sicherheit.md „Anmelden“, operations.md Zeile ~104, konfiguration.md bei `trustProxy`; kein Bild)
- Docker: `MBM_LISTEN` (Port nur auf 127.0.0.1) und `cap_drop: ALL` in beiden Compose-Dateien (schnellstart.md „Hinter dem Reverse Proxy“, operations.md Docker/Netz, konfiguration.md Tabelle der Umgebungsvariablen; kein Bild)
- Entwicklung: `npm run parity` und `parity:check` (Erwartungen für MBMCore aus dem Web-Client, ParityTests; development.md beim Abschnitt Apps/Tests; kein Bild)
- Sicherung: „Jetzt sichern“ unter Einstellungen → System, `backupHours`/`backupKeep` (`MBM_BACKUP_HOURS`/`MBM_BACKUP_KEEP`), Wiederherstellen aus `backups/<Name>/` (Dateien ins leere Datenverzeichnis kopieren), Hinweis „auch auf ein anderes Gerät“ (operations.md Backup, konfiguration.md, guide/einstellungen.md System; Bild einstellungen-system mit Abschnitt „Sicherung“, fixtures.ts: Antwort von GET /api/system/backups)
- Images: signiert (cosign keyless) mit Provenance und SBOM, Prüfung mit `cosign verify <image>:<version> --certificate-identity-regexp "^https://github.com/stefgo/my-banking-manager/.github/workflows/build.yml@" --certificate-oidc-issuer https://token.actions.githubusercontent.com`, SBOM/Provenance mit `docker buildx imagetools inspect --format`; Schwachstellen-Scan (Trivy) vor dem Taggen (operations.md Abschnitt Images/Update, development.md Veröffentlichung; kein Bild)
- Sicherheit: Content-Security-Policy ohne `'unsafe-inline'`, Styles nur mit Nonce je Auslieferung (sicherheit.md „Im Netz“); dazu ein Absatz, dass Version und Build ohne Anmeldung erkennbar sind und wie man MBM davor schützt (Heimnetz, VPN, Anmeldung am Proxy); kein Bild
