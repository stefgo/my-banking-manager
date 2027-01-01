# Technische Details

## Verschlüsselung

- Die ganze Datenbank (`/data/mbm.db`, samt WAL) ist mit SQLite3 Multiple Ciphers verschlüsselt
  (SQLCipher-kompatibel, AES-256 mit HMAC).
- Ein zufälliger **Datenschlüssel** verschlüsselt die Datenbank. Er liegt nur verpackt in
  `/data/keystore.json`: je Benutzer einmal mit dessen Passwort (scrypt, 128 MiB) und einmal mit dem
  Wiederherstellungsschlüssel. Passwort ändern heißt nur neu verpacken. Eine eigene Passphrase gibt
  es nicht.
- Ein Passwort ist richtig, wenn es den Datenschlüssel auspackt; einen weiteren Passwort-Hash gibt
  es nicht. Die Namen der Benutzer stehen in `keystore.json` nur als Hash.
- **Jedes Benutzerpasswort öffnet damit die ganze Datenbank.** Das schwächste Passwort bestimmt den
  Schutz bei Diebstahl von Datenvolume oder Backup; deshalb mindestens 12 Zeichen. TOTP schützt die
  Anmeldung, nicht die Verschlüsselung auf der Platte.
- Einzelne Geheimnisse sind zusätzlich mit AES-256-GCM verschlüsselt: TOTP mit dem Datenschlüssel,
  ab M4 Anmeldename und PIN bei der Bank mit dem Schlüssel des jeweiligen Benutzers.
