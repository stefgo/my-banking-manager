# Apps für iOS

Fast der ganze Code liegt im Swift-Paket `Packages/MBMKit`. Die App darüber ist nur eine dünne Hülle.

```
MBM.xcodeproj           ein Ziel „MBM“ für iPhone und iPad (SwiftUI, ab iOS 26.1)
Apps/iOS/               Einstieg, Kamera, Brücken zu UIKit, Debug-Variablen
  iPhone/               Tabs; vorerst auch auf dem iPad
  iPad/                 Platz für ein eigenes Layout, noch ohne Code
Apps/macOS/             Platz für die Mac-App, noch ohne Code und ohne Ziel
Packages/MBMKit/        das Paket mit vier Schichten
```

| Schicht | Inhalt | kennt |
| --- | --- | --- |
| `MBMFeatures` | die Ansichten, ein Ordner je Bereich | `MBMDesign`, `MBMCore` |
| `MBMDesign` | Farben, Symbole, Beträge, Kacheln, Listen | `MBMCore` |
| `MBMCore` | Modelle, Regeln, Sitzung, Schlüsselbund, Ereignisse, `Router` | `MBMAPI` |
| `MBMAPI` | der API-Client, beim Bauen aus `contracts/server-api.yaml` erzeugt | – |

Regeln dazu:

1. `MBMCore` importiert kein SwiftUI, UIKit oder AppKit.
2. Nur `MBMCore` importiert `MBMAPI`. Ansichten sehen nur eigene Modelle (`Models.swift`).
3. Ansichten melden dem `Router`, was gewählt wurde. Die Hülle macht daraus Tabs und Stapel, später Spalten
   oder Fenster. Nur Blätter mit eigenen Schritten (Koppeln, Überweisen) führen ihren Stapel selbst.
4. Was es nur auf einer Plattform gibt, reicht die Hülle herein, etwa die Kamera. Unterschiede in einzelnen
   Modifiern stehen gesammelt in `MBMFeatures/Platform.swift`.
5. `public` ist nur, was die Apps brauchen. Zwischen den Schichten gilt `package`.

`LayerTests` prüft die Importe und die Fundstelle der Plattformabfragen. `swift test` läuft auf dem Mac und
übersetzt dabei alle Schichten; die Ansichten müssen also ohne UIKit auskommen.

Die App speichert keine Bankdaten. Im Schlüsselbund liegen nur Server-Adresse, Geräte-Token und Benutzername,
geschützt mit Face ID. Alles andere hält sie im Arbeitsspeicher.

## Voraussetzungen

- Xcode 26 oder neuer, Lizenz bestätigt (`sudo xcodebuild -license accept`)
- eine Apple-ID in Xcode (Xcode → Einstellungen → Accounts). Mit einer kostenlosen Apple-ID läuft die App
  sieben Tage, danach installierst du sie aus Xcode neu.

## Signatur einrichten

```bash
cp Signing.local.example.xcconfig Signing.local.xcconfig
```

Trage dort deine Team-ID und eine eigene Bundle-ID ein. Die Datei steht nicht im Repository.

## Bauen und starten

```bash
open MBM.xcodeproj              # Ziel „MBM“, Gerät oder Simulator wählen, ⌘R
```

Beim ersten Bauen fragt Xcode, ob es dem Plugin „OpenAPIGenerator“ vertrauen soll („Trust & Enable“). Es
erzeugt den API-Client aus dem Vertrag. Auf der Kommandozeile gibst du dafür `-skipPackagePluginValidation`
mit:

```bash
xcodebuild -project MBM.xcodeproj -scheme MBM -destination 'platform=iOS Simulator,name=iPhone 17' \
    -derivedDataPath DerivedData -skipPackagePluginValidation build
```

Immer in denselben Ordner bauen (`clients/apple/DerivedData`, von Git ignoriert): Ein leerer Ordner baut jedes Mal
alles neu, auch die Pakete.

Auf dem iPhone: Beim ersten Start fragt iOS nach dem Entwicklermodus (Einstellungen → Datenschutz &
Sicherheit → Entwicklermodus). Danach unter Einstellungen → Allgemein → VPN & Geräteverwaltung deinem
Entwicklerzertifikat vertrauen.

## Mit einem Testserver im Simulator

```bash
npm run dev:apple-server            # echter Server, temporäres Datenverzeichnis, erfundene Daten
```

Das Skript gibt zwei Kopplungslinks `mbm://pair?…` aus: einen mit Token, der beliebig oft geht (für
`MBM_PAIR`), und einen mit Code wie im Web-Client, der fünf Minuten und einmal gilt. Im Simulator wählst du
„Adresse und Code eingeben“ und trägst `http://127.0.0.1:3041` und den Code aus dem zweiten Link ein, oder du
meldest dich mit Anna und dem ausgegebenen Passwort an. Für Face ID im Simulator: Features → Face ID → Enrolled.

Zum Testserver gehört eine erfundene Bank (`scripts/apple-fake-bank.ts`), an die du gefahrlos überweist. Der
Name des Empfängers bestimmt den Ablauf:

| Empfänger | Ablauf |
| --- | --- |
| Passt fast | Name weicht leicht ab: bestätigen, dann Freigabe |
| Passt nicht | Name passt nicht: Hinweis bestätigen, dann Freigabe |
| TAN | TAN eingeben (`123456`) statt Freigabe in der App |
| Wartet | die Freigabe kommt nie: abbrechen |
| Abgelehnt | die Bank lehnt nach der Freigabe ab |
| Unbekannt | die Antwort der Bank geht verloren |
| jeder andere | Name passt, die Freigabe kommt von selbst |

