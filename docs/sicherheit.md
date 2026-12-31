# Sicherheit

MBM verwaltet deine Bankdaten. Deshalb ist es so gebaut, dass ein gestohlener Datenträger, ein
gestohlenes Backup oder ein vergessenes offenes Fenster möglichst wenig verrät. Hier steht das
Wichtigste in Kürze; alle Einzelheiten stehen unter [Technische Details](operations.md).

## Keine Daten über Dritte

- MBM verbindet sich **selbst und direkt mit deiner Bank** (FinTS). Kein fremder Dienstleister
  ruft diese Konten ab, keiner bekommt deine Zugangsdaten.
- MBM lädt **nichts von fremden Servern**: keine Schriften, keine Skripte, keine Statistik. Es
  sendet keine Nutzungsdaten.
- Verbindung außer zur Bank: das öffentliche **BLZ-Verzeichnis** der Bundesbank, einmal am Tag
  geprüft. Das lässt sich abschalten (`MBM_BANK_DIRECTORY_UPDATE=false`).
- **Ausnahme: Banken über PSD2** (PayPal und andere ohne FinTS). Die erreicht MBM nur über den
  zugelassenen Dienst **Enable Banking**, und das nur, wenn du einen solchen Zugang einrichtest.
  Dann gilt:
    - Saldo und Umsätze dieser Bank laufen durch die Server von Enable Banking (in der Google
      Cloud, Belgien). Enable Banking sieht sie. Nach eigener Aussage speichert es nur, was der
      Zugang technisch braucht, nicht die Umsätze.
    - Du nutzt deine **eigene Anwendung** bei Enable Banking. Ihr privater Schlüssel liegt
      verschlüsselt in MBM, Enable Banking hat keine Kopie. Jede Anfrage signiert MBM damit neu.
    - Der Zugriff kann **nur lesen**. Er endet nach höchstens 180 Tagen von selbst, und du kannst
      ihn jederzeit bei der Bank oder in MBM beenden.
    - Beim Abruf nennt MBM der Bank deine IP-Adresse und deinen Browser, damit sie den Abruf als von
      dir ausgelöst zählt.
    - Ohne PSD2-Zugang spricht MBM nie mit Enable Banking. Ganz abschalten lässt es sich mit
      `MBM_ENABLEBANKING_EMBEDDED=0` (Image `mbm-server-full`) bzw. ohne den Container
      `mbm-enablebanking`.
- **VW Bank:** Für Tages- und Festgeld der Volkswagen Bank meldet sich MBM direkt in ihrem
  Online-Banking an, mit deinem Benutzernamen und Passwort, auch hier ohne Dienstleister dazwischen.
  Der Zugang **liest nur**; jeder Abruf braucht deine Freigabe in der App der VW Bank, danach meldet
  MBM sich wieder ab. Ohne VW-Bank-Zugang spricht MBM nie mit der VW Bank; abschalten lässt es sich
  mit `MBM_VWBANK_EMBEDDED=0` bzw. ohne den Container `mbm-vwbank`.

## Verschlüsselt gespeichert

- Die **ganze Datenbank** ist verschlüsselt (SQLite3 Multiple Ciphers, AES-256).
- Der Schlüssel liegt **nur im Arbeitsspeicher**, solange MBM entsperrt ist. Auf der Platte liegt
  er nur verpackt: einmal je Benutzerpasswort, einmal mit dem Wiederherstellungsschlüssel und einmal
  je Passkey. Den Schlüssel für einen Passkey leitet MBM (HKDF) aus der Antwort ab, die nur dieser
  Passkey auf deinem Gerät geben kann (Erweiterung PRF). Der Passkey selbst verlässt das Gerät nie.
- **Anmeldename und PIN deiner Bank** sind zusätzlich mit einem Schlüssel verschlüsselt, den nur
  deine eigene Anmeldung öffnet, mit deinem Passwort oder deinem Passkey. Mit „PIN nicht speichern“
  liegt die PIN nirgends.
