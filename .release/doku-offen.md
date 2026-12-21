<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Vertrag: Antworten ohne `additionalProperties: false`, Enums in Antworten offen (`anyOf`), `OpenEnum` in MBMCore (docs/development.md, Abschnitt Apps für iOS / Vertrag)
- iOS-App: Meldung „App zu alt“, Hinweis „Server älter“ in der Übersicht, Zeile „Version“ unter Gerät (docs/guide/ios-app.md)
- Stufe der App-Schnittstelle `APP_API` (shared/src/appApi.ts): wann `level` und `min` steigen, `appApi` in `/api/status`, `info.x-mbm-app-api`, `AppAPI.level` in MBMCore (docs/development.md)
- `npm run contracts:compat`: Regeln, Basis (letzter stabiler Release-Tag, `--base`), Schritt in ci.yml (docs/development.md, Befehle und CI)
- iOS-App: Version kommt beim Bauen aus package.json (Build-Phase „Version aus package.json“, `MBMVersion` für Betas), kein `MARKETING_VERSION` mehr (clients/apple/README.md, docs/development.md)
- Swift-CI: Workflow `apple.yml` auf `macos-26` (MBMCore-Tests, Bau der App), wann er läuft, hält keinen Release auf (docs/development.md, CI; clients/apple/README.md)
