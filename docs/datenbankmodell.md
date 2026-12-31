# Datenbankmodell

Alle Tabellen, Spalten und Beziehungen der Server-Datenbank und die Schlüssel, die sie schützen.
Stand: Schema nach Migration `0063-rule-topics`. Maßgeblich bleibt der Code in
`server/src/db/migrations/`. Wie du die Seite nach einer neuen Migration nachziehst, steht unter
[Diese Seite pflegen](#diese-seite-pflegen).

| | |
| --- | --- |
| Datenbank | SQLite über better-sqlite3-multiple-ciphers |
| Verschlüsselung | die ganze Datei samt WAL, SQLCipher-kompatibel (AES-256 + HMAC) |
| Tabellen | 43, davon `migrations` für Umzug |
| Views | 4: `counter_sides`, `transactions_full`, `live_transactions`, `account_balances` |
| Migrationen | 63 |

## Speicher und Schlüssel

Im Datenverzeichnis liegen drei Dateien: `mbm.db` mit WAL, ganz verschlüsselt; `keystore.json` mit
dem verpackten Datenschlüssel; `blz.json`, das öffentliche BLZ-Verzeichnis, als einzige
unverschlüsselte Datei. Kein Passwort liegt auf der Platte. Was das für den Betrieb heißt, steht
unter [Technische Details](operations.md#verschlüsselung).

![Schlüsselkette: Passwort, Passkey oder Wiederherstellungsschlüssel packen den Datenschlüssel aus keystore.json aus. Er öffnet mbm.db und liefert den Feldschlüssel für das TOTP-Geheimnis. Bankzugangsdaten versiegelt zusätzlich der Benutzerschlüssel.](assets/diagrams/datenbank-schluessel.svg)

Jedes Benutzerpasswort und jeder Passkey packt denselben Datenschlüssel aus und öffnet damit die
ganze Datenbank. Beim Passkey kommt der Schlüssel per HKDF aus der PRF-Ausgabe, die nur das Gerät
liefert. Bankzugangsdaten sind zusätzlich mit dem Benutzerschlüssel ihres Besitzers versiegelt
(blau). Den öffnen nur dessen Passwort, Passkey oder Sitzungstoken, also nur während einer Anfrage
des Besitzers.
Die versiegelten Spalten unten im Bild liegen selbst wieder in der verschlüsselten `mbm.db`.

- **Datenbank öffnen** (`server/src/db/database.ts`): `cipher = 'sqlcipher'`, `legacy = 4`,
  `key` = Datenschlüssel als Hex. Ein falscher Schlüssel scheitert beim ersten Lesen.
- **Pragmas danach:** `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`,
  `secure_delete = ON` (gelöschte Inhalte werden überschrieben).
- **Versiegelte Felder:** AES-256-GCM. Mit dem Feldschlüssel `v1.iv.tag.daten`
  (`crypto/secrets.ts`); der Benutzerschlüssel mit Passwort `uk1.salt.iv.tag.daten`, mit der
  Benutzer- bzw. Geräte-ID als zusätzlich authentifizierten Daten (`services/userkey.ts`).

## Übersicht

Im Mittelpunkt stehen `accounts` und `transactions`. Links hängen die Konten an den Bankzugängen,
rechts die Kategorien und Regeln an den Buchungen. Oben die Benutzer, unten die Aufträge.

[![Tabellen der MBM-Datenbank, farbig nach Bereich, mit ihren Fremdschlüsseln](assets/diagrams/datenbank-tabellen.svg)](assets/diagrams/datenbank-tabellen.svg)

Klick auf das Bild öffnet es in voller Größe.

- **Farbe des Streifens:** der Bereich, wie in den Abschnitten unten – violett Benutzer und
  Sitzungen, türkis Bankzugänge, blau Konten, grün Buchungen, ocker Kategorien und Regeln, rosa
  Aufträge und Überweisungen, grau eigenständig.
- **Pfeile** zeigen vom Fremdschlüssel zur Tabelle, auf die er verweist, über die naheliegende
  Spalte (`account_id` → `accounts` usw.). Durchgezogen: `ON DELETE CASCADE`; gestrichelt:
  `ON DELETE SET NULL`; orange: ohne Löschregel, das Löschen ist gesperrt; gepunktet: Verweis ohne
  Fremdschlüssel.
- **Im Kasten:** »→ tabelle« ist ein Verweis auf eine entfernte Tabelle, der nicht als Pfeil
  gezeichnet ist; »↺ spalte« ein Verweis auf die eigene Tabelle. Jeder Fremdschlüssel steht mit
  seiner Löschregel in den Tabellen unten.

## Konventionen

| Was | Wie |
| --- | --- |
| Beträge | `INTEGER` in Cent, mit Vorzeichen: negativ ist ein Abgang. Kein Gleitkomma. |
| Daten | `TEXT` als `JJJJ-MM-TT` (Buchungstag, Wertstellung, Termine). |
| Zeitpunkte | `TEXT` als ISO 8601 in UTC, Spalten auf `_at` (`created_at`, `fetched_at` …). |
| Ja / Nein | `INTEGER` 0 oder 1; neuere Spalten mit `CHECK (x IN (0, 1))`. |
| Strukturierte Werte | JSON in `TEXT` (`info_attributes`, `info_dates`, `config`, `raw`, `definition`, `previous` …), geprüft mit den Zod-Schemas in `shared`. |
| Leer oder NULL | Neue Textspalten sind `NOT NULL DEFAULT ''`. NULL nur, wo „fehlt“ und „leer“ etwas anderes bedeuten; das steht dann in der Beschreibung. |
| Symbole und Farben | `icon` und `color` sind Namen aus `shared/src/symbols.ts` bzw. der Palette (`violet`, `teal`, `neutral` …), keine Farbwerte. |
| Reihenfolge | `position` ordnet Geschwister in Bäumen und Listen (Gruppen, Konten, Kategorien, Regeln, Karten). |
| Views und Trigger | Views nur zum Lesen: `transactions_full` und `live_transactions` setzen eine Buchung aus ihren zwei Zeilen zusammen; die Dienste lesen Buchungen über `bookingview.ts`, das `transactions_full` liest, `account_balances` liefert den Saldo der Konten; `counter_sides` ist eine Lesehilfe für Abfragen von Hand. Geschrieben wird immer in die Tabellen. Keine Trigger: Was ein Index nicht ausdrücken kann, sichert genau ein Modul im Server, über das jede Änderung läuft (`bookingstore.ts`, `linkstore.ts`, `fundingstore.ts`, `syncstate.ts`, …), und ein Test sucht nach anderen Schreibstellen. Baut eine Migration eine Tabelle neu, die eine View liest, legt sie die View neu an. |
| Kennungen | `INTEGER PRIMARY KEY AUTOINCREMENT`: Die Kennung einer gelöschten Zeile kommt nie wieder, auch nicht für einen Client, der sie noch kennt. Ausnahme: `uncategorized_slot` (feste Kennung); geprüft in `migrations.test.ts`. `activity_log` hat AUTOINCREMENT *seit 0054*, seit Einträge nach der Aufbewahrungsdauer gehen. |

## Tabellen

Nach Bereich geordnet, die Spalten in der Reihenfolge der Datenbank. „Seit“ in der Bedeutung nennt die
Migration, die eine Spalte hinzugefügt hat; ohne diese Angabe stammt sie aus `0001-initial`. In den
Regeln steht `→ tabelle` für einen Fremdschlüssel mit seiner Löschregel.

### Benutzer und Sitzungen

Wer sich anmeldet, mit welchem Gerät, und was jeder für sich eingestellt hat. Konten, Buchungen und Kategorien haben keinen Besitzer: Sie gehören der Instanz. Kontogruppen gehören dem Benutzer. Verwalter sehen alles; was ein Mitglied mit einem Konto darf, steht in `account_access`. Persönlich sind nur Bankanmeldungen, Lesestatus, Einstellungen, Übersichtskarten und wie jemand ein Konto nennt und darstellt (`account_views`).

#### `users`

Ein Benutzer der Instanz. Es gibt keinen Passwort-Hash: Ein Passwort ist richtig, wenn es den Schlüsselplatz des Benutzers in keystore.json öffnet. Der Name steht dort nur als HMAC.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` | Kennung; in keystore.json als userId des Schlüsselplatzes. |
| `name` | TEXT | `NOT NULL` `UNIQUE` `NOCASE` | Anmeldename, Groß- und Kleinschreibung zählen nicht. |
| `totp_secret` | TEXT |  | TOTP-Geheimnis, mit dem Feldschlüssel versiegelt (v1.iv.tag.daten). NULL: kein zweiter Faktor eingerichtet. |
| `totp_last_step` | INTEGER |  | Zuletzt verbrauchter 30-Sekunden-Schritt; derselbe Code gilt nicht zweimal. |
| `created_at` | TEXT | `NOT NULL` | Angelegt (ISO-Zeitpunkt). |
| `last_login_at` | TEXT |  | Letzte Anmeldung. |
| `sealed_user_key` | TEXT |  | Benutzerschlüssel, mit dem Passwort versiegelt (scrypt + AES-256-GCM, Format uk1.salt.iv.tag.daten). Er versiegelt die Bankanmeldungen des Benutzers. |
| `role` | TEXT | `NOT NULL` `CHECK admin / member` `= 'member'` | Verwalter (alle Rechte auf alle Konten) oder Mitglied (nur, was in `account_access` steht). Mindestens ein Verwalter bleibt. *Seit 0059.* |

#### `account_access`

Was ein Mitglied mit einem Konto darf. Ohne Zeile sieht es das Konto nicht. Verwalter haben keine Zeilen, sie dürfen alles. *Seit 0059.*

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `user_id` | INTEGER | `PK` `→ users CASCADE` | Das Mitglied. |
| `account_id` | INTEGER | `PK` `→ accounts CASCADE` | Das Konto. |
| `level` | TEXT | `NOT NULL` `CHECK read / edit / manage` | Ansehen, Bearbeiten (auch Überweisen) oder Verwalten; jede Stufe schließt die vorige ein. |
| `granted_by` | INTEGER | `→ users SET NULL` | Wer das Recht gegeben hat; NULL, wenn das Mitglied das Konto selbst angelegt hat. |
| `granted_at` | TEXT | `NOT NULL` | Seit wann (ISO-Zeitpunkt). |

**Indizes:**

- `account_access_account (account_id)`
- `account_access_granted_by (granted_by)`

#### `account_views`

Wie ein Benutzer ein Konto für sich nennt, darstellt und einordnet. Gespeichert ist nur, was vom Konto abweicht: Ohne Zeile sieht er es wie in `accounts`, am Ende der obersten Ebene. Eine Zeile bleibt, wenn er den Zugriff verliert; bekommt er ihn wieder, steht das Konto am alten Platz. Regeln und Protokoll lesen die Tabelle nie, nur `server/src/services/accountviews.ts` greift auf sie zu. *Seit 0062.*

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `user_id` | INTEGER | `PK` `→ users CASCADE` | Der Benutzer. |
| `account_id` | INTEGER | `PK` `→ accounts CASCADE` | Das Konto. |
| `group_id` | INTEGER | `→ account_groups`, zusammen mit `user_id` | Eigene Gruppe; NULL: oberste Ebene. |
| `position` | INTEGER |  | Reihenfolge unter Geschwistern; NULL: noch nicht einsortiert, am Ende. |
| `name` | TEXT | `CHECK nicht leer` | Anzeigename, muss nicht eindeutig sein; NULL: der Startname (`accounts.name`). |
| `icon` | TEXT |  | Eigenes Symbol; NULL: wie am Konto. |
| `color` | TEXT |  | Eigene Farbe; NULL: wie am Konto. |
| `hidden` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | Ausgeblendet: steht in der Auswahl zum Überweisen zuletzt. |

**Indizes:**

- `account_views_account (account_id)`
- `account_views_group (group_id, user_id)`

#### `devices`

Sitzungen: eine Anmeldung im Browser (web) oder ein eingerichtetes Gerät (device). Der Server kennt nur den Hash des Tokens, das Token selbst liegt beim Client.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `user_id` | INTEGER | `NOT NULL` `→ users CASCADE` | Besitzer der Sitzung. |
| `name` | TEXT | `NOT NULL` | Anzeigename, etwa Browser und System. |
| `kind` | TEXT | `NOT NULL` `CHECK web / device` | Browser-Sitzung oder eingerichtetes Gerät. |
| `token_hash` | TEXT | `NOT NULL` `UNIQUE` | SHA-256 des Sitzungstokens. |
| `created_at` | TEXT | `NOT NULL` |  |
| `last_seen_at` | TEXT |  | Letzte Anfrage. |
| `revoked_at` | TEXT |  | Gesetzt: abgemeldet oder widerrufen; das Token gilt nicht mehr. |
| `idle_locked_at` | TEXT |  | Gesetzt, solange die Sitzung nach Inaktivität gesperrt ist. |
| `sealed_user_key` | TEXT |  | Benutzerschlüssel, versiegelt mit einem Schlüssel aus dem Token (HKDF). So kann der Server Bankzugangsdaten nur während einer Anfrage des Besitzers öffnen. |
| `password_at` | TEXT |  | Letzte Eingabe von Passwort oder Passkey; eine Überweisung fragt nach einer Weile erneut. |

#### `passkeys`

Die Passkeys eines Benutzers, wie er sie sieht. Was die Datenbank öffnet, liegt in keystore.json: Credential-ID, öffentlicher Schlüssel und der Datenschlüssel, verpackt mit einem Schlüssel aus der PRF-Ausgabe des Passkeys. Ein Platz ohne Zeile hier öffnet nichts; die Anmeldung entfernt ihn. *Seit 0055.*

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `user_id` | INTEGER | `NOT NULL` `→ users CASCADE` | Besitzer. |
| `credential_id` | TEXT | `NOT NULL` `UNIQUE` | Credential-ID (base64url), dieselbe wie im Platz in keystore.json. |
| `name` | TEXT | `NOT NULL` | Anzeigename, etwa »iPhone«. |
| `sealed_user_key` | TEXT |  | Benutzerschlüssel, versiegelt mit einem Schlüssel aus der PRF-Ausgabe (HKDF + AES-256-GCM, Format uk1.iv.tag.daten). NULL, wenn ein anderer das Passwort gesetzt hat; dann verlangen die Bankanmeldungen ihre Zugangsdaten neu. |
| `created_at` | TEXT | `NOT NULL` |  |
| `last_used_at` | TEXT |  | Letzte Anmeldung mit diesem Passkey. |

**Indizes:**

- `passkeys_user (user_id)`

#### `user_settings`

Einstellungen als Schlüssel und Wert, je Benutzer und Geltungsbereich (alle Clients, nur Web, nur macOS,
nur iOS; `ios` seit 0057).

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `user_id` | INTEGER | `PK` `→ users CASCADE` |  |
| `scope` | TEXT | `PK` `CHECK all / web / macos / ios` | Für welche Clients die Einstellung gilt. |
| `key` | TEXT | `PK` | Name der Einstellung. |
| `value` | TEXT | `NOT NULL` | Wert als JSON. |
| `updated_at` | TEXT | `NOT NULL` |  |

#### `dashboard_cards`

Die Karten der Übersicht eines Benutzers, auf einem Raster mit 12 Spalten.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `user_id` | INTEGER | `NOT NULL` `→ users CASCADE` |  |
| `position` | INTEGER | `NOT NULL` | Reihenfolge. |
| `type` | TEXT | `NOT NULL` | balance, recent, groups, cashflow, upcoming oder category (geprüft im Schema von shared, nicht per CHECK). |
| `width` | INTEGER | `NOT NULL` `CHECK 1–12` | Breite in Spalten. |
| `height` | INTEGER | `CHECK NULL oder 2–12` | Höhe in Zeilen; NULL folgt dem Inhalt. |
| `title` | TEXT |  | Eigener Titel; NULL: Standardtitel. |
| `config` | TEXT | `NOT NULL` | JSON mit den Einstellungen der Karte (Konten, Zeitraum …). |

#### `activity_log`

Protokoll: wer wann was getan hat. Bleibt lesbar, wenn Benutzer oder Gerät gelöscht werden. Einträge
gehen nur nach der Aufbewahrungsdauer der Installation (`instance_settings`, `activityRetention`):
beim Öffnen der Datenbank, einmal täglich und direkt nach dem Ändern der Dauer (*seit 0054*).

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` | AUTOINCREMENT *seit 0054*. |
| `created_at` | TEXT | `NOT NULL` |  |
| `user_id` | INTEGER | `→ users SET NULL` |  |
| `user_name` | TEXT |  | Name zum Zeitpunkt des Eintrags; bleibt, wenn der Benutzer gelöscht wird. |
| `device_id` | INTEGER | `→ devices SET NULL` |  |
| `action` | TEXT | `NOT NULL` | Was geschah, z. B. login_failed, password_changed, totp_set_up, import, import_undone, sync, sync_failed, transaction_deleted, transaction_purged, rules_applied, user_created. |
| `target` | TEXT |  | Worauf es sich bezog, z. B. der Name des Bankzugangs; bei einem Konto sein Startname zum Zeitpunkt. |
| `details` | TEXT |  | Kurzer Text, z. B. »12 neue Umsätze« oder die Fehlermeldung. |
| `account_ident` | TEXT |  | Das Konto, um das es geht (`accounts.ident`), ohne Fremdschlüssel: Der Ident bleibt, wenn das Konto geht. NULL: kein Konto, oder ein Eintrag von vorher. *Seit 0060.* |

**Indizes:**

- `activity_log_device (device_id)`
- `activity_log_created (created_at)` für die Aufbewahrungsdauer, *seit 0054*

#### `activity_refs`

Die Datensätze, die ein Eintrag des Protokolls nennt, mit ihrem Stand zum Zeitpunkt und den geänderten
Feldern vorher und nachher. Schreibt nur `runChange`
(`server/src/services/change.ts`): Der Anwendungsfall nennt die Buchungen, bevor er sie ändert; verglichen
wird am Ende, nach dem Zuordner, mit dem, was gespeichert ist. *Seit 0054.*

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `activity_id` | INTEGER | `PK` `NOT NULL` `→ activity_log CASCADE` |  |
| `kind` | TEXT | `PK` `NOT NULL` | Art des Datensatzes: `transaction`, `import` (Liste `ACTIVITY_REF_KINDS` in shared/src/activity.ts). Kein CHECK, damit eine neue Art keinen Umbau braucht. |
| `ref_id` | INTEGER | `PK` `NOT NULL` | Kennung des Datensatzes, ohne Fremdschlüssel: Sie bleibt, wenn der Datensatz geht. Kennungen werden nie neu vergeben. |
| `snapshot` | TEXT | `NOT NULL` | JSON: der Datensatz zum Zeitpunkt, rohe Werte (Konto als { ident, name }, Buchungstag, Betrag in Cent, Gegenseite; bei einem Import der Dateiname). |
| `changes` | TEXT | `NOT NULL` `DEFAULT []` | JSON [{ field, before, after }]: geänderte Felder mit rohen Werten (`ACTIVITY_FIELDS`); eine neue Buchung mit allen Werten, eine endgültig gelöschte mit `purged`. Das Konto einer Gegenbuchung als { ident, name }; ident NULL: aus einem älteren Eintrag nicht belegbar. |

**Indizes:**

- `activity_refs_ref (kind, ref_id)`: die Einträge zu einem Datensatz (Verlauf in den Umsatzdetails)

### Bankzugänge

Ein Bankzugang (bank_connections) ist die Bank selbst und wird von allen Benutzern geteilt. Was nur ein Konnektor kennt, steht in dessen Tabelle: fints_connections, psd2_connections oder web_connections. Jeder Benutzer hat am Zugang höchstens eine eigene Anmeldung (bank_logins) mit eigenen, versiegelten Zugangsdaten. bank_login_accounts hält fest, welche Anmeldung welches Konto erreicht und was sie dort darf; bank_consents die Zustimmungen bei PSD2.

#### `bank_connections`

Eine Bank, über FinTS, über PSD2 bei Enable Banking oder über ihr Online-Banking (nur lesend). Jeder Zugang hat genau eine Zeile in der Tabelle seines Konnektors. Das sichern `createConnection`, `createPsd2Connection` und `createWebConnection` in `server/src/services/bankaccess.ts`: Nur sie legen Zugänge an, Haupt- und Untertabelle in einer Transaktion. Bis 0039 standen Bankleitzahl, FinTS-Adresse, BIC, ASPSP und Land hier, jeweils leer beim anderen Konnektor.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `name` | TEXT | `NOT NULL` | Anzeigename des Zugangs. |
| `connector` | TEXT | `NOT NULL` `CHECK fints / psd2 / web` | Art des Zugangs: FinTS, PSD2 (über den Konnektor `enablebanking`) oder Online-Banking (`web`, *seit 0052*; der Konnektor folgt aus `web_connections.site`). Bis *0046* hieß PSD2 hier `enablebanking`. |
| `bank_name` | TEXT | `NOT NULL` | Name der Bank. |
| `icon` | TEXT | `NOT NULL` | Symbolname. |
| `color` | TEXT | `NOT NULL` | Farbname. |
| `created_at` | TEXT | `NOT NULL` |  |

#### `fints_connections`

Was ein FinTS-Zugang braucht, *seit 0039*. Eine Zeile je Zugang mit `connector = 'fints'`.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `connection_id` | INTEGER | `PK` `→ bank_connections CASCADE` |  |
| `blz` | TEXT | `NOT NULL` `CHECK nicht leer` | Bankleitzahl. |
| `fints_url` | TEXT | `NOT NULL` `CHECK nicht leer` | FinTS-Adresse. |
| `bic` | TEXT |  | Aus dem BLZ-Verzeichnis der Bundesbank, wenn bekannt. |

Mehrere Zugänge zur selben Bank sind erlaubt, je Anmeldung einer (bis 0057 galt `UNIQUE (blz, fints_url)`). Dass ein Konto nur über einen Zugang in MBM steht, prüft `heldBy` in `server/src/services/bankaccess.ts` bei der Übernahme.

**Indizes:**

- `fints_connections_blz (blz)`, *seit 0058*

#### `psd2_connections`

Was ein PSD2-Zugang über Enable Banking braucht, *seit 0039*. Eine Zeile je Zugang mit `connector = 'psd2'`.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `connection_id` | INTEGER | `PK` `→ bank_connections CASCADE` |  |
| `aspsp` | TEXT | `NOT NULL` `CHECK nicht leer` | Die Bank, wie Enable Banking sie nennt (z. B. PayPal). |
| `country` | TEXT | `NOT NULL` `CHECK nicht leer` | Land der Bank (DE …). |

**Bedingungen:**

- UNIQUE (aspsp, country): ein Zugang je Bank

#### `web_connections`

Was ein Zugang über das Online-Banking einer Bank braucht, *seit 0052*. Eine Zeile je Zugang mit `connector = 'web'`. Nur lesend: Zahlungen und Aufträge gibt es über diese Zugänge nicht.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `connection_id` | INTEGER | `PK` `→ bank_connections CASCADE` |  |
| `site` | TEXT | `NOT NULL` `UNIQUE` `CHECK nicht leer` | Welches Online-Banking (`vwbank`); bestimmt den Konnektor. Ein Zugang je Online-Banking. |

#### `bank_logins`

Die Anmeldung eines Benutzers an einem Bankzugang: Zugangsdaten, TAN-Verfahren und Zustand. Höchstens eine je Benutzer und Zugang.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `connection_id` | INTEGER | `NOT NULL` `→ bank_connections CASCADE` |  |
| `user_id` | INTEGER | `NOT NULL` `→ users CASCADE` | Besitzer der Anmeldung. |
| `login_hint` | TEXT | `NOT NULL` | Angezeigt statt des Anmeldenamens, z. B. »••••7731«. |
| `sealed_credentials` | TEXT |  | Mit dem Benutzerschlüssel versiegelt. FinTS: JSON { loginName, customerId, pin }; PSD2: JSON { applicationId, privateKey }; Online-Banking: JSON { userName, password }. |
| `sealed_connector_state` | TEXT |  | Zustand des Konnektors (z. B. Dialog- oder Sitzungsdaten), mit dem Benutzerschlüssel versiegelt. |
| `save_pin` | INTEGER | `NOT NULL` `DEFAULT 1` | 0: Die PIN wird bei jedem Abruf erfragt und nicht gespeichert. |
| `tan_method` | TEXT |  | Gewähltes TAN-Verfahren (Kennung der Bank). |
| `tan_method_name` | TEXT |  | Name des TAN-Verfahrens. |
| `tan_medium` | TEXT |  | TAN-Medium, etwa der Name des Geräts. |
| `status` | TEXT | `NOT NULL` `DEFAULT setup` | setup, ready, credentials_lost, pin_wrong, error, consent_needed. |
| `last_sync_at` | TEXT |  | Letzter erfolgreicher Abruf. |
| `last_error` | TEXT |  | Letzte Fehlermeldung. |
| `created_at` | TEXT | `NOT NULL` |  |
| `in_fetch_all` | INTEGER | `NOT NULL` `DEFAULT 1` `CHECK 0 / 1` | 0: „Alle abrufen“ (ein Abruf ohne Ziel) lässt die Anmeldung aus, *seit 0053*. Abruf von Zugang, Gruppe oder Konto nehmen sie mit. |

**Bedingungen:**

- UNIQUE (connection_id, user_id)

#### `bank_login_accounts`

Welche Anmeldung welches Konto erreicht, wie der Konnektor es anspricht und welche Geschäftsvorfälle die Bank dafür erlaubt.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `login_id` | INTEGER | `PK` `→ bank_logins CASCADE` |  |
| `account_id` | INTEGER | `PK` `→ accounts CASCADE` |  |
| `account_ref` | TEXT | `NOT NULL` | JSON: wie der Konnektor das Konto anspricht. |
| `allowed_operations` | TEXT | `NOT NULL` | JSON: was die Bank dieser Anmeldung für das Konto erlaubt (Umsätze, Überweisung, Daueraufträge …). |
| `last_seen_at` | TEXT |  | Zuletzt von der Bank gemeldet. |
| `missing_since` | TEXT |  | Seit wann die Bank das Konto nicht mehr meldet. |
| `consent_id` | INTEGER | `→ bank_consents SET NULL` | PSD2: die Zustimmung, die das Konto erreicht (bei PayPal eine je Konto); NULL bei FinTS. *Seit 0039, vorher das Ende als `consent_until`.* |

**Indizes:**

- `bank_login_accounts_account (account_id)`
- `bank_login_accounts_consent (consent_id)`

#### `bank_consents`

Die Zustimmungen einer PSD2-Anmeldung bei der Bank, *seit 0039*. Eine Zeile je Zustimmung und Ende. Ohne Zeile hat die Anmeldung keine Zustimmung und wird nicht abgerufen. Wann die Zustimmungen der Anmeldung enden (`consentUntil` in der API), ist das späteste `valid_until`.

- Eine neue Zustimmung (`setConsent`) trägt ihr Ende und das der erreichten Konten ein. Sie löscht Zustimmungen, auf die kein Konto mehr verweist, außer der mit dem spätesten Ende.
- Eine neue Anwendung bei Enable Banking (`setPsd2Login`) löscht alle Zustimmungen der Anmeldung.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `login_id` | INTEGER | `NOT NULL` `→ bank_logins CASCADE` |  |
| `valid_until` | TEXT | `NOT NULL` | Wann die Zustimmung endet; mit `login_id` eindeutig. |
| `created_at` | TEXT | `NOT NULL` |  |

**Bedingungen:**

- UNIQUE (login_id, valid_until)

#### `bank_ignored_accounts`

Konten, die die Bank meldet, die aber nicht in MBM sollen: beim Angebot nicht übernommen oder vom Bankzugang gelöst. Ein Abruf meldet sie nicht mehr als neu.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `connection_id` | INTEGER | `PK` `→ bank_connections CASCADE` |  |
| `external_id` | TEXT | `PK` | Kennung des Kontos beim Konnektor. |
| `created_at` | TEXT | `NOT NULL` |  |

### Konten

Ein Konto mit Bankzugang heißt Bankkonto, eines ohne Offline-Konto. Die Art (kind) sagt, was ein
Konto ist, nicht woher es kommt. Den angezeigten Saldo liest die View
[`account_balances`](#account_balances), *seit 0044*. Bei einem Bankkonto ist er der neueste Saldo
der Bank plus seine vorgemerkten Buchungen der Bank, bei einem Offline-Konto `opening_balance` plus
alle nicht gelöschten Buchungen. Liefert die Bank keinen Saldo, ist es die Summe der Buchungen.

#### `accounts`

Ein Konto: Girokonto, Sparkonto, Kreditkarte, Darlehen, PayPal oder ein selbst geführtes Konto. Wo
es in der Seitenleiste steht, legt jeder Benutzer für sich fest (`account_views`, bis 0062 hier).

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `connection_id` | INTEGER | `→ bank_connections sperrt` | Bankzugang; NULL: Offline-Konto. Ohne Löschregel: Ein Zugang lässt sich nicht löschen, solange Konten daran hängen (der Dienst löst oder löscht sie vorher). |
| `external_id` | TEXT |  | Kennung des Kontos beim Konnektor. |
| `iban` | TEXT |  |  |
| `card_number` | TEXT |  | Kreditkarten: volle Kartennummer, statt der IBAN angezeigt. |
| `name` | TEXT | `NOT NULL` | Startname: was die Bank meldete oder beim Anlegen eingetragen wurde. Nicht eindeutig und nicht änderbar; ihn sieht, wer dem Konto keinen eigenen Namen gibt (`account_views`). Regeln und Protokoll verwenden `ident`. |
| `currency` | TEXT | `NOT NULL` `DEFAULT EUR` | Währung des Kontos, wie die Bank sie meldet. Ein Abruf übernimmt nur Buchungen in dieser Währung. |
| `kind` | TEXT | `NOT NULL` `CHECK` | giro, savings, credit_card, loan, other (bis 0013 auch offline). |
| `icon` | TEXT | `NOT NULL` | Symbol für alle ohne eigenes. |
| `color` | TEXT | `NOT NULL` | Farbe für alle ohne eigene. |
| `opening_balance` | INTEGER |  | Saldo vor der ersten Buchung, in Cent; nur bei Offline-Konten, dort immer gesetzt. Bankkonten haben keinen (*seit 0044*; vorher so gesetzt, dass die Buchungen zum Saldo der Bank führen). Wird ein Bankkonto zum Offline-Konto, ist es der letzte Saldo der Bank minus die Buchungen. |
| `created_at` | TEXT | `NOT NULL` |  |
| `info_attributes` | TEXT | `NOT NULL` `DEFAULT []` | JSON [{ key, value }]: eigene Angaben, z. B. Vertragsnummer. |
| `info_notes` | TEXT | `NOT NULL` `DEFAULT ''` | Freie Notizen. |
| `closed_on` | TEXT |  | Aufgelöst: der Tag, ab dem das Konto nicht mehr zählt und nicht mehr abgerufen wird; NULL: offen. *Seit 0019.* |
| `info_dates` | TEXT | `NOT NULL` `DEFAULT []` | JSON [{ key, date, amount, balance }]: eigene Termine, nach Datum sortiert; amount in Cent oder NULL; balance: statt eines Betrags den aktuellen Saldo zeigen (fehlt bei älteren Einträgen: false). *Seit 0025.* |
| `accepts_counters` | INTEGER | `NOT NULL` `DEFAULT 0` | 1: MBM darf in diesem Bankkonto Gegenbuchungen anlegen (von Hand oder per Regel); setzt nur der Server, bei Konten eines PayPal-Zugangs (seit 0028). Offline-Konten dürfen es immer. *Seit 0027.* |
| `owner` | TEXT |  | Kontoinhaber, wie die Bank ihn meldet; setzt das Übernehmen und jeder Abruf. Vorbelegung des Empfängers bei einer Umbuchung. NULL: unbekannt (Offline-Konto oder seither nicht abgerufen). *Seit 0056.* |
| `ident` | TEXT | `NOT NULL` `UNIQUE` | Zehn zufällige Ziffern, die erste nie 0. Vergibt die Datenbank beim Anlegen (Vorgabewert der Spalte); kein Code ändert ihn. Das Protokoll nennt das Konto damit, `konto:` in Regeln findet es darüber. *Seit 0060.* |
| `bank_number` | TEXT |  | Womit die Bank ein Konto ohne IBAN kennt (Karten- oder Kontonummer, Konto-ID von PayPal); `konto:` findet es wie eine IBAN. Bleibt, wenn das Konto vom Bankzugang gelöst wird. NULL: mit IBAN oder nie an einer Bank. *Seit 0060.* |

**Bedingungen:**

- (connection_id IS NULL) = (external_id IS NULL): eine Kennung genau dann, wenn ein Bankzugang besteht
- (connection_id IS NULL) = (opening_balance IS NOT NULL): ein Anfangssaldo genau dann, wenn es ein Offline-Konto ist (*seit 0044*)

**Indizes:**

- `accounts_external UNIQUE (connection_id, external_id) WHERE connection_id IS NOT NULL`
- `accounts_ident UNIQUE (ident)`, *seit 0060*

#### `account_sync_state`

Wie weit ein Bankkonto abgerufen ist, *seit 0038* (vorher Spalten in `accounts`). Eine Zeile je
Konto, das schon abgerufen wurde oder erneut abgerufen werden soll; ohne Zeile: nie abgerufen,
nichts vorgemerkt. Nur `server/src/services/syncstate.ts` schreibt die Tabelle.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `account_id` | INTEGER | `PK` `→ accounts CASCADE` |  |
| `transactions_fetched_at` | TEXT |  | Letzter erfolgreicher Abruf der Buchungen; der nächste Abruf beginnt dort. NULL: nie, oder das Konto war zwischendurch Offline-Konto. |
| `orders_fetched_at` | TEXT |  | Letzter erfolgreicher Abruf der Aufträge; NULL: nie. |
| `refetch` | TEXT | `CHECK` | Der nächste Abruf reicht einmal weiter zurück: `all` so weit, wie die Bank erlaubt, oder bis zu diesem Tag (JJJJ-MM-TT). Danach NULL; NULL: wie immer. |

#### `account_groups`

Baum der Kontogruppen in der Seitenleiste, höchstens vier Ebenen tief. Jeder Benutzer hat seinen eigenen (*seit 0062*, vorher einer für alle). Nur `server/src/services/accountviews.ts` greift auf die Tabelle zu, dazu die Einrichtung mit den Startgruppen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `user_id` | INTEGER | `NOT NULL` `→ users CASCADE` | Wessen Baum. *Seit 0062.* |
| `parent_id` | INTEGER | `→ account_groups`, zusammen mit `user_id` | Übergeordnete Gruppe desselben Benutzers; NULL: oberste Ebene. Ohne Löschregel: `deleteGroup` rückt den Inhalt vorher nach oben. |
| `name` | TEXT | `NOT NULL` |  |
| `icon` | TEXT | `NOT NULL` |  |
| `color` | TEXT | `NOT NULL` |  |
| `position` | INTEGER | `NOT NULL` | Reihenfolge unter Geschwistern, Gruppen und Konten gemeinsam. |
| `info_attributes` | TEXT | `NOT NULL` `DEFAULT []` | JSON [{ key, value }]. |
| `info_notes` | TEXT | `NOT NULL` `DEFAULT ''` |  |
| `info_dates` | TEXT | `NOT NULL` `DEFAULT []` | JSON [{ key, date, amount, balance }], wie bei `accounts`; der Saldo ist der der offenen Konten samt Untergruppen. *Seit 0025.* |

**Bedingungen:**

- `UNIQUE (id, user_id)`: Ziel der zusammengesetzten Fremdschlüssel. So liegt nichts in der Gruppe eines anderen Benutzers.

**Indizes:**

- `account_groups_parent (user_id, parent_id)`

#### `balance_points`

Der gebuchte Saldo der Bank je Konto und Tag, *seit 0044*; vorher `balances` (der letzte Wert) und
`balance_history` (seit 0029, je Tag nur der Betrag). Jeder Abruf mit Saldo schreibt den Wert des
Tages; ruft MBM am selben Tag noch einmal ab, gilt der letzte Abruf. Der Eintrag des neuesten Abrufs
(`fetched_at`) ist der Saldo der Bank, aus dem [`account_balances`](#account_balances) den Saldo
eines Bankkontos liest. Wird ein Konto zum Offline-Konto, bleiben die Einträge als Verlauf. Aus ihnen
rechnet MBM den Abgleich mit dem Saldo der Bank (Abschnitte zwischen zwei Tagen) und das Merkmal M5
des Zuordners.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` | Aus 0044: die Kennung aus `balance_history`. |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` | Mit `day` eindeutig. |
| `day` | TEXT | `NOT NULL` | Tag des Saldos: der Stichtag der Bank, sonst der Tag des Abrufs. |
| `amount` | INTEGER | `NOT NULL` | Gebuchter Saldo in Cent. Was die Bank dazu meldet (vorgemerkt, verfügbar, Kreditlinie), hält MBM nicht fest (bis *0048* gespeichert, nie gelesen). |
| `fetched_at` | TEXT | `NOT NULL` | Der Abruf, der den Wert lieferte. |

**Indizes:**

- `bp_account_day UNIQUE (account_id, day)`
- `bp_account_fetched (account_id, fetched_at)`: der neueste Abruf je Konto

#### `account_balances`

View, *seit 0044*: je Konto eine Zeile mit dem Saldo, wie MBM ihn zeigt. Die Dienste lesen Saldo,
Anfangssaldo und Anzahlen der Konten hier.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `account_id` | INTEGER |  | `accounts.id` |
| `balance` | INTEGER |  | Bankkonto mit Saldo der Bank: der neueste Eintrag in `balance_points` plus die nicht gelöschten vorgemerkten Buchungen der Bank. Sonst `opening_balance` (fehlt er, 0) plus alle nicht gelöschten Buchungen. Was ein Benutzer oder MBM in einem Bankkonto bucht, ändert, löscht oder importiert, verschiebt also nur den Verlauf davor. |
| `opening_balance` | INTEGER |  | Offline-Konto: `accounts.opening_balance`. Bankkonto mit Saldo der Bank: `balance` minus alle nicht gelöschten Buchungen; ohne: NULL. |
| `pending_sum` | INTEGER |  | Summe der nicht gelöschten vorgemerkten Buchungen. |
| `pending_count` | INTEGER |  | Ihre Anzahl. |
| `transaction_count` | INTEGER |  | Anzahl der nicht gelöschten Buchungen. |
| `has_bank_balance` | INTEGER |  | 1: ein Bankkonto mit Saldo der Bank. Nur dort bucht der Zuordner und lässt sich ein Umsatz ausgleichen. |

#### `transactions`

Eine Buchung, wie sie zählt. AUTOINCREMENT: Eine Kennung wird nie neu vergeben, damit ein Client mit
einer alten Kennung nie eine andere Buchung trifft. Wird eine vorgemerkte Buchung der Bank gebucht,
behält sie ihre Kennung und alles, was an ihr hängt; nur ihr Datensatz wechselt (*seit 0043*, vorher
ersetzte jeder Abruf die vorgemerkten Buchungen). Buchungen und Datensätze legt nur
`server/src/services/bookingstore.ts` an, ersetzt und löscht sie; ein Test sucht nach anderen Stellen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` |  |
| `record_id` | INTEGER | `NOT NULL` `UNIQUE` `→ transaction_records` | Ihr Datensatz, *seit 0043*. Ohne Löschregel: Ein Datensatz geht nur mit seiner Buchung (`deleteBookings`). |
| `booking_date` | TEXT | `NOT NULL` | Buchungstag JJJJ-MM-TT; der Wert, der zählt. Weicht er vom Datensatz ab, hat ihn der Benutzer geändert oder eine Regel ihn an den Tag der Zahlung gelegt. |
| `amount` | INTEGER | `NOT NULL` | Betrag in Cent, negativ für Abgänge; der Wert, der zählt. |
| `deleted_at` | TEXT |  | Gelöscht. Die Zeile bleibt mit ihrem Datensatz und dessen Fingerprint, damit kein Abruf und kein Import sie zurückbringt; sie lässt sich wiederherstellen. Von Hand angelegte Buchungen werden endgültig gelöscht. *Seit 0017.* |
| `created_by` | INTEGER | `→ users SET NULL` | Wer sie angelegt hat. |
| `counter_dropped_at` | TEXT |  | An einer zurückgegebenen Buchung: wann MBM die Gegenbuchung, die es für sie angelegt hatte, wegen der Rücklastschrift gelöscht hat; NULL: nie. Ein Hinweis an der Buchung, keine Verknüpfung: Die Gegenbuchung gibt es nicht mehr. *Seit 0027.* |
| `counter_dropped_account_id` | INTEGER | `→ accounts SET NULL` | Ebenso: das Konto, in dem diese Gegenbuchung lag. *Seit 0027.* |

**Indizes:**

- `transactions_account_date (account_id, booking_date)`
- `transactions_date (booking_date)`
- `transactions_deleted (account_id, deleted_at)`
- `transactions_counter_dropped_account (counter_dropped_account_id)`

#### `transaction_records`

Was die Quelle zu einer Buchung geliefert hat, *seit 0043*; vorher Spalten von `transactions`, Betrag
und Tag der Quelle nach einer Änderung in `original_amount` und `original_booking_date`. Genau ein
Datensatz je Buchung, im selben Konto. Ein Abruf trägt fehlende Angaben nach und gibt einer
vorgemerkten Buchung, die wiederkommt oder gebucht ist, einen neuen Datensatz. Übernimmt er eine
Buchung von Hand oder aus einer Datei, bekommt sie den Datensatz der Bank; wo die Bank nichts
schickt, bleibt der Wert der Datei, Betrag und Tag bleiben die gegebenen. Bei Datensätzen, die in
MBM entstanden sind (`manual`, `counter`, `matcher`, `adjustment`), folgen Betrag, Tag und
Wertstellung der Buchung, damit sie nie als geändert erscheinen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` | Aus 0043: die Kennung der Buchung. |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` | Immer das Konto der Buchung. |
| `source` | TEXT | `NOT NULL` `CHECK bank / import / manual / counter / matcher / adjustment` | Wer den Datensatz geliefert hat: die Bank, eine CSV-Datei, der Benutzer von Hand, oder MBM selbst: die Seite eines Paars, die MBM als Gegenbuchung angelegt hat (`counter`), Kredit oder Ausgleich des Zuordners (`matcher`), der Saldo-Abgleich eines Offline-Kontos (`adjustment`). Trennt der Benutzer eine angelegte Gegenbuchung und behält sie, wird daraus `manual`. |
| `import_id` | INTEGER | `→ imports SET NULL` | Der Import, aus dem der Datensatz stammt. |
| `fingerprint` | TEXT |  | Erkennungsmerkmal, damit ein Abruf oder Import dieselbe Buchung nicht zweimal anlegt. Je Konto eindeutig; Doppel aus der Zeit vor 0012 tragen »‹fingerprint›~‹id›«. Bei Konten, deren Bank Umsätze nachträglich ändert (`restatesBookings`, PayPal), »r:‹Hash der bank_reference›«. Vorgemerkte Datensätze der Bank verlieren ihn zu Beginn jedes Abrufs. |
| `status` | TEXT | `NOT NULL` `CHECK booked / pending` | Gebucht oder vorgemerkt. |
| `booking_date` | TEXT | `NOT NULL` | Buchungstag, wie die Quelle ihn geliefert hat; bei vorgemerkten Buchungen der Bank die Wertstellung, wenn sie eine nennt. |
| `value_date` | TEXT |  | Wertstellung. |
| `amount` | INTEGER | `NOT NULL` | Betrag in Cent, wie die Quelle ihn geliefert hat, in der Währung des Kontos (bis *0048* stand sie hier noch einmal). |
| `counterparty_name` | TEXT | `NOT NULL` `DEFAULT ''` | Name der Gegenseite. |
| `counterparty_iban` | TEXT |  |  |
| `counterparty_bic` | TEXT | `NOT NULL` `DEFAULT ''` | BIC der Gegenseite. |
| `counterparty_account` | TEXT | `NOT NULL` `DEFAULT ''` | Kontonummer der Gegenseite, wenn die Bank keine IBAN nennt. |
| `counterparty_bank_code` | TEXT | `NOT NULL` `DEFAULT ''` | Bankleitzahl der Gegenseite dazu. |
| `ultimate_party` | TEXT | `NOT NULL` `DEFAULT ''` | Abweichender Beteiligter, z. B. der Händler einer Kartenzahlung. |
| `remittance` | TEXT | `NOT NULL` `DEFAULT ''` | Verwendungszweck. |
| `booking_text` | TEXT | `NOT NULL` `DEFAULT ''` | Buchungstext der Bank, z. B. »Lastschrift«. |
| `end_to_end_id` | TEXT |  | End-to-End-ID der Bank. Nur sie verknüpft eine Buchung mit einer Überweisung. |
| `reference` | TEXT | `NOT NULL` `DEFAULT ''` | Referenz (aus der End-to-End-ID ohne NOTPROVIDED oder aus der Datei). Verknüpft nie mit Überweisungen. |
| `mandate_id` | TEXT | `NOT NULL` `DEFAULT ''` | SEPA-Mandatsreferenz. |
| `creditor_id` | TEXT | `NOT NULL` `DEFAULT ''` | Gläubiger-ID. |
| `customer_reference` | TEXT | `NOT NULL` `DEFAULT ''` | Kundenreferenz (KREF). |
| `bank_reference` | TEXT | `NOT NULL` `DEFAULT ''` | Eigene Referenz der Bank. |
| `is_return` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | 1: Rücklastschrift oder Storno. |
| `return_reason` | TEXT | `NOT NULL` `DEFAULT ''` | Rückgabegrund. |
| `declined` | TEXT | `NOT NULL` `DEFAULT ''` `CHECK '' / rejected / cancelled` | Marke des Konnektors: von der Bank als abgelehnt bzw. abgebrochen gemeldet, trotzdem gebucht (PayPal: ganz oder teilweise erstattet). Geht in den Fingerprint ein. Bekommt die Buchung die Marke, gleicht MBM sie im Saldo aus. |
| `transfer` | TEXT | `NOT NULL` `DEFAULT ''` `CHECK '' / repayment / credit / payout` | Marke des Konnektors für eine Bewegung zwischen eigenen Töpfen (PayPal: Rückzahlung von „Später bezahlen“, andere Gutschrift aus Kredit, Auszahlung aufs Bankkonto). |
| `refund` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | Marke des Konnektors: 1, wenn die Bank die Buchung als Erstattung einer Zahlung gemeldet hat (PayPal: `sub_code` `REFUND`). Nicht im Fingerprint; ein Abruf trägt sie bei gespeicherten Buchungen nach. Bekommt die Buchung die Marke, gleicht MBM sie im Saldo aus. |
| `raw` | TEXT |  | JSON: was die Bank oder die Datei zu der Buchung geliefert hat, unverändert, mit `format` und `data`. `enablebanking`: der Umsatz der PSD2-API; `mt940`: die Felder `:61:` und `:86:` als Text; `camt`: der Eintrag `Ntry`, wie der XML-Parser ihn liefert; `kku`: die Bestandteile einer Kreditkartenbuchung; `csv`: Zeilennummer und Zellen der Datei als Paare aus Spaltenkopf und Wert. Über 64 KiB nur `format` und `omitted: too_large`. Der Server wertet es nie aus, die Umsatzdetails zeigen es unter „Technische Angaben“. NULL bei Buchungen von Hand und solchen von vor *0032*, bis die Bank sie erneut liefert. |
| `first_seen_at` | TEXT | `NOT NULL` | Wann MBM die Buchung zuerst gesehen hat; übernimmt die Bank eine Buchung von Hand oder aus einer Datei, bleibt der Zeitpunkt. |

**Indizes:**

- `tr_fingerprint UNIQUE (account_id, fingerprint) WHERE fingerprint IS NOT NULL`
- `tr_import (import_id)`
- `tr_account_source (account_id, source, status)`

#### `transactions_full`

View, *seit 0043*, neu in *0045*: jede Buchung mit ihrem Datensatz, die Spalten unter den Namen der
Tabellen, zuerst die von `transactions`, dann die von `transaction_records`. Betrag und Tag des
Datensatzes heißen `record_amount` und `record_date`, weil die Buchung sie selbst hat. Bis 0045 hieß
`source` hier die Herkunft, wie die API sie nannte (`bank`, `import`, `manual` für alles aus MBM), die
echte stand in `record_source`; Betrag und Tag des Datensatzes hießen `bank_amount` und `bank_date`.
Die Dienste lesen Buchungen über `server/src/services/bookingview.ts`, das diese View liest; geschrieben
wird in die Tabellen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER |  | `transactions.id` |
| `account_id` | INTEGER |  | `transactions.account_id` |
| `record_id` | INTEGER |  | `transactions.record_id` |
| `booking_date` | TEXT |  | Der Buchungstag, der zählt (`transactions`). |
| `amount` | INTEGER |  | Der Betrag, der zählt (`transactions`). |
| `deleted_at` | TEXT |  | `transactions.deleted_at` |
| `created_by` | INTEGER |  | `transactions.created_by` |
| `counter_dropped_at` | TEXT |  | `transactions.counter_dropped_at` |
| `counter_dropped_account_id` | INTEGER |  | `transactions.counter_dropped_account_id` |
| `source` | TEXT |  | `transaction_records.source`: wer die Buchung geliefert hat, ungefaltet (`bank`, `import`, `manual`, `counter`, `matcher`, `adjustment`). |
| `import_id` | INTEGER |  | `transaction_records.import_id` |
| `fingerprint` | TEXT |  | `transaction_records.fingerprint` |
| `status` | TEXT |  | `transaction_records.status` |
| `record_date` | TEXT |  | `transaction_records.booking_date`: der Buchungstag der Quelle. Weichen Betrag oder Tag bei Bank und Import ab, zeigt die API die Buchung als geändert. |
| `value_date` | TEXT |  | `transaction_records.value_date` |
| `record_amount` | INTEGER |  | `transaction_records.amount`: der Betrag der Quelle. |
| `counterparty_name` | TEXT |  | `transaction_records.counterparty_name` |
| `counterparty_iban` | TEXT |  | `transaction_records.counterparty_iban` |
| `counterparty_bic` | TEXT |  | `transaction_records.counterparty_bic` |
| `counterparty_account` | TEXT |  | `transaction_records.counterparty_account` |
| `counterparty_bank_code` | TEXT |  | `transaction_records.counterparty_bank_code` |
| `ultimate_party` | TEXT |  | `transaction_records.ultimate_party` |
| `remittance` | TEXT |  | `transaction_records.remittance` |
| `booking_text` | TEXT |  | `transaction_records.booking_text` |
| `end_to_end_id` | TEXT |  | `transaction_records.end_to_end_id` |
| `reference` | TEXT |  | `transaction_records.reference` |
| `mandate_id` | TEXT |  | `transaction_records.mandate_id` |
| `creditor_id` | TEXT |  | `transaction_records.creditor_id` |
| `customer_reference` | TEXT |  | `transaction_records.customer_reference` |
| `bank_reference` | TEXT |  | `transaction_records.bank_reference` |
| `is_return` | INTEGER |  | `transaction_records.is_return` |
| `return_reason` | TEXT |  | `transaction_records.return_reason` |
| `declined` | TEXT |  | `transaction_records.declined` |
| `transfer` | TEXT |  | `transaction_records.transfer` |
| `refund` | INTEGER |  | `transaction_records.refund` |
| `raw` | TEXT |  | `transaction_records.raw` |
| `first_seen_at` | TEXT |  | `transaction_records.first_seen_at` |

#### `live_transactions`

View, *seit 0043*: `transactions_full` ohne gelöschte Buchungen (`deleted_at IS NULL`).

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER |  | Wie in `transactions_full`. |
| `account_id` | INTEGER |  | Wie in `transactions_full`. |
| `record_id` | INTEGER |  | Wie in `transactions_full`. |
| `booking_date` | TEXT |  | Wie in `transactions_full`. |
| `amount` | INTEGER |  | Wie in `transactions_full`. |
| `deleted_at` | TEXT |  | Wie in `transactions_full`. |
| `created_by` | INTEGER |  | Wie in `transactions_full`. |
| `counter_dropped_at` | TEXT |  | Wie in `transactions_full`. |
| `counter_dropped_account_id` | INTEGER |  | Wie in `transactions_full`. |
| `source` | TEXT |  | Wie in `transactions_full`. |
| `import_id` | INTEGER |  | Wie in `transactions_full`. |
| `fingerprint` | TEXT |  | Wie in `transactions_full`. |
| `status` | TEXT |  | Wie in `transactions_full`. |
| `record_date` | TEXT |  | Wie in `transactions_full`. |
| `value_date` | TEXT |  | Wie in `transactions_full`. |
| `record_amount` | INTEGER |  | Wie in `transactions_full`. |
| `counterparty_name` | TEXT |  | Wie in `transactions_full`. |
| `counterparty_iban` | TEXT |  | Wie in `transactions_full`. |
| `counterparty_bic` | TEXT |  | Wie in `transactions_full`. |
| `counterparty_account` | TEXT |  | Wie in `transactions_full`. |
| `counterparty_bank_code` | TEXT |  | Wie in `transactions_full`. |
| `ultimate_party` | TEXT |  | Wie in `transactions_full`. |
| `remittance` | TEXT |  | Wie in `transactions_full`. |
| `booking_text` | TEXT |  | Wie in `transactions_full`. |
| `end_to_end_id` | TEXT |  | Wie in `transactions_full`. |
| `reference` | TEXT |  | Wie in `transactions_full`. |
| `mandate_id` | TEXT |  | Wie in `transactions_full`. |
| `creditor_id` | TEXT |  | Wie in `transactions_full`. |
| `customer_reference` | TEXT |  | Wie in `transactions_full`. |
| `bank_reference` | TEXT |  | Wie in `transactions_full`. |
| `is_return` | INTEGER |  | Wie in `transactions_full`. |
| `return_reason` | TEXT |  | Wie in `transactions_full`. |
| `declined` | TEXT |  | Wie in `transactions_full`. |
| `transfer` | TEXT |  | Wie in `transactions_full`. |
| `refund` | INTEGER |  | Wie in `transactions_full`. |
| `raw` | TEXT |  | Wie in `transactions_full`. |
| `first_seen_at` | TEXT |  | Wie in `transactions_full`. |

#### `transaction_links`

Verknüpfungen zwischen zwei Buchungen, *seit 0041*; vorher neun Spalten in `transactions`. Eine Zeile je
Paar, je Rücklastschrift und je bezahlter Zahlung. Eine Buchung steht in höchstens einem Paar. Ein
Index kann das nicht ausdrücken, weil sie in `from_id` oder `to_id` stehen kann: Nur
`server/src/services/linkstore.ts` schreibt Verknüpfungen, und `insertCounterLink` prüft das vor
jedem Paar.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `kind` | TEXT | `NOT NULL` `CHECK counter / return / paid` | `counter`: ein Paar, etwa eine Umbuchung zwischen eigenen Konten, eine Gegenbuchung oder ein Ausgleich. `return`: eine Rücklastschrift und die Buchung, die sie zurückgibt. `paid`: eine Gegenbuchung, die eine Regel angelegt hat, und die Zahlung, die sie bezahlt hat, gefunden durch „Zahlung suchen“ oder vom Benutzer gewählt; die Gegenbuchung steht dann am Tag der Zahlung. Sie ist höchstens so groß wie die Zahlung, den Rest zahlte das Guthaben. |
| `from_id` | INTEGER | `NOT NULL` `→ transactions CASCADE` | `counter`: die Seite, die MBM angelegt hat, sonst die kleinere Kennung. `return`: die Rücklastschrift. `paid`: die Gegenbuchung. |
| `to_id` | INTEGER | `NOT NULL` `→ transactions CASCADE` | Die andere Seite, die zurückgegebene Buchung bzw. die Zahlung. |
| `created` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | `counter`: 1, wenn MBM `from_id` als Gegenbuchung oder Ausgleich angelegt hat. Nur diese Seite folgt der anderen und geht mit ihr. 0: zwei Buchungen verknüpft, die es schon gab. |
| `origin` | TEXT | `CHECK user / auto / rule / matcher` | `counter`: von Hand verknüpft oder angelegt (auch ein Ausgleich von Hand aus der Zeit vor 0049), von MBM gefunden, durch eine Regel, oder Kredit bzw. Ausgleich des Zuordners. NULL bei den anderen Arten. |
| `rule_id` | INTEGER | `→ rules SET NULL` | `counter`: die Regel, deren Aktion „Mit Gegenbuchung verknüpfen“ das Paar verknüpft oder „Gegenbuchung anlegen“ die Gegenbuchung angelegt hat; NULL: keine oder gelöscht (`origin` bleibt `rule`). |
| `edited` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | `counter` mit `created = 1`: 1, sobald ein Benutzer die angelegte Gegenbuchung geändert hat (Betrag, Tag, Texte, Kategorie). Dann bleibt sie bei einer Rücklastschrift stehen und bekommt keine Zahlung. |
| `paid_released` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | `counter` mit `created = 1`: 1, wenn der Benutzer die Zahlung der Gegenbuchung gelöst hat; die Suche ordnet ihr keine mehr zu. |
| `created_at` | TEXT | `NOT NULL` | Bei Verknüpfungen aus der Zeit vor 0041: wann MBM die jüngere der beiden Buchungen zuerst gesehen hat. |

**Bedingungen:**

- from_id <> to_id
- (kind = 'counter') = (origin IS NOT NULL)

**Indizes:**

- `tl_return_from UNIQUE (from_id) WHERE kind = 'return'`, `tl_return_to UNIQUE (to_id) WHERE kind = 'return'`: eine Rücklastschrift gibt eine Buchung zurück, jede Buchung höchstens eine.
- `tl_paid_from UNIQUE (from_id) WHERE kind = 'paid'`: eine Gegenbuchung bezahlt höchstens eine Zahlung.
- `tl_from (from_id, kind)`, `tl_to (to_id, kind)`, `tl_rule (rule_id)`

#### `counter_sides`

View, *seit 0041*: je Paar zwei Zeilen, eine je Seite. Für Abfragen von Hand („mit wem ist Buchung 42
verknüpft?“); die Dienste lesen `transaction_links` selbst, das ist schneller.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `link_id` | INTEGER |  | `transaction_links.id` |
| `tx_id` | INTEGER |  | Diese Seite. |
| `partner_id` | INTEGER |  | Die andere Seite. |
| `self_created` | INTEGER |  | 1: MBM hat diese Seite angelegt. |
| `partner_created` | INTEGER |  | 1: MBM hat die andere Seite angelegt. |
| `origin` | TEXT |  | Wie bei `transaction_links`. |
| `rule_id` | INTEGER |  | Ebenso. |
| `edited` | INTEGER |  | Ebenso. |
| `paid_released` | INTEGER |  | Ebenso. |

#### `imports`

Ein CSV-Import in ein Konto: Datei, Zuordnung der Spalten, Zahlen. Er lässt sich rückgängig machen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` |  |
| `file_name` | TEXT | `NOT NULL` |  |
| `imported_at` | TEXT | `NOT NULL` |  |
| `user_id` | INTEGER | `→ users SET NULL` |  |
| `rows` | INTEGER | `NOT NULL` | Zeilen der Datei. |
| `imported` | INTEGER | `NOT NULL` | Davon übernommen. |
| `skipped` | INTEGER | `NOT NULL` | Übersprungen, etwa weil schon vorhanden. |
| `column_map` | TEXT | `NOT NULL` | JSON: welche Spalte der Datei was bedeutet. |

**Indizes:**

- `imports_account (account_id)`

#### `transaction_edits`

Was ein Benutzer oder eine Regel an Gegenseite oder Verwendungszweck einer Buchung ändert. Die Spalten der Bank bleiben unverändert. Seit Migration 0007.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `transaction_id` | INTEGER | `PK` `→ transactions CASCADE` |  |
| `field` | TEXT | `PK` `CHECK counterparty / remittance` | Welches Feld. |
| `value` | TEXT |  | Angezeigter Text; NULL: bewusst der Wert der Bank. |
| `source` | TEXT | `NOT NULL` `CHECK rule / manual` | Von einer Regel oder von Hand. Beim Anwenden von Regeln sind Änderungen an von Hand bearbeiteten Feldern nicht vorausgewählt. |

#### `transaction_unread`

Buchungen, die ein Benutzer noch nicht angesehen hat. Nur ungelesene haben eine Zeile. Seit Migration 0002.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `user_id` | INTEGER | `PK` `→ users CASCADE` |  |
| `transaction_id` | INTEGER | `PK` `→ transactions CASCADE` |  |

**Bedingungen:**

- WITHOUT ROWID

**Indizes:**

- `transaction_unread_tx (transaction_id)`

### Herkunft von Zahlungen

Der Zuordner entscheidet, woher das Geld einer Zahlung kam, und bucht, was daraus folgt.
Er ersetzt den festen Ausgleich von 0033.

#### `funding_decisions`

Eine Entscheidung über einen Fall: eine Zahlung mit ihren Erstattungen und ihrer Rückzahlung, eine
Erstattung ohne Zahlung oder eine Rückzahlung ohne Kauf. *Seit 0034.* Je Zahlung und je Rückzahlung
Welche Buchungen dazugehören, steht in [`funding_decision_members`](#funding_decision_members), was
der Benutzer verworfen hat, in [`funding_rejections`](#funding_rejections) (beides seit 0040, vorher
Spalten und JSON-Listen hier). Den Zustand ändert nur `setDecisionState` in
`server/src/services/fundingstore.ts`, zusammen mit `active` der Beteiligten. Die Migration 0034 legte
für jeden Ausgleich, den 0033 oder ein Abruf seitdem angelegt hatte, eine Entscheidung `settled` an.

Eine Entscheidung des Zuordners bleibt „neu“ oder „geändert“, bis jemand sie bestätigt (*seit 0050*);
wer, ist gleich. Ihr Inhalt ändert sich nie, solange sie ihre ID
behält: Entscheidet der Zuordner anders, legt er eine neue an, die wieder zu bestätigen ist.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` |  |
| `source` | TEXT | `CHECK credit / balance / debit / external / settled` | Herkunft: Kredit, Guthaben, Abbuchung, eine andere Quelle (seit 0049), erstattet mit offener Herkunft. NULL nur, wenn eine Rückzahlung ausdrücklich zu keinem Kauf gehört. |
| `state` | TEXT | `NOT NULL` `DEFAULT active` `CHECK active / rejected / replaced` | Gilt; vom Benutzer verworfen; vom Zuordner beim Neubewerten ersetzt. |
| `made_by` | TEXT | `NOT NULL` `CHECK auto / user` | Vom Zuordner oder vom Benutzer. Was der Benutzer entschieden hat, ändert der Zuordner nie. |
| `open` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | 1: Die Sicherheit reichte nicht. `source` ist dann ein Vorschlag, gebucht ist, was 0033 gebucht hätte. |
| `features` | TEXT | `NOT NULL` `DEFAULT '{}'` | JSON: die Stufe jedes Merkmals beim Entscheiden, je Herkunft, Rückzahlung und Erstattung. Ohne Beträge und Namen. |
| `confidence` | INTEGER | `NOT NULL` `CHECK 0–1000` | Sicherheit beim Entscheiden, in Promille. |
| `prior_only` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | 1: Kein Merkmal hatte Daten, die Entscheidung folgt dem Startwissen. Aus ihr wird nicht gelernt. |
| `stale` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | 1: Der Zuordner würde heute anders entscheiden, die neue Entscheidung war aber nicht sicher genug. |
| `model_version` | INTEGER | `NOT NULL` | Stand des Startwissens (`FUNDING_MODEL_VERSION`). |
| `user_id` | INTEGER | `→ users SET NULL` | Wer entschieden hat; NULL beim Zuordner. |
| `created_at` | TEXT | `NOT NULL` |  |
| `changed_at` | TEXT | `NOT NULL` | Letzte Änderung von `state` oder `stale`. |
| `learn` | INTEGER | `NOT NULL` `DEFAULT 1` `CHECK 0 / 1` | 0: Zählt nicht als Beispiel, etwa nach „Zurücksetzen“. |
| `confirmed_by` | INTEGER | `→ users SET NULL` | Wer die Entscheidung des Zuordners bestätigt hat; NULL, solange sie unbestätigt ist oder wenn der Benutzer entfernt wurde. *Seit 0050.* |
| `confirmed_at` | TEXT |  | Wann sie bestätigt wurde; gesetzt heißt bestätigt. Eine bestätigte Entscheidung zählt beim Lernen wie eine eigene. *Seit 0050.* |

**Bedingungen:**

- CHECK (confirmed_at IS NULL OR (made_by = 'auto' AND open = 0 AND prior_only = 0)): bestätigt wird nur eine Entscheidung des Zuordners, die weder offen ist noch dem Startwissen folgt
- CHECK (confirmed_by IS NULL OR confirmed_at IS NOT NULL): kein Bestätiger ohne Zeitpunkt

**Indizes:**

- `funding_decisions_account (account_id, state)`

#### `funding_decision_members`

Die Buchungen einer Entscheidung, *seit 0040*: Zahlung, Erstattungen, Rückzahlung und der Kredit oder
Ausgleich, den der Zuordner dazu angelegt hat. Eine Buchung steht in höchstens einer aktiven
Entscheidung; das sichert der Index `fdm_active`. Die Reihenfolge der Erstattungen ist die der Zeilen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `decision_id` | INTEGER | `PK` `→ funding_decisions CASCADE` |  |
| `transaction_id` | INTEGER | `PK` `→ transactions CASCADE` |  |
| `role` | TEXT | `NOT NULL` `CHECK payment / refund / repayment / entry` | Zahlung, Erstattung, Rückzahlung von „Später bezahlen“ oder eigene Buchung des Zuordners (Kredit oder Ausgleich; vorher `transactions.counter_match_id`). |
| `active` | INTEGER | `NOT NULL` `CHECK 0 / 1` | Kopie von `state = 'active'` der Entscheidung, weil ein teilweiser Index nicht in eine andere Tabelle schauen kann. |

**Indizes:**

- `fdm_active UNIQUE (transaction_id) WHERE active = 1`
- `fdm_payment UNIQUE (decision_id) WHERE role = 'payment'`, `fdm_repayment UNIQUE (decision_id) WHERE role = 'repayment'`
- `fdm_transaction (transaction_id, role)`

#### `funding_rejections`

Was der Benutzer aus einer Entscheidung verworfen hat, *seit 0040*. Der Zuordner wählt es nicht wieder
und lernt daraus. Die Reihenfolge ist die der Zeilen.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `decision_id` | INTEGER | `NOT NULL` `→ funding_decisions CASCADE` |  |
| `part` | TEXT | `NOT NULL` `CHECK source / repayment / refund / entry` | Die Herkunft, die Rückzahlung, eine Erstattung oder der Kredit oder Ausgleich zu einer Buchung. |
| `transaction_id` | INTEGER | `→ transactions CASCADE` | Bei `repayment` die Rückzahlung, bei `refund` die Erstattung, bei `entry` die Buchung, für die der gelöschte Kredit oder Ausgleich war; NULL bei `source`. |

**Bedingungen:**

- (part = 'source') = (transaction_id IS NULL)

**Indizes:**

- `funding_rejections_decision (decision_id)`, `funding_rejections_transaction (transaction_id)`

#### `funding_settings`

Einstellungen des Zuordners je Konto. *Seit 0034.* Ohne Zeile gelten die Vorgaben.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `account_id` | INTEGER | `PK` `→ accounts CASCADE` |  |
| `enabled` | INTEGER | `NOT NULL` `DEFAULT 1` `CHECK 0 / 1` | 0: Zuordner aus, MBM gleicht wie 0033 jede markierte Buchung aus. |
| `repayment_days` | INTEGER | `NOT NULL` `DEFAULT 60` | Tage vom Kauf bis zur Rückzahlung. |
| `refund_days` | INTEGER | `NOT NULL` `DEFAULT 365` | Tage von der Zahlung bis zur Erstattung. |
| `tolerance_cents` | INTEGER | `NOT NULL` `DEFAULT 0` | So viele Cent darf die Rückzahlung vom Rest des Kaufs abweichen. |
| `wait_days` | INTEGER | `NOT NULL` `DEFAULT 10` | So viele Tage nach der Zahlung kann die Abbuchung noch kommen. |
| `quiet_days` | INTEGER | `NOT NULL` `DEFAULT 30` | Ruhezeit: Erst danach zählt eine Entscheidung ohne Korrektur als Beispiel. |
| `assign_level` | TEXT | `NOT NULL` `DEFAULT likely` `CHECK sure / likely` | Ab dieser Stufe entscheidet der Zuordner. |
| `level_sure` | INTEGER | `NOT NULL` `DEFAULT 950` | Schwelle für „sicher“ in Promille. |
| `level_likely` | INTEGER | `NOT NULL` `DEFAULT 700` | Schwelle für „wahrscheinlich“. |
| `level_possible` | INTEGER | `NOT NULL` `DEFAULT 300` | Schwelle für „möglich“. |
| `never_credit_query` | TEXT |  | Suche: Zahlungen, die sie findet, laufen nie auf Kredit (keine Rückzahlung, nie Herkunft „Später bezahlen“). NULL: keine. *Seit 0035.* |
| `credit_from_gap` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | 1: Fehlt im Saldo genau der Betrag einer Zahlung, bucht der Zuordner „Später bezahlen“ ohne Rückzahlung; 0: der Fall bleibt offen mit dem Vorschlag. *Seit 0037.* |

### Kategorien und Regeln

Eine Buchung bekommt ihre Kategorie über Anteile in transaction_categories. Heute hat jede Buchung höchstens einen Anteil mit dem vollen Betrag; die Tabelle ist schon für geteilte Buchungen gebaut. Regeln setzen Kategorie und Texte anhand einer Suchanfrage.

#### `categories`

Baum der Kategorien.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `parent_id` | INTEGER | `→ categories CASCADE` | Übergeordnete Kategorie; NULL: oberste Ebene. Wird sie gelöscht, gehen die Unterkategorien mit. |
| `name` | TEXT | `NOT NULL` |  |
| `icon` | TEXT | `NOT NULL` |  |
| `color` | TEXT |  | Farbname; NULL bei Unterkategorien (sie erben). |
| `position` | INTEGER | `NOT NULL` |  |
| `info_attributes` | TEXT | `NOT NULL` `DEFAULT []` | JSON [{ key, value }]. |
| `info_notes` | TEXT | `NOT NULL` `DEFAULT ''` |  |
| `flow` | TEXT | `CHECK sign / income / expense / none` | Wie ihre Anteile in Eingängen und Ausgaben zählen: nach Vorzeichen, als Einnahme, als Ausgabe (eine Erstattung senkt dann die Ausgaben) oder gar nicht (z. B. Umbuchungen). NULL: wie die übergeordnete Kategorie, oben nach Vorzeichen. *Seit 0051, ersetzt `excluded_from_stats`.* |

#### `transaction_categories`

Anteil einer Buchung an einer Kategorie. Auswertungen summieren diese Anteile, nicht die Buchungsbeträge.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `transaction_id` | INTEGER | `PK` `→ transactions CASCADE` |  |
| `category_id` | INTEGER | `PK` `→ categories CASCADE` |  |
| `amount` | INTEGER | `NOT NULL` | Anteil in Cent; bei nur einem Anteil der volle Betrag der Buchung. |
| `source` | TEXT | `NOT NULL` `CHECK rule / manual / auto` | Von einer Regel, von Hand oder automatisch (beim Anlegen einer Gegenbuchung gewählt, aus einer Importdatei; früher auch erkannte Umbuchungen). |
| `rule_id` | INTEGER | `→ rules SET NULL` | Die Regel, die den Anteil gesetzt hat. |

**Indizes:**

- `transaction_categories_category (category_id)`
- `transaction_categories_rule (rule_id)`

#### `rule_topics`

Themen der Regeln, *seit 0063*. Alle eingeschalteten Themen laufen der Reihe nach; bestehende Regeln kamen in das Thema
„Allgemein“. Es gibt immer mindestens eines. Nur `server/src/services/rulestore.ts` schreibt die Tabelle. *Seit 0064*
steht darüber das Thema „Umbuchungen“ mit den mitgelieferten Regeln.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `name` | TEXT | `NOT NULL` `CHECK nicht leer` | Eindeutig ohne Rücksicht auf Groß- und Kleinschreibung, das prüft der Server. |
| `mode` | TEXT | `NOT NULL` `DEFAULT 'first'` `CHECK first / all` | `first`: Im Thema wirkt nur die erste passende Regel. `all`: Alle passenden wirken. |
| `active` | INTEGER | `NOT NULL` `DEFAULT 1` `CHECK 0 / 1` | 0: Keine Regel des Themas wirkt. |
| `position` | INTEGER | `NOT NULL` | Reihenfolge der Themen. |

#### `rules`

Regel: Suchanfrage, dazu Kategorie, Textauszüge, Textänderungen und die Aktionen für Gegenbuchungen.
Bis 0007 hieß die Tabelle category_rules und konnte nur eine Kategorie setzen. *Seit 0042* steht die
Regel als ein Dokument in `definition`; vorher waren das neun Spalten, `rule_accounts` und
`rule_groups`.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `topic_id` | INTEGER | `NOT NULL` `→ rule_topics`, ohne Löschregel | Das Thema. *Seit 0063.* |
| `position` | INTEGER | `NOT NULL` | Reihenfolge im Thema (bis 0062 unter allen Regeln); frühere Regeln gehen vor. |
| `active` | INTEGER | `NOT NULL` `DEFAULT 1` `CHECK 0 / 1` | 0: abgeschaltet, von Hand oder weil ihr nach dem Löschen einer Kategorie oder eines Kontos keine Aktion oder kein Konto mehr blieb. |
| `definition` | TEXT | `NOT NULL` `CHECK json_valid` | JSON: die Felder des Formulars, mit den Namen der API (`RuleDocument` in `shared/src/ruleDocument.ts`). `name`; `query` (Suchanfrage in der Syntax der Umsatzliste); `categoryId`; `accountIds` (null: alle Konten) und `groupIds` (Kontogruppen, je mit ihren Untergruppen; nur mit gewählten Konten); `extracts` (Auszüge aus Textfeldern mit benannten Teilen); `edits` (Änderungen an Gegenseite oder Verwendungszweck mit Platzhaltern); `link` (Aktion „Mit Gegenbuchung verknüpfen“: `query`, die Suche der Gegenseite, und `several`, was bei mehreren Treffern gilt: `none` verknüpft keinen, `nearest` den mit dem nächsten Tag); `create` (Aktion „Gegenbuchung anlegen“: `accountId` und `matchQuery`, die Suche der Zahlung). *Seit 0042.* |
| `version` | INTEGER | `NOT NULL` | Format von `definition`. Ein neues Feld mit Vorgabewert braucht keine Migration; passt ein älteres Dokument nicht mehr, schreibt eine Migration es über `upgradeRuleDocument` um. Eine Regel in einem Format, das der Server nicht kennt, lässt er aus. *Seit 0042.* |
| `created_at` | TEXT | `NOT NULL` |  |
| `updated_at` | TEXT | `NOT NULL` | Wann das Dokument zuletzt geschrieben wurde; Umsortieren und Ein- oder Ausschalten zählen nicht. *Seit 0042.* |
| `supplied` | TEXT |  | Kennung einer mitgelieferten Regel (`transfer-reference`, `transfer-iban`), auch nach Änderungen; NULL: eine eigene. Daran erkennt „Wiederherstellen“, welche gelöscht sind. *Seit 0064.* |

**Indizes:**

- `rules_topic (topic_id, position)`
- `rules_supplied (supplied)`, eindeutig, nur mitgelieferte

#### `rule_refs`

Jede Kategorie und jedes Konto, die eine Regel nennt, *seit 0042*. `saveRule` in
`server/src/services/rulestore.ts` leitet die Zeilen bei jedem Speichern aus dem Dokument ab
(`ruleRefs` in `shared`). Ohne Löschregel: Was eine Regel nennt, lässt sich erst löschen, wenn
`releaseRuleRefs` die Regel davon gelöst hat (siehe [Was beim Löschen passiert](#was-beim-löschen-passiert)).

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `rule_id` | INTEGER | `NOT NULL` `→ rules CASCADE` |  |
| `role` | TEXT | `NOT NULL` `CHECK category / scope / create` | Die Kategorie, die sie setzt; ein Konto, für das sie gilt; das Konto, in dem sie Gegenbuchungen anlegt. |
| `category_id` | INTEGER | `→ categories`, ohne Löschregel | Bei `category`. |
| `account_id` | INTEGER | `→ accounts`, ohne Löschregel | Bei `scope` und `create`. |

**Bedingungen:**

- genau eine der beiden Kennungen
- (role = 'category') = (category_id IS NOT NULL)

**Indizes:**

- `rule_refs_rule (rule_id)`, `rule_refs_category (category_id)`, `rule_refs_account (account_id, role)`

#### `uncategorized_slot`

Wo »Ohne Kategorie« im Kategorienbaum steht. Höchstens eine Zeile; keine bedeutet: oberste Ebene, ganz unten.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `CHECK id = 1` | Immer 1. |
| `parent_id` | INTEGER | `→ categories SET NULL` | Darunter; NULL: oberste Ebene. |
| `position` | INTEGER |  | Position unter den Geschwistern; NULL: zuletzt. |

### Aufträge und Überweisungen

standing_orders und scheduled_transfers spiegeln, was die Bank hält; jeder Abruf ersetzt sie, lokal wird darin nichts bearbeitet. transfers ist das Gegenstück: jeder Auftrag, den MBM an die Bank schickt, mit seinem Zustand.

#### `transfers`

Ein Auftrag von MBM an die Bank: eine Überweisung (execution now), ein Termin (date) oder ein Dauerauftrag (standing), jeweils angelegt, geändert oder gelöscht (action). Wird nie von selbst wiederholt.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `request_id` | TEXT | `NOT NULL` `UNIQUE` | Vom Client; eine zweite Anfrage damit ist derselbe Auftrag. |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` |  |
| `login_id` | INTEGER | `→ bank_logins SET NULL` | Mit welcher Anmeldung gesendet. |
| `created_by` | INTEGER | `→ users SET NULL` |  |
| `created_by_name` | TEXT | `NOT NULL` | Bleibt, wenn der Benutzer gelöscht wird. |
| `payee_name` | TEXT | `NOT NULL` |  |
| `payee_iban` | TEXT | `NOT NULL` |  |
| `payee_bic` | TEXT |  |  |
| `amount` | INTEGER | `NOT NULL` | Cent, größer als 0. |
| `remittance` | TEXT | `NOT NULL` |  |
| `end_to_end_id` | TEXT | `NOT NULL` `UNIQUE` | Von MBM vergeben; findet später die Buchung. |
| `instant` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | Echtzeitüberweisung. |
| `execution` | TEXT | `NOT NULL` `DEFAULT now` `CHECK now / date / standing` | Sofort, zum Termin oder als Dauerauftrag. |
| `status` | TEXT | `NOT NULL` `CHECK` | submitting, awaiting_vop_confirm, awaiting_tan, executed, rejected, failed, cancelled, unknown (Abbildung unten). |
| `vop_result` | TEXT |  | Ergebnis der Empfängerprüfung (Verification of Payee). |
| `vop_name` | TEXT |  | Name, den die Bank des Empfängers führt (bei ähnlichem Namen). |
| `vop_reason` | TEXT |  |  |
| `vop_text` | TEXT |  | Erklärung der Bank. |
| `vop_structured` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | 1: Die Bank hat das Ergebnis strukturiert geliefert. |
| `bank_message` | TEXT |  | Antwort der Bank. |
| `bank_reference` | TEXT |  |  |
| `unconfirmed` | INTEGER | `NOT NULL` `DEFAULT 0` `CHECK 0 / 1` | Echtzeit: Eingang noch nicht bestätigt. |
| `transaction_id` | INTEGER | `→ transactions SET NULL` | Die Buchung, die der Abruf dazu gefunden hat. |
| `created_at` | TEXT | `NOT NULL` |  |
| `updated_at` | TEXT | `NOT NULL` |  |
| `finished_at` | TEXT |  |  |
| `action` | TEXT | `NOT NULL` `DEFAULT create` `CHECK create / change / delete` | Was mit dem Auftrag geschieht. *Seit 0010.* |
| `execution_date` | TEXT |  | Bei date: der Ausführungstag. *Seit 0010.* |
| `first_date` | TEXT |  | Bei standing: erste Ausführung. *Seit 0010.* |
| `unit` | TEXT | `CHECK NULL / month / week` | Bei standing: Rhythmus in Monaten oder Wochen. *Seit 0010.* |
| `every` | INTEGER |  | Bei standing: alle n Einheiten. *Seit 0010.* |
| `execution_day` | INTEGER |  | Bei standing: Ausführungstag (wie in standing_orders). *Seit 0010.* |
| `last_date` | TEXT |  | Bei standing: letzte Ausführung. *Seit 0010.* |
| `standing_order_id` | INTEGER | `→ standing_orders SET NULL` | Bei standing: der Dauerauftrag, den der Auftrag angelegt, geändert oder gelöscht hat, solange die Bank ihn meldet. *Seit 0047*, vorher `order_id` ohne Fremdschlüssel. |
| `scheduled_transfer_id` | INTEGER | `→ scheduled_transfers SET NULL` | Bei date: ebenso die Terminüberweisung. *Seit 0047.* |
| `bank_order_id` | TEXT |  | Kennung der Bank: angegeben bei change und delete, gemeldet bei create. *Seit 0010.* |
| `previous` | TEXT |  | JSON: der Auftrag vor Änderung oder Löschung. *Seit 0010.* |

**Bedingungen:**

- now: nur action create, ohne Termin, Rhythmus und previous
- date: mit execution_date, ohne Rhythmus
- standing: mit first_date, unit, every, execution_day, ohne execution_date
- change und delete: mit bank_order_id und previous
- standing_order_id nur bei standing, scheduled_transfer_id nur bei date

**Indizes:**

- `transfers_account (account_id)`
- `transfers_created (created_at)`
- `transfers_transaction (transaction_id)`
- `transfers_standing_order (standing_order_id)`
- `transfers_scheduled_transfer (scheduled_transfer_id)`

#### `standing_orders`

Daueraufträge, wie die Bank sie meldet.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` |  |
| `bank_order_id` | TEXT |  | Kennung der Bank. |
| `payee_name` | TEXT | `NOT NULL` |  |
| `payee_iban` | TEXT | `NOT NULL` |  |
| `payee_bic` | TEXT |  |  |
| `amount` | INTEGER | `NOT NULL` | Cent, nicht negativ. |
| `remittance` | TEXT | `NOT NULL` |  |
| `unit` | TEXT | `NOT NULL` `CHECK month / week` |  |
| `every` | INTEGER | `NOT NULL` | Alle n Monate oder Wochen. |
| `execution_day` | INTEGER | `NOT NULL` | Monat: 1–30, 97–99 vom Monatsende gezählt; Woche: 1 (Montag) bis 7. |
| `first_date` | TEXT | `NOT NULL` |  |
| `last_date` | TEXT |  |  |
| `can_change` | INTEGER |  | Darf geändert werden; NULL: Die Bank sagt es nicht. |
| `can_delete` | INTEGER |  | Ebenso für Löschen. |
| `fetched_at` | TEXT | `NOT NULL` |  |
| `end_to_end_id` | TEXT |  | Klärt einen Auftrag mit unbekanntem Ausgang. *Seit 0010.* |

**Indizes:**

- `standing_orders_account (account_id)`

#### `scheduled_transfers`

Terminüberweisungen, wie die Bank sie meldet.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `account_id` | INTEGER | `NOT NULL` `→ accounts CASCADE` |  |
| `bank_order_id` | TEXT |  |  |
| `payee_name` | TEXT | `NOT NULL` |  |
| `payee_iban` | TEXT | `NOT NULL` |  |
| `payee_bic` | TEXT |  |  |
| `amount` | INTEGER | `NOT NULL` | Cent. |
| `remittance` | TEXT | `NOT NULL` |  |
| `execution_date` | TEXT | `NOT NULL` |  |
| `can_change` | INTEGER |  |  |
| `can_delete` | INTEGER |  |  |
| `fetched_at` | TEXT | `NOT NULL` |  |
| `end_to_end_id` | TEXT |  | *Seit 0010.* |

**Indizes:**

- `scheduled_transfers_account (account_id)`

#### `payees`

Liste der Empfänger für die Auswahl beim Überweisen; eine Zeile je IBAN. Ohne Verweise.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `name` | TEXT | `NOT NULL` |  |
| `iban` | TEXT | `NOT NULL` `UNIQUE` |  |
| `bic` | TEXT |  |  |
| `last_used_at` | TEXT |  | Sortiert die Vorschläge. |
| `created_at` | TEXT | `NOT NULL` |  |

### Eigenständig

Tabellen ohne Fremdschlüssel.

#### `instance_settings`

Einstellungen der Installation, für alle Benutzer: Schlüssel und Wert wie `user_settings`. Welche es
gibt, mit Typ und Vorgabe, steht in `INSTANCE_SETTINGS` (shared/src/settings.ts); ohne Zeile gilt die
Vorgabe. Heute `activityRetention`: Monate, die das Protokoll seine Einträge behält, `null` unbegrenzt.
*Seit 0054.*

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `key` | TEXT | `PK` | Name der Einstellung. |
| `value` | TEXT | `NOT NULL` | Wert als JSON. |
| `updated_at` | TEXT | `NOT NULL` |  |

#### `import_formats`

Eigene CSV-Importformate neben den mitgelieferten Vorlagen. Seit Migration 0004.

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `id` | INTEGER | `PK` `AUTOINCREMENT` |  |
| `name` | TEXT | `NOT NULL` `UNIQUE` `NOCASE` |  |
| `definition` | TEXT | `NOT NULL` | JSON: Trennzeichen, Kodierung, Zuordnung der Spalten (Schema in shared/src/importFormat.ts). |
| `created_at` | TEXT | `NOT NULL` |  |
| `updated_at` | TEXT | `NOT NULL` |  |

#### `migrations`

Welche Migrationen gelaufen sind (Umzug-Speicher, angelegt in db/database.ts).

| Spalte | Typ | Regeln | Bedeutung |
| --- | --- | --- | --- |
| `name` | TEXT | `PK` | Name der Migration, z. B. 0017-booking-edits. |
| `applied_at` | TEXT | `NOT NULL` |  |

## Buchungen und Aufträge

Die meisten Regeln des Modells drehen sich um `transactions`. Was der Code beim Abrufen, Importieren
und Bearbeiten sicherstellt:

- **Keine Doppel:** Abruf und Import berechnen einen `fingerprint`, der je Konto eindeutig ist.
  Bei Konten mit `restatesBookings` steht er für die Transaktionsnummer der Bank, sonst für den Inhalt.
  Eine vorgemerkte Buchung der Bank (`status = 'pending'`), die wiederkommt oder gebucht ist,
  behält ihre Kennung und bekommt einen neuen Datensatz; eine, die die Bank nicht mehr schickt, geht.
- **Bankwerte bleiben:** Was die Quelle geliefert hat, steht in `transaction_records`; Betrag und
  Buchungstag, die zählen, in `transactions`. Ändert jemand Betrag oder Tag, ändert sich nur die
  Buchung; der Abgleich mit späteren Abrufen nutzt die Werte des Datensatzes. Gegenseite und
  Verwendungszweck ändern sich nur über `transaction_edits`.
- **Weich löschen:** Buchungen von Bank, Import und PayPal-Ergänzung bekommen `deleted_at` und
  bleiben mit Fingerprint stehen, damit sie nicht wiederkommen. Listen, Salden und Auswertungen
  lassen sie aus.
- **Verknüpfungen in eigener Tabelle:** `transaction_links` hält Paare (eine Zeile je Paar, eine
  Buchung in höchstens einem), Rücklastschriften mit der zurückgegebenen Buchung und bezahlte
  Zahlungen. `created` sagt, ob MBM eine Seite als Gegenbuchung angelegt hat: Nur diese folgt der
  anderen und geht mit ihr. Lösen ist ein `DELETE`; eine endgültig gelöschte Buchung nimmt ihre
  Verknüpfungen mit.
- **Kategorie als Anteil:** Auswertungen summieren `transaction_categories.amount`. Beim
  Abruf vergeben nur Regeln Kategorien, auch für Gegenbuchungen, die Regeln anlegen.
- **Überweisung und Buchung:** Eine Zeile in `transfers` trägt eine von MBM vergebene
  `end_to_end_id`. Bringt ein Abruf die Buchung mit dieser ID, setzt MBM `transfers.transaction_id`.

![Zustände in transfers.status, von submitting über die Wartezustände zu executed, rejected, unknown, cancelled oder failed](assets/diagrams/ueberweisung-zustaende.svg)

MBM sendet nie von selbst ein zweites Mal: Ist unklar, ob die Bank ausgeführt hat, endet der Auftrag
als `unknown`. Findet ein späterer Abruf die Buchung über die End-to-End-ID, wird daraus
`executed`; bei Terminen und Daueraufträgen klärt das der nächste Abruf der Aufträge. Mehr dazu
unter [Überweisungen](development.md#überweisungen).

## Was beim Löschen passiert

Die Löschregeln der Fremdschlüssel, nach dem Gelöschten geordnet. SQLite prüft sie, weil
`foreign_keys = ON` gesetzt ist.

| Gelöscht wird | Geht mit (CASCADE) | Verweis wird geleert (SET NULL) | Hinweis |
| --- | --- | --- | --- |
| Benutzer | `account_access`, `account_views`, `account_groups`, `devices`, `passkeys`, `user_settings`, `dashboard_cards`, `bank_logins` (und deren `bank_login_accounts` und `bank_consents`), `transaction_unread` | `imports.user_id`, `transactions.created_by`, `funding_decisions.user_id`, `activity_log.user_id`, `transfers.created_by` | Namen bleiben in `activity_log.user_name` und `transfers.created_by_name`. |
| Bankzugang | `fints_connections`, `psd2_connections` oder `web_connections`, `bank_logins` (und deren `bank_consents`), `bank_ignored_accounts` | – | Gesperrt, solange Konten daran hängen: `deleteConnection` löst sie vorher (dann Offline-Konten) oder löscht sie. |
| Konto | `account_access`, `account_views`, `transactions` mit allem, was daran hängt, `transaction_records`, `account_sync_state`, `imports`, `balance_points`, `funding_decisions` (mit Beteiligten und Verworfenem), `funding_settings`, `bank_login_accounts`, `standing_orders`, `scheduled_transfers`, `transfers` | `transactions.counter_dropped_account_id` | Vorher löst `releaseRuleRefs` die Regeln: Das Konto geht aus ihrem Geltungsbereich, „Gegenbuchung anlegen“ dorthin entfällt. Ohne Aktion oder ohne Konto im Geltungsbereich wird eine Regel abgeschaltet. |
| Buchung, endgültig | ihr Datensatz in `transaction_records` (durch `deleteBookings`, nicht durch eine Löschregel), `transaction_categories`, `transaction_edits`, `transaction_unread`, ihre `transaction_links`, ihre Zeilen in `funding_decision_members` und `funding_rejections` | `transfers.transaction_id` | Buchungen von Bank und Import löscht MBM nur weich (`deleted_at`); endgültig die von Hand angelegten und, auf Wunsch, weich gelöschte Import-Buchungen. |
| Import | – | `transactions.import_id` | Die Buchungen bleiben. „Import rückgängig“ löscht sie im Dienst ausdrücklich. |
| Dauer- oder Terminauftrag (ein Abruf findet ihn nicht mehr) | – | `transfers.standing_order_id` bzw. `transfers.scheduled_transfer_id` | Ein Abruf behält die Zeile eines Auftrags, den die Bank unter derselben Kennung weiter meldet, mit ihrer ID. |
| Kategorie | Unterkategorien, `transaction_categories` | `uncategorized_slot.parent_id` | Betroffene Buchungen stehen danach unter „Ohne Kategorie“. Vorher löst `releaseRuleRefs` die Regeln der Kategorie und ihrer Unterkategorien: Sie setzen die Zielkategorie oder keine; ohne Aktion wird eine Regel abgeschaltet. |
| Regel | `rule_refs` | `transaction_categories.rule_id`, `transaction_links.rule_id` | Gesetzte Kategorien und Texte bleiben, verknüpfte Paare auch. |
| Kontogruppe | – | – | Gesperrt, solange etwas in ihr liegt: `deleteGroup` rückt den Inhalt vorher eine Ebene nach oben. Regeln kennen keine Gruppen. |
| Gerät oder Sitzung | – | `activity_log.device_id` | Normal wird eine Sitzung nur widerrufen (`revoked_at`). |
| Eintrag des Protokolls (nach der Aufbewahrungsdauer) | `activity_refs` | – | Die genannten Datensätze bleiben; `activity_refs` hat keinen Fremdschlüssel auf sie. |

## Migrationen

Je Migration eine Datei in `server/src/db/migrations/`; die Regeln dazu stehen unter
[Entwicklung › Datenbank](development.md#datenbank). Wo eine Tabelle neu gebaut werden muss (SQLite
kann Spalten nicht ändern), läuft die Migration mit abgeschalteten Fremdschlüsseln
(`foreignKeysOff`) und prüft sie vor dem Commit mit `foreign_key_check`.

| Migration | Was sie ändert |
| --- | --- |
| `0001-initial` | Grundschema: Benutzer, Konten, Buchungen, Kategorien, Bankzugänge, Aufträge, Überweisungen (zusammengefasst am 20.11.2026). |
| `0002-unread` | transaction_unread: ungelesene Buchungen je Benutzer. |
| `0003-booking-details` | transactions.booking_text und ultimate_party. |
| `0004-import-formats` | import_formats; reference, mandate_id, creditor_id, counterparty_bic als Spalten, aus raw übernommen. |
| `0005-booking-returns` | Rückgaben: is_return, return_reason, return_of_id. |
| `0006-counterparty-account` | Kontonummer und Bankleitzahl der Gegenseite ohne IBAN. |
| `0007-rule-actions` | category_rules wird rules mit Auszügen und Textänderungen; rule_accounts, transaction_edits. |
| `0008-booking-references` | customer_reference (KREF) und bank_reference. |
| `0009-transactions-fetched-at` | accounts.transactions_fetched_at. |
| `0010-order-writes` | transfers auch für Termine und Daueraufträge (action, Rhythmus, previous). |
| `0011-foreign-key-indexes` | Indizes auf Fremdschlüsseln großer Tabellen; ein Import mit 10.000 Buchungen ließ sich vorher nur langsam rückgängig machen. |
| `0012-booking-guards` | Fingerprint je Konto eindeutig; Anteile in transaction_categories gleich dem Buchungsbetrag. |
| `0013-account-kind` | kind offline entfällt (neu: other); connection_id wird Fremdschlüssel ohne Löschregel. |
| `0014-transfer-checks` | CHECKs, die je Art eines Auftrags die passenden Spalten verlangen. |
| `0015-psd2-connections` | PSD2 über Enable Banking: aspsp, country, consent_until, Status consent_needed. |
| `0016-paypal-funding` | transactions.funding_of_id und accounts.refetch_all für PayPal. |
| `0017-booking-edits` | Weiches Löschen (deleted_at) und geänderte Beträge und Daten mit Originalwert. |
| `0018-psd2-account-consents` | bank_login_accounts.consent_until: mehrere Zustimmungen je PSD2-Zugang, jede mit eigenem Ende. |
| `0019-account-closed` | accounts.closed_on: aufgelöste Konten. |
| `0020-stable-ids` | 15 Tabellen mit `AUTOINCREMENT` neu gebaut; Spalten, Regeln, Indizes und Zeilen bleiben. |
| `0021-rule-groups` | rule_groups: Regeln gelten auch für Kontogruppen. |
| `0022-counter-created` | transactions.counter_created: angelegte Gegenbuchungen von verknüpften Umsätzen unterscheiden. |
| `0023-counter-auto` | transactions.counter_auto: automatisch verknüpfte Paare. |
| `0024-drop-counter-default` | categories.counter_default entfällt. |
| `0025-info-dates` | accounts.info_dates und account_groups.info_dates: eigene Termine. |
| `0026-rule-link` | rules.link_query und transactions.counter_rule_id: Regel-Aktion „Mit Gegenbuchung verknüpfen“. |
| `0027-rule-create` | accounts.accepts_counters, rules.create_account_id, transactions.counter_edited, counter_dropped_at und counter_dropped_account_id: Regel-Aktion „Gegenbuchung anlegen“ und Rücklastschrift bei angelegten Gegenbuchungen. |
| `0028-paypal-from-rules` | Konten von PayPal-Zugängen dürfen Gegenbuchungen bekommen (`accepts_counters`). Die aus dem Saldo errechneten PayPal-Buchungen (`funding_of_id`) gehen samt ihren Verknüpfungen, der Anfangssaldo hält den Kontostand. `funding_of_id` bleibt unbenutzt. |
| `0029-balance-history` | balance_history: der Saldo der Bank je Konto und Tag, beginnend mit dem Wert aus `balances`. |
| `0030-voided-hint` | Die Marke `refund` in `transactions.raw` wird zum Hinweis `voided` ohne Tag; der Buchungstext „Erstattung zu abgelehnter Zahlung“ wird wieder „Erstattung“. |
| `0031-declined-payments` | accounts.refetch_from: Konten von PSD2-Zugängen werden einmal ab ihrem ältesten Bank-Tag abgerufen, damit die als abgelehnt gemeldeten Zahlungen nachkommen. Der Hinweis `voided` in `transactions.raw` entfällt. |
| `0032-transaction-marks` | transactions.declined und transfer: die Marken des Konnektors als eigene Spalten, aus `raw` übernommen. `raw` wird geleert und enthält danach, was die Bank oder die CSV-Datei zu der Buchung geliefert hat. |
| `0033-refund-settlements` | transactions.refund: Marke für Erstattungen. Dieselbe Zahlung, einmal als gebucht und einmal als abgelehnt gespeichert (gleiches Konto, gleiche `bank_reference`, gleicher Betrag), wird zu einer Buchung mit der Marke. Abgelehnte und abgebrochene Zahlungen bekommen ihren Ausgleich im selben Konto; der Saldo bleibt der der Bank. |
| `0034-funding-decisions` | funding_decisions, funding_settings und transactions.counter_match_id: der Zuordner für die Herkunft von Zahlungen. Jeder Ausgleich aus 0033 bekommt eine Entscheidung `settled`; keine Buchung kommt dazu oder geht. |
| `0035-funding-never-credit` | funding_settings.never_credit_query: Suche für Zahlungen, die nie auf Kredit laufen. |
| `0036-rule-paid` | rules.create_match_query, transactions.paid_tx_id und paid_released: Gegenbuchung der Zahlung zuordnen, die sie bezahlt hat (Baustein 2). |
| `0037-funding-credit-from-gap` | funding_settings.credit_from_gap: Kredit aus einer Lücke im Saldo schließen. |
| `0038-account-sync-state` | account_sync_state: Abrufzustand der Konten aus `accounts` übernommen (`refetch_all` wird `all`, sonst gilt `refetch_from`). `accounts` wird ohne diese vier Spalten und ohne das unbenutzte `reference_account_id` neu gebaut; Kennungen, Zeilen und Zähler bleiben. |
| `0039-bank-access` | fints_connections und psd2_connections: Bankleitzahl, FinTS-Adresse, BIC, ASPSP und Land aus `bank_connections`, eine Zeile je Zugang. bank_consents: je Anmeldung eine Zustimmung je Ende ihrer Konten und ihrem eigenen Ende; `bank_login_accounts.consent_until` wird `consent_id`, `bank_logins.consent_until` entfällt. Konten einer Anmeldung ohne eigenes Ende (neue Anwendung) behalten keine Zustimmung. |
| `0040-funding-members` | funding_decision_members und funding_rejections: Zahlung, Erstattungen, Rückzahlung und `transactions.counter_match_id` werden Zeilen, `rejects` ebenso. `funding_decisions` verliert `payment_id`, `refund_ids`, `repayment_id` und `rejects`, `transactions` verliert `counter_match_id` (beide neu gebaut). Kennungen ohne Buchung entfallen; steht eine Buchung in zwei aktiven Entscheidungen, bleibt sie in der jüngsten. |
| `0041-transaction-links` | transaction_links und die View counter_sides: Paare, Rücklastschriften und bezahlte Zahlungen aus `transactions` übernommen, ein Paar als eine Zeile. Ein Paar, das nur eine Seite nennt, wird übernommen, wenn keine der beiden schon in einem anderen steht; von zwei Regeln an den Seiten gilt die der angelegten Seite. `transactions` verliert `counter_transaction_id`, `counter_created`, `counter_auto`, `counter_rule_id`, `counter_edited`, `paid_tx_id`, `paid_released`, `return_of_id` und das seit 0028 unbenutzte `funding_of_id` (neu gebaut). |
| `0042-rule-definitions` | rules.definition und version: eine Regel als JSON-Dokument aus ihren Spalten, `rule_accounts` und `rule_groups`, geprüft mit dem Schema aus `shared`; passt eine Regel nicht, bricht die Migration ab. rules.updated_at. rule_refs: was jede Regel nennt, ohne Löschregel. `rule_accounts`, `rule_groups` und neun Spalten von `rules` samt Index `rules_create_account` entfallen. Am Verhalten ändert sich nichts. |
| `0043-transaction-records` | transaction_records und die Views transactions_full und live_transactions: Was die Quelle zu einer Buchung geliefert hat, wird ein eigener Datensatz mit derselben Kennung; seine Herkunft unterscheidet zusätzlich angelegte Gegenbuchungen (`counter`), Buchungen des Zuordners (`matcher`) und den Saldo-Abgleich (`adjustment`). Betrag und Tag der Quelle kommen aus `original_amount` bzw. `original_booking_date`, wo gesetzt. `transactions` behält Kennung, Konto, `record_id`, Betrag und Tag, die zählen, Löschung, Urheber und den Hinweis auf eine gelöschte Gegenbuchung (neu gebaut); Salden und Kennungen bleiben. |
| `0044-balance-points` | balance_points und die View account_balances: `balances` und `balance_history` werden eine Tabelle, der Eintrag aus `balances` kommt mit vorgemerkt, verfügbar und Kreditlinie auf seinen Tag. Der Saldo eines Bankkontos wird gelesen (neuester Saldo der Bank plus vorgemerkte Buchungen der Bank), nicht mehr über `opening_balance` nachgeführt: `opening_balance` wird bei Bankkonten NULL, bei Offline-Konten ohne Wert 0 (`accounts` neu gebaut, mit CHECK). Offline-Konten und Bankkonten ohne Saldo der Bank behalten ihren Saldo. |
| `0045-transaction-views` | `transactions_full` und `live_transactions` neu: die Spalten unter den Namen der Tabellen, `source` ungefaltet; `record_source`, `bank_amount` und `bank_date` entfallen, Betrag und Tag des Datensatzes heißen `record_amount` und `record_date`. Keine Daten ändern sich. |
| `0046-connector-kind` | `bank_connections.connector` sagt `psd2` statt `enablebanking`, wie die API; die Tabelle wird dafür neu gebaut, IDs und Verweise bleiben. |
| `0047-transfer-orders` | `transfers.order_id` wird `standing_order_id` und `scheduled_transfer_id`, je mit Fremdschlüssel `ON DELETE SET NULL` und passend zur Art (`CHECK`); ein Verweis auf einen Auftrag, den es nicht mehr gibt, wird NULL. Die Tabelle wird neu gebaut, IDs bleiben. |
| `0048-unused-columns` | Was nie gelesen wurde, entfällt: die Tabelle `sync_runs` (jeder Abruf steht im Aktivitätsprotokoll), `balance_points.currency`, `pending`, `available` und `credit_line`, `transaction_records.currency` und `accounts.bic`. `transactions_full` und `live_transactions` werden ohne `currency` neu angelegt. |
| `0049-funding-external` | `funding_decisions.source` kennt `external` („Andere Quelle“, neu gebaut). Ein Ausgleich von Hand an einer Zahlung in einem offenen Konto mit Saldo der Bank wird die Entscheidung `external` des Benutzers: Zahlung, die Erstattungen ihrer aktiven Entscheidung (die ersetzt wird) und der Ausgleich als `entry`; Verknüpfung und Datensatz gehören danach dem Zuordner, die Gegenseite ist die der Zahlung. Buchungen des Zuordners verlieren eine Kategorie, die nicht in Auswertungen zählt; sie zählen nie in Auswertungen. |
| `0050-funding-confirmed` | `funding_decisions` bekommt `confirmed_by` und `confirmed_at` (neu gebaut): Eine Entscheidung des Zuordners bleibt „neu“ oder „geändert“, bis jemand sie bestätigt. Die Markierungen „gesehen“ je Benutzer (`user_settings`, `fundingSeen`) entfallen ohne Übernahme. |
| `0051-category-flow` | `categories.flow`: Kategorien zählen nach Vorzeichen, als Einnahme, als Ausgabe oder nicht (`none`). `excluded_from_stats` entfällt und wird `none`; eine Unterkategorie ohne eigene Einstellung unter einer solchen Kategorie bekommt `sign`, weil `flow` vererbt wird und der Ausschluss es nicht wurde. Alle Zahlen bleiben gleich. |
| `0052-web-connections` | `bank_connections.connector` kennt `web` (neu gebaut, IDs und Verweise bleiben); neue Tabelle `web_connections` mit dem Online-Banking eines Zugangs. |
| `0053-login-fetch-all` | `bank_logins.in_fetch_all`: eine Anmeldung kann bei „Alle abrufen“ ausgelassen werden. |
| `0054-activity-refs` | `activity_log` mit AUTOINCREMENT neu gebaut (Einträge und Kennungen bleiben), Index auf `created_at`; neue Tabellen `activity_refs` (Datensätze eines Eintrags mit ihren Änderungen) und `instance_settings` (Einstellungen der Installation, zuerst die Aufbewahrungsdauer des Protokolls). |
| `0055-passkeys` | Neue Tabelle `passkeys`: die Passkeys eines Benutzers mit Namen und dem Benutzerschlüssel, versiegelt mit der PRF-Ausgabe. Ihre Schlüsselplätze liegen in keystore.json (optionales Feld `passkeys`, Version bleibt 2). |
| `0056-account-owner` | accounts.owner: der Inhaber, wie die Bank ihn meldet. |
| `0057-settings-ios` | user_settings neu gebaut: Geltungsbereich `ios`. |
| `0058-several-fints` | `fints_connections` ohne `UNIQUE (blz, fints_url)` neu gebaut, dafür Index auf `blz`: mehrere Zugänge zur selben Bank. |
| `0059-permissions` | Neue Spalte users.role, vorhandene Benutzer werden Verwalter; neue Tabelle `account_access`: die Stufe eines Mitglieds je Konto. |
| `0060-account-ident` | Neue Spalte accounts.ident (Tabelle neu gebaut): eine zufällige, eindeutige Nummer je Konto; dazu accounts.bank_number, die Nummer der Bank bei Konten ohne IBAN. Das Protokoll nennt Konten mit dem Ident: neue Spalte activity_log.account_ident, in `activity_refs` steht { ident, name } statt des Namens. Gibt es Buchung oder Import nicht mehr, bleibt der Ident leer; solche Einträge sehen nur Verwalter. |
| `0061-rule-accounts` | Regeln kennen nur noch Konten (Format 2): Eine Gruppe im Geltungsbereich wird zu ihren Konten samt Untergruppen. `konto:` in Regeln und „nie auf Kredit“ findet Konten nur noch über Ident und Nummer der Bank: Namen und Gruppen werden durch die Idents der gemeinten Konten ersetzt. Geht das nicht, bleibt kein Konto oder steht dort `konto:{…}`, wird die Regel abgeschaltet; was sich ändert, steht im Protokoll. `rule_refs` verliert `group_id` (neu gebaut). |
| `0062-account-tree` | Jeder Benutzer bekommt einen eigenen Kontobaum und eigene Anzeigenamen: `account_groups.user_id`, dazu die neue Tabelle `account_views` mit Name, Symbol, Farbe, `group_id`, `position` und `hidden`; die letzten drei verliert `accounts` (`account_groups` und `accounts` neu gebaut). Der Verwalter mit der kleinsten ID behält die Gruppen, jeder andere bekommt eine Kopie von dem, was er sah; seine Karten der Übersicht (`dashboard_cards.config`) nennen die neuen IDs. |
| `0063-rule-topics` | Neue Tabelle `rule_topics`; `rules.topic_id`. Alle Regeln kommen in ihrer Reihenfolge in das Thema „Allgemein“, in dem nur die erste passende wirkt. |
| `0064-transfer-rules` | `rules.supplied`; Thema „Umbuchungen“ über allen anderen mit zwei mitgelieferten Regeln, die Umbuchungen zwischen eigenen Konten verknüpfen. Sie ersetzen die festen Merkmale. |

## Diese Seite pflegen

Nach jeder neuen Migration:

1. Neue Tabellen, Views und Spalten hier eintragen, in der Reihenfolge der Datenbank und mit
   „Seit“; die Migration in der Tabelle oben ergänzen und den Stand im Kopf der Seite.
2. Ändert sich eine Löschregel, auch [Was beim Löschen passiert](#was-beim-löschen-passiert).
3. Neue Tabelle oder neuer Fremdschlüssel: in `scripts/diagrams/figures.ts` eintragen,
   `npm run diagrams` ausführen und das Bild ansehen. Was der Generator kann, steht in
   [scripts/diagrams/README.md](https://github.com/stefgo/my-banking-manager/blob/main/scripts/diagrams/README.md).

`server/src/db/schemaDocs.test.ts` hält dich dabei: Er baut eine leere Datenbank mit allen
Migrationen und vergleicht sie mit dieser Seite. Fehlt eine Tabelle, View oder Spalte, steht eine zu viel,
stimmt die Reihenfolge nicht oder fehlt eine Tabelle im Übersichtsbild, schlägt `npm test` fehl.