- Diesen **Schlüssel deiner Anmeldung** holt MBM für jede Anfrage neu und überschreibt ihn danach
  mit Nullen. Ein Abruf oder eine Überweisung, die länger läuft als die Anfrage, hält eine eigene
  Kopie und löscht sie, sobald sie fertig ist.
- Auch den **Schlüssel der Datenbank** und alle daraus oder aus deinem Passwort abgeleiteten Schlüssel
  überschreibt MBM mit Nullen: beim Sperren, nach jeder Anmeldung und wenn das Öffnen scheitert.
- **Grenze:** Passwörter, PINs und Wiederherstellungsschlüssel kommen als Text an. Texte kann MBM nicht
  überschreiben; sie verschwinden, wenn die Laufzeit den Speicher neu vergibt. Auch entschlüsselte Teile der
  Datenbank gibt MBM beim Sperren nur frei. Wer den Arbeitsspeicher des Servers auslesen kann, findet dort
  womöglich noch Reste.
- Der Browser speichert **keine Bankdaten**, nur Ansichtswerte wie die Breite der Seitenleiste.
- Unverschlüsselt liegt nur das öffentliche BLZ-Verzeichnis (`/data/blz.json`).
- **Beim Sperren** verwirft MBM auch, was es nur im Arbeitsspeicher hält: die zuletzt bei der Bank
  abgerufene Kontoliste, wartende Freigaben beim Einrichten eines Zugangs und die Liste der Abrufe.
  Nach dem Entsperren rufst du die Konten bei Bedarf neu ab.

!!! warning "Jedes Passwort öffnet die ganze Datenbank"
    Das schwächste Passwort aller Benutzer bestimmt, wie gut ein gestohlenes Backup geschützt
    ist. Deshalb verlangt MBM mindestens 12 Zeichen. Die Authenticator-App schützt die Anmeldung,
    nicht die Verschlüsselung auf der Platte. Ein Passkey schwächt den Schutz nicht: Ohne das Gerät
    lässt sich sein Schlüssel nicht berechnen.

## Rollen und Rechte

