# My Banking Manager — CLAUDE.md

Selbst gehostetes Homebanking. Plan und Stand: `plans/implementation-plan.md`, alle Pläne mit
Status: `plans/README.md` (der Ordner `plans/` liegt nur lokal).
Maßgeblich für das Design ist der Web-Client selbst. Antworten an den Nutzer auf Deutsch.

## Grundregeln

- **Keine Daten über Dritte.** Keine CDNs, keine externen Schriften oder Dienste, keine Telemetrie.
  Ausnahmen: Der Server lädt das BLZ-Verzeichnis von bundesbank.de (abschaltbar). PSD2-Zugänge
  (PayPal und andere Banken ohne FinTS) laufen über Enable Banking: nur der Konnektor
  `enablebanking` spricht mit `api.enablebanking.com`, nur für Benutzer, die einen PSD2-Zugang
  einrichten, mit ihrer eigenen Anwendung; abschaltbar (`MBM_ENABLEBANKING_EMBEDDED=0` bzw. ohne
  Konnektor). Sonst kein weiterer Dienst.
- **Alle lokal gespeicherten Daten sind verschlüsselt.** Nichts Unverschlüsseltes auf die Platte,
  keine Bankdaten oder Geheimnisse in Logs. Clients speichern keine Bankdaten (auch nicht im
  Browser-Speicher). Einzige Ausnahme: reine Ansichtswerte ohne Bank- oder Personenbezug (IDs, feste
  Auswahlwerte, Ja/Nein: Breite und Klappzustände der Seitenleiste, „Verlauf“, „Infos“ und Filter der
  Umsatzliste je Konto, Gruppe, Auswahl und Kategorie, angepinnte Filter der Umsatzliste, zuletzt gezeigte
  Ansicht der Umsätze) liegen unverschlüsselt
  im `localStorage` des Browsers. Nie Namen, Beträge oder Suchtexte.
  Öffentliche Verzeichnisse ohne Bank- oder Personenbezug (BLZ-Verzeichnis der Bundesbank,
  `<dataDir>/blz.json`) liegen unverschlüsselt, lesbar formatiert.
- **Trennung:** Nur der Server speichert, nur Konnektoren sprechen mit Banken, Clients sprechen nur
  mit dem Server.
- Echte Überweisungen nie ohne den Nutzer. GitHub-Repository erst auf Ansage. Commit oder Push nur
  auf Ansage.
- Größere Änderungen: zuerst einen editierbaren Plan zeigen und freigeben lassen.

## Monorepo

`shared` (Zod-Schemas, Routenliste `src/api.ts`, Ereignisse, CSV, Symbole), `server` (Fastify 5,
better-sqlite3-multiple-ciphers, Umzug, Pino), `clients/web` (React 19, Vite, TanStack, Radix,
Tailwind 4 nur Utilities, Design-CSS in `src/styles/app.css`), `clients/apple` (Swift-Paket
`Packages/MBMKit` in Schichten: `MBMAPI` erzeugt aus `contracts/server-api.yaml`, `MBMCore` ohne SwiftUI,
`MBMDesign`, `MBMFeatures`; iOS-App in `Apps/iOS/` nur als Hülle; Regeln in `clients/apple/README.md`),
`contracts` (erzeugte OpenAPI-Datei). Details: `docs/development.md`.

## Befehle

```bash
npm run dev:server / dev:web     # Port 3040 / 5173
npm test                         # Vitest: shared, server, web
npm run typecheck && npm run lint
npm run check                    # Tests, Typprüfung, Lint und parity:check gleichzeitig (statt einzeln nacheinander)
npm run contracts                # nach jeder Änderung an shared/src/api.ts oder den Schemas
npm run screenshots              # Bilder in docs/assets/screenshots/ (scripts/screenshots/README.md)
npm run test:apple               # swift test für MBMCore gegen einen Testserver (braucht Xcode)
# iOS-App bauen: in clients/apple, immer mit -derivedDataPath DerivedData (nie ein Ordner je Sitzung), sonst
# baut Xcode alles neu; Befehl in clients/apple/README.md
npm run parity                   # Erwartungen für MBMCore aus dem Web-Client (scripts/parity/cases.ts)
```

## Muster

- Neue Route: Schema + Eintrag in `shared/src/api.ts` → `handle(...)` im Server → `call(routes.x)` im
  Client → `npm run contracts`. Schreibend: Anwendungsfall in `server/src/usecases/` mit `change()`
  (Transaktion, Protokoll, Themen; `docs/development.md`, Schichten des Servers).
- Ändert sich, was die Apps aufrufen oder lesen (Operationen in
  `clients/apple/Packages/MBMKit/Sources/MBMAPI/openapi-generator-config.yaml`): `APP_API` in `shared/src/appApi.ts`
  anheben, bei einem Bruch auch `min`, und `AppAPI.level` in MBMCore mitziehen. `npm run
  contracts:compat` vergleicht mit dem letzten Release und sagt, was fehlt (läuft in der CI).
- Neue Migration: Tabellen und Spalten in `docs/datenbankmodell.md` nachtragen (prüft
  `server/src/db/schemaDocs.test.ts`); neue Tabelle oder Fremdschlüssel auch in
  `scripts/diagrams/figures.ts`, dann `npm run diagrams` (beides gesammelt im Doku-Durchgang, siehe
  Dokumentation). Neue Tabelle mit eigener `id`:
  `INTEGER PRIMARY KEY AUTOINCREMENT` (IDs nie neu vergeben; Ausnahmen prüft `migrations.test.ts`).
- Änderungen meldet der Server per `events.changed(<topics>)`; der Client lädt diese Themen neu.
- Beträge in Cent, Daten als `JJJJ-MM-TT`. UI-Texte Deutsch, Code und Kommentare Englisch.
- Commits: Conventional Commits mit deutschem Betreff (`feat: …`, `fix(umsätze): …`), Bruch nur
  per Fußzeile `BREAKING CHANGE:`, nie `!`. Branches `main` (freigegeben) und `dev`; Releases nur
  von Hand über „Create Release“ (`docs/development.md`, Veröffentlichung).
- 4 Leerzeichen, doppelte Anführungszeichen. Eine `.tsx`-Datei mit Komponenten exportiert nur
  Komponenten.
- Tests: Server über `createTestApp()` mit temporärem Datenverzeichnis; nie echte Daten, nie eine
  echte Bank. Browser-Prüfungen gegen eine eigene Instanz mit eigenem Datenverzeichnis (nie
  `server/data`).
- Dokumentation: Seiten in `docs/` (MkDocs Material, `mkdocs build --strict`), Deutsch, in Du-Form.
  **Gesammelt, nicht je Schritt:** Doku-Seiten, Screenshots, `scripts/screenshots/fixtures.ts` und
  Diagramme nicht bei jeder Änderung nachziehen. Stattdessen je sichtbarer Änderung (oder geänderter
  API-Antwort, die eine aufgenommene Seite lädt; neuer Tabelle oder neuem Fremdschlüssel) eine Zeile
  in `.release/doku-offen.md`, mit im Commit. Der Doku-Durchgang folgt erst auf Ansage („nach
  main“, „Doku nachziehen“): Seiten, `fixtures.ts`, `npm run screenshots`, `figures.ts` und
  `npm run diagrams`, dann die Liste leeren. Ein Push auf `main` bricht ab, solange dort Punkte
  stehen (`.githooks/pre-push`). Je Commit bleiben: `npm run contracts`, `docs/datenbankmodell.md`
  bei Migrationen, `.release/next.md`.
