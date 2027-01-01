# Entwicklung

## Arbeitsbereiche

| Paket | Inhalt |
|---|---|
| `shared` | Einzige Quelle für Typen und Prüfungen: Zod-Schemas, die Routenliste `src/api.ts`, Server-Ereignisse, CSV-Lesen, Beträge, Symbole und Farben, Start-Kategorien |
| `server` | Fastify 5, `better-sqlite3-multiple-ciphers`, Umzug-Migrationen, Pino |
| `connectors/fints` | FinTS-Konnektor (eigene Umsetzung nach der DK-Spezifikation) |
| `connectors/enablebanking` | Enable-Banking-Konnektor (PSD2, nur lesend), siehe „Enable Banking lokal“ |
| `connectors/vwbank` | VW-Bank-Konnektor (Online-Banking der Volkswagen Bank, nur lesend), siehe „VW Bank lokal“ |
| `clients/web` | React 19, Vite, TanStack Router/Query/Virtual, Tailwind 4 (nur Utilities), Radix, cmdk, Recharts, React Hook Form |
| `clients/apple` | Swift-Paket `Packages/MBMKit` in vier Schichten (API-Client aus dem Vertrag, Kern, Gestaltung, Ansichten) und die iOS-App in `Apps/iOS/` als dünne Hülle, siehe „Apps für iOS“ |

## VS Code

Der Ordner `.vscode/` bringt Tasks, Startkonfigurationen und Empfehlungen für Erweiterungen mit
(ESLint, EditorConfig, Vitest, Tailwind CSS).

- **Starten:** `⇧⌘B` (Task „Server + Web starten“) startet Server (Port 3040), beide Konnektoren
  und Web-Client (Port 5173) parallel, dann `http://localhost:5173` öffnen. Einzeln: „Server (dev)“,
  „FinTS-Konnektor (dev)“, „Enable-Banking-Konnektor (dev)“, „Web (dev)“.
- **Debuggen:** Unter *Ausführen und Debuggen* „Server debuggen“, „FinTS-Konnektor debuggen“,
  „Enable-Banking-Konnektor debuggen“, „Web in Chrome debuggen“ oder alles zusammen als „Server +
  Web debuggen“. Haltepunkte in `server/src`, `connectors/*/src` und `clients/web/src` greifen.
- **Weitere Tasks:** „Tests“, „Typecheck + Lint“, „Contracts erzeugen“; Tests auch über die
  Vitest-Erweiterung.
- Aus VS Code gestartet lauscht der Server nur auf `127.0.0.1`. Daten liegen in `server/data`.

### FinTS-Konnektor lokal

Die FinTS-Produkt-ID gehört in die Datei `.env` im Projektordner. Git ignoriert diese Datei, und
`docker compose` liest sie ebenfalls. Vorlage: `.env.example`. Wer selbst baut oder
weiterentwickelt, braucht nach den Registrierungsbedingungen eine eigene Produkt-ID (fints.org).

```bash
cp .env.example .env && chmod 600 .env   # dann MBM_FINTS_PRODUCT_ID=… eintragen
npm run dev:fints                        # oder Task „FinTS-Konnektor (dev)“
```

Lokal lauscht der Konnektor auf `.run/fints.sock` im Projektordner. Auch dieser Ordner ist von Git
ausgeschlossen. Server und Konnektor bekommen den Pfad über ihre Dev-Skripte und die
VS-Code-Konfigurationen. Ein eigenes `MBM_FINTS_SOCKET` hat Vorrang. Ohne Produkt-ID startet der
Konnektor trotzdem, spricht aber keine Bank an. In diesem Fall zeigen die Einstellungen einen
Hinweis.

Ohne eigenen Konnektor-Prozess geht es auch: `npm run dev:full` statt `dev:server` und `dev:fints`
lädt den Konnektor wie im Image `mbm-server-full` in den Server (`MBM_FINTS_EMBEDDED=1`). Die
Produkt-ID kommt dann ebenfalls aus der `.env`.

Ob eine Bank erreichbar ist und was sie anbietet, zeigt `bank-info`. Es braucht keine Zugangsdaten
und speichert nichts:

```bash
npm run bank-info -w connectors/fints -- <BLZ> <FinTS-Adresse>
```

Antwortet eine Bank anders als erwartet, schreibt der Konnektor mit `MBM_FINTS_TRACE=1` (in `.env`,
dann Konnektor neu starten) zu jeder Nachricht eine Zeile auf stderr: Segmente mit Version,
Rückmeldecodes und die Form der UPD (Anzahl Konten, ob Kontonummer/IBAN vorhanden). Inhalte wie
Namen, Nummern, Beträge oder Rückmeldetexte erscheinen nicht.

Auch ohne Trace landet im Log je eine Zeile, wenn eine Zahlung als „Ausgang unbekannt“ endet:

- Der **Konnektor** schreibt auf stderr den Schritt und die Rückmeldecodes der letzten Antwort, etwa
  `[fints] payment outcome unknown: step=after_poll HIRMG=0010 HKVPP=3094 HKTAN=3076 polls=1 vopId=yes`.
  Die Schritte (`OutcomeUnknownStep` in `dialog/errors.ts`) sind `send`, `vop_poll`, `after_poll`,
  `confirm_send`, `after_confirm`, `no_vop`, `deletion` und `approval`. Bei einer verlorenen Antwort
  steht statt der Codes die Art des Fehlers, etwa `transport:timeout`.
- Ein **interner Fehler** des Konnektors kommt als `[fints] internal error:` mit Fehlerklasse und den
  ersten Stellen im Code, nie mit der Fehlermeldung.
- Der **Server** warnt mit `transfer outcome unknown`, der ID der Überweisung, ihrem letzten Zustand
  (`step`) und der Ursache (`cause`, etwa `connector:outcome_unknown`).

Namen, IBAN, Beträge und Rückmeldetexte stehen darin nie. `bank-info` zeigt die Parameter der
Empfängerüberprüfung (HIVPPS) einzeln, darunter die Art der Lieferung, an der sich zeigt, ob die
Bank das Ergebnis erst auf Nachfrage liefert.

Was die Bank zu einem Umsatz geliefert hat, gibt jeder Konnektor in `raw` mit (`ConnectorRaw`:
`format` und `data`; `fints`: `mt940`, `camt`, `kku`; `enablebanking`: der Umsatz der API; `vwbank`:
der Eintrag aus `CashflowList`). Der
Server legt es unverändert in `transactions.raw` ab, beim CSV-Import die Zeile der Datei
(`services/rawdata.ts`), und wertet es nie aus. Zu sehen ist es in den technischen Werten eines
Umsatzes. Was der Server braucht, kommt als eigenes Feld, etwa die Marken `declined`, `refund` und
`transfer` oder die Fähigkeit `restatesBookings` eines Kontos.

### Enable Banking lokal

Der Konnektor `connectors/enablebanking` spricht PSD2 über Enable Banking (Routen `/v1/psd2/…` des
Konnektor-Vertrags). Er ist zustandslos wie `fints`: Application-ID und privater Schlüssel kommen
bei jedem Aufruf vom Server, die Sitzung der Freigabe steht im versiegelten Konnektor-Zustand.
`npm run dev:enablebanking` startet ihn auf `.run/enablebanking.sock`, wo ihn `npm run
dev:server` erwartet; `dev:full` bettet ihn ein. Images: `mbm-enablebanking` (allein, über den
Socket) und eingebaut in `mbm-server-full`.

- **Server:** Ein PSD2-Zugang ist ein Bankzugang mit `connector = 'psd2'`; `aspsp` und `country`
  stehen in `psd2_connections` statt BLZ und FinTS-Adresse in `fints_connections`. Mit der Bank
  spricht der Konnektor `enablebanking`. In der API ist ein Zugang eine Union über `kind` mit dem
  Teil `fints` oder `psd2`, ebenso die Anmeldung. Das Login hält Application-ID und Schlüssel
  versiegelt in `sealed_credentials`, die Sitzung im Konnektor-Zustand und die Freigaben in
  `bank_consents`. Routen: `psd2Banks`, `createPsd2Connection`, `setPsd2Login`,
  `startConsent`, `completeConsent` (`routes/bank.ts`). Die Rückleitung geht nur auf
  `/bank-callback` der eigenen Adresse oder auf `https://localhost/bank-callback`. Eine offene
  Freigabe lebt 15 Minuten im Arbeitsspeicher, einmal verwendbar, nur für ihren Benutzer.
- **Abruf** (`services/sync.ts`): dieselben Schritte über `psd2Accounts`, `psd2Balances` und
  `psd2Transactions`, mit IP-Adresse und Browserkennung des Nutzers (PSU). `consent_expired` setzt
  das Login auf `consent_needed`. FinTS-Schritte lehnen einen PSD2-Zugang ab (`not_fints`).
- **Tests:** `server/src/psd2.test.ts` bettet den echten Konnektor ein, gegen das simulierte
  Enable Banking aus `@mbm/connector-enablebanking/testing`.

- `src/mapping.ts`: Konten, Salden und Umsätze aus den Antworten von Enable Banking (Kontoart aus
  `cash_account_type`, `OTHR` wird Girokonto; Buchungstag notfalls aus `transaction_date`;
  Vorzeichen aus `credit_debit_indicator`; geplante Umsätze fallen weg; andere Währungen als die des
  Kontos werden gezählt, nicht übernommen). Abgelehnte (`RJCT`) und abgebrochene (`CNCL`) Zahlungen
  kommen als gebuchte Umsätze mit der Marke `declined` (`rejected` / `cancelled`); der Server legt
  sie in der Spalte `declined` ab und nimmt sie in den Fingerabdruck auf. Erstattungen (`sub_code`
  `REFUND`) tragen die Marke `refund` (Spalte `refund`, nicht im Fingerabdruck). Der Konnektor
  paart Zahlung und Erstattung nicht; das macht der Zuordner im Server.
- **Zuordner, Herkunft von Zahlungen** (`shared/src/funding.ts`, `services/funding.ts`): Nach jedem
  Abruf, vor den Regeln, die anlegen oder verknüpfen, entscheidet der Server je Konto mit Saldo der
  Bank, woher das Geld einer Zahlung kam: Kredit („Später bezahlen“, die Rückzahlung belegt ihn),
  Guthaben, Abbuchung, eine andere Quelle oder erstattet mit offener Herkunft. Er paart dazu Erstattungen mit Zahlungen
  und Rückzahlungen mit Käufen, unscharf über Merkmale mit Punkten (naiver Bayes mit Startwissen).
  Daraus folgen im selben Konto ein Kredit (Umsatzart „Kredit“) oder Ausgleiche (Umsatzart
  „Ausgleich“, Gegenseite des Umsatzes, ohne Kategorie; sie zählen nie in Auswertungen), verknüpft mit ihrem Umsatz
  und als Rolle `entry` in `funding_decision_members` mit ihrer Entscheidung in `funding_decisions`. Ohne Hinweis bucht er,
  was der feste Ausgleich von 0033 gebucht hat: jede abgelehnte Zahlung und jede Erstattung
  ausgeglichen. Was der Benutzer entschieden hat, bleibt; was er löscht oder trennt, kommt nicht
  wieder und zählt als Korrektur. Eigene Entscheidungen ändert ein neuer Lauf nur, wo sie unter
  „möglich“ fallen und die neue die Schwelle erreicht, sonst markiert er sie (`stale`). Aus
  Korrekturen und, nach der Ruhezeit mit Gewicht 0,25, aus stehen gelassenen Entscheidungen lernt er.
- **Nachträglich geändert:** PayPal meldet eine Zahlung erst als gebucht und nach einer Erstattung als
  abgelehnt, mit derselben Transaktionsnummer (`bank_reference`). Der Konnektor setzt für
  PayPal-Konten die Fähigkeit `restatesBookings`. Der Server erkennt Umsätze solcher Konten an der
  Transaktionsnummer statt am Inhalt: Ihr `fingerprint` ist `r:` und ein Hash der Nummer, ohne
  laufende Nummer. Ein früher nach Inhalt gespeicherter Umsatz mit derselben Nummer bekommt beim
  nächsten Abruf diesen Fingerprint und behält ID, Kategorie und Lesestatus. Bei jedem Treffer
  übernimmt der Server die Marken (abgelehnt, storniert, Erstattung) und `raw`. Betrag und Tag
  bleiben, eine Marke, die nicht mehr kommt, bleibt auch. Umsätze ohne Nummer erkennt er weiter am
  Inhalt. Solche Konten ruft der Server jedes Mal ab ihrem ältesten Bank-Umsatz ab; der Konnektor
  fragt mit `strategy=longest` und lässt aus, was davor liegt.
- `src/testing/`: ein simuliertes Enable Banking für die Tests von Konnektor und Server.
- Ohne Startdatum, und immer bei Konten mit `restatesBookings`, holt `psd2Transactions` mit
  `strategy=longest` so weit zurück, wie die Bank erlaubt (PayPal: zwei Jahre).