Im Simulator hat die Bank schon zwei Daueraufträge und eine Terminüberweisung. Du kannst sie ändern und
löschen; Änderungen laufen nach derselben Tabelle.

Ohne Tippen im Simulator: Debug-Builds lesen beim Start diese Umgebungsvariablen (in Release-Builds fehlt der
Code dafür):

- `MBM_PAIR` koppelt mit einem Link (dem mit Token).
- `MBM_TAB` wählt den Tab (`overview`, `accounts`, `transfers`).
- `MBM_ACCOUNT` und `MBM_GROUP` öffnen im Tab „Konten“ die Umsätze des Kontos oder der Gruppe mit dieser ID,
  `MBM_BOOKING` die Details eines Umsatzes.
- `MBM_TRANSFER` öffnet im Tab „Überweisen“ das Formular (`edit`), die Prüfung mit erfundenen Angaben
  (`review`) oder den Eintrag des Verlaufs mit dieser ID. Gesendet wird dabei nichts.
- `MBM_ORDER` öffnet im Tab „Überweisen“ die Aufträge (`list`), die Details eines Auftrags (`standing:1`) oder
  Ändern und Löschen des ersten (`change`, `remove`). `change` mit `MBM_TRANSFER=review` springt zur Prüfung.
- `MBM_EXECUTION` wählt zu `review` die Ausführung (`now`, `instant`, `date`, `standing`).

```bash
xcrun simctl install booted DerivedData/Build/Products/Debug-iphonesimulator/MBM.app
SIMCTL_CHILD_MBM_PAIR='mbm://pair?…' SIMCTL_CHILD_MBM_TAB=accounts xcrun simctl launch booted local.mbm.ios
```

`local.mbm.ios` ist die Bundle-ID ohne `Signing.local.xcconfig`; mit ihr gilt die dort eingetragene.

## Version

Die App trägt die Version des Repositorys. Die Build-Phase „Version aus package.json“ liest sie beim Bauen
aus der `package.json` im Projektordner und setzt `CFBundleShortVersionString`. Von Hand pflegst du keine
Version. Eine Beta wie `0.14.0-beta.1` steht dort als `0.14.0` (Apple erlaubt nur Ziffern und Punkte); die
ganze Version steht in `MBMVersion` und erscheint in der App unter **Gerät**.

## Bilder für die Doku

Die Bilder `docs/assets/screenshots/ios-*-dark.png` entstehen im Simulator (iPhone 17, dunkel) gegen
`npm run dev:apple-server`, der im Modus für den Simulator mehr erfundene Daten anlegt als für die Tests.
Am besten in einem eigenen Simulator, dann bleibt die Kopplung deines Entwicklungs-Simulators unberührt:

```bash
xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 \
    --cellularMode active --cellularBars 4 --wifiBars 3 --dataNetwork wifi
SIMCTL_CHILD_MBM_TAB=accounts xcrun simctl launch booted local.mbm.ios
xcrun simctl spawn booted notifyutil -p com.apple.BiometricKit_Sim.pearl.match   # Face ID, sobald gesperrt
xcrun simctl io booted screenshot konten.png
sips --resampleWidth 780 konten.png --out docs/assets/screenshots/ios-konten-dark.png
```

`ios-uebersicht` entsteht mit `MBM_TAB=overview`, `ios-umsaetze` mit `MBM_TAB=accounts MBM_ACCOUNT=2`
(Haushaltskasse), `ios-ueberweisen` mit `MBM_TAB=transfers MBM_TRANSFER=review` und `ios-auftraege` mit
`MBM_TAB=transfers MBM_ORDER=list`. Die App muss dafür signiert gebaut sein (ad hoc genügt), sonst scheitert das
Koppeln am Schlüsselbund.

## Tests

```bash
npm run test:apple                  # startet den Testserver und führt swift test gegen ihn aus
swift test                          # nur die Tests ohne Server (in clients/apple/Packages/MBMKit)
```

Die Tests laufen nie gegen eine echte Installation oder eine echte Bank. In der CI führt der Workflow
`apple.yml` auf einem macOS-Runner `npm run test:apple` aus und baut die App ohne Signatur, sobald sich
`clients/apple`, `contracts/server-api.yaml` oder der Testserver ändern.

## Neue Route in der App

1. Trage die `operationId` aus `shared/src/api.ts` in
   `Packages/MBMKit/Sources/MBMAPI/openapi-generator-config.yaml` ein.
2. Lege das Modell in `MBMCore/Models.swift` (oder beim Thema) an und übersetze die Antwort in `Answers.swift`.
3. Ergänze den Aufruf in `MBMService`. Er gibt das eigene Modell zurück, nie den erzeugten Typ.

Nach Änderungen an Schemas läuft wie immer `npm run contracts`.

Ändert sich, was die App aufruft oder liest, steigt `APP_API.level` in `shared/src/appApi.ts` und mit ihm
`AppAPI.level` in `Packages/MBMKit/Sources/MBMCore/AppAPI.swift`; bricht die Änderung ältere Apps, steigt auch
`APP_API.min`. `npm run contracts:compat` vergleicht mit dem letzten Release und sagt, was fehlt
(`docs/development.md`, „Apps und Server passen zusammen“).

Enums in Antworten sind offen: Ein erzeugter Typ hat dann `value1` und `value2` statt Fällen. Binde ihn
in `MBMAPI/OpenEnum.swift` an. Im Modell steht dafür `Open<…>` mit einem eigenen Enum; frage dort `known`
(bekannter Wert oder `nil`) oder `text` ab.