Verwalter sehen und dürfen alles, Mitglieder nur, was ein Verwalter ihnen
[je Konto erlaubt](guide/einstellungen.md#rollen-und-rechte). Der Server prüft das bei jeder Anfrage; Oberfläche und App blenden
nur aus, was er ohnehin ablehnt. Ein Konto ohne Zugriff behandelt er wie eines, das es nicht gibt.

!!! warning "Rechte sind keine Verschlüsselung"
    - **Ein Passwort genügt für alles.** Wer an das Datenverzeichnis oder eine Sicherung kommt und das Passwort irgendeines
      Benutzers kennt, auch eines Mitglieds, kann die ganze Datenbank lesen. Gib deshalb nur Verwaltern Zugang zum Server und
      zu den Sicherungen.
    - **Vor einem Verwalter gibt es nichts Privates.** Er sieht alle Konten. Deine Bank-PIN sieht er nicht: Sie ist mit
      einem Schlüssel aus deinem Passwort verschlüsselt.
    - **Der Wiederherstellungsschlüssel öffnet jeden Benutzer**, auch einen Verwalter. Er gehört nicht in die Hand eines
      Mitglieds.

## Anmelden

- Jeder Benutzer hat ein **Passwort** und eine **Authenticator-App** (TOTP).
- Dazu kann jeder **Passkeys** anlegen ([Einstellungen → Profil](guide/einstellungen.md#passkeys)). Ein
  Passkey ersetzt Passwort und Code beim Anmelden, beim Entsperren und beim Bestätigen. Er gilt nur
  unter dem Hostnamen, unter dem er angelegt wurde, und braucht HTTPS.
- Den **Zähler eines Passkeys** prüft MBM nicht, denn synchronisierte Passkeys zählen meist nicht mit. Ein
  kopierter Hardware-Schlüssel fiele also nicht auf.
- Mit [`passwordNetworks`](konfiguration.md#die-wichtigsten-einstellungen) gehen Anmelden, Entsperren
  und Wiederherstellen mit Passwort, Code oder Wiederherstellungsschlüssel nur aus den genannten
  Netzen, etwa dem Heimnetz und dem VPN. Von außerhalb geht die Anmeldung dann nur mit Passkey;
  gekoppelte Apps bleiben angemeldet. Wer das Passwort kennt, kommt von außen also nicht hinein.
- Nach fünf Fehlversuchen mit demselben Namen wartet die Anmeldung, jedes Mal doppelt so lange. Wer von
  einer Adresse aus einen Namen nach dem anderen ausprobiert, wartet nach 20 Fehlversuchen, gleich mit
  welchen Namen. Nach zehn falschen Codes zum richtigen Passwort wartet das Konto, gleich von welcher
  Adresse sie kamen. Hinter einem Reverse Proxy braucht MBM dafür
  [`trustProxy`](konfiguration.md#hinter-dem-reverse-proxy), sonst teilen sich alle die Adresse des Proxys.
- **Folgenreiche Schritte** bestätigst du jedes Mal selbst: Benutzer anlegen oder entfernen, Rollen und Rechte ändern, das
  Passwort eines anderen zurücksetzen und eine App koppeln mit einem Code aus der
  Authenticator-App; den Authenticator eines anderen zurücksetzen, ein Offline-Konto löschen und einen
  Bankzugang entfernen mit deinem Passwort. Statt Code oder Passwort geht jeweils auch dein Passkey.
- Dein **eigenes Passwort** änderst du nur mit Passwort und Code, deinen **eigenen Authenticator**
  und den **Wiederherstellungsschlüssel** mit Passwort und Code oder mit deinem Passkey. Ohne Telefon ersetzt der
  Wiederherstellungsschlüssel beim Wechsel des Authenticators den Code.
- **Fehlversuche** stehen im Aktivitätsprotokoll. Die am gesperrten Server erscheinen dort nach dem nächsten
  Entsperren, mit Anzahl und Zeitraum.
- Der **QR-Code zum Koppeln** der App gilt fünf Minuten und für ein Gerät. Ein Foto davon nützt danach
  niemandem. Über `http://` warnen App und Web-Client vor dem Koppeln: Dann ist die Verbindung nicht
  verschlüsselt.
- Vor einer **Überweisung** fragt MBM das Passwort oder den Passkey erneut, wenn die letzte Eingabe
  länger her ist.
  Freigegeben wird jede Überweisung ohnehin in der Banking-App.

## Sperren

| Wann | Was passiert | Weiter mit |
|---|---|---|
| Nach jedem **Neustart** | MBM ist gesperrt, die Datenbank zu | Passkey oder Name und Passwort |
| **10 Minuten** ohne Eingabe in einem Fenster oder in der App | Dieses Fenster oder die App sperrt sich | Passwort oder Passkey (in der App: Passwort) |
| **10 Minuten** ohne offenes, aktives Fenster | Der Server sperrt sich und vergisst den Schlüssel | Passwort oder Passkey |
| **Sperren** von Hand (++l++ oder *Einstellungen → System*) | MBM ist für alle gesperrt | Passwort oder Passkey |

Öffnet jemand den gesperrten Server, gehen nur die Fenster und Apps ohne Weiteres weiter, die zuletzt in
Benutzung waren. War deine Sitzung länger als erlaubt unbenutzt, fragt sie trotzdem nach dem Passwort.

Lädst du die Seite neu, während MBM gesperrt ist, steht dort weiter „Angemeldet als …“, und du gibst nur dein
Passwort ein oder nimmst deinen Passkey. Dafür behält der gesperrte Server die Namen der angemeldeten Browser im
Arbeitsspeicher, nie auf der Platte oder im Log, und nennt einen Namen nur dem Browser, zu dessen Anmeldung er gehört.
Nach einem Neustart sind sie weg, dann gibst du auch deinen Namen ein. An einem gemeinsam genutzten Browser
sieht den Namen, wer die Seite öffnet; mit **Abmelden** vor dem Sperren vermeidest du das.

Die Zeiten stellst du unter [Konfiguration](konfiguration.md) ein. Solange ein Abruf oder eine
Überweisung auf eine Freigabe wartet, warten die automatischen Sperren. Sperrst du von Hand, bricht ein
Abruf ab, der auf die TAN wartet; während eine Überweisung läuft, lehnt MBM das Sperren ab.

## Zugang wiederherstellen

Kommst du nicht mehr hinein, wählst du auf dem Anmeldebildschirm **Zugang wiederherstellen**:

| Was dir fehlt | Du gibst ein | Danach | Bankzugänge |
|---|---|---|---|
| **Telefon** | Name, Passwort, Wiederherstellungsschlüssel | Neue Authenticator-App einrichten, Passkeys neu anlegen | bleiben |
| **Passwort** | Name, Wiederherstellungsschlüssel, neues Passwort | Anmelden mit dem Code | Anmeldename und PIN neu eingeben |
| **Beides** | Name, Wiederherstellungsschlüssel, neues Passwort | Neue Authenticator-App einrichten | Anmeldename und PIN neu eingeben |

Dein bisheriger Authenticator gilt, bis du den neuen bestätigt hast. Ist MBM offen, kann dir auch
ein [Verwalter](guide/einstellungen.md#rollen-und-rechte) helfen und dein Passwort oder deinen Authenticator zurücksetzen. Ist
`passwordNetworks` gesetzt, geht das Wiederherstellen nur aus diesen Netzen.

Hast du noch einen [Passkey](guide/einstellungen.md#passkeys), kommst du damit ohne Passwort und
Telefon hinein. Setzt ein Verwalter dein Passwort oder deinen Authenticator zurück, oder setzt
du mit dem Wiederherstellungsschlüssel ein neues Passwort, entfernt MBM alle deine Passkeys: Wer das
alte Passwort hatte, könnte einen angelegt haben. Auch wenn du nach **Telefon** eine neue Authenticator-App
einrichtest, entfernt MBM sie: Einer könnte auf dem verlorenen Telefon sein. Du legst sie danach neu an.

!!! warning "Der Schlüssel ersetzt Passwort und Telefon"
    Wer Benutzername und Wiederherstellungsschlüssel hat, kommt ohne Telefon in MBM hinein. Deine
    gespeicherten Bank-PINs öffnet der Schlüssel nicht. Bewahre ihn getrennt vom Backup auf, etwa
    ausgedruckt oder in einem Passwortmanager.

**Ohne Passwort und ohne Wiederherstellungsschlüssel sind die Daten verloren.** Verlierst du
Telefon und Schlüssel, kann dir nur noch ein anderer Verwalter helfen. Gibt es keinen,
kommst du nach dem Ende deiner Sitzung nicht mehr hinein.

## Im Netz

- MBM gehört **ins Heimnetz hinter einen Reverse Proxy mit HTTPS**, nicht offen ins Internet.
- Das Sitzungscookie ist HttpOnly und `SameSite=Strict`, über HTTPS mit `Secure`.
- Ändernde Anfragen von fremden Seiten (auch anderen Subdomains) lehnt der Server ab.
- Der Browser führt nur Skripte und Styles aus, die von MBM selbst kommen
  (Content-Security-Policy). Eingeschleuste blockiert er.
- Der FinTS-Konnektor hat **keinen Netzwerk-Port**. Er spricht nur mit Adressen im Internet, nie mit Geräten
  in deinem Netz ([Ausnahme](konfiguration.md#die-wichtigsten-einstellungen)).
- Antworten von Banken liest MBM nur bis zu einer **Obergrenze**, damit eine fehlerhafte oder bösartige Adresse
  den Server nicht lahmlegt.
- Alle Container laufen ohne Linux-Capabilities und mit nur lesbarem Dateisystem.

**Version und Build von MBM sieht jeder, der die Seite erreicht**, auch ohne Anmeldung. Verbergen ließe
sich das nicht: Den Web-Client liefert der Server schon vor der Anmeldung aus, und seine Dateien lassen
sich mit den öffentlichen Images vergleichen. Schütze MBM deshalb davor, dass Fremde es überhaupt
erreichen: Betreibe es nur im Heimnetz, öffne es unterwegs über ein VPN oder setze eine Anmeldung am
Reverse Proxy davor. Die iPhone-App kennt eine solche Anmeldung am Proxy nicht, für sie passt das VPN.