- Der Datenschlüssel liegt nur im Arbeitsspeicher, solange der Server entsperrt ist. Was der Server danach
  überschreibt und was nicht, steht unter [Sicherheit](sicherheit.md#verschlüsselt-gespeichert).
- Unverschlüsselt liegt nur `/data/blz.json`, das öffentliche BLZ-Verzeichnis der Bundesbank (siehe
  *Bankzugänge und FinTS-Konnektor*).

## Entsperren

Nach jedem Start ist der Server gesperrt, bis sich ein Benutzer im Web-Client anmeldet. **Ein
Passwort genügt:** Es öffnet die Datenbank, hebt eine gesperrte Sitzung auf und meldet an. Kein
Passwort liegt auf der Platte; wer Datenvolume oder Backup stiehlt, kann damit nichts lesen. MBM
ruft nie selbstständig bei der Bank ab, nur wenn ein Benutzer im Client einen Abruf auslöst.

| Wer kommt zurück | Was er eingibt |
|---|---|
| Fenster, das vor der Sperre angemeldet war | nur das Passwort |
| Browser mit gültiger Anmeldung, neu geladen oder neu geöffnet | nur das Passwort |
| Derselbe Browser nach einem Neustart des Servers | Name und Passwort |
| Neue Anmeldung | Name, Passwort und TOTP-Code |

Den Namen kennt der gesperrte Server aus dem Arbeitsspeicher: Direkt vor dem Schließen der Datenbank merkt er sich zu jeder
Browser-Sitzung den Hash des Tokens, den Namen und den Ablauf (`server/src/services/lockednames.ts`). `GET /api/status` nennt
ihn als `lockedAs` nur bei passendem Cookie.

Bei einer neuen Anmeldung bleibt der gesperrte Server gesperrt, bis auch der Code stimmt. Hat der
Benutzer noch kein TOTP eingerichtet, öffnet schon das Passwort, damit er es einrichten kann.

**Sperren** (Werkzeugleiste unten links oder `L`) schließt die Datenbank für alle Benutzer. Die
Anmeldungen bleiben gültig: Zum Entsperren genügt das Passwort, ohne TOTP. Solange eine
Überweisung läuft, lehnt der Server das Sperren ab, sonst ginge ihr Ergebnis verloren.

**Zugang wiederherstellen:** Auf dem Anmeldebildschirm öffnet der Wiederherstellungsschlüssel die
Datenbank. Fehlt das Passwort, setzt er für einen Benutzer ein neues; dessen Sitzungen enden und
der Benutzerschlüssel geht verloren. Fehlt das Telefon, richtet der Benutzer mit Passwort und
Schlüssel ein neues TOTP ein; der Benutzerschlüssel bleibt. Fehlt beides, geschieht beides. Ein
altes TOTP gilt, bis das neue bestätigt ist. Ist der Server offen, kann auch ein Verwalter
unter *Einstellungen → Benutzer* helfen.

## Sperren bei Inaktivität

Drei Werte in `config.yaml` (oder als Umgebungsvariable), alle in Minuten, `0` schaltet ab:

| Wert | Standard | Wirkung |
|---|---|---|
| `sessionIdleMinutes` (`MBM_SESSION_IDLE_MINUTES`) | 10 | Eine Sitzung ohne Eingabe sperrt sich, im Browser wie in der App. Weiter geht es mit dem Passwort; nach fünf Fehlversuchen am offenen Server wird sie abgemeldet. |
| `autoLockMinutes` (`MBM_AUTO_LOCK_MINUTES`) | 10 | Ist kein angemeldeter, nicht gesperrter Client mehr verbunden, sperrt sich der Server und vergisst den Datenschlüssel. |
| `transferConfirmMinutes` (`MBM_TRANSFER_CONFIRM_MINUTES`) | 15 | Vor einer Überweisung fragt MBM das Passwort noch einmal ab, wenn die letzte Passworteingabe dieser Sitzung (Anmelden oder Entsperren) länger her ist. Die eigentliche Sicherung bleibt die Freigabe in der Banking-App. |

Ein vergessenes offenes Fenster sperrt sich also nach 10 Minuten, der Server weitere 10 Minuten
später. Wer danach zurückkommt, gibt einmal sein Passwort ein. Ob ein Fenster
noch offen ist, prüft der Server mit einem Ping alle 30 Sekunden über den WebSocket. Solange ein
Abruf oder eine Überweisung auf eine Freigabe wartet, warten beide Sperren (höchstens bis zu deren
Ablauf nach fünf Minuten).

Die Zeit ohne Eingabe zählt über eine Serversperre und einen Neustart hinweg ab der letzten Nutzung.
Öffnet ein Benutzer den Server, bleibt eine zu lange unbenutzte Sitzung also gesperrt, bis ihr Passwort
oder ein Passkey kommt.

## Startwerte des Profils

Unter *Einstellungen → Profil* stellt jeder Benutzer Darstellung, „Beträge beim Start
ausblenden“ und „Maximale Breite“ getrennt für die Geräteklassen **Browser**, **iOS** und **macOS** ein (die
maximale Breite nicht für iOS). Bis er das tut, gelten
die Werte aus `config.yaml`:

```yaml
profileDefaults:
  web:      # Browser
    theme: dark              # system, dark oder light
    hideAmountsOnStart: false
    maxWidth: 1460           # 1760, 2080, 2400 oder null (volle Breite)
  macos:
    theme: dark
    hideAmountsOnStart: false
    maxWidth: 1460
  ios:
    theme: dark
    hideAmountsOnStart: false
```

`profileDefaults.web.theme` bestimmt auch die Darstellung des Anmeldebildschirms.

Ansichtswerte speichert jeder Browser selbst in seinem `localStorage`: Breite und Klappzustände der
Seitenleiste, „Verlauf“, „Infos“ und die Filter der Umsatzliste je Konto, Gruppe, Auswahl und Kategorie und die zuletzt
gezeigte Ansicht der Umsätze (nur als ID). Gespeichert werden nur IDs und
feste Auswahlwerte, keine Namen, Beträge oder Suchtexte. Wer die Website-Daten des Browsers löscht,
setzt diese Werte zurück. Die Filter der Seite „Überweisen“ liegen dagegen verschlüsselt im Profil des Benutzers auf dem Server.

## Anmeldung

Jeder Benutzer hat Passwort und TOTP, dazu auf Wunsch Passkeys. Browser bekommen ein HttpOnly-Cookie (SameSite=Strict, über
HTTPS mit `Secure`), das nach 30 Tagen ohne Nutzung abläuft. Geräte-Tokens für die Apps (iOS, später
macOS) entstehen beim Koppeln oder beim Anmelden in der App; sie gelten, bis sie abgemeldet werden. Die App schickt
sie als `Authorization: Bearer` und legt sie im Schlüsselbund des Geräts ab, geschützt mit Face ID. Der
QR-Code zum Koppeln (*Einstellungen → Profil*, `POST /api/pairing`) enthält `mbm://pair?server=…&code=…`. Den
Code tauscht die App mit `POST /api/auth/pair` gegen ihr Token. Er gilt fünf Minuten und einmal, liegt nur im
Arbeitsspeicher und endet vorher mit der Sitzung, die ihn erzeugt hat, mit einem neuen Passwort oder
Authenticator und mit der Serversperre. Wie Browser-Sitzungen sperren sich
Geräte-Tokens nach `sessionIdleMinutes` ohne Eingabe; die App meldet Eingaben höchstens einmal pro
Minute über den WebSocket. Nach fünf
Fehlversuchen wartet die Anmeldung, jedes Mal doppelt so lange; das gilt auch, solange der Server
gesperrt ist. Jede Passwortprüfung rechnet scrypt mit 128 MiB, der Server prüft sie nacheinander.

**Grenzen für Anmeldeversuche.** Damit niemand mit vielen Versuchen die Anmeldung der anderen aufhält,
zählt der Server auch je Adresse:

| Grenze | Wert | Danach |
|---|---|---|
| Fehlversuche je Adresse und Name | 5 | 30 Sekunden warten, jedes Mal doppelt so lange, höchstens 15 Minuten |
| Fehlversuche je Adresse, gleich mit welchen Namen | 20 | ebenso; eine erfolgreiche Anmeldung setzt diese Zählung nicht zurück |
| Falsche Codes zum richtigen Passwort je Benutzer, gleich von welcher Adresse | 10 | ebenso; auch ein richtiger Code wartet dann |
| Passwortprüfungen gleichzeitig je Adresse | 2 | weitere lehnt der Server sofort ab (429) |
| Passwortprüfungen gleichzeitig insgesamt | 8 | weitere lehnt der Server sofort ab (429) |

Die Zählung liegt nur im Arbeitsspeicher. IPv6-Adressen desselben Netzes (`/64`) zählen als eine. Ein Passkey braucht kein scrypt und zählt nicht zu den
gleichzeitigen Prüfungen, seine Fehlversuche zählen aber mit. Hinter einem Reverse Proxy gehört
`trustProxy` gesetzt ([Netz](#netz)): Sonst kommt jede Anfrage von der Adresse des Proxys, und alle
teilen sich diese Grenzen.

**Bestätigung folgenreicher Schritte.** Eine offene Sitzung allein genügt nicht, um sich einen
dauerhaften Zugang zu verschaffen. Der angemeldete Benutzer bestätigt jedes Mal selbst:

| Schritt | Bestätigung |
|---|---|
| App koppeln | Code aus der eigenen Authenticator-App oder eigener Passkey |
| Benutzer hinzufügen | Code aus der eigenen Authenticator-App oder eigener Passkey |
| Rolle oder Rechte eines Benutzers ändern | Code aus der eigenen Authenticator-App oder eigener Passkey |
| Passwort eines anderen Benutzers zurücksetzen | Code aus der eigenen Authenticator-App oder eigener Passkey |
| Benutzer entfernen | Code aus der eigenen Authenticator-App oder eigener Passkey |
| Authenticator eines anderen Benutzers zurücksetzen | eigenes Passwort oder eigener Passkey |
| Aufbewahrung des Protokolls ändern | eigenes Passwort oder eigener Passkey |
| Eigenes Passwort ändern | bisheriges Passwort und Code |
| Eigenen Authenticator wechseln | Passwort und Code, ohne Telefon Passwort und Wiederherstellungsschlüssel, oder eigener Passkey |
| Neuer Wiederherstellungsschlüssel | Passwort und Code oder eigener Passkey |
| Passkey hinzufügen | Passwort und Code |

Eine Übernahme eines anderen Benutzers (Authenticator zurücksetzen und Passwort setzen) braucht
damit beide Faktoren. Schritte, die andere Benutzer, die Aufbewahrung des Protokolls oder den
Wiederherstellungsschlüssel betreffen, stehen nur Verwaltern offen. Die Routen für andere Benutzer lehnen das eigene Konto ab (409 `self`), weil
das Zurücksetzen des Passworts die Bank-Anmeldungen verwirft. Der eigene Authenticator wird
ersetzt, ohne dass die Sitzung endet: Der neue gilt ab seiner Bestätigung, andere Sitzungen enden
dann. Ein Code gilt nur einmal; direkt nach der Anmeldung wartet man also bis zum nächsten Code.
Eine neu gekoppelte App gilt nicht als „Passwort gerade eingegeben“: Vor seiner ersten Überweisung
fragt MBM das Passwort ab.

Eine begonnene TOTP-Einrichtung verfällt nach zehn Minuten. Sie endet sofort, wenn der Benutzer ein neues
Passwort bekommt, sein Authenticator zurückgesetzt wird, er entfernt wird oder der Server sich sperrt. Wer
mit dem alten Passwort begonnen hat, kann sie danach nicht mehr abschließen.

**Passkeys.** Ein Passkey (WebAuthn) ersetzt Passwort und Code beim Anmelden, Entsperren und
Bestätigen. Er braucht die Erweiterung PRF: Das Gerät liefert zu jedem Passkey ein festes Geheimnis,
aus dem der Server per HKDF einen Schlüssel ableitet. Damit ist in `keystore.json` je Passkey der
Datenschlüssel verpackt, in der Tabelle `passkeys` der Schlüssel der Bank-Anmeldungen dieses
Benutzers. Ein Passkey kann so auch einen gesperrten Server entsperren. Beim Anlegen fragt das Gerät
zweimal: einmal zum Erzeugen, einmal für das PRF-Geheimnis. Nicht jeder Passwort-Manager beherrscht
PRF. Fehlt sie, hat das Gerät den Passkey schon gespeichert, der Server aber nicht: Der Client sagt
das, nennt Browser, Schlüsselbund, Smartphone oder Sicherheitsschlüssel als Ort für einen neuen und
bittet, den unbrauchbaren dort zu löschen, wo er gespeichert wurde. Wählt jemand diesen beim Anmelden,
verweist der Client auf die Liste unter **Einstellungen → Profil → Passkeys**. Passkeys gehören zu einem Hostnamen
(`rpId`, Standard: der Hostname der Anfrage, sonst `passkeyRpId`) und brauchen HTTPS oder
`localhost`. Setzt ein Verwalter Passwort oder Authenticator zurück oder setzt der
Wiederherstellungsschlüssel ein neues Passwort, entfernt der Server die Passkeys des Benutzers
samt ihren Einträgen in `keystore.json`. Dasselbe geschieht, wenn der Benutzer mit Passwort und
Wiederherstellungsschlüssel einen neuen Authenticator bestätigt: Ein Passkey könnte auf dem verlorenen Telefon
liegen.

Wer viele Passkey-Anfragen stellt, blockiert niemanden sonst: Offen bleiben höchstens die 20 neuesten je Adresse
bzw. je angemeldeter Sitzung. Angemeldete Sitzungen haben eigene Plätze. Eine Anfrage gilt fünf Minuten.

**Fehlversuche je Sitzung.** Falsche Codes, Passwörter und Wiederherstellungsschlüssel einer
angemeldeten Sitzung zählen zusammen: beim Entsperren, bei den Bestätigungen oben und vor einer
Überweisung. Der fünfte meldet die Sitzung ab. Eine richtige Eingabe setzt die Zählung zurück.
Je Sitzung prüft der Server nur eine Eingabe zur selben Zeit, eine weitere lehnt er sofort ab (429).
Jeder Fehlversuch steht im Aktivitätsprotokoll.

**Fehlversuche am gesperrten Server.** Das Aktivitätsprotokoll liegt in der geschlossenen Datenbank. Der Server
zählt Fehlversuche deshalb im Arbeitsspeicher und trägt sie beim nächsten Öffnen gesammelt ein, je Art ein
Eintrag mit Anzahl und Zeitraum; ein Neustart vorher verwirft sie. Sofort steht jeder im Server-Log, als Zeile
`sign-in failed while locked` mit Art und Adresse, nie mit dem eingegebenen Namen. Die Zeile eignet sich auch als
Quelle für CrowdSec oder ähnliche Werkzeuge. Hinter einem Reverse Proxy stimmt die Adresse nur mit
`trustProxy`.

Ab M4 hinterlegt jeder Benutzer seine eigene Anmeldung bei der Bank (Anmeldename und PIN). Sie ist
mit einem Schlüssel verschlüsselt, den nur seine Anmeldung an MBM öffnet. Der Server kann sie also
nur nutzen, während dieser Benutzer selbst etwas auslöst. Setzt ein Verwalter sein Passwort
neu, muss er Anmeldename und PIN bei der Bank neu eingeben.

## Backup

MBM sichert Datenbank und `keystore.json` im laufenden Betrieb, verschlüsselt wie die Originale, nach
`backups/<JJJJ-MM-TT-hhmmss>/` im Datenverzeichnis (Zeit in UTC):

- **Von Hand:** *Einstellungen → System → Jetzt sichern*. Das steht im Aktivitätsprotokoll.
- **Automatisch:** alle 24 Stunden, oder so oft, wie `backupHours` (`MBM_BACKUP_HOURS`) sagt; `0` schaltet
  es ab. Gibt es noch keine Sicherung, entsteht die erste gleich beim Start. Das läuft auch, während MBM
  gesperrt ist, dann aber nur, wenn sich seit der letzten Sicherung etwas geändert hat.
  Der Server sieht alle 15 Minuten nach, ob eine Sicherung fällig ist.

Es bleiben die letzten `backupKeep` (`MBM_BACKUP_KEEP`, Standard 7), die von Hand mitgezählt. Eine
Sicherung, die du länger behalten willst, kopierst du deshalb woanders hin. Plane im Datenverzeichnis Platz
für so viele Kopien der Datenbank ein.

**Kopiere die Sicherungen auch auf ein anderes Gerät.** Auf derselben Platte helfen sie nicht, wenn die
ausfällt. Aus dem Container holst du sie im laufenden Betrieb:

```bash
docker compose cp server:/data/backups ./mbm-backups
```

Kopierst du stattdessen `/data` selbst, dann bei gestopptem Container oder während MBM gesperrt ist.

Ein Backup ist ohne ein Benutzerpasswort oder den Wiederherstellungsschlüssel nicht
lesbar. Bewahre den Wiederherstellungsschlüssel getrennt vom Backup auf. Datenbank und
`keystore.json` gehören zusammen: Ein Backup gilt mit den Passwörtern,
Passkeys und dem Wiederherstellungsschlüssel vom Zeitpunkt der Sicherung.

**Wiederherstellen:**

1. Den Server stoppen.
2. `keystore.json`, `mbm.db`, `mbm.db-wal` und `mbm.db-shm` aus dem Datenverzeichnis an einen anderen Ort
   verschieben. Eine übrig gebliebene `mbm.db-wal` gehört nicht zur Sicherung und darf nicht liegen bleiben.
3. Alle Dateien aus `backups/<Name>/` direkt in das Datenverzeichnis kopieren, nicht den Ordner selbst. Sie
   müssen dem Benutzer mit der UID 1000 gehören ([Dateirechte](#dateirechte)).
4. Den Server in derselben oder einer neueren Version starten und mit einem Passwort von damals entsperren.

### Kopie vor dem Update

Vor einem Update, das die Datenbank umbaut, kopiert der Server `mbm.db` selbst nach
`mbm.db.before-<Migration>` im Datenverzeichnis, verschlüsselt wie die Datenbank. Es bleibt nur die
jüngste Kopie. Sie ersetzt kein Backup: Sie liegt auf derselben Platte und ist mit ihr
verloren. Sie hilft, wenn nach einem Update etwas nicht stimmt:
Server stoppen, `mbm.db` durch die Kopie ersetzen (`mbm.db-wal` und `mbm.db-shm` löschen) und die
vorherige Version starten. Die Kopie gilt mit dem `keystore.json`, das daneben liegt.

Bricht ein Update mittendrin ab, bleibt die Kopie von davor, auch bei weiteren Versuchen; erst nach einem
vollständigen Update ersetzt sie das nächste. Beim Entsperren und im Log steht dann:

| Fall | Meldung | Was hilft |
|---|---|---|
| Umbau gescheitert (`update_failed`) | „MBM konnte die Datenbank nicht auf diese Version umstellen.“ | Den Grund im Log beheben und neu entsperren, oder die Kopie zurückspielen |
| Kopie gescheitert (`update_failed`) | „MBM konnte vor dem Update keine Kopie der Datenbank anlegen und hat nichts geändert.“ | Speicherplatz schaffen und neu entsperren |
| Datenbank ist neuer als MBM (`database_newer`) | „Diese Datenbank wurde mit einer neueren Version von MBM geöffnet.“ | Die neuere Version starten oder eine Sicherung zurückspielen |

Version 0.13.0 und ältere kennen die letzte Prüfung nicht: Vor einer Rückkehr dorthin gehört die Kopie oder eine
Sicherung zurückgespielt.

## Zeitzone und Speicher

**Zeitzone:** Alle Images laufen in deutscher Zeit (`TZ=Europe/Berlin`); danach richtet sich, was „heute“ ist. Eine
andere Zone setzt du mit `TZ` in Compose, bei getrennten Containern in jedem.

**Arbeitsspeicher:** Der Server hält gelesene Teile der Datenbank entschlüsselt im Speicher, höchstens 128 MB und nie
mehr, als die Datenbank groß ist. Eine Datenbank mit 100.000 Umsätzen ist rund 30 MB groß. Beim Sperren gibt er
den Speicher frei. Dazu kommen 128 MiB für jede Prüfung eines Passworts. Begrenzt du den Speicher des
Containers, plane beides ein.

## Dateirechte

Das Datenverzeichnis und alles darin gehört dem Benutzer, unter dem der Server läuft; im Image ist
das `node` (UID 1000). Nur er darf es lesen und schreiben:

| Pfad | Rechte |
|---|---|
| `/data` | `700` |
| `/data/backups` und die Ordner darin | `700` |
| `keystore.json`, `mbm.db` samt `-wal` und `-shm`, `blz.json`, die Dateien der Sicherungen | `600` |

Der Server setzt das selbst: Er legt alle Dateien nur für seinen Benutzer an und schränkt beim Start
auch ein schon vorhandenes Datenverzeichnis auf `700` ein. Schreibrecht auf das Verzeichnis braucht er,
weil er `keystore.json` und `blz.json` über eine temporäre Datei ersetzt und SQLite die WAL-Dateien
daneben anlegt. Bindest du statt des Volumes ein Verzeichnis des Hosts ein, gib es vorher dem Benutzer
mit der UID 1000:

```bash
sudo chown -R 1000:1000 /pfad/zu/data
chmod 700 /pfad/zu/data
```

Auch verschlüsselt sollte `keystore.json` für niemanden sonst lesbar sein: Wer sie hat, kann
Passwörter offline durchprobieren.

## Netz

Betrieb nur im Heimnetz hinter einem Reverse Proxy mit HTTPS. Der Server liefert eine strenge
Content-Security-Policy aus und lädt nichts von fremden Servern (Schriften sind mitgeliefert).
`'unsafe-inline'` kommt darin nicht vor: Eingefügte Styles gelten nur mit der Nonce, die der Server für
jede Auslieferung der Seite neu erzeugt. Die Seite geht deshalb mit `Cache-Control: no-store` hinaus. Ein
Proxy darf sie weder zwischenspeichern noch die Policy überschreiben.
Einzige Ausnahme: das BLZ-Verzeichnis von bundesbank.de (abschaltbar, siehe unten). Dafür braucht der
Server ausgehend HTTPS zu `www.bundesbank.de`.

**Port und Container:** Beide Compose-Dateien geben Port 3040 auf allen Netzwerkadressen des Rechners
frei. Läuft der Reverse Proxy auf demselben Rechner, beschränkt `MBM_LISTEN=127.0.0.1:3040` in der `.env`
den Port auf ihn. Die Container laufen als Benutzer `node`, mit nur lesbarem Dateisystem,
`no-new-privileges` und ohne Linux-Capabilities (`cap_drop: ALL`). Hast du eine eigene `compose.yaml`,
übernimm `cap_drop` dort.

**Proxy-Header:** Der Server vertraut `X-Forwarded-For` und `X-Forwarded-Proto` nur, wenn
`trustProxy` es erlaubt (`config.yaml` oder `MBM_TRUST_PROXY`). Standard ist `false`: Ohne diese
Einstellung könnte jeder Client sich eine andere Adresse geben und damit die Bremse für
Fehlversuche bei der Anmeldung umgehen. Hinter dem Reverse Proxy trägst du am besten dessen
Adresse oder Netz ein, z. B. `MBM_TRUST_PROXY=172.16.0.0/12` (Docker-Netze) oder `127.0.0.1`.
`true` vertraut jedem direkten Gegenüber und passt nur, wenn der Port des Servers ausschließlich
für den Proxy erreichbar ist. Ohne die Einstellung erkennt der Server HTTPS hinter dem Proxy
nicht, und bei `secureCookies: auto` fehlt dem Sitzungscookie das `Secure`-Flag.

**Anfragen fremder Seiten:** Das Sitzungscookie (`SameSite=Strict`) geht auch bei Anfragen mit,
die eine andere Seite derselben Site auslöst: eine andere Subdomain (`wiki.home.example` neben
`mbm.home.example`) oder ein anderer Port desselben Rechners. Deshalb lehnt der Server jede
ändernde Anfrage und den WebSocket ab (403 `foreign_origin`), wenn der Browser einen `Origin`
mitschickt, der nicht MBMs eigene Adresse ist. Ohne `Origin` (Apps, Skripte) geht die
Anfrage durch. Die eigene Adresse liest der Server aus dem `Host`-Header, hinter einem
vertrauten Proxy (`trustProxy`) aus `X-Forwarded-Host`. Der Proxy muss also eins von beiden
weitergeben. Caddy und Traefik tun das von selbst. Bei nginx gehört
`proxy_set_header Host $host;` in die Konfiguration, sonst steht dort die Adresse des Upstreams.
Geht beides nicht, trägst du die Adresse, unter der du MBM öffnest, in `allowedOrigins` ein
(`MBM_ALLOWED_ORIGINS`, mehrere mit Komma). Abgelehnte Anfragen stehen mit Origin und Host im
Server-Log.

Der Reverse Proxy muss WebSockets unter `/api/events` durchreichen. Sein Leerlauf-Timeout darf
nicht unter 60 Sekunden liegen (der Server pingt alle 30 Sekunden). Sonst bricht die Verbindung ab,
und das Fenster zählt für die automatische Sperre nicht mehr als offen.

Die Konnektoren haben keinen Port. Mit `mbm-server-full` laufen sie im Prozess des Servers, mit
`mbm-server`, `mbm-fints`, `mbm-enablebanking` und `mbm-vwbank` als eigene Container hinter je einem Unix-Socket
(siehe unten).

### Passwort nur aus dem Heimnetz

Mit `passwordNetworks` (`MBM_PASSWORD_NETWORKS`) gehen Anmelden, Entsperren und Wiederherstellen mit
Passwort, Code oder Wiederherstellungsschlüssel nur von Adressen in diesen Netzen. Von überall sonst
antwortet der Server mit 403 `password_not_allowed`, und der Anmeldebildschirm zeigt nur den Passkey.
Eine schon offene Sitzung bestätigt Schritte weiter wie gewohnt. Gekoppelte Apps gelten von überall, auch der Code zum Koppeln.

Entscheidend ist die Adresse, die der Server sieht. Hinter dem Reverse Proxy ist das die aus
`X-Forwarded-For`, also gehört `trustProxy` auf genau die Adresse des Proxys. Ein Beispiel mit
Traefik, MBM unter einem Hostnamen innen wie außen, das Heimnetz `192.168.0.0/16` und ein VPN
`10.8.0.0/24`:

```yaml
# compose.yaml, Ausschnitt
services:
  mbm:
    environment:
      MBM_TRUST_PROXY: "172.20.0.2"             # Traefik im Docker-Netz (feste ipv4_address)
      MBM_PASSWORD_NETWORKS: "192.168.0.0/16,10.8.0.0/24"
    labels:
      traefik.http.routers.mbm.rule: Host(`mbm.example.org`)
      traefik.http.routers.mbm.entrypoints: websecure
      traefik.http.services.mbm.loadbalancer.server.port: "3040"
```

Von außen kommt die Anfrage über die öffentliche Adresse und den Router; von innen löst ein
**Split-DNS** (etwa im Router oder in Pi-hole) `mbm.example.org` auf die interne Adresse des
Proxys auf, sodass die Anfrage mit der Adresse aus dem Heimnetz ankommt. Für den Namen innen keinen
AAAA-Eintrag mit öffentlicher IPv6 anlegen, sonst gehen Geräte mit IPv6 außen herum und gelten als
extern. Hat Traefik getrennte Entrypoints für innen und außen, legst du zwei Router mit derselben
Host-Regel an, je einen pro Entrypoint, beide auf denselben Service. Ob eine Anfrage intern ist,
entscheidet trotzdem MBM anhand der Adresse.

Grenzen, bei denen alles als intern oder alles als extern gilt:

- **NAT-Loopback:** Ruft ein Gerät im Heimnetz die öffentliche Adresse auf, sieht der Proxy oft die
  Adresse des Routers. Split-DNS vermeidet das.
- **Docker mit `userland-proxy`:** Ein veröffentlichter Port kann jede Anfrage mit der Adresse des
  Docker-Gateways ankommen lassen. Dann sieht Traefik keine echten Adressen; `network_mode: host`
  für Traefik oder `"userland-proxy": false` im Docker-Daemon helfen.
- **Tunnel** (etwa ein Dienst, der den Server ohne offenen Port erreichbar macht) ersetzen die
  Absenderadresse durch die ihres Endpunkts. Endet der Tunnel im Heimnetz, gilt jede Anfrage als
  intern.

Ob es stimmt, zeigt *Einstellungen → System → Diese Verbindung*: einmal von zu Hause (intern),
einmal über das Mobilfunknetz (extern), jeweils mit deiner eigenen Adresse statt der des Proxys.

## Verbindung und Fehler im Web-Client

Über den WebSocket unter `/api/events` erfährt der Web-Client, was sich geändert hat. Bricht die
Verbindung ab, etwa im Ruhezustand, beim Wechsel des WLANs oder bei einem Neustart des Servers,
verbindet er sich von selbst neu: nach einer Sekunde, dann in doppelt so langen Abständen, höchstens
alle 30 Sekunden. Steht die Verbindung wieder, lädt er alles Gezeigte neu, denn was sich in der
Zwischenzeit geändert hat, hat er nicht mitbekommen.

Fehlt die Verbindung länger als fünf Sekunden oder scheitert die Abfrage des Status, zeigt er oben „Keine
Verbindung zum Server. Die Anzeige ist vielleicht nicht aktuell.“ Die Seite bleibt mit allen Eingaben stehen. Bei
der Rückkehr zum Fenster, sobald das Netz wieder da ist und mit **Erneut versuchen** verbindet er sich sofort.
Nur wenn der Server schon beim Öffnen der Seite nicht antwortet, steht dort allein „Server nicht erreichbar“.

Antwortet statt des Servers der Reverse Proxy mit einer eigenen Fehlerseite, etwa mit 502 während
eines Neustarts, meldet MBM „Der Server ist nicht erreichbar (Fehler 502).“

Geht beim Anzeigen etwas schief, bleibt der Rest bedienbar:

- Ein Fenster wie die Details eines Umsatzes oder ein Dialog schließt sich mit der Meldung „Das Fenster
  konnte nicht angezeigt werden.“
- Eine Seite zeigt „Hier ist etwas schiefgegangen“ mit **Erneut versuchen** und **Neu laden**.
  Navigation und Seitenleiste bleiben bedienbar.
- Nur wenn auch der Rahmen der App nicht angezeigt werden kann, steht dort „MBM konnte nicht angezeigt
  werden“ mit **Neu laden**.

## Images prüfen

Die Images auf ghcr.io sind mit [cosign](https://docs.sigstore.dev/) signiert, ohne eigenen Schlüssel über
Sigstore. Das Zertifikat nennt den Workflow, der sie gebaut hat. So prüfst du ein Image, bevor du es
startest:

```bash
cosign verify ghcr.io/stefgo/mbm-server-full:<version> \
    --certificate-identity-regexp "^https://github.com/stefgo/my-banking-manager/.github/workflows/build.yml@" \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Dazu trägt jedes Image eine SBOM (was es enthält) und eine Provenance (wo und woraus es gebaut wurde):

```bash
docker buildx imagetools inspect ghcr.io/stefgo/mbm-server-full:<version> --format '{{ json .SBOM }}'
docker buildx imagetools inspect ghcr.io/stefgo/mbm-server-full:<version> --format '{{ json .Provenance }}'
```

Vor dem Veröffentlichen prüft der Build jedes Image auf bekannte Schwachstellen
([Entwicklung](development.md#veröffentlichung-images)). Ältere Images tragen weder Signatur noch SBOM.

## Bankzugänge und FinTS-Konnektor

- **Aufbau:** Zwei Betriebsarten, beide mit demselben Konnektor (`connectors/fints`):
  - **Ein Container** (`compose.yaml`, Image `mbm-server-full`, `docker/server-full.Dockerfile`):
    Der Server lädt den Konnektor in seinen eigenen Prozess (`MBM_FINTS_EMBEDDED=1`, im Image
    gesetzt). Es gibt keinen Socket und keinen zweiten Container. Beim Start schreibt der Server
    `MBM FinTS connector … embedded (…)` ins Log.
  - **Zwei Container** (`compose.split.yaml`, Images `mbm-server` und `mbm-fints`): Der Konnektor
    läuft ohne Port und ohne Datenvolume. Server und Konnektor sprechen über den Unix-Socket
    `/run/mbm/fints.sock` im tmpfs-Volume `mbm-sockets`, das nur diese beiden Container einbinden.
    Der Server findet ihn über `MBM_FINTS_SOCKET` oder `connectors.fints.socket` in `config.yaml`.
    Die PIN eines Vorgangs, der auf eine Freigabe wartet, liegt dann nur im Speicher des
    Konnektors, nicht in dem des Servers.
  - `MBM_FINTS_EMBEDDED` und `MBM_FINTS_SOCKET` zusammen lehnt der Server beim Start ab, ebenso
    `MBM_FINTS_EMBEDDED` ohne eingebauten Konnektor (Image `mbm-server`).
  - **Mehrere Benutzer** rufen in beiden Betriebsarten gleichzeitig ab, auch dasselbe Konto: je
    Bank-Anmeldung läuft ein Abruf, die Umsätze werden in einer Transaktion übernommen und
    Doppelte erkannt. Jeder Vorgang (TAN, Freigabe) gehört einem Benutzer; ein anderer erreicht ihn
    nicht.
- **Produkt-ID:** FinTS verlangt eine registrierte Produkt-ID (fints.org → Hersteller →
  Produktregistrierung). Nach den Registrierungsbedingungen gilt sie nur für das registrierte
  Produkt und steht deshalb nie im Quellcode.
  - **Offizielle Images von `mbm-server-full`** (ghcr.io, aus einem Versions-Tag gebaut, z. B.
    `:1.2.0` oder `:latest`) enthalten die Produkt-ID von MBM. `MBM_FINTS_PRODUCT_ID` bleibt dann
    leer. Die laufend gebauten Images `:main` und `:dev` enthalten keine.
  - **`mbm-fints` enthält nie eine Produkt-ID**, auch nicht in Releases. Wer die zwei Container
    betreibt, registriert eine eigene und trägt sie in die `.env` neben `compose.split.yaml` ein:
    `MBM_FINTS_PRODUCT_ID=…`.
  - **Selbst gebaut oder weiterentwickelt** (`docker compose up --build`, ein Fork, ein eigener
    Build): ebenfalls eine eigene Produkt-ID in der `.env`. Sie hat immer Vorrang vor der ID im
    Image.
  - Ohne Produkt-ID nimmt der Konnektor keinen Kontakt zu einer Bank auf; die Einstellungen zeigen
    dann einen Hinweis. Beim Start meldet er, ob er die ID des Images, die aus der Umgebung oder
    keine verwendet (nie den Wert).
- **Was wo liegt:** Bank, BLZ und FinTS-Adresse gehören allen Benutzern. Anmeldename, PIN und
  Zustand des Konnektors liegen je Benutzer verschlüsselt mit dessen Benutzerschlüssel (aus seinem
  Passwort). Bei „PIN nicht speichern“ liegt die PIN nirgends; der Client fragt sie bei jedem
  Abruf. Während ein Vorgang auf eine Freigabe wartet, hält der Konnektor die PIN im
  Arbeitsspeicher, höchstens 5 Minuten.
- **Passwort zurückgesetzt** (durch einen Verwalter oder mit dem Wiederherstellungsschlüssel):
  Der Benutzerschlüssel ist verloren, die Bank-Anmeldungen dieses Benutzers verlangen Anmeldename
  und PIN neu. Konten und Umsätze bleiben.
- **Abgelehnte PIN:** Lehnt die Bank eine gespeicherte PIN ab, sendet MBM sie nicht noch einmal, weder beim Abruf
  noch bei einer Überweisung, bis der Benutzer sie neu einträgt. Bei der VW Bank gilt das für Benutzername und
  Passwort.
- **Adressen und Größe:** Der Konnektor löst den Namen der FinTS-Adresse vor der ersten Nachricht auf und lehnt private,
  lokale und link-lokale Adressen ab (`MBM_FINTS_PRIVATE_ADDRESSES=1` erlaubt sie). Eine Antwort liest er bis 20 MB,
  alle Antworten einer Verbindung zusammen bis 100 MB. Die anderen beiden Konnektoren lesen ebenfalls höchstens
  20 MB je Antwort.
- **Überweisungen:** „Ausgang unbekannt“ (`unknown`) steht immer dann da, wenn MBM nicht sicher weiß, was die Bank
  getan hat. MBM sendet dann nichts noch einmal.
  - Das gilt für eine verlorene, unlesbare oder zu große Antwort, für eine widersprüchliche (Auftrag angenommen,
    Fehler an anderer Stelle) und für einen Neustart des Servers, nachdem der Auftrag oder „Trotzdem überweisen“
    unterwegs war.
  - Beim Abbrechen einer Freigabe in der App fragt der Konnektor die Bank ein letztes Mal. Das Ergebnis ist
    ausgeführt, abgelehnt, abgebrochen oder unbekannt.
  - Bringt ein Abruf später die Buchung oder steht der neue Auftrag in der Liste der Bank, wird daraus „ausgeführt“,
    auch bei abgebrochenen, abgelehnten und nicht gesendeten.
- **Mehrere Zugänge je Bank:** Je Anmeldung gibt es einen Bankzugang, auch bei gleicher Bankleitzahl und
  FinTS-Adresse. Ein Konto steht nur über einen davon in MBM
  ([Ein Konto, ein Bankzugang](guide/konten.md#ein-konto-ein-bankzugang)). Doppelte Konten aus früheren
  Versionen bleiben und werden weiter abgerufen.
- **Abruf:** nur von Hand (je Konto, je Bankzugang, alle). Sitzung und Server sperren sich nicht,
  solange ein Abruf läuft oder auf eine Freigabe wartet.
- **BLZ-Verzeichnis:** Bankleitzahl, Name, Ort und BIC aller deutschen Banken (Deutsche
  Bundesbank). Der Server prüft kurz nach dem Start und danach einmal am Tag die Download-Seite der
  Bundesbank, auch wenn er gesperrt ist. Die Datei (rund 2 MB) lädt er nur, wenn dort ein neuer
  Link steht (etwa alle drei Monate), prüft sie und legt sie als `/data/blz.json` ab, lesbar
  formatiert und unverschlüsselt (öffentliche Daten). Die Bundesbank sieht dabei nur die Adresse
  des Servers. Schlägt etwas fehl, bleibt der bisherige Stand. Stand und letzte Prüfung zeigt
  *Einstellungen → Status der Kontoabfrage*, dort auch „Jetzt prüfen“.
  - Abschalten: `bankDirectoryUpdate: false` bzw. `MBM_BANK_DIRECTORY_UPDATE=false`. Dann gilt die
    mitgelieferte Kopie `server/data-static/blz.json`; erneuern mit
    `npm run blz -- <blz-aktuell-txt-data.txt>`.
  - Bringt ein neues Image eine neuere Kopie mit als `/data/blz.json`, gilt die neuere.
  - Für das Backup ist `blz.json` nicht nötig; fehlt sie, lädt der Server sie neu.

## PSD2 über Enable Banking

Für Banken ohne FinTS (PayPal und andere) gibt es einen zweiten Konnektor, `connectors/enablebanking`.
Er spricht die PSD2-Schnittstelle der Bank über den zugelassenen Dienst Enable Banking an, nur
lesend. Bedienung: [Konten → Bank über PSD2](guide/konten.md#bank-über-psd2).

- **Aufbau** wie beim FinTS-Konnektor:
  - **Ein Container** (`mbm-server-full`): im Prozess des Servers (`MBM_ENABLEBANKING_EMBEDDED=1`,
    im Image gesetzt). Beim Start schreibt der Server `MBM Enable Banking connector … embedded` ins
    Log.
  - **Eigener Container** (`compose.split.yaml`, Image `mbm-enablebanking`): ohne Port und ohne
    Datenvolume, über den Socket `/run/mbm/enablebanking.sock` im selben tmpfs-Volume
    `mbm-sockets`. Der Server findet ihn über `MBM_ENABLEBANKING_SOCKET` oder
    `connectors.enablebanking.socket` in `config.yaml`.
  - `MBM_ENABLEBANKING_EMBEDDED` und `MBM_ENABLEBANKING_SOCKET` zusammen lehnt der Server ab.
- **Abschalten:** `MBM_ENABLEBANKING_EMBEDDED=0` (auch gegen einen Eintrag in `config.yaml`) bzw. den
  Container `mbm-enablebanking` und `MBM_ENABLEBANKING_SOCKET` weglassen. Dann bietet MBM keinen
  PSD2-Zugang an. Bestehende PSD2-Zugänge bleiben mit ihren Konten, rufen aber nicht mehr ab.
- **Verbindungen:** Der Konnektor spricht nur mit `https://api.enablebanking.com`, ohne
  Weiterleitungen, und nur, wenn ein Benutzer einen PSD2-Zugang nutzt. Der Browser öffnet für die
  Freigabe die Seite von Enable Banking und der Bank; die Bank schickt ihn danach auf
  `/bank-callback` zurück.
- **Was wo liegt:** Bank und Land gehören allen Benutzern. Application-ID und privater Schlüssel
  der Enable-Banking-Anwendung, die Sitzung der Freigabe (im Zustand des Konnektors) und ihr Ende
  liegen je Benutzer, die ersten drei verschlüsselt mit dessen Benutzerschlüssel. Der Konnektor
  hält nichts: Er signiert jede Anfrage mit dem Schlüssel aus dem Aufruf des Servers (JWT,
  RS256, eine Stunde gültig).
- **Freigabe:** Der Server startet sie mit einem Zufallswert (`state`), der 15 Minuten im
  Arbeitsspeicher liegt, nur für den Benutzer gilt, der sie gestartet hat, und nur einmal. Die
  Rückleitung muss auf `/bank-callback` der eigenen MBM-Adresse zeigen (wie bei der Prüfung der
  Herkunft) oder auf `https://localhost/bank-callback`, dann fügt der Benutzer die Adresse von Hand
  ein. Die Freigabe gilt so lange, wie die Bank höchstens erlaubt, abzüglich zehn Minuten (PayPal:
  180 Tage).
- **Abruf:** Der erste nach einer Freigabe holt so weit zurück, wie die Bank erlaubt, danach wie bei
  FinTS ab zwei Wochen vor dem letzten Abruf. IP-Adresse und Browserkennung des Benutzers gehen als
  PSU-Header mit, wenn die Bank keine oder nur diese verlangt; sonst zählt die Bank den Abruf als
  unbeaufsichtigt (höchstens vier am Tag). Ist die Freigabe laut ihrem Ende schon vorbei, fragt der
  Server Enable Banking gar nicht erst; meldet Enable Banking sie als beendet, steht das Login auf
  „Freigabe nötig“.
- **Abmelden:** Entfernt ein Benutzer seine Anmeldung, den Bankzugang oder ersetzt er seine
  Anwendung, beendet der Server die Sitzung bei Enable Banking (die Bank beendet die Freigabe dann,
  wo sie es anbietet).

## VW Bank über ihr Online-Banking

Die Volkswagen Bank bietet für Tages- und Festgeld weder FinTS noch PSD2. Der dritte Konnektor,
`connectors/vwbank`, liest Salden und Umsätze über die Schnittstelle ihres Online-Bankings, nur lesend.
Bedienung: [Konten → VW Bank](guide/konten.md#vw-bank-nur-umsätze).

- **Aufbau** wie bei den anderen Konnektoren:
  - **Ein Container** (`mbm-server-full`): im Prozess des Servers (`MBM_VWBANK_EMBEDDED=1`, im Image
    gesetzt). Beim Start schreibt der Server `MBM VW Bank connector … embedded` ins Log.
  - **Eigener Container** (`compose.split.yaml`, Image `mbm-vwbank`): ohne Port und ohne Datenvolume,
    über den Socket `/run/mbm/vwbank.sock` im tmpfs-Volume `mbm-sockets`. Der Server findet ihn über
    `MBM_VWBANK_SOCKET` oder `connectors.vwbank.socket` in `config.yaml`.
  - `MBM_VWBANK_EMBEDDED` und `MBM_VWBANK_SOCKET` zusammen lehnt der Server ab.
- **Abschalten:** `MBM_VWBANK_EMBEDDED=0` (auch gegen einen Eintrag in `config.yaml`) bzw. den Container
  `mbm-vwbank` und `MBM_VWBANK_SOCKET` weglassen. Dann bietet MBM die VW Bank nicht an. Bestehende
  Zugänge bleiben mit ihren Konten, rufen aber nicht mehr ab.
- **Verbindungen:** Der Konnektor spricht nur mit `https://services.banking.volkswagenbank.de`, ohne
  Weiterleitungen, und nur, wenn ein Benutzer diesen Zugang nutzt. Eine feste Liste von acht Aufrufen
  (Anmeldung, Freigabe, Sitzung, Abmelden, Kontenliste, Umsätze) lässt er zu; jede andere Anfrage
  verweigert er, bevor sie das Netz erreicht. Für Zahlungen und Aufträge gibt es weder Aufruf noch
  Route.
- **Was wo liegt:** Der Zugang gehört allen Benutzern (Tabelle `web_connections`). Benutzername und
  Passwort liegen je Benutzer, verschlüsselt mit dessen Benutzerschlüssel.
- **Anmeldung:** Jeder Abruf und jede Kontenliste meldet sich neu an und wartet auf die Freigabe in
  der App, höchstens fünf Minuten (wie eine Freigabe bei FinTS, über den Vorgang des Konnektors). Die
  offene Sitzung hält nur der Konnektor im Arbeitsspeicher; der Server kennt sie über einen
  Zufallsschlüssel und meldet sie am Ende des Abrufs ab. Ungenutzt endet sie nach drei Minuten von
  selbst, und beim Beenden meldet der Konnektor alle offenen Sitzungen ab. Eine abgelehnte Anmeldung
  wiederholt MBM nicht.
- **Abruf:** Der erste reicht 365 Tage zurück (mehr gibt die Bank nicht heraus), danach wie bei FinTS
  ab zwei Wochen vor dem letzten Abruf. Den Saldo nimmt MBM aus der Kontenliste.
- **Änderungen der Bank:** Jede Antwort prüft der Konnektor gegen das erwartete Format. Passt sie
  nicht, bricht der Abruf mit `site_changed` ab, ohne etwas zu übernehmen; die Meldung nennt Aufruf
  und Feld, nie einen Wert. Zum Nachsehen ohne MBM gibt es `npm run vwbank-probe` (siehe
  [Entwicklung](development.md)).