Für `eb-info` braucht es eine eigene Anwendung im Control Panel von Enable Banking
(Production, Restricted Mode, mit dem eigenen Konto verknüpft). Application-ID und Pfad des
privaten Schlüssels gehören in die `.env`; ein relativer Pfad gilt ab dem Projektordner. Am besten
liegt die `.pem`-Datei außerhalb des Repositorys (nur für dich lesbar, `chmod 600`). Liegt sie doch
im Projektordner, schließt die `.gitignore` sie aus (`*.pem`).

```bash
MBM_EB_APP_ID=…                                   # in .env
MBM_EB_KEY=/pfad/zur/<application-id>.pem         # in .env
npm run eb-info -w connectors/enablebanking -- banks DE
npm run eb-info -w connectors/enablebanking -- probe PayPal DE
```

- `banks` listet die Banken eines Landes, die Enable Banking anbietet (öffentliche Angaben).
- `probe` holt eine Freigabe bei der Bank: Adresse öffnen, freigeben, danach die Adresse aus der
  Adresszeile einfügen. Die Seite hinter der Rückleitung muss dafür nicht laden. Danach zeigt das
  Werkzeug Konten, Salden und Umsätze **nur als Form**: Felder, Art (Text, Datum, Dezimalzahl),
  Längen, wie oft sie vorkommen. Werte zeigt es nur bei Codes wie Status, Währung oder
  Buchungscode. Je Konto folgt eine Auswertung (`tools/analysis.ts`), ebenfalls ohne Namen,
  Beträge, Daten oder Referenzen: Arten der Buchungen und ihrer Gegenseite, Buchungen mit gleichem
  Betrag und ihr Abstand, ob der Saldo nach „Guthaben zuerst“ aufgeht (`tools/balanceRun.ts`; der
  Server rechnet so nicht mehr), „Später bezahlen“ und abgelehnte Zahlungen. Käufe mit „Später
  bezahlen“ findet der Zuordner aus `shared/src/funding.ts`, wie im Server; die Auswertung zählt
  seine Fälle je Herkunft und Stufe. Am Ende beendet es die Sitzung. Es speichert nichts.
- Optional: `MBM_EB_REDIRECT_URL` (Standard `https://localhost/bank-callback`, muss in der Anwendung
  eingetragen sein), `MBM_EB_DAYS` (Standard 90), `MBM_EB_STRATEGY=longest` (so weit zurück, wie die
  Bank erlaubt).

`paypal-info` wertet die **schon gespeicherten** Buchungen einer Instanz aus: wie PayPal in den
Girokonten und Kreditkarten (FinTS) erscheint, die MBM abruft.

```bash
npm run paypal-info -w server -- --data data      # data gilt ab server/, also server/data
```

- Das Werkzeug fragt nach Benutzername und Passwort (das Passwort ohne Anzeige). Es öffnet
  `mbm.db` **nur lesend** (`openDatabaseReadOnly`: ohne Migration, `query_only`) und schreibt
  nichts, auch keine Datei. Der Server darf dabei laufen.
- Die Auswertung (`server/src/tools/paypalAnalysis.ts`) zeigt nur Anzahlen, Tagesabstände, Anteile
  und IDs von Konten und Regeln, nie Namen, Händler, Beträge, Daten, IBANs, Mandate oder
  Referenzen. In den vorgeschlagenen Suchen steht höchstens die öffentliche IBAN von PayPal.
- Sie zeigt:
  - je Konto die Herkunft der Buchungen (Abruf, CSV-Import, von Hand) mit Zeitraum, bei PayPal
    dazu importierte Buchungen neben abgerufenen über denselben Betrag (mögliche Doppelte, etwa
    wegen des UTC-Tags) und wo PayPals „Typ“ in importierten Buchungen steht (Buchungstext oder
    Zweck)
  - welche Merkmale die Lastschriften von PayPal im Girokonto finden (Gläubiger-ID, IBAN, Name,
    `PP.….PP` im Zweck) und wie PayPal auf der Karte erscheint
  - ob Händler und Betrag zu einer PayPal-Zahlung passen und mit welchem Abstand in Tagen
  - wie die Rückzahlungen von „Später bezahlen“ abgebucht werden
  - wohin Erstattungen gehen
  - was schon verknüpft ist und welche Regeln diese Buchungen als erste treffen
  - zu welchem PayPal-Konto jedes Mandat und jede Kreditkarte gehört (bei mehreren PayPal-Konten)
  - was bei den als abgelehnt gemeldeten Zahlungen liegt: eine Erstattung über denselben Betrag
    danach, eine gebuchte Zahlung über denselben Betrag (neuer Versuch oder Doppelte), beides oder
    keins; dazu eine Belastung gleichen Betrags im Girokonto oder auf der Karte und die Kategorie
  - wie viele abgelehnte Zahlungen und Erstattungen ausgeglichen sind und ob eine
    PayPal-Transaktionsnummer in einem Konto doppelt vorkommt
  - was der Zuordner für die Herkunft von Zahlungen (`shared/src/funding.ts`) entscheiden würde:
    Fälle, Herkunft und Stufe der Sicherheit, Paarungen von Rückzahlung und Kauf mit Abstand in
    Tagen, Paarungen von Erstattung und Zahlung, und je Buchung der Vergleich mit den heutigen
    Ausgleichen (bleibt, wird Kredit, entfällt, neu); dazu der letzte Abruf jedes PayPal-Kontos
- Buchungen, die MBM selbst angelegt hat (Gegenbuchungen, Ausgleiche), zählt sie für sich und nicht
  zu den Buchungen von PayPal.
- Am Ende schlägt sie die Suchen der Vorlage-Regeln und eine Wartezeit vor.
- Zeitfenster und Stichwörter stehen als Konstanten oben in `paypalAnalysis.ts`.
- Die Ausgabe vor dem Weitergeben ansehen.

`db-check` zählt, was die Neuordnung der Datenbank in jedem ihrer Schritte übernimmt und welche
Zeilen sich widersprechen (etwa eine Gegenbuchung, die nicht zurückzeigt, oder eine Erstattung in
zwei aktiven Entscheidungen des Zuordners). Es gilt für den Stand nach `0037` und lehnt ältere und
neuere Datenbanken ab.

```bash
npm run db-check -w server -- --data data         # data gilt ab server/, also server/data
```

- Anmeldung und Öffnen wie bei `paypal-info`: nur lesend, ohne Migration, es schreibt keine Datei.
  Beide Werkzeuge teilen sich `server/src/tools/cli.ts`.
- Die Ausgabe (`server/src/tools/dbCheck.ts`) enthält nur Anzahlen, keine Namen, Beträge, Daten,
  Texte oder Kennungen. Mit `!` markiert sind Widersprüche, für die eine Migration eine Regel
  braucht.

`db-compare` prüft vor einer Beta, ob die Migrationen der Neuordnung (alle nach `0037`) mit deinen
echten Daten tun, was sie sollen. Es führt sie an einer Kopie im Arbeitsspeicher aus und vergleicht
den Stand vorher und nachher. Wie `db-check` nimmt es nur Datenbanken mit dem Stand nach `0037` an.

```bash
npm run db-compare -w server -- --data data       # data gilt ab server/, also server/data
```

- Anmeldung und Öffnen wie bei `db-check`, nur lesend. Die Kopie liegt entschlüsselt nur im
  Arbeitsspeicher des Werkzeugs und endet mit ihm. Eine Kopie des Datenverzeichnisses von Hand
  brauchst du nicht, die Datenbank bleibt unverändert.
- Verglichen werden jede Tabelle, die es vorher und nachher gibt, auf den Spalten, die beide haben,
  und die Buchungen je Konto. Außerdem alles, was umgezogen ist: Anzahl und Summe der Buchungen je
  Konto, der Abrufzustand, die Bank jedes Bankzugangs, die Zustimmungen bei der Bank, Beteiligte und
  verworfene Teile jeder Entscheidung des Zuordners, die Verknüpfungen jeder Buchung und jede Regel.
- Ein Verweis auf eine Buchung, die es nicht mehr gibt, zählt als keiner: MBM hat ihn nie gezeigt.
- Die Ausgabe (`server/src/tools/dbCompare.ts`) nennt je Bereich „gleich“ oder die Anzahl der
  Abweichungen, wo nötig je Konto, mit der internen Nummer, die MBM dem Konto gibt. Namen, Beträge,
  Daten und Texte gibt sie nicht aus. Abweichungen dort, wo `db-check` einen Widerspruch mit `!`
  meldet, sind erwartet: Die Migration löst ihn nach ihrer Regel auf.

`server/tsconfig.json` leitet `better-sqlite3-multiple-ciphers` per `paths` auf dessen `index.d.ts`
um, weil das Paket seine Typen nicht über `exports` angibt. tsx würde diese Umleitung auch zur
Laufzeit anwenden und die Typdatei laden; deshalb nutzen das Dev-Skript und der Debugger
`server/tsconfig.dev.json` ohne `paths`.

### VW Bank lokal

Der Konnektor `connectors/vwbank` liest Tages- und Festgeld der Volkswagen Bank über die
JSON-Schnittstelle ihres Online-Bankings (`services.banking.volkswagenbank.de`), ohne Browser und
nur lesend. `npm run dev:vwbank` startet ihn auf
`.run/vwbank.sock`, wo ihn `npm run dev:server` erwartet; `dev:full` bettet ihn ein. Images:
`mbm-vwbank` (allein, über den Socket) und eingebaut in `mbm-server-full`.

- **Vertrag:** Routen `/v1/web/accounts`, `/v1/web/balances`, `/v1/web/transactions` und
  `/v1/web/close`, dazu `operation` und `cancelOperation` für die Freigabe. Ein Zugang heißt im
  Vertrag „Web-Zugang“ mit `site` (`vwbank`); ein weiterer Web-Konnektor braucht keine neue
  Zugangsart. Für Zahlungen und Aufträge gibt es keine Web-Route.
- **Nur lesend, dreifach:** keine Schreibrouten; alle Konten melden jede Schreibfähigkeit mit
  `false`; der HTTP-Client (`src/http.ts`) lässt nur die acht Aufrufe der Positivliste `ALLOWED`
  zu, ohne Weiterleitungen (`redirect: "manual"`), und wirft bei jedem anderen, bevor das Netz
  erreicht ist. Ein Test prüft die Liste.
- **Anmeldung** (`src/login.ts`): Benutzername und Passwort, dann Freigabe in der App (PushTAN,
  entkoppelt), dann die Sitzung. Die Sitzung ist ein Token im Header `Authorization`, keine
  Cookies. Der erste Aufruf eines Abrufs antwortet mit `approval`; der Server fragt über
  `operation` nach. Die offene Sitzung hält der Konnektor im Speicher (`src/store.ts`), an den
  Login gebunden (Hash aus Benutzername und Passwort) und dem Server nur über einen Zufallsschlüssel
  im `state` genannt; `webClose` meldet sie ab, sonst endet sie nach drei Minuten ohne Nutzung.
- **Server:** Ein Web-Zugang ist ein Bankzugang mit `connector = 'web'` und einer Zeile in
  `web_connections` (`site`). Routen `createWebConnection` und `setWebLogin` (`routes/bank.ts`);
  `sealed_credentials` hält `{ userName, password }`. Der Abruf (`services/sync.ts`) läuft über
  `webAccounts`, `webBalances` und `webTransactions` mit einer Freigabe je Lauf und meldet am Ende
  mit `webClose` ab; ein Abruf nur der Aufträge lässt Web-Zugänge aus.
- **Abbildung** (`src/mapping.ts`): Tage der Bank sind UTC-Zeitpunkte der Mitternacht in Berlin
  (`src/berlin.ts`), Beträge Dezimaltexte (`CreditAmount`/`DebitAmount`), Verwendungszweck nur aus
  `PaymentNotes[].Text`, Kontoart `savings`. Antworten prüft `src/schemas.ts` mit Zod; passt eine
  nicht, endet der Aufruf mit `site_changed` und nennt Aufruf und Feld, nie einen Wert.
- **Tests:** `src/testing/` ist eine nachgebaute Bank in der Form der echten, mit erfundenen Daten.
  `server/src/vwbank.test.ts` bettet den echten Konnektor gegen sie ein.

Gegen die echte Bank gibt es nur ein Werkzeug, und nur von Hand:

```bash
npm run vwbank-probe
```

- Es fragt nach Benutzername und Passwort (das Passwort ohne Anzeige), wartet auf die Freigabe in
  der App, liest Kontenliste und Umsätze und meldet sich ab. Es zeigt **nur die Form** der Antworten
  (Felder, Art, Längen; Werte nur bei Codes wie `Category` oder `PaymentNotes[].Type`) und ob der
  Konnektor sie lesen kann, bei einer abgelehnten Antwort die Namen der Header und die Form des
  Inhalts. Es speichert nichts. Optional `MBM_VWBANK_DAYS` (Zeitraum, Standard 365).

## Die Routenliste ist der Vertrag

