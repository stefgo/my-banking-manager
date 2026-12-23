# Konfiguration

MBM braucht für den Start keine Konfiguration. Was du anpassen willst, setzt du als
**Umgebungsvariable** in `compose.yaml` bzw. der `.env` daneben, oder in einer Datei
**`config.yaml`**. Im Image sucht der Server sie unter `/app/config.yaml`; eine andere Stelle nennt
`MBM_CONFIG`. Umgebungsvariablen haben Vorrang vor der Datei.

```yaml
# compose.yaml, Ausschnitt: eine eigene config.yaml einbinden
services:
  server:
    volumes:
      - mbm-data:/data
      - ./config.yaml:/app/config.yaml:ro
```

## Die wichtigsten Einstellungen

| `config.yaml` | Umgebungsvariable | Standard | Wirkung |
|---|---|---|---|
| `trustProxy` | `MBM_TRUST_PROXY` | `false` | Adresse oder Netz des Reverse Proxys, dessen `X-Forwarded-*` gilt |
| `allowedOrigins` | `MBM_ALLOWED_ORIGINS` | leer | Weitere Adressen, unter denen du MBM öffnest (nur nötig, wenn der Proxy weder `Host` noch `X-Forwarded-Host` weitergibt) |
| `sessionIdleMinutes` | `MBM_SESSION_IDLE_MINUTES` | `10` | Eine Sitzung ohne Eingabe sperrt sich, im Browser und in den Apps |
| `autoLockMinutes` | `MBM_AUTO_LOCK_MINUTES` | `10` | Der Server sperrt sich, wenn kein aktives Fenster mehr offen ist |
| `transferConfirmMinutes` | `MBM_TRANSFER_CONFIRM_MINUTES` | `15` | Vor einer Überweisung fragt MBM das Passwort oder den Passkey erneut, wenn es länger her ist |
| `passwordNetworks` | `MBM_PASSWORD_NETWORKS` | leer | Adressen oder Netze, aus denen Anmelden, Entsperren und Wiederherstellen mit Passwort, Code oder Wiederherstellungsschlüssel gehen, etwa `192.168.0.0/16, 10.8.0.0/24`; von überall sonst nur mit Passkey. Leer: von überall. Siehe [Technische Details](operations.md#passwort-nur-aus-dem-heimnetz) |
| `passkeyRpId` | `MBM_PASSKEY_RP_ID` | Hostname der Anfrage | Hostname, an den Passkeys gebunden sind. Nur setzen, wenn MBM unter mehreren Namen derselben Domain läuft; ein Wechsel macht alle Passkeys ungültig |
| `backupHours` | `MBM_BACKUP_HOURS` | `24` | Alle so viele Stunden eine verschlüsselte Sicherung nach `backups/` im Datenverzeichnis, auch während MBM gesperrt ist. `0`: nur von Hand. Siehe [Backup](operations.md#backup) |
| `backupKeep` | `MBM_BACKUP_KEEP` | `7` | So viele Sicherungen bleiben, die von Hand mitgezählt; ältere löscht MBM |
| `bankDirectoryUpdate` | `MBM_BANK_DIRECTORY_UPDATE` | `true` | BLZ-Verzeichnis täglich bei der Bundesbank prüfen |
| `connectors.enablebanking` | `MBM_ENABLEBANKING_EMBEDDED` / `MBM_ENABLEBANKING_SOCKET` | im Image `mbm-server-full` eingebaut | PSD2 über Enable Banking (PayPal und andere Banken ohne FinTS). `MBM_ENABLEBANKING_EMBEDDED=0` schaltet es ab, siehe [Technische Details](operations.md#psd2-über-enable-banking) |
| `connectors.vwbank` | `MBM_VWBANK_EMBEDDED` / `MBM_VWBANK_SOCKET` | im Image `mbm-server-full` eingebaut | VW Bank über ihr Online-Banking, nur lesend. `MBM_VWBANK_EMBEDDED=0` schaltet es ab, siehe [Technische Details](operations.md#vw-bank-über-ihr-online-banking) |
| `logLevel` | `MBM_LOG_LEVEL` | `info` | Ausführlichkeit des Logs (`fatal` … `trace`); Bankdaten stehen nie darin |
| `port` | `MBM_PORT` | `3040` | Port des Servers |
| `sessionDays` | – | `30` | Eine Browser-Anmeldung endet nach so vielen Tagen ohne Nutzung |
| `profileDefaults` | – | dunkel | Startwerte von Darstellung und „Beträge beim Start ausblenden“, siehe unten |

MBM prüft die Konfiguration beim Start. Bei diesen Fehlern **startet es nicht** und nennt den Grund im Log:

- ein unbekannter oder vertippter Schlüssel in `config.yaml`, etwa `passwordNetwork` statt `passwordNetworks`
- eine Liste ohne Eintrag, etwa `MBM_PASSWORD_NETWORKS=","`
- eine Ja/Nein-Variable mit einem anderen Wert als `1`, `true`, `yes`, `on` oder `0`, `false`, `no`, `off`
- `MBM_TRUST_PROXY=1`: Dort gehört die Adresse oder das Netz des Proxys hin, sonst `true` oder `false`

Vor unbekannten Umgebungsvariablen, die mit `MBM_` beginnen, warnt das Log nur.

Bei den Zeiten der Sperren schaltet `0` die Sperre ab. Was die Sperren genau tun, steht unter
[Sicherheit](sicherheit.md#sperren).

Diese Variable liest Docker Compose aus der `.env`, nicht MBM selbst:

| Variable | Standard | Wirkung |
|---|---|---|
| `MBM_LISTEN` | `3040` | Wo der Rechner den Port von MBM freigibt. `3040`: auf allen Netzwerkadressen. `127.0.0.1:3040`: nur für den Rechner selbst, wenn der Reverse Proxy dort läuft |

Diese Variablen setzt du beim Container mit dem Konnektor (`server` bei einem Container, `fints` bei zweien)
bzw. bei jedem Container:

| Variable | Standard | Wirkung |
|---|---|---|
| `MBM_FINTS_PRIVATE_ADDRESSES` | leer | `1` erlaubt FinTS-Adressen im eigenen Netz, etwa für einen Banksimulator. Sonst lehnt MBM sie ab und spricht nur mit Banken im Internet |
| `TZ` | `Europe/Berlin` | Zeitzone, nach der sich „heute“ richtet, siehe [Technische Details](operations.md#zeitzone-und-speicher) |

## Hinter dem Reverse Proxy

MBM gehört ins Heimnetz hinter einen Reverse Proxy mit HTTPS. Damit das zusammenspielt:

- **`MBM_TRUST_PROXY`** auf die Adresse oder das Netz des Proxys setzen, etwa `172.16.0.0/12`
  (Docker-Netze) oder `127.0.0.1`. Ohne diese Einstellung erkennt MBM HTTPS nicht, und das
  Sitzungscookie bekommt kein `Secure`. `true` vertraut jedem und passt nur, wenn der Port von MBM
  ausschließlich für den Proxy erreichbar ist.
- **Ohne `trustProxy` teilen sich alle die Adresse des Proxys**, auch bei den
  [Grenzen der Anmeldung](operations.md#anmeldung): Probiert jemand Passwörter durch, wartet
  jeder andere mit.
- **Proxy auf demselben Rechner:** Mit `MBM_LISTEN=127.0.0.1:3040` in der `.env` erreicht den Port
  nur noch dieser Rechner, nicht mehr das ganze Netz. Läuft der Proxy selbst in einem Container,
  erreicht er MBM so nicht über den Port des Rechners, sondern über ein gemeinsames Docker-Netz.
- **Mit `passwordNetworks`** gehört in `MBM_TRUST_PROXY` genau die Adresse des Proxys, kein großes
  Netz. MBM liest die Adresse des Browsers aus `X-Forwarded-For`; ohne `trustProxy` käme jede Anfrage
  von der Adresse des Proxys und gälte als intern. Das Log warnt beim Start, wenn
  `passwordNetworks` ohne `trustProxy` gesetzt ist. Ob es stimmt, zeigt
  [Einstellungen → System → Diese Verbindung](guide/einstellungen.md#system).
- **Host weitergeben:** Caddy und Traefik tun das von selbst. Bei nginx gehört
  `proxy_set_header Host $host;` in die Konfiguration.
- **WebSockets** unter `/api/events` durchreichen, mit einem Leerlauf-Timeout von mindestens
  60 Sekunden.

```nginx
location / {
    proxy_pass http://mbm:3040;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
}
```

## FinTS-Produkt-ID

Wer über FinTS mit einer Bank spricht, braucht eine **Produkt-ID**: eine Nummer, mit der die
Deutsche Kreditwirtschaft ein Banking-Programm registriert. Sie gilt nur für das registrierte
Programm und steht deshalb nicht im Quellcode.

| Du nutzt … | Produkt-ID |
|---|---|
| das offizielle Image `mbm-server-full` aus einem Release (`:latest`, `:1.2.0` …) | ist enthalten, nichts zu tun |
| die laufend gebauten Images `:main` oder `:dev` | keine, eigene nötig |
| `mbm-server` und `mbm-fints` (zwei Container) | keine, eigene nötig |
| ein selbst gebautes oder verändertes MBM | eigene nötig |

Eine eigene Produkt-ID beantragst du kostenlos auf
[fints.org](https://www.fints.org/de/hersteller/produktregistrierung) und trägst sie als
`MBM_FINTS_PRODUCT_ID` in die `.env` ein. Sie hat immer Vorrang vor der ID im Image. Ohne
Produkt-ID nimmt MBM keinen Kontakt zu einer Bank auf; unter
[Einstellungen → Versionen](guide/einstellungen.md#versionen) steht dann ein Hinweis. Offline-Konten funktionieren trotzdem.

Die Produkt-ID im offiziellen Image steht nicht unter der MIT-Lizenz von MBM. Du darfst sie nur mit
dem unveränderten offiziellen Image nutzen: nicht herauslösen, nicht in anderen Programmen
verwenden und nicht in veränderten oder darauf aufbauenden Images weitergeben. Den genauen Wortlaut
findest du in der Datei
[NOTICE](https://github.com/stefgo/my-banking-manager/blob/main/NOTICE), im Image unter
`/app/NOTICE`.

## Startwerte des Profils

Jeder Benutzer stellt Darstellung, „Beträge beim Start ausblenden“ und „Maximale Breite“ unter
*Einstellungen → Profil* selbst ein. Bis dahin gelten diese Werte; `web.theme` bestimmt auch den
Anmeldebildschirm:

```yaml
profileDefaults:
  web:
    theme: dark              # system, dark oder light
    hideAmountsOnStart: false
    maxWidth: 1460           # 1760, 2080, 2400 oder null (volle Breite)
  macos:
    theme: dark
    hideAmountsOnStart: false
    maxWidth: 1460
  ios:                       # App für iPhone und iPad; maxWidth gilt dort nicht
    theme: dark
    hideAmountsOnStart: false
```

## Diagnose des Konnektors

`MBM_FINTS_TRACE=1` in der Umgebung des Containers mit dem Konnektor (`server` bei einem
Container, `fints` bei zweien) lässt ihn den Aufbau jeder Nachricht an die Bank ins Log schreiben,
ohne Inhalte. Das hilft, wenn eine Bank sich anders verhält als erwartet.

Endet eine Überweisung als „Ausgang unbekannt“, steht auch ohne diese Einstellung je eine Zeile im
Log, beim Konnektor mit `payment outcome unknown`, beim Server mit `transfer outcome unknown`. Sie
nennt, an welcher Stelle der Ausgang offen blieb, und die Nummern der Rückmeldungen der Bank, nie
Namen, IBAN oder Beträge. Diese Zeilen helfen bei einer Fehlermeldung.

Alle Einzelheiten zu Verschlüsselung, Anmeldung, Netz und Konnektor stehen unter
[Technische Details](operations.md).