Jede Route steht genau einmal in `shared/src/api.ts` mit Methode, Pfad, Zugriff (`none`, `unlocked`,
`user`, `session`) und den Schemas für Parameter, Abfrage, Body und Antwort. `user` verlangt eine
Anmeldung, deren Sitzung nicht nach Inaktivität gesperrt ist; `session` lässt auch eine gesperrte
Sitzung zu (nur `me`, Abmelden und Sitzung sperren). `login` hat den Zugriff `none`: Die Anmeldung
öffnet auch den gesperrten Server und die gesperrte Sitzung (`Vault.attempt` in `server/src/vault.ts`).

- Der Server registriert seine Handler mit `handle(app, ctx, routes.x, …)` (`server/src/http/route.ts`).
  Eingaben werden gegen die Schemas geprüft; außerhalb von Produktion auch die Antwort.
- Der Web-Client ruft ausschließlich `call(routes.x, { params, query, body })` auf (`clients/web/src/lib/api.ts`).
- `npm run contracts` schreibt daraus `contracts/server-api.yaml`; CI prüft mit `contracts:check`,
  dass die Datei aktuell ist. Zwei Schreibweisen dort sind für den Swift-Generator der App gewählt:
  Felder, die `null` sein dürfen, stehen als `type: [T, "null"]` (nicht `anyOf` mit `null`), und Konto,
  Gruppe, Umsatz, Kategorie, Abruf und `Me` sind benannte Schemas unter `components` (`.meta({ id })` im
  Zod-Schema), damit Swift je einen Typ statt einer Kopie je Route bekommt. Antworten schreibt es
  nachsichtig, damit ältere Apps neuere Server lesen (siehe
  [Apps und Server passen zusammen](#apps-und-server-passen-zusammen)).

Eine neue Route ist damit: Schema und Eintrag in `api.ts`, Handler im Server, Aufruf im Client,
`npm run contracts`. Dazu gehört immer das [Recht](#rechte), das sie braucht. Nutzt die App sie, kommt die Stufe der App-Schnittstelle dazu (unten).


## Apps für iOS

`clients/apple` enthält das Swift-Paket `Packages/MBMKit` und die iOS-App in `Apps/iOS/` (Xcode-Projekt mit
synchronisiertem Ordner). Fast alles liegt im Paket, in vier Schichten: `MBMFeatures` (Ansichten) über
`MBMDesign` (Farben, Symbole, Bausteine) über `MBMCore` (Modelle, Regeln, Sitzung, `Router`) über `MBMAPI`.
Die App ist nur die Hülle mit Einstieg, Tabs, Kamera und Brücken zu UIKit. Für ein eigenes iPad-Layout und
eine Mac-App gibt es die Ordner `Apps/iOS/iPad/` und `Apps/macOS/`, noch ohne Code.

`MBMAPI` ist der API-Client, den `swift-openapi-generator` beim Bauen aus `contracts/server-api.yaml` erzeugt.
Welche Routen er enthält, steht in `Packages/MBMKit/Sources/MBMAPI/openapi-generator-config.yaml`. Nur
`MBMCore` kennt ihn und übersetzt seine Antworten in eigene Modelle; `LayerTests` prüft das. Die Schritte für
eine neue Route und alle Regeln der Schichten stehen in der
[README](https://github.com/stefgo/my-banking-manager/blob/main/clients/apple/README.md#neue-route-in-der-app).

- **Anmeldung:** Die App schickt ein Geräte-Token als `Authorization: Bearer`, ohne `Origin`. Gekoppelt
  wird über `mbm://pair?server=…&code=…` (`shared/src/pairing.ts`), das der Web-Client als QR-Code
  zeigt: `startPairing` erzeugt den Code, `pair` tauscht ihn gegen das Token. Ohne QR-Code geht es mit `login` und `client: "ios"`.
- **Speicher:** Nur Server, Token und Benutzername im Schlüsselbund (`.userPresence`, nur dieses
  Gerät). `URLSession` ohne Cache und Cookies; Bankdaten nur im Arbeitsspeicher.
- **Sperren:** `423 session_locked`, `423 locked` und `401 signed_out` führen zu eigenen Bildschirmen.
  Jede Sperre leert `BankData` (`clear`); Antworten auf Anfragen von davor verwirft es über seinen Zähler
  `generation`. Nur `theme` bleibt, für die Sperrseite.
  Eingaben meldet die App höchstens einmal pro Minute als `{"type":"active"}` über den WebSocket.
- **Tests:** `npm run test:apple` startet einen Server mit temporärem Datenverzeichnis und erfundenen
  Daten (`scripts/apple-test-server.ts`) und führt `swift test` gegen ihn aus. `npm run dev:apple-server`
  lässt ihn für den Simulator laufen; Debug-Builds koppeln über die Umgebungsvariable `MBM_PAIR`.
- **Gleiche Ergebnisse wie im Web-Client:** Beträge, Daten, Zeiträume, Saldoverlauf, Prognose und
  Kontogruppen rechnet MBMCore in Swift nach. `npm run parity` ruft dafür die Funktionen des Web-Clients
  mit erfundenen Eingaben auf (`scripts/parity/cases.ts`) und schreibt die Ergebnisse nach
  `Packages/MBMKit/Tests/MBMCoreTests/Fixtures/parity/`; `ParityTests.swift` erwartet dieselben. Änderst du eine dieser
  Funktionen im Web-Client, führst du `npm run parity` aus und ziehst MBMCore nach.
  `npm run parity:check` prüft, ob die Dateien aktuell sind; es läuft in `npm run check` und in der CI.
- **Signatur:** Team-ID und Bundle-ID stehen in `Signing.local.xcconfig`, die nicht im Repository
  liegt (Vorlage `Signing.local.example.xcconfig`).
- **Version:** Die App trägt die Version des Repositorys. Die Build-Phase „Version aus package.json“
  liest sie beim Bauen aus der `package.json` im Projektordner, die der Release fortschreibt, und setzt
  `CFBundleShortVersionString`; ein `MARKETING_VERSION` gibt es nicht. Dort sind nur Ziffern und Punkte
  erlaubt: Eine Beta (`0.14.0-beta.1`) steht dort als `0.14.0`, ganz im eigenen Schlüssel `MBMVersion`,
  den die App unter **Gerät** zeigt.
- **CI:** `apple.yml` führt auf einem macOS-Runner `npm run test:apple` aus und baut die App ohne
  Signatur, wenn sich `clients/apple`, `contracts/server-api.yaml` oder der Testserver ändern. Er gehört
  nicht zur Kette der Releases, die nur Server-Images ausliefern.

Bauen, Installieren und Bilder für die Doku: [clients/apple/README.md](https://github.com/stefgo/my-banking-manager/blob/main/clients/apple/README.md).

### Apps und Server passen zusammen

Die App läuft nicht im Gleichschritt mit dem Server: Sie wird von Hand gebaut, der Server bekommt sein
Image unabhängig davon. Drei Dinge halten beide zusammen.

**Nachsichtig lesen.** `scripts/contracts.ts` schreibt Antworten ohne `additionalProperties: false`, sonst
lehnt der erzeugte Swift-Client jedes unbekannte Feld ab. String-Enums in Antworten stehen offen als
`anyOf` aus dem Enum und `string`. Swift macht daraus eine Struktur mit dem bekannten Wert (`value1`)
und dem Text (`value2`). `OpenEnum` bindet sie an, und in den Modellen von MBMCore steht dafür `Open<…>`
(`known`, `text`). Ein Wert, den die App noch nicht kennt, kommt so als Text an: ein unbekanntes Symbol als Kreis, eine unbekannte
Kartenart fällt aus der Übersicht. `null` in einem `anyOf` versteht der Generator nicht, er ließe die
Eigenschaft weg. Ein Enum, das `null` sein darf, steht deshalb offen ohne `null` und ist nicht Pflicht;
`null` liest Swift dann als fehlend. Anfragen bleiben, wie sie sind, der Server prüft sie mit Zod.

**Stufe der App-Schnittstelle.** `APP_API` in `shared/src/appApi.ts` hat zwei Zahlen:

- `level` steigt mit jeder Änderung an dem, was die Apps aufrufen oder lesen (die Operationen in
  `clients/apple/Packages/MBMKit/Sources/MBMAPI/openapi-generator-config.yaml`), auch wenn sie nichts bricht.
- `min` ist die niedrigste Stufe, die der Server noch bedient. Sie steigt auf `level`, wenn eine Änderung
  ältere Apps bricht.

Beide steigen höchstens einmal je Release. Der Vertrag führt die Stufe als `info.x-mbm-app-api`, der
Server schickt sie in `GET /api/status` als `appApi`. Das Feld ist dort optional, weil Server von vor der
Stufe es nicht senden (sie zählen als Stufe 0); diese Antwort liest die App von jedem Server und wächst
deshalb nur um optionale Felder. In MBMCore steht die Stufe, für die die App gebaut ist, als
`AppAPI.level`; ein Test vergleicht sie mit dem Vertrag. Liegt sie unter `min`, zeigt die App **App zu
alt** (Phase `appOutdated`); liegt sie über `level`, weist sie darauf hin, dass der Server älter ist, und
läuft weiter.

**Prüfung in der CI.** `npm run contracts:compat` vergleicht den Vertrag mit dem des letzten stabilen
Release-Tags (`--base <ref>` für einen anderen Stand), für die Operationen der Apps von heute und von
damals:

| Wo | Bricht ältere Apps |
|---|---|
| Antworten | Pflichtfeld fällt weg oder wird optional, Typ wird breiter (auch neu `null`), neuer Wert in einem geschlossenen Enum, neue Alternative einer Union |
| Anfragen | Feld oder Parameter wird Pflicht, Typ oder Enum wird enger, `null` fällt weg, Grenzen werden enger (`minimum`, `maxLength` und so weiter) |
| Operation | fällt weg, ändert Pfad oder Methode, verliert ihre Antwort |

Neue Felder und neue Werte offener Enums brechen nichts. Ändert sich etwas, ohne zu brechen, muss
`level` über dem des Release liegen; bricht es, auch `min`. Die Meldung nennt Operation, Stelle und Regel.
Ältere Verträge schreiben `null` und Konstanten anders (`anyOf` mit `null` bzw. mit `const`); die Prüfung
liest beides als dieselbe Form. Die Logik steht in `scripts/contractCompat.ts`, getestet mit
von Hand geschriebenen Verträgen. Grenze: Eine App, die zwischen zwei Releases aus `dev` gebaut wurde,
erfährt nichts von einem späteren Bruch im selben Zyklus.

## Antworten der Konnektoren

- **Verluste melden:** `transactions` nennt mit `unreadable` die Zahl der Umsätze, die der Konnektor nicht lesen konnte, und
  mit `incomplete`, dass nur ein Teil ankam. Bei `incomplete` behält der Server die vorgemerkten Umsätze und holt den
  Zeitraum beim nächsten Abruf noch einmal. Der FinTS-Konnektor folgt höchstens 500 Fortsetzungen; was danach
  fehlt, gilt als unvollständig.
- **Tage außerhalb des Kalenders:** Banken nennen etwa den 30. Februar als Wertstellung. `shared/src/dates.ts` macht daraus
  den letzten Tag des Monats.
- **Obergrenze:** Antworten von außen liest jeder Konnektor mit `readAnswer` (`shared/src/readAnswer.ts`), nie mit
  `text()` oder `arrayBuffer()`. Welche Adressen der FinTS-Konnektor ablehnt, steht in `transport/address.ts`.

## Log

`server/src/logRedact.ts` entfernt Felder wie `pin`, `password` und `credentials` auf fünf Ebenen aus jeder Zeile. Das ist
nur eine zweite Schutzschicht: Geheimnisse und Bankdaten gehören gar nicht erst in einen Aufruf des Loggers. `code`
entfernt es nur eine Ebene tief, weil Fehlercodes für die Diagnose nötig sind.

## Ereignisse

Der Server meldet Änderungen über den WebSocket `/api/events` (`shared/src/events.ts`):
`changed` mit Themen (`accounts`, `transactions`, …), `profile`, `locked`, `signed_out`. Der Web-Client
lädt die betroffenen Abfragen neu (`clients/web/src/lib/socket.ts`).

Fehlt die Verbindung fünf Sekunden, setzt `socket.ts` den Zustand in `lib/serverConnection.ts`; `shell/Gate.tsx` zeigt
dann den Hinweis über der stehenden App, ebenso wenn `useStatus` scheitert, obwohl schon eine Antwort da ist.
`reconnect()` verbindet sofort. Nach dem Abmelden und Sperren gilt der Zustand nicht.

## Schichten des Servers

```text
routes/ → usecases/ → services/ → db/
```

- **`routes/`** registriert die Handler. Eine Route prüft, was nur sie weiß (Sitzung, laufender Abruf,
  Aufruf des Konnektors), und übergibt den Rest. Sie öffnet keine Transaktion, schreibt nichts ins
  Protokoll und meldet keine Themen.
- **`usecases/`** enthält die schreibenden Abläufe. Ein Anwendungsfall bekommt ein `Change`
  (`server/src/services/change.ts`) und meldet darüber, was er tut:
    - `c.touch(...)`: Themen für alle Clients; `c.touchOwn(...)` nur für die anderen Geräte des Benutzers;
      `c.touchProfile()` für das Profil.
    - `c.log(action, target, details, refs)`: ein Eintrag im Protokoll, in derselben Transaktion;
      meldet `activity`. `refs` nennt die Datensätze des Eintrags (Tabelle `activity_refs`):
      Buchungen und andere, etwa einen Import. `"watched"` nimmt alle beobachteten Buchungen.
    - `c.watch(ids)` vor dem Ändern und `c.made(ids)` für neu angelegte Buchungen: Am Ende, nach dem
      Zuordner, vergleicht `Change` deren Stand mit dem vorher, so wie der Nutzer ihn sieht
      (`getTransactions`), und schreibt die geänderten Felder zum Eintrag. Verbundene Buchungen
      (Gegenbuchung, Herkunft) kommen eine Stufe tief mit. `architecture.test.ts` prüft, dass jeder
      Eintrag über Buchungen und Importe seine Datensätze nennt.
    - `c.assessFunding(accountId)`: Der Zuordner der Herkunft läuft am Ende einmal für dieses Konto.
    - `c.signOutDevice(id)`: Die Verbindungen des Geräts enden nach dem Commit.
- **`services/`** liest und schreibt die Daten. Ein Dienst kennt weder Anwendungsfälle noch Routen.

Eine schreibende Route ruft `change((c) => …)` auf (`server/src/http/route.ts`). Das ist eine
Transaktion; die Themen gehen erst nach dem Commit an die Clients, bei einem Fehler gar nicht.
`change` ist synchron: Ein Aufruf des Konnektors läuft vorher in der Route.

Lesende Routen rufen die Dienste direkt auf. Ausnahme bei den schreibenden: Anmeldung, Einrichtung,
Wiederherstellung, zweiter Faktor und Schlüsselspeicher in `routes/system.ts` laufen mit dem Vault,
oft in seinen Rückrufen, und schreiben dort selbst. Nur diese Datei ruft `events.changed` direkt auf.
Alle anderen Themen kommen aus einem Anwendungsfall oder aus einem Dienst, der außerhalb einer
Anfrage arbeitet: Abruf und Überweisung über ihren `Notifier`, das BLZ-Verzeichnis über seinen
Rückruf `onChange` nach jeder Prüfung. Schlägt die Anmeldung beim Konnektor fehl, hält die Route das
über `change` und `usecases/bank.ts` (`loginFailed`) fest. Eine Überweisung aus dem Verlauf löschen
und einen Empfänger löschen laufen über `usecases/transfers.ts`.

Lehnt der Server etwas ab, wirft er einen `AppError` (`server/src/errors.ts`). Der Fehler hat eine
Art (`invalid`, `not_found`, `conflict`, `unprocessable` …), einen Code für den Client und eine
deutsche Meldung. Welcher HTTP-Status zu welcher Art gehört, steht nur in `server/src/http/errors.ts`.
Den Status setzt der Fehlerhandler in `app.ts`. Kurzformen: `notFound`, `badRequest`, `conflict`,
`unprocessable`.

Abruf, Überweisungen und automatische Sperre (`SyncManager`, `TransferManager`, `AutoLock`) bekommen
in `buildApp` nur, was sie brauchen (`SyncDeps`, `TransferDeps`, `AutoLockDeps`), nicht den Kontext
der Routen (`AppContext`). Meldungen an die Clients gehen über die Schnittstelle `Notifier`
(`server/src/notify.ts`); der WebSocket-Hub in `http/events.ts` setzt sie um.
Entscheidungen, die von der Zeit abhängen (Ablauf von Freigaben, gehaltenen Listen und Sitzungen), lesen
die Uhr `Clock` (`server/src/clock.ts`). Tests geben eine eigene mit: `createTestApp(config, { clock })`.
Reine Zeitstempel bleiben bei `nowIso()`.

`server/src/architecture.test.ts` prüft diese Regeln, dazu: keine Import-Zyklen zur Laufzeit, Dienste
ohne Importe aus `http/`, Aufrufe von `events.changed` nur in `routes/system.ts` (der Test zählt
sie). Für Ausnahmen von früher führt der Test Listen, die nur kürzer werden dürfen.

## Rechte

Eine Rolle je Benutzer (`users.role`) und eine Stufe je Mitglied und Konto (`account_access`); Rollen, Stufen und ihr
Vergleich stehen in `shared/src/access.ts`. Ohne Angabe ist nichts erlaubt:

- **Je Route das Feld `right`** in `shared/src/api.ts`. Fehlt es, scheitert der Typecheck. `handle()` prüft es vor dem
  Handler:

    | `right` | Bedeutung |
    |---|---|
    | `"own"` | betrifft nur, was dem Benutzer selbst gehört (Profil, eigene Bank-Anmeldung) |
    | `"any"` | jeder Angemeldete; die Antwort enthält keine Kontodaten |
    | `"admin"` | nur Verwalter |
    | `{ account, of }` | diese Stufe auf dem Konto des Datensatzes im Pfad |
    | `"scoped"` | Listen, Summen, Sammelaktionen: Der Handler filtert selbst |
    | `null` | nur Routen ohne Anmeldung |

- **`Viewer`** (`server/src/services/access.ts`) ist ein Pflichtparameter der Dienste, die für jemanden lesen.
  `accountFilter` macht daraus eine SQL-Bedingung, `requireRecords` prüft die IDs einer Sammelaktion. Was MBM selbst tut (Regeln,
  Zuordner, Abruf), liest mit `SYSTEM`: Das Ergebnis darf nicht davon abhängen, wer es ausgelöst hat.
- **Antworten:** Ein Konto ohne Zugriff ergibt 404 wie eine unbekannte ID, eine zu niedrige Stufe 403 `no_permission`.
- **Clients** blenden aus, was nicht erlaubt ist, statt es auszugrauen: im Web `can(account, "edit")` und `useIsAdmin()` aus
  `clients/web/src/lib/rights.ts`.
- **Tests:** `server/src/permissions.test.ts` hält als Snapshot fest, welche Routen nicht über ein Konto geprüft werden, und
  sucht in den Antworten an ein Mitglied nach Texten und Beträgen eines verborgenen Kontos.

## Datenbank

Alle Tabellen, Spalten und Beziehungen mit Diagrammen stehen unter
[Datenbankmodell](datenbankmodell.md). Eine neue Migration trägst du dort mit ein;
`server/src/db/schemaDocs.test.ts` meldet, was fehlt.

- Migrationen führt Umzug aus (`server/src/db/database.ts`). Jede steht in einer eigenen Datei in
  `server/src/db/migrations/` (`0001-initial.ts`, …) und ist in `migrations/index.ts` eingetragen.
  Jede läuft genau einmal in einer Transaktion, die auch ihren Eintrag in `migrations` schreibt. Eine ausgelieferte Migration wird nie geändert, nur
  eine weitere Datei angehängt. Vor der ersten Version wurden alle zu `0001-initial`
  zusammengefasst (zuletzt am 2026-11-20); ab der ersten Version wird nicht mehr zusammengefasst,
  sonst passen bestehende Datenbanken nicht mehr dazu.
- **Sicherung vor Migrationen:** Stehen bei einer Datenbank mit Daten Migrationen an, schreibt
  `migrate` erst das WAL in die Datei und kopiert sie dann nach `mbm.db.before-<erste Migration>`
  (`backupBeforeMigration`). Die Kopie ist die verschlüsselte Datei selbst, nur die jüngste bleibt.
  Scheitert die Kopie, läuft keine Migration. Eine neue Datenbank bekommt keine Kopie.
  `PRAGMA user_version` steht auf 1, solange ein Update nur zum Teil durchgelaufen ist: Der nächste Versuch behält
  dann die Kopie von davor. Kennt die Datenbank Migrationen, die diese Version nicht hat, öffnet `migrate` sie
  nicht (`NewerDatabaseError`), bevor etwas geschrieben ist.
- **Haltbar geschrieben:** Die Datenbank läuft mit `synchronous = FULL`. Schlüsseldatei, Sicherungen und die Kopie vor
  Migrationen gehen über `server/src/durable.ts`: temporäre Datei, `fsync`, umbenennen, `fsync` des Ordners.
- **Schlüssel als Puffer:** `openDatabase` übergibt den Datenschlüssel mit `db.key()` statt im PRAGMA, denn Text lässt sich
  nicht überschreiben. Wer einen Schlüssel ableitet oder auspackt, nullt ihn danach (`withKey` in
  `crypto/keystore.ts`); `server/src/keywipe.test.ts` prüft das.
- **Große Datenbestände:** `cache_size` erlaubt 128 MB entschlüsselte Seiten; mit den voreingestellten 16 MB
  entschlüsselt SQLite bei 100.000 Umsätzen für jede schwere Abfrage fast die ganze Datei neu. Die Umsatzliste ohne
  Suchtext zählt und summiert in SQL und liest nur die gezeigte Seite, mit Suchtext liest sie alle.
  `server/src/largedata.test.ts` misst das mit 100.000 Umsätzen.
- **Vergleichsdaten:** `server/src/neuordnung.test.ts` baut über Dienste und Routen eine Instanz mit
  erfundenen Daten. Sie enthält Paare, Rücklastschriften, „Zahlung suchen“, Entscheidungen des
  Zuordners, Importe, geänderte und gelöschte Buchungen und PSD2-Zustimmungen. Der Test vergleicht
  die Antworten der wichtigsten Routen mit `server/src/__snapshots__/neuordnung.json`. Ein Umbau der
  Tabellen muss dieselben Antworten liefern. Ändert er eine absichtlich, schreibt
  `npx vitest run server/src/neuordnung.test.ts -u` die Datei neu, und der Commit nennt den Grund.
- **Neubau einer Tabelle:** SQLite entfernt eine Spalte mit Fremdschlüssel oder Index nur durch
  einen Neubau. Die Migration läuft dann mit `foreignKeysOff`, kopiert die Zeilen samt `id` in die
  neue Tabelle, legt deren Indizes neu an und setzt den Zähler von `AUTOINCREMENT` mindestens auf
  den alten Stand (er geht mit der alten Tabelle verloren). Sie zählt die Zeilen vorher und nachher
  und bricht ab, wenn etwas fehlt. Beispiele: `0038-account-sync-state`, `0039-bank-access`.
  Für Tabellen, die über `ALTER TABLE` gewachsen sind, baut `rebuildWithout` aus
  `server/src/db/migrations/rebuild.ts` die Tabelle aus ihrer eigenen Definition ohne die genannten
  Spalten neu (`0040-funding-members`, `0041-transaction-links`). Eine View, die eine neu gebaute
  Tabelle liest, legt die Migration neu an.
- **Keine Trigger:** Regeln über mehrere Zeilen sichern eindeutige Indizes. Was ein Index nicht
  ausdrücken kann, sichert genau eine Funktion im Dienst, über die jeder Weg geht. Beispiele: Einen
  Bankzugang mit der Zeile seines Konnektors legen nur `createConnection` und
  `createPsd2Connection` an, den Abrufzustand eines Kontos schreibt nur
  `server/src/services/syncstate.ts`, Beteiligte, Verworfenes und Zustand einer Entscheidung des
  Zuordners nur `server/src/services/fundingstore.ts`, Verknüpfungen zwischen Buchungen nur
  `server/src/services/linkstore.ts` (dort prüft `insertCounterLink`, dass eine Buchung in
  höchstens einem Paar steht), Regeln und ihre Verweise nur `server/src/services/rulestore.ts`,
  Buchungen mit ihren Datensätzen nur `server/src/services/bookingstore.ts` (anlegen, Datensatz
  ersetzen, löschen; dazu Betrag und Tag, denen der Datensatz einer Buchung von Hand folgt).
  Ein Test je Modul sucht nach anderen Stellen.
- **Verweise einer Regel:** Eine Regel ist ein JSON-Dokument (`RuleDocument` in
  `shared/src/ruleDocument.ts`); was sie nennt, steht in `rule_refs`, ohne Löschregel. Wer eine
  Kategorie oder ein Konto löscht, ruft vorher `releaseRuleRefs` auf; fehlt der
  Aufruf, lehnt SQLite das Löschen ab. Ein neues Feld im Dokument, das auf etwas verweist, gehört in
  `ruleRefs`; der Test in `ruleDocument.test.ts` schlägt bei jedem neuen Feld fehl, bis er es kennt.
  Ändert sich das Format so, dass alte Dokumente nicht mehr passen, steigt `RULE_DOCUMENT_VERSION`,
  `upgradeRuleDocument` bekommt den Schritt dazu, und eine Migration schreibt die Regeln um. Tests legen solche
  Daten über diese Funktionen an, nicht per SQL.
- **Buchung und Datensatz:** Was die Quelle geliefert hat, steht in `transaction_records`, die
  Buchung, die zählt, in `transactions` (*seit 0043*). Wer eine Buchung als Objekt braucht, liest sie
  mit `readBookings` aus `server/src/services/bookingview.ts` (Typ `Booking`, mit Paar, Rückgabe,
  Zahlung und Eintrag des Zuordners); Summen, Zählungen und Filter bleiben SQL. Beide lesen die View
  `transactions_full` (bzw. `live_transactions` ohne gelöschte): die Spalten unter den Namen der
  Tabellen, `source` ungefaltet, Betrag und Tag des Datensatzes als `record_amount` und `record_date`
  (*seit 0045*). Ob eine Buchung in MBM entstanden ist, sagt `madeInMbm` aus `shared`. Geschrieben
  wird in die Tabellen. Rechts in einem `LEFT JOIN`
  (etwa die andere Seite eines Paars) steht `transactions` mit `transaction_records`, nicht die
  View: SQLite kann eine View mit JOIN dort nicht auflösen. Tests legen Buchungen mit
  `insertTestBooking` aus `server/src/testing/bookings.ts` an.
- **Weitere Views** nur als Lesehilfe für Abfragen von Hand (`counter_sides`). Einen JOIN auf eine
  View mit `UNION ALL` baut SQLite für jede Abfrage ganz auf.
- Passwörter stehen nicht in der Datenbank: Sie werden gegen `keystore.json` geprüft
  (`server/src/crypto/keystore.ts`). Wer Benutzer anlegt, löscht oder ein Passwort
  setzt, pflegt dort den Eintrag über `Vault`.
- Beträge sind ganze Cent, Buchungstage `JJJJ-MM-TT`.
- **Indizes:** Jede Fremdschlüssel-Spalte bekommt einen Index, sonst durchsucht SQLite beim Löschen
  jeder übergeordneten Zeile die ganze Tabelle (Import rückgängig, Konto löschen). Ausnahmen (kleine
  Tabellen, seltenes Löschen) stehen mit Begründung in `WITHOUT_INDEX` in
  `server/src/db/migrations/migrations.test.ts`; der Test dort meldet jede neue Spalte ohne Index.
- **Leer oder `NULL`:** Neue Textspalten sind `NOT NULL DEFAULT ''`. `NULL` nur, wo „fehlt“ und
  „leer“ etwas anderes bedeuten. Ältere Ausnahmen in `transaction_records`: `counterparty_iban`,
  `end_to_end_id`, `value_date`, `fingerprint`, `raw`.
- **Offline oder Bank:** Ein Konto ist offline, wenn es keinen Bankzugang hat (`connection_id IS
  NULL`, in `shared`: `isOffline`). `kind` sagt nur, was es ist (`giro`, `savings`, `credit_card`,
  `loan`, `other` für selbst angelegte). Ein vom Bankzugang gelöstes Konto behält seine Art. Einen
  Bankzugang mit Konten lässt das Schema nicht löschen; `deleteConnection` löst oder löscht sie vorher.
- Der Fingerabdruck einer Bankbuchung ist je Konto eindeutig (Index `tr_fingerprint`). Eine
  vorgemerkte Buchung der Bank behält beim nächsten Abruf ihre Kennung, wenn sie wiederkommt oder
  gebucht ist, und bekommt einen neuen Datensatz; was die Bank nicht mehr schickt, geht.
- Kategorien hängen über `transaction_categories` an Buchungen, eine Zeile je Anteil. Noch kann
  keine Route eine Buchung aufteilen, aber alles Lesende verträgt mehrere Anteile: Die Umsatzliste
  zeigt den größten Anteil und findet die Buchung unter jeder ihrer Kategorien, die Auswertungen
  zählen jeden Anteil mit seinem Betrag (`amount`), Regeln und Import lassen eine aufgeteilte Buchung
  unangetastet, „Kategorie löschen“ mit Ziel fasst Anteile zusammen, die dort zusammentreffen.
  Eine Buchung mit nur einem Anteil hat dort ihren vollen Betrag. Ändert sich der Betrag einer
  aufgeteilten Buchung von Hand, bleiben ihre Anteile, wie sie sind; das zu regeln gehört zum
  Aufteilen selbst.
- Saldo eines Offline-Kontos: Anfangssaldo + alle Buchungen. Der Anfangssaldo ist der Kontostand vor
  der ersten Buchung und hat kein Datum; auch importierte Buchungen jeden Datums zählen.
- Saldo eines Bankkontos (*seit 0044*): der neueste Saldo der Bank aus `balance_points` plus die
  nicht gelöschten vorgemerkten Buchungen der Bank. Gelesen wird er aus der View `account_balances`,
  gespeichert und nachgeführt wird nichts: Was ein Benutzer, ein Import oder MBM in einem Bankkonto
  bucht, ändert oder löscht, verschiebt nur den Verlauf davor, der vom Saldo aus rückwärts gerechnet
  wird (`balanceAt`). Ein Bankkonto hat keinen gespeicherten Anfangssaldo (CHECK in `accounts`); die
  API liefert ihn als Saldo minus Buchungen. Liefert die Bank keinen Saldo, ist der Saldo die Summe
  der Buchungen. Ein Abruf ohne Saldo lässt den Saldo der Bank stehen, bis sie wieder einen meldet.
  Was er bucht (auch ein vorgemerkter Umsatz, der gebucht wird), fehlt bis dahin im Saldo:
  `Account.bankBalance` nennt Tag und Abrufzeit des Saldos der Bank und Zahl und Summe der gebuchten
  Datensätze der Bank mit `first_seen_at` danach, gelöschte eingeschlossen (`ACCOUNT_SELECT` in
  `accounts.ts`). Der Web-Client zeigt dann einen Hinweis mit dem ungefähren Kontostand
  (`lib/staleBalance.ts`). Ein Abruf nennt in `SyncRun.noBalanceAccounts` die Konten, die schon einen
  Saldo der Bank hatten und diesmal keinen bekamen.
- Wird ein Bankkonto zum Offline-Konto (`toOffline`), bekommt es den letzten Saldo der Bank minus
  seine Buchungen als Anfangssaldo; die Einträge in `balance_points` bleiben als Verlauf.
- Eine gebuchte Buchung der Bank übernimmt beim Abruf eine gleiche Buchung aus einem CSV-Import
  oder eine von Hand (`duplicateKey`, `sameCounterparty`): Id, Kategorie und Lesestand bleiben, sie
  bekommt den Datensatz der Bank (Quelle `bank`, ohne `import_id`). Wo die Bank nichts schickt,
  bleibt der Wert der Datei; Betrag und Tag bleiben die gegebenen. Vorgemerkte CSV-Zeilen nimmt ein
  Bankkonto nicht an.
- **Neue Umsätze** gelten je Benutzer (`transaction_unread`, nur ungelesene Buchungen haben eine Zeile;
  `services/unread.ts`):
  - Abruf: neu für alle Benutzer; ein vorgemerkter Umsatz, der gebucht wird, bleibt dieselbe
    Buchung und behält seinen Lesestand (`fetchimport.ts`).
  - CSV-Import: neu für alle außer dem Importierenden. Von Hand und Gegenbuchungen: nie neu.
  - `Transaction.unread` gilt für den anfragenden Benutzer; `unreadCounts` zählt je Konto,
    `markRead` markiert per Ids (gelesen oder wieder neu) oder alle Konten eines Bereichs
    (`scope`: Konto, Gruppe samt Untergruppen, alle) als gelesen.
  - Markieren meldet das Thema `unread` nur an die anderen Geräte desselben Benutzers
    (`events.changedForUser`); der Web-Client ändert seinen Cache sofort (`lib/unread.ts`).
  - Der Web-Client markiert einen Umsatz beim Öffnen der Details als gelesen. Badges stehen an
    „Umsätze“, an Konten und an Kontogruppen (Summe samt Untergruppen, `shell/Trees.tsx`).

## Suche in den Umsätzen und Regeln

Die Suchsyntax steht in `shared/src/txquery.ts`. Dazu gehören:
- Wörter, `"Phrasen"` (mit `\"` und `\\`), Platzhalter `*` und `?`
- `UND`/`ODER`/`NICHT` und Klammern
- Felder `gegenseite:`, `zweck:`, `umsatzart:`, `iban:`, `konto:`, `kategorie:`, `betrag:`, `datum:`
  und `ist:` (`neu`, `verknüpft`, `autoverknüpft`), auch englisch (`counterparty:`, `purpose:`, `type:`, `account:`,
  `category:`, `amount:`, `date:`, `is:new`, `is:linked`, `is:autolinked`). Die Umsatzart durchsucht nur ihr Feld, nie die Suche ohne Feld;
  `txQueryField` löst beide Sprachen auf, die Vorschläge zeigen englische Namen nur, wenn kein
  deutscher passt
- Vergleiche für Betrag und Datum; ein Betrag ohne Vorzeichen zählt in beide Richtungen, mit Vorzeichen nur in eine, und 0
  trennt sie (`<0` Ausgaben, `>0` Eingänge)
- nur in der Suche der Gegenseite einer Regel: `betrag:gegen`, `iban:gegen`, `referenz:gegen`, `abstand:` und `konto:gleich`/`konto:anders`
- absolute, teilweise und relative Daten (`-30t`, `vormonat` …, englisch `-30d`, `lastmonth` …)

`parseTxQuery` liefert einen Syntaxbaum oder eine deutsche Fehlermeldung mit Position.
`matchTxQuery` wertet den Baum für ein `TxQueryTarget` aus. `dateBounds` nennt die Tage, auf die eine
Abfrage höchstens passen kann.

- **Server:**
  - `services/querytarget.ts` baut die Targets und lädt Kategorie- und Kontopfade einmal je Vorgang.
  - `listTransactions` filtert erst per SQL (Konto, Zeitraum, Kategorie, Richtung, Auswertung) und wertet
    die Suche danach in JS aus. `stats` nutzt dieselben Bedingungen wie `flowQuery`.
  - Ungültige Suchen weist das Schema `TransactionQuery.q` mit 400 ab.
- **Regeln** (`rules.query`) nutzen dieselbe Syntax im Modus `rule`: ohne `kategorie:`, ohne
  `ist:`, ohne relative Daten, mit mindestens einem Suchbegriff.
  - `konto:` findet in gespeicherten Suchen (Regeln, „Nie auf Kredit“) nur Ident und Nummer eines Kontos: Namen
    und Gruppen gehören je einem Benutzer (`account_views`, `account_groups`). Der Server wertet sie deshalb ohne
    Benutzer aus (`SYSTEM` in `services/querytarget.ts`), eine Vorschau fragt mit `stored=true` an. Welches Konto
    gemeint ist, sagt im Client `lib/storedQuery.ts`.
  - `shared/src/ruleEngine.ts` wertet sie aus: `evaluateTopics` geht die Themen (`rule_topics`) in ihrer Reihenfolge durch. Bei
    `mode = first` wirkt je Thema nur die erste treffende Regel, bei `all` jede. Kategorie und Gegenbuchung liefert die
    oberste Regel, die eine hat, Textänderungen bauen aufeinander auf. Mit dem Parameter `trace` nennt dieselbe Funktion
    jede treffende Regel und was ihr zuvorkam. Bedingungen und Ausschnitte lesen nur Bankwerte. `shared/src/textExtract.ts` liest Muster und
    Platzhalter ohne reguläre Ausdrücke aus Nutzereingaben.
  - Ergebnisse liegen in `transaction_edits` und `transaction_categories`, die Spalten von
    `transactions` ändert keine Regel. Sie sind fachliche Schlüssel für Duplikate, Vormerkungen,
    Rücklastschriften und Überweisungen.
  - `services/rulerun.ts`: `planRuleRun` rechnet einen Lauf samt Prüfsumme, `commitRuleRun` rechnet neu
    und schreibt nur bei gleicher Prüfsumme. Neue Umsätze gehen über `evaluateNew` in
    `services/rules.ts`.
  - **Gegenbuchungen** entscheidet allein `planCounters` in `services/rulelink.ts`, für den Abruf (`counterByRules`), einen Lauf,
    „Umsätze verknüpfen“ (`services/counterlink.ts`) und die Probe: Regel für Regel in ihrer Reihenfolge. Was eine Suche findet, ist
    danach vergeben oder bleibt dem Benutzer (`open`); erst wenn sie nichts findet, ist die nächste an der Reihe. `several = nearest`
    nimmt den gegenseitig nächsten Tag, `none` nur zwei Umsätze, die ausschließlich zueinander passen. Um ein Paar konkurrieren nur
    Umsätze desselben Betrags, deshalb genügt ein `linkPool` mit den Beträgen der gefragten Umsätze.
  - **Mitgelieferte Regeln** (`services/suppliedrules.ts`, `rules.supplied`) verknüpfen Umbuchungen zwischen eigenen Konten. Feste
    Merkmale außerhalb der Regeln gibt es nicht.
  - **Weg eines Umsatzes** (`services/rulepath.ts`, Route `rulePath`, `path` in der Probe): setzt die Schritte aus `evaluateTopics` und
    `planCounters` zusammen, gespeichert wird nichts.
- **Web-Client:**
  - Er prüft Eingaben selbst und sendet nur gültige Suchen.
  - Enthält die Suche eine Datumsbedingung, sendet er `range=all`, und der Verlauf nutzt `dateBounds`
    (`SeriesQuery.from`/`to`, höchstens 730 Tage).
  - Suchtext (`ui.searches`, nur im Arbeitsspeicher), Filter (`txFilters`) und Kopf (`txHeads`, beide im
    `localStorage`) gehören je einer Ansicht; den Schlüssel liefert `viewKeyOf` in `lib/search.ts`.
    `usePruneViews` entfernt, was zu gelöschten Konten, Gruppen und Kategorien gehört.
  - Das Info-Popover mit der Syntax ist `components/QueryHelp.tsx`.

## Termin- und Daueraufträge

Die Bank ist die Quelle: Jeder Abruf ersetzt die Aufträge eines Kontos durch ihre Liste, lokal wird
nichts bearbeitet. Anlegen, ändern und löschen schickt MBM an die Bank und ruft danach neu ab.

- **Konnektor:**
  - `segments/orders.ts` und `jobs/jobs.ts` lesen Daueraufträge (HKCDB) und Terminüberweisungen
    (HKCSB); die Zahlung selbst steht als pain.001 in der Antwort (`formats/pain001.ts`).
  - Je Konto meldet er, ob die Listen abrufbar sind und ob die Bank dafür jedes Mal eine Freigabe
    verlangt (`standingOrdersTan`, `scheduledTransfersTan`).
  - Schreiben: HKCSE/HKCSA/HKCSL und HKCDE/HKCDN/HKCDL (`segments/orders.ts`), die Abläufe in
    `jobs/payments.ts` über denselben `sendPayment` wie die Überweisung (Empfängerüberprüfung, wo
    HIVPPS den Auftrag nennt). Ändern und Löschen holen im selben Dialog zuerst den Bestand; fehlt
    der Auftrag dort oder weicht er ab, endet der Vorgang mit `order_changed`, bevor etwas gesendet
    ist. Eine Löschung schickt pain-Nachricht und Dauerauftragdetails so zurück, wie die Bank sie
    geliefert hat. Die Regeln der Bank (Vorlaufzeit in Kalendertagen, Turnusse, Ausführungstage,
    änderbare Felder aus HICSES/HICSAS/HICDES/HICDNS) meldet er je Konto als `orderRules`; geprüft
    wird mit den Funktionen aus `shared/src/orders.ts`.
- **Server:**
  - `services/orders.ts` speichert die Listen in `standing_orders` und `scheduled_transfers`. Ein
    Auftrag, den die Bank unter derselben Kennung weiter meldet, behält seine ID.
  - Der Abruf (`services/sync.ts`) holt die Aufträge nach den Umsätzen. Verlangt die Bank dafür immer
    eine Freigabe, kommen sie nur über `fetchOrders` (ein Abruf mit `ordersOnly`). Schlägt nur der
    Auftragsteil fehl, gilt der Abruf als erfolgreich und trägt `ordersMessage`.
  - `listOrders`, `upcomingOrders` und die Prognose (`knownRuns`) rechnen aus den gespeicherten
    Aufträgen. Ein Auftrag an ein eigenes Konto belastet das eine und erhöht das andere.
  - Schreiben läuft durch den `TransferManager` (siehe Überweisungen): `transfers.execution` =
    `date` | `standing`, `transfers.action` = `create` | `change` | `delete`, Routen `createTransfer`
    (mit `execution`), `changeOrder`, `deleteOrder`. Danach startet er einen Abruf „nur Aufträge“
    für das Konto, wenn die Bank dafür keine Freigabe verlangt. `resolveOrderTransfers` klärt nach
    dem Abruf „Ausgang unbekannt“ über die End-to-End-ID, die Auftragsnummer oder das Fehlen eines
    gelöschten Auftrags.
- **Termine** berechnet `shared/src/orders.ts` für Server und Clients gleich: Turnus in Monaten oder
  Wochen, Ausführungstag (97–99 zählen vom Monatsende), Bankarbeitstage ohne Wochenenden und
  TARGET-Feiertage. Ein Termin rückt auf den nächsten Bankarbeitstag, am Monatsende auf den
  vorherigen.
- **Web-Client:** Seite `pages/Orders.tsx` mit den Details in `pages/OrderDrawer.tsx`, Karte
  „Demnächst“ und die gestrichelte Prognose in `components/BalanceChart.tsx`. Neue, geänderte und
  gelöschte Aufträge gehen durch den Dialog aus `pages/Transfer.tsx` (`TransferDialog`, Entwurf mit
  `change` bzw. `remove`); die Formular-Logik steht in `lib/transfer.ts`.
- Die simulierte Bank spielt das Schreiben mit `orderWrites` (`testing/personal-bank.ts`), mit
  Parametern wie bei einer Sparkasse und einem Bestand, den die Aufträge wirklich ändern.

## Überweisungen

SEPA- und Echtzeitüberweisungen (HKCCS, HKIPZ) mit Empfängerüberprüfung (VoP) und Freigabe.
**Nichts wird automatisch wiederholt:** Ist unklar, ob die Bank eine Überweisung ausgeführt hat,
endet sie als `unknown` („Ausgang unbekannt“).

- **Konnektor:**
  - `formats/pain001.ts` schreibt die Zahlung (pain.001.001.09, sonst .001.03/.003.03, je nach
    HISPAS bzw. HIIPZS), `formats/pain002.ts` liest das Ergebnis der Empfängerüberprüfung.
  - `segments/payments.ts`: HKCCS, HKIPZ (v2 stets ohne Umwandlung in eine Standardüberweisung),
    HKVPP/HIVPP, HKVPA und die Parameter HIVPPS.
  - `jobs/payments.ts` folgt den Rückmeldecodes (Messages – VoP, E.8.1): Challenge → Freigabe
    (HKVPA mit jedem HKTAN, außer die Bank meldet 3091); 3090/3945 → der Vorgang hält an
    (`status: "confirm"`), nach `POST /v1/operations/{id}/confirm` gehen HKVPA, derselbe Auftrag und
    HKTAN an die Bank; Polling-ID → HKVPP allein, bis das Ergebnis vollständig ist. Meldet die
    letzte Antwort darauf 3090 oder 3945, wartet die Bank auf HKVPA: Es geht weiter wie ohne
    Nachfrage, auch wenn sie zum HKTAN der Nachfrage 3076 sagt (so antwortet die Sparkasse). Sieht
    die letzte Antwort sonst wie eine angenommene Zahlung aus (3076, 0010/0020), endet sie als
    `outcome_unknown`: Ob die Bank den gehaltenen Auftrag ausgeführt hat, ist offen, und erneut
    senden könnte doppelt zahlen.
  - Ab der ersten Nachricht mit dem Auftrag wird eine verlorene oder unlesbare Antwort zum Fehler
    `outcome_unknown` (`lostAnswer` in `dialog/errors.ts`, auch bei den Statusabfragen einer
    Freigabe, `JobRunner.run(…, { payment: true })`). Jeder Fehler eines Zahlungsvorgangs, der
    keine Antwort der Bank ist, wird ebenfalls `outcome_unknown`.
  - Nimmt die Bank den Auftrag an und meldet zugleich an anderer Stelle einen Fehler (`isMixed`), wird auch das
    `outcome_unknown`.
  - `cancelOperation` fragt bei einer Freigabe in der App den Status ein letztes Mal ab und liefert ein Ergebnis im
    freiwilligen Feld `outcome`.
  - Solange eine Anfrage eines Vorgangs bei der Bank ist (TAN, Statusabfrage), läuft er nicht ab
    (`Operation.busy`), und `cancelOperation` wartet, bis sie beantwortet ist.
  - Die simulierte Bank spielt alle Fälle mit `payments` (`testing/personal-bank.ts`).
- **Server:** `services/transfers.ts` (TransferManager) führt jede Überweisung im Hintergrund durch
  die Zustände `submitting` → `awaiting_vop_confirm` → `awaiting_tan` → `executed` | `rejected` |
  `failed` | `cancelled` | `unknown`. Benutzerschlüssel und eine nicht gespeicherte PIN liegen nur
  im Arbeitsspeicher, solange sie läuft. Nur der Lauf selbst spricht mit dem Konnektor über seinen
  Vorgang, auch beim Abbrechen; ist eine TAN unterwegs, lehnt der Server das Abbrechen ab
  (`tan_in_flight`). Die Frist für die TAN endet, sobald sie abgeschickt ist. Die Anfrage-ID des
  Clients schützt vor Doppelklicks, auch bei gleichzeitigen Anfragen; dieselbe ID mit anderen
  Angaben ergibt `request_id_conflict`. Solange eine Überweisung läuft, lehnt der Server Sperren
  und das Löschen ihrer Bankverbindung ab.
  Hängende Vorgänge schließt `recover` beim Öffnen der Datenbank ab. Jede Überweisung bekommt eine
  eigene End-to-End-ID (`MBM-…`); daran ordnet der Abruf die Buchung zu (`linkBookedTransfers` in
  `services/transferlinks.ts`), und ein „Ausgang unbekannt“ wird dann zu „ausgeführt“ (mit Empfänger
  und Aktivitätseintrag), ebenso `cancelled`, `rejected` und `failed`. Wo
  der Ausgang offen blieb, steht im Log (siehe Diagnose oben).
  Ausgeführte Empfänger landen in `payees`.
- **Web-Client:** Seite `pages/Transfer.tsx`: Kopf wie bei Aufträgen, darunter der Verlauf; eine
  neue Überweisung öffnet sich als Dialog (Erfassen → Prüfen → Freigeben, Empfänger). Ein Klick
  neben den Dialog schließt ihn nicht; eine eigene, noch laufende Überweisung öffnet ihn beim Betreten
  der Seite wieder. Details eines Eintrags: `pages/TransferDrawer.tsx`. Vorbelegen geht nur über den
  Arbeitsspeicher (`ui.newTransfer`, `useStartTransfer`), nie über die URL. Den Aufklärungstext der Bank zeigt
  `components/BankText.tsx` ohne HTML (`lib/bankText.ts`).

## Bedienmuster im Web-Client

Neue Oberflächen folgen diesen Bausteinen, damit sich alles gleich bedient:

- **Tastenkürzel** stehen einmal in `lib/keys.ts` (`KEYS`, `GO_KEYS`). Hilfe, Palette, Seitenleiste
  und Tipps (`Tip` mit `keys`) lesen daraus; `shell/shortcuts.ts` führt sie aus.
- **Tipps** (`components/Tip.tsx`): Jeder Knopf, der nur ein Symbol zeigt, steckt in einem `Tip` mit
  seinem Namen und, wo es eins gibt, dem Kürzel (eine ID aus `KEYS` oder Tasten wie `["Esc"]`). Der Tipp
  erscheint beim Zeigen und beim Ansteuern mit der Tastatur, nicht bei Touch und nicht, wenn ein Klick
  oder ein schließendes Menü den Fokus zurückgibt. Der Knopf behält sein eigenes `aria-label`; ein
  `TipProvider` in der Shell gibt allen Tipps eine gemeinsame Verzögerung.
- **Zustände** (`components/Status.tsx`): ein Punkt in seinem Ton (`ok`, `warn`, `bad`, `info`, `off`)
  und ein Text, der groß beginnt („Ausgeführt“, „Neu“, „Mehrdeutig · 2“). Die eine Form für Zustände
  in Listen und Tabellen: Import prüfen, Regeln ausführen, Verknüpfen, Verlauf beim Überweisen,
  weitere Konten einer Bank.
- **Datum** auf dem Bildschirm nur in den Formen aus `lib/format.ts` (Kommentar oben): Tageskopf
  `dayLabel` („Heute“, „Mittwoch, 18. November“) für Listen nach Tagen, sonst `dateText`
  („18.11.2026“), als Randangabe in engen Zeilen `shortDay` („18.11.“ nur im laufenden Jahr, sonst mit
  Jahr), mit Uhrzeit `dateTime`, an Achsen `shortDate`, als Kachel `chipDate` nur für Termine in der
  Zukunft. `dayMonth` ohne Jahr nicht direkt anzeigen. IBANs stehen immer in Vierergruppen
  (`groupIban` aus `shared`).
- **Formulare:** `Field` (`components/form.tsx`) mit `fieldProps(id, error, hasHint)`
  (`lib/fields.ts`). Fehler stehen am Feld, `focusFirstError` setzt den Fokus. Absende-Knöpfe sind
  nur beim Speichern gesperrt: `Button` mit `busy` (`components/common.tsx`).
- **Auswahl** von Konto, Gruppe oder Kategorie über `Picker` mit `PickerButton`, nicht über
  eingerückte `<select>`. Eine feste kurze Liste im Formular ist ein `Select` (`components/Select.tsx`):
  sieht aus wie die Felder daneben, die Liste wie die Menüs, mit Haken am aktuellen Wert, Gruppen wie
  `<optgroup>` über `{ group, options }`; Tasten wie im Feld des Browsers. Kein natives `<select>`. Als
  Filter in einer Leiste ist es `Choice` aus `components/pickers.tsx`; ohne Wahl zeigt es
  „<Name>: alle“.
- **Eine Wahl aus mehreren** mit Titel und Erklärung je Möglichkeit: `ChoiceList` und `ChoiceItem`
  (`components/Choice.tsx`) mit rundem Auswahlpunkt, Tab springt auf die gewählte, Pfeiltasten wechseln
  wie bei Radiobuttons (Herkunft festlegen, Gegenbuchung lösen, Verknüpfen, TAN-Verfahren,
  PSD2-Zugangsdaten). Kästchen nur, wo man mehreres wählt.
- **Rückfragen** (`ui.confirm`) vor allem, was löscht oder entfernt: Titel als Frage mit Namen,
  Text sagt, was passiert und was bleibt, Knopf nennt die Handlung, rot nur bei Löschen und
  Entfernen. `onConfirm` gibt `false` zurück, wenn es fehlschlug (`action.succeeds`); dann bleibt
  der Dialog offen. Kein Rückgängig. Verlangt der Server eine Bestätigung (Konto löschen, Bankzugang oder
  Benutzer entfernen), nimmt `ui.confirmSecret` Passwort oder Code entgegen, oder einen Passkey.
- **Seitenkopf** (`components/PageHead.tsx`): Import, Regeln anwenden, Verknüpfen, Konten (Handy) und
  die Rückkehr von der Bank beginnen mit einer schmalen Karte in einer Zeile: Symbol, Titel, daneben
  `sub`, rechts die Aktionen der Seite als kleine Knöpfe, weitere im „…“-Menü; ein Hinweis (`note`)
  steht darunter. Am Handy zeigt die Kopfleiste den Titel, dann bleiben nur `sub` und die Aktionen.
  Einstellungen, Überweisen und Aufträge haben stattdessen einen flachen Titel ohne Karte.
- **Zweigeteilte Seiten** (Überweisen, Aufträge; Klassen `split-*` in `app.css`): ab 680 px Breite
  des Inhalts links der Titel mit den Konten, nur so breit wie nötig (höchstens 360 px) und beim
  Scrollen stehend, rechts die Liste mit eigenem Kopf (`.split-head`); schmaler untereinander.
  Überweisen zeigt links Kontoknöpfe mit einem Filter darüber (`StartAccounts` in `pages/transfer/fields.tsx`), Aufträge den
  Kontenbaum ohne Bearbeiten und ohne Salden als Filter (`pages/orders/OrderTree.tsx`, gekürzt mit
  `prunedTree`); schmal steht statt des Baums eine Auswahl (`.split-pick`).
- **Knöpfe in Fenstern** (`ModalFooter` in `components/common.tsx`): links eine Nebenaktion wie
  „Zurück“ (`aside`), rechts die Knöpfe aus `children`, „Abbrechen“ vor dem Hauptknopf, der zuletzt
  steht. Unter einem Schritt einer Seite ist es eine Leiste (`bar`, `"narrow"` für die kleinen
  Schritte) mit `info` dazwischen: was der Hauptknopf tut.
- **Schritte** (`components/Steps.tsx`): dieselbe Anzeige in jedem Ablauf (Import, Regeln,
  Verknüpfen, Überweisen), immer mittig, im Fenster oben, auf einer Seite unter dem Kopf. Mit `onPick`
  öffnet ein erledigter Schritt.
- **Fokus nach Fenstern:** Schließt sich ein Fenster, geht der Fokus dorthin zurück, wo er beim
  Öffnen war (`ui.open`, `trackDialogFocus` in `lib/ui.ts`). Öffnet ein Menüeintrag das Fenster,
  steht der Fokus dann im Menü, das gleich verschwindet; deshalb merkt `components/menu.tsx` vor dem
  Eintrag mit `noteFocusOrigin` den Knopf, der das Menü geöffnet hat. Test:
  `lib/dialogFocus.test.tsx`.
- **Menüs** von Konten und Gruppen kommen aus `lib/menus.ts`, damit Baum und Kopfbereich dieselben
  Einträge haben. Dort stehen auch die Aktionen eines Umsatzes unter „Weitere“ (`txMoreEntries`,
  bei gelöschten `deletedTxEntries`); in den Details sichtbar bleiben nur „Bearbeiten“ und
  „Weitere“. Sortieren überall gleich: Griff zum Ziehen plus „Nach oben“, „Nach unten“,
  „Verschieben nach …“ (`orderEntries`).
- **Bäume** sind `role="tree"` mit einem Tab-Stopp (`useTreeKeys`, `treeRowProps` in
  `lib/treeKeys.ts`); Knöpfe in einer Zeile haben `tabIndex={-1}`.
- **Laden:** `SkeletonRows` / `SkeletonCard` beim ersten Laden, nicht bei jedem Neuladen.
- **Seitenleiste:** Logo, Navigation und Suchfeld „Suchen oder springen …“ (öffnet die Palette, wie
  ⌘K) stehen fest, nur die Bäume scrollen (`.sb-scroll`); in niedrigen Fenstern (bis 620 px Höhe)
  scrollt die ganze Leiste, der Fuß bleibt unten stehen. Im Fuß der Benutzerknopf mit Menü
  (Einstellungen, Darstellung, Tastenkürzel, Abmelden, „MBM für alle sperren“), Abrufen und das Auge
  „Beträge ausblenden“. Das Suchfeld über den Umsätzen sucht nur in der Liste; sein Tipp sagt das.
  Der Umschalter links neben dem Logo (Symbol einer Seitenleiste, `PanelLeftClose`/`PanelLeftOpen`;
  oder ⌘B, `toggleSidebar` in `shell/sidebarToggle.ts`) blendet sie aus, als View Transition (ohne
  Unterstützung oder bei reduzierter Bewegung sofort); dann bleibt eine Symbolleiste (`.rail`) ohne
  Logo, der Umschalter an derselben Stelle, und auf „Umsätze“ stehen die Bäume als eigene
  Spalte (`.sb-trees`) daneben, deren Breite der Griff ändert. Der Zustand liegt als
  `sidebarCollapsed` im `localStorage`; in der schmalen Ansicht gilt er nicht.
- **Sitzung beenden** (`shell/session.ts`): `signOut()` meldet nur dieses Gerät ab, `lockServer()`
  schließt die Datenbank für alle Benutzer und Geräte. Beide mit Rückfrage.
- **Schmale Ansicht** (bis 860 px, `NARROW_QUERY`): Kopfleiste mit Suche, Auge und Zahnrad (Blatt
  „Einstellungen“, `shell/SettingsSheet.tsx`, derselbe Inhalt wie das Benutzermenü); Tableiste mit
  Übersicht, Umsätze, Konten (`/accounts`), Überweisen und Aufträge. Ab 1280 px
  (`INSPECTOR_QUERY`) sind die Umsatzdetails ein Panel neben der Liste.
- **Kompakte Umsätze** (bis 640 px, `COMPACT_QUERY` in `lib/media.ts`, dieselbe Grenze in `app.css`):
  Der Kopf zeigt Symbol, Name und Saldo in einer Zeile, „Verlauf“ und „Infos“ stehen oben im „…“-Menü
  (`viewEntries` in `pages/transactions/ContextHeader.tsx`), die Filterzeile wischt seitlich.
  „Anzeigename ändern“ (bei Gruppen „Umbenennen“) aus dem „…“-Menü des Kopfs öffnet das Feld im Kopf, nicht im Baum.
- **Einstellungen:** Die Bereiche stehen in `lib/settingsTabs.ts` (`SETTINGS_TABS`), in Gruppen
  (`SETTINGS_GROUPS`: Daten, Ich, Verwaltung). Breit sind sie eine Liste links (`.settings-side`),
  schmal ein `Select` „Bereich“ (`.settings-pick`). Welche Form gilt, entscheidet eine Container-Abfrage
  auf der Breite des Inhalts (`.settings-wrap`, ab 680 px die Liste), nicht die Fensterbreite, denn
  die Seitenleiste nimmt unterschiedlich viel Platz. Unter **Konten** steht je Bankzugang
  (`components/BankAccess.tsx`) alles, was abruft, als Symbol in einer Spalte (`.cc-tools` im Kopf,
  dasselbe in jeder Kontozeile und bei „Weitere Konten bei der Bank“), dahinter die Spalte der
  „…“-Menüs. Eine Zeile ohne Abruf hält mit `.mini-gap` die Beträge in der Flucht. Sichtbare Knöpfe nur,
  wo etwas zu tun ist (`cta`, etwa „Freigabe erneuern“). Die Karten (`components/ConnCard.tsx`, auch für
  Offline-Konten) sind anfangs eingeklappt und zeigen dann den Status des Abrufs im Kopf.
- **Touch:** Klickflächen mindestens 24 px, bei `pointer: coarse` mindestens 40 px.

## Tests

`npm test` führt Vitest für `shared`, `server`, die Konnektoren (`fints`, `enablebanking`, `vwbank`), den
Web-Client und `scripts` (die Prüfung des Vertrags) aus. Die Swift-Tests laufen mit `npm run test:apple`
(siehe [Apps für iOS](#apps-für-ios)), in der CI über `apple.yml`. Server-Tests starten die App mit
`createTestApp()` auf einem frischen temporären Datenverzeichnis und einer schnellen
Schlüsselableitung; **kein Test öffnet die Daten einer laufenden Installation.** Tests sprechen nie
mit einer Bank.

`npm run check` startet Tests, Typprüfung, Lint und `parity:check` gleichzeitig (`scripts/check.mjs`) und zeigt je
Prüfung eine Zeile, bei einem Fehler die ganze Ausgabe.

Eine Test-App spielt nicht jedes Mal alle Migrationen ein: `server/src/testing/testVault.ts` baut je
Testdatei einmal eine leere, verschlüsselte Datenbank mit allen Migrationen, kopiert sie und stellt die
Kopie auf den Schlüssel der Test-App um. Die Migrationen selbst prüfen `db/migrations` und die Tests mit
dem echten `Vault`.

Mit `MBM_RECORD_TOPICS=<Verzeichnis>` schreibt jede Test-App beim Schließen auf, welche Themen jede
schreibende Route gemeldet hat (`server/src/testing/topicRecorder.ts`). Zwei solche Läufe vor und nach
einem Umbau zeigen, ob eine Route ein Thema verloren hat.

Nach jeder erfolgreichen schreibenden Anfrage prüft jede Test-App, ob die Herkunft der Zahlungen
aktuell ist (`server/src/testing/fundingCheck.ts`): Sie lässt den Zuordner für jedes Konto in einer
Transaktion laufen, die sie zurückrollt, und vergleicht. Ändert er etwas, hat ein Anwendungsfall
`c.assessFunding(...)` vergessen; der Test schlägt beim Schließen der App fehl.

### Web-Client

Der Web-Client hat zwei Projekte: `web` für reine Logik (`*.test.ts` in Node) und `web-ui` für
Komponenten (`*.test.tsx` in jsdom mit Testing Library). Die Hilfen dafür liegen in
`clients/web/src/testing/`:

- `setup.ts` ergänzt, was jsdom fehlt (`matchMedia`, `ResizeObserver`, `scrollIntoView` und andere),
  und setzt einen stillen WebSocket ein. Nach jedem Test leert es Abfragen, UI-Zustand und
  `localStorage`.
- `fakeApi(handlers)` beantwortet die Anfragen des Clients. Es ordnet sie über die Routenliste in
  `shared/src/api.ts` zu, antwortet aus Startdaten (`startData()`) und den Antworten des Tests und
  **prüft jede Antwort gegen das Schema der Route.** Eine ungültige Antwort oder eine Anfrage ohne
  Antwort lässt den Test scheitern. `failure(status, code, message)` antwortet mit einem Fehler.
- `fixtures.ts` baut erfundene Konten, Umsätze und Überweisungen, ohne echte Namen, Kontonummern
  oder BLZ.
- `renderApp(path)` zeigt die ganze App mit Router auf einer Route.

`clients/web/src/architecture.test.ts` prüft den Aufbau des Web-Clients:

- Es gibt keine Importzyklen.
- `lib/` importiert nichts aus der Oberfläche: nicht aus `components/`, `dialogs/`, `pages/`,
  `screens/`, `shell/`, `router.tsx` oder `main.tsx`.
- `components/` importiert nichts aus `dialogs/`, `pages/`, `screens/`, `shell/`, `router.tsx` oder
  `main.tsx`.

Alle drei Regeln zählen nur Importe zur Laufzeit; `import type` ist überall erlaubt. Seiten lesen ihre Suchparameter deshalb über `getRouteApi("/pfad")`, statt die Route aus
`router.tsx` zu importieren.

## Dokumentation und Screenshots

Die Dokumentation sind die Seiten in `docs/`. MkDocs Material baut daraus die Site, die
`.github/workflows/docs.yml` von `main` auf GitHub Pages veröffentlicht
(stefgo.github.io/my-banking-manager). Jede Seite muss auch auf GitHub lesbar bleiben; Bilder und
Links deshalb relativ.

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-docs.txt
.venv/bin/mkdocs serve                # Vorschau auf Port 8000
.venv/bin/mkdocs build --strict       # wie der Workflow: tote Links und Anker brechen ab
npm run screenshots                   # alle Bilder in docs/assets/screenshots/ neu
```

- `mkdocs.yml` setzt `theme.font: false`: Die Site lädt keine Schriften von Google.
- **Gesammelt, nicht je Änderung:** Jede sichtbare Änderung bekommt eine Zeile in
  `.release/doku-offen.md`. Seiten unter `docs/guide/` und Bilder zieht ein Doku-Durchgang vor dem
  Merge nach `main` nach und leert die Liste (siehe [Veröffentlichung](#veröffentlichung-images)).
- Die Screenshots entstehen ohne Server aus erfundenen Daten, deren Antworten gegen die Schemas der
  Routen geprüft werden: [scripts/screenshots/README.md](https://github.com/stefgo/my-banking-manager/blob/main/scripts/screenshots/README.md).

## Code-Stil

4 Leerzeichen, doppelte Anführungszeichen, TypeScript überall. Code und Kommentare auf Englisch,
die Oberfläche auf Deutsch. ESLint (`eslint.config.js`) mit typescript-eslint sowie react-hooks und
react-refresh für den Web-Client: Eine Datei mit Komponenten exportiert nur Komponenten; Hilfsfunktionen
liegen in eigenen Dateien (`lib/`, `components/rows.ts`, `components/pickItems.tsx`).

Große Seiten haben einen Ordner neben sich (`pages/transactions/`, `pages/transfer/`,
`pages/overview/`, `pages/settings/`) mit ihren Teilkomponenten und Hooks. Hooks, die Tastenkürzel
der Shell brauchen, bleiben dort, denn `lib/` darf die Oberfläche nicht importieren. Reine Funktionen
liegen in `lib/` und haben Tests (etwa `lib/transferForm.ts`).

**Styles:** Das Design steht in `clients/web/src/styles/app.css`, Tailwind liefert nur Utilities.
Feste Werte stehen oben in `:root`: Schriftgrößen `--fs-1` (11,5 px, die kleinste) bis `--fs-10`,
Radien `--r-mark`, `--r-xs`, `--r-sm`, `--r-md`, `--r-lg` und `--r-full`, Farben als ein Block
`light-dark(hell, dunkel)`. Regeln nehmen Schriftgrößen und Radien nur aus diesen Werten.
`styles/tokens.test.ts` prüft das, dazu dass jeder benutzte Wert existiert und dass die Textfarben
(`--fg`, `--muted`, `--faint`, `--iris`, `--pos`, `--warn`, `--neg`) auf `--bg`, `--surface` und
`--surface-2` hell wie dunkel mindestens 4,5:1 erreichen (WCAG AA). Inline
stehen nur berechnete Werte: CSS-Variablen wie `--d` und `--w`, `transform` und `height` der langen
Listen, berechnete Breiten. Die Utilities liegen in `@layer utilities`, `app.css` in keiner Ebene.
**Setzt eine Regel aus `app.css` dieselbe Eigenschaft, gewinnt sie immer**, gleich wie spezifisch
die Utility ist. Das gilt etwa für `p { margin: 0 }`, `.form-grid` (Abstand, Breite), `.actions`
(Ausrichtung) und `.limit`. Dort hilft ein Modifikator in `app.css`:

- `.form-grid.wide`: ohne Höchstbreite
- `.form-grid.roomy`: 16 px Abstand
- `.actions.centered` und `.actions.leading`: mittig bzw. links ausgerichtet
- `.limit.full`: ganze Breite, ohne Abstand oben

## Veröffentlichung (Images)

Vorbild ist DIM (Docker Instance Manager); Version und Release-Notizen kommen aus den zentralen
Workflows in [stefgo/release-workflows](https://github.com/stefgo/release-workflows).

**Branches:** `main` ist der freigegebene Stand, `dev` die Entwicklung. Nur diese beiden werden
gepusht (`.githooks/pre-push`), Themen-Branches bleiben lokal. Doku-Seiten, Screenshots und
Diagramme werden auf `dev` gesammelt nachgezogen: offene Punkte stehen in `.release/doku-offen.md`,
und ein Push auf `main` bricht ab, solange die Liste nicht leer ist. `dev` wird mit Historie nach `main`
gemergt (kein Squash, kein Rebase), nach einem Release `main` zurück nach `dev`.

**Commit-Nachrichten:** Conventional Commits mit deutschem Betreff, z. B.
`feat: Überweisen als Dialog` oder `fix(umsätze): Filter je Konto bleibt erhalten`. `feat` erhöht
die Minor-Stelle, `fix`, `perf` und `revert` die Patch-Stelle, andere Typen (`refactor`, `docs`,
`chore`, `test`, `build`, `ci`, `style`) lösen kein Release aus. Einen Bruch kennzeichnet eine
Fußzeile `BREAKING CHANGE: …` (erhöht die Minor-Stelle), nie ein `!`. Lokal prüft
`.githooks/commit-msg` (aktiv nach `npm install`), in der CI commitlint die Commits eines Pull
Requests.

**Workflows** (`.github/workflows/`):

| Workflow | Wann | Was |
|---|---|---|
| `ci.yml` „Check Code“ | Push auf Themen-Branches, Pull Requests; von den anderen aufgerufen | build, typecheck, lint, test, `contracts:check`, `parity:check`, `contracts:compat`, die Tests in einem eigenen Job daneben; Commit-Nachrichten (nur PR); deckt `cleanup-packages.yml` alle Images ab? |
| `apple.yml` „Check Apple Client“ | Push auf `main`/`dev` und Pull Requests mit Änderungen an `clients/apple`, `contracts/server-api.yaml` oder dem Testserver; von Hand | auf `xcode-27` (macOS 27, Xcode 27): MBMCore-Tests gegen den Testserver, Bau der iOS-App ohne Signatur; nicht in der Kette der Releases |
| `build.yml` „Build Images“ | Push auf `main`/`dev` (nicht bei reinen `.md`-Änderungen), Versions-Tag, von Hand | Prüfungen und gleichzeitig alle fünf Images je Architektur auf eigenem Runner (amd64, arm64 nativ), Push nur per Digest, Smoke-Test und Schwachstellen-Scan; erst wenn alles bestanden ist, Tags und Signatur. Images eines gescheiterten Laufs bleiben ohne Tag, bis `cleanup-packages.yml` sie löscht |
| `release.yml` „Create Release“ | nur von Hand im Actions-Tab | Release von `main` oder Beta von `dev` (siehe unten) |
| `audit.yml` „Audit Dependencies“ | montags, von Hand | `npm audit` über die ganze Lock-Datei, auch indirekte Pakete; hält keinen Build und kein Release auf |
| `cleanup-packages.yml` „Prune Registry“ | nachts, von Hand (Standard: Probelauf) | löscht alte, unmarkierte Images in ghcr.io, prüft die geschützten Tags |

**Images** (`ghcr.io/<owner>/…`, jeweils für amd64 und arm64):

| Image | Dockerfile | Inhalt |
|---|---|---|
| `mbm-server` | `docker/server.Dockerfile` | Server und Web-Client; Konnektoren über ihre Sockets |
| `mbm-fints` | `docker/fints.Dockerfile` | FinTS-Konnektor allein, **nie** mit Produkt-ID |
| `mbm-enablebanking` | `docker/enablebanking.Dockerfile` | Enable-Banking-Konnektor (PSD2) allein |
| `mbm-vwbank` | `docker/vwbank.Dockerfile` | VW-Bank-Konnektor (Online-Banking, nur lesend) allein |
| `mbm-server-full` | `docker/server-full.Dockerfile` | Server, Web-Client und alle drei Konnektoren im selben Prozess |

| Anlass | Tags | Produkt-ID in `mbm-server-full` |
|---|---|---|
| Push auf `main` / `dev` | `main` bzw. `dev`, `sha-<kurz>` | nein |
| Release `v1.2.0` | `1.2.0`, `1.2`, `sha-<kurz>`, `latest` | ja |
| Beta `v1.2.0-beta.1` | `1.2.0-beta.1`, `sha-<kurz>` (nie `latest`) | ja |

Der **Smoke-Test** startet `mbm-server`, `mbm-fints`, `mbm-enablebanking` und `mbm-vwbank` so wie
`compose.split.yaml` und daneben `mbm-server-full` so wie `compose.yaml` (nur lesbares
Dateisystem, tmpfs für `/tmp` und die Sockets, `no-new-privileges`, ohne Linux-Capabilities, ohne Abruf bei bundesbank.de).
Er prüft `/api/health` beider Server, die drei Konnektoren über den gemeinsamen Socket aus dem
Server-Container und die Startzeilen der Konnektoren: `mbm-fints` immer „no product ID“,
`mbm-server-full` „embedded (product ID of this build)“ in offiziellen Images, sonst „embedded (no
product ID …)“; der Enable-Banking-Konnektor „listening on /run/mbm/enablebanking.sock“ bzw.
„embedded“, der VW-Bank-Konnektor „listening on /run/mbm/vwbank.sock“ bzw. „embedded“. Schlägt er fehl, bleiben die
Images ohne Tag; „Prune Registry“ räumt sie weg.

Neben dem Smoke-Test prüft **Trivy** jedes Image auf bekannte Schwachstellen (das für amd64, stellvertretend
für beide Architekturen). Eine kritische mit verfügbarer Korrektur hält den Build vor dem Taggen an. Alle
hohen und kritischen stehen im Repository unter Security → Code scanning.

Nach dem Taggen signiert `build.yml` alle fünf Images mit **cosign**, ohne eigenen Schlüssel: Die Identität ist
das OIDC-Token des Workflows. Signiert wird der Digest, die Signatur gilt also für jeden Tag darauf. Jedes
Image trägt außerdem SBOM und Provenance (`mode=max`); die Provenance nennt die Namen der Build-Secrets, nie
ihren Wert. Wie man das prüft, steht unter [Images prüfen](operations.md#images-prüfen). Die Actions in den
Workflows pinnt Renovate per Commit und übernimmt neue Fassungen erst nach drei Tagen, nur die eigenen aus
`stefgo/release-workflows` bleiben beim Tag. Das Basis-Image `node` bleibt beim Tag, damit jeder Build die neuesten
Sicherheitsupdates enthält.

**Release erstellen:**

1. Den von Hand geschriebenen Teil der Notizen in `.release/next.md` schreiben (unter dem
   Kommentar, Überschriften mit `###`). Ohne Text lehnt der Release ab. Eine Beta behält den Text,
   das stabile Release leert die Datei wieder. `.release/footer.md` steht unter jedem Release.
2. Actions → „Create Release“ → Branch `main` (Release) oder `dev` (Beta) → zuerst mit
   `dry_run` (Standard): zeigt Version und Notizen. `bump: auto` liest die Commit-Typen; `patch`,
   `minor` oder `major` erzwingen die Stufe.
3. Ohne `dry_run`: Tag, GitHub-Release, `CHANGELOG.md`, Version in `package.json` und den vier
   Workspaces (der Konnektor meldet seine Version als Produktversion an die Bank). Danach startet
   und erwartet der Workflow `build.yml` auf dem Tag.

Die Workspace-Einträge in `package-lock.json` behalten bis zum nächsten lokalen `npm install` die
alte Version; `npm ci` nimmt das hin.

**Produkt-ID.** Die FinTS-Produkt-ID darf nach den Registrierungsbedingungen nur im registrierten
Produkt stecken, nicht im Quellcode, nicht separat veröffentlicht und nicht in einer Bibliothek für
Dritte. Deshalb:

- Sie liegt nur als Repository-Secret `FINTS_PRODUCT_ID` auf GitHub und geht als **Build-Secret**
  (nicht als `--build-arg`, das bliebe in der Image-Historie) in `docker/server-full.Dockerfile`.
  Dort landet sie in `connectors/fints/dist/product-id` (von Git und Docker-Kontext
  ausgeschlossen), aber nur mit `--build-arg MBM_FINTS_OFFICIAL=1`; ohne das Secret bricht ein
  solcher Build ab.
- **`mbm-fints` bekommt die ID nie.** `docker/fints.Dockerfile` kennt weder das Secret noch
  `MBM_FINTS_OFFICIAL`; wer den Konnektor als eigenen Container betreibt, setzt
  `MBM_FINTS_PRODUCT_ID` selbst.
- Offiziell ist nur der Build eines **Versions-Tags**. Sein Image `mbm-server-full` entsteht ohne jeden
  Cache (kein `cache-from`, kein `cache-to`): Docker nimmt den Inhalt eines Secrets nicht in den
  Cache-Schlüssel auf, und eine Schicht mit der ID läge sonst im Actions-Cache. Alle anderen
  Builds cachen je Image und Architektur.
- `release.yml` prüft vor dem Anlegen des Tags, ob das Secret gesetzt ist, `build.yml` auf einem
  Tag noch einmal. `:main`, `:dev`, die CI und Pull Requests (auch aus Forks) bauen ohne ID.
- Reihenfolge im Konnektor (`connectors/fints/src/product.ts`): `MBM_FINTS_PRODUCT_ID` vor der
  Datei des Builds, sonst keine.
- Der FinTS-Konnektor wird nicht als eigenständiges Paket (npm) veröffentlicht; ein solches Paket
  bekäme nie eine ID.
- Die ID nie in README, Doku, Tests, Logs oder Commit-Nachrichten schreiben.
