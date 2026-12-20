<!--
The hand-written part of the next release: what is new, why it matters, and
what an upgrade needs. It is placed above the list of commits in the GitHub
release and in CHANGELOG.md.

Write below this comment. Use "###" for headings -- "##" is the level of the
version itself. A release with nothing written here is refused. A beta from
dev keeps the text; the stable release from main empties this file again.

Nothing inside an HTML comment is published.
-->

### Neu

- **Zugang aus „Alle abrufen“ herausnehmen:** Im Menü **…** eines Bankzugangs unter **Einstellungen →
  Bankzugänge** schaltet **Bei „Alle abrufen“ mitnehmen** einen Zugang für deine Anmeldung aus. Das passt
  etwa für die VW Bank, die bei jedem Abruf eine Freigabe in ihrer App verlangt. **Alle abrufen** unten
  links lässt den Zugang dann weg. Über seinen eigenen Knopf, eine Kontogruppe oder ein einzelnes Konto
  rufst du ihn weiter ab. Die Anmeldung zeigt dann „nicht bei ‚Alle abrufen‘“.

- **Protokoll zeigt, was sich an Umsätzen geändert hat:** Unter **Einstellungen → Protokoll** steht bei jedem
  Eintrag zu Umsätzen jeder betroffene Umsatz mit den geänderten Feldern, alt und neu, etwa „Betrag
  −40,00 € → −45,00 €“ oder „Kategorie – → Lebensmittel“. Das gilt für Umsätze von Hand, eigene Texte,
  Kategorien, Gegenbuchungen und Verknüpfungen, die Herkunft von Zahlungen und **Regeln anwenden**.
  Folgeänderungen stehen mit dabei, etwa die Gegenbuchung, die dem Betrag folgt. Ein Klick auf den Umsatz
  öffnet ihn in der Umsatzliste mit seinen Details. Ein endgültig gelöschter Umsatz bleibt lesbar, mit dem
  Stand von damals. Ein Import verweist auf die Importe.
- **Protokoll in den Umsatzdetails:** Der aufklappbare Abschnitt **Protokoll** in den Details eines Umsatzes
  zeigt alle Einträge zu diesem Umsatz, jeweils mit dem, was sich daran geändert hat.
- **Anmelden mit Passkey:** Unter **Einstellungen → Profil → Passkeys** legst du nach Passwort und Code
  einen Passkey an, etwa mit Face ID, Touch ID, Windows Hello, einem Passwort-Manager oder einem
  Sicherheitsschlüssel. Er ersetzt beim Anmelden Passwort und Code und entsperrt auch einen gesperrten
  Server. Der Passkey muss die Erweiterung PRF beherrschen: Aus ihr leitet MBM einen eigenen Schlüssel für
  deine Daten ab, wie aus dem Passwort. Nicht jeder Passwort-Manager kann das. Dann sagt MBM es gleich beim
  Anlegen, und du legst den Passkey etwa im Browser, im Schlüsselbund oder auf dem Smartphone an. Auch
  Bestätigungen, etwa für Überweisungen, ein Geräte-Token oder einen neuen Benutzer, gehen mit dem Passkey
  statt Passwort oder Code. Lege am besten zwei an. Passkeys
  brauchen HTTPS (oder `localhost`). Setzt jemand anderes dein Passwort oder deinen Authenticator zurück
  oder nutzt du den Wiederherstellungsschlüssel, entfernt MBM deine Passkeys.
- **Passwort nur aus dem Heimnetz:** Mit `passwordNetworks` (bzw. `MBM_PASSWORD_NETWORKS`) nennst du
  die Netze, aus denen Passwort und Wiederherstellungsschlüssel gelten, etwa `192.168.0.0/16`. Von
  außerhalb geht die Anmeldung dann nur mit einem Passkey; Geräte-Tokens gelten weiter. Hinter einem Proxy
  braucht das `trustProxy` mit der Adresse des Proxys. Unter **Einstellungen → System → Diese Verbindung** siehst du, wie MBM deine
  Verbindung einordnet. Ohne Einstellung ändert sich nichts.
- **Aufbewahrung des Protokolls einstellbar:** Unter **Einstellungen → Protokoll** legst du fest, wie lange
  das Protokoll seine Einträge behält: 3 oder 6 Monate, 1, 2, 5 oder 10 Jahre oder unbegrenzt (wie bisher).
  Die Einstellung gilt für alle Benutzer und braucht dein Passwort. Ältere Einträge löscht MBM sofort,
  danach einmal täglich und beim Entsperren.

- **Umbuchung auf ein eigenes Konto:** Im Überweisungsdialog wählst du unter **An Konto**, wohin das Geld
  geht: **Überweisung** an einen beliebigen Empfänger (wie bisher, vorgewählt) oder eines deiner anderen
  Bankkonten, in der Reihenfolge der Kontoübersicht. Bei einem Konto entfallen Empfänger-Suche und IBAN.
  Den Empfänger trägt MBM mit dem Kontoinhaber vor, den die Bank meldet; fehlt er, mit dem Namen, den du
  zuletzt für diese IBAN verwendet hast. Konten ohne IBAN, etwa Kreditkarten, stehen nicht in der Liste.
  Das geht auch als Terminüberweisung oder Dauerauftrag, etwa für eine monatliche Sparrate.
- **Konto nach der Überweisung abrufen:** Hat die Bank eine Überweisung ausgeführt, ruft MBM das Konto
  gleich danach ab, für den neuen Saldo und die Buchung. Das gilt für Bankzugänge, die bei **Alle abrufen**
  mitgenommen werden. Einen Zugang, den du daraus herausgenommen hast, etwa weil er bei jedem Abruf eine
  Freigabe verlangt, ruft MBM nicht von selbst ab.

- **Termine mit aktuellem Saldo:** In den Infos eines Kontos oder einer Kontogruppe kann ein Termin statt
  eines festen Betrags den aktuellen Saldo zeigen, etwa „Zinsbindung endet – Saldo“. Schalte dafür im
  Dialog **Infos** beim Termin das Geldbörsen-Symbol neben dem Betrag ein. Angezeigt wird immer der Saldo
  von heute, wie ein Betrag, im Infos-Feld der Umsatzliste und in der Karte **Termine** der Übersicht. Bei
  einer Kontogruppe ist es die Summe ihrer offenen Konten samt Untergruppen.

### Geändert

- **Überweisung: Ausführung und PIN beim Prüfen:** Ob sofort, in Echtzeit, am Datum oder regelmäßig, und die
  PIN, falls deine Bank sie verlangt, wählst bzw. gibst du jetzt im Schritt **Prüfen** ein, direkt vor
  **An die Bank senden**. Das Formular davor wird dadurch kürzer. **Von Konto** zeigt immer alle Konten zur
  Auswahl, auch wenn du die Überweisung über ein Konto gestartet hast; dieses ist dann vorgewählt.
- **Überweisung: Schritte bleiben stehen:** Passt der Überweisungsdialog nicht ganz auf den Bildschirm,
  scrollt nur noch sein Inhalt. Die Schritte **Erfassen – Prüfen – Freigeben** und der Knopf zum Schließen
  bleiben oben sichtbar.

- **Freigabe in der App ohne Dialog:** Wartet ein Abruf auf eine Freigabe in der App der Bank, öffnet sich
  der Abrufdialog nicht mehr. Ein Hinweis bittet um die Freigabe, und der Knopf **Alle abrufen** trägt einen
  Punkt, bis sie da ist. Ein Klick darauf zeigt den Abruf, dort kannst du ihn auch abbrechen. Läuft die
  Freigabe ab oder lehnst du sie in der App ab, meldet das ein Hinweis. Braucht die Bank eine TAN zum
  Eintippen, öffnet sich der Dialog wie bisher.
- **iPhone: App bleibt in der Bildschirmbreite:** Safari zoomte beim Antippen eines Eingabefelds, etwa der
  Suche, in die Seite hinein und danach nicht wieder heraus; die App war dann breiter als der Bildschirm.
  Auf Touch-Geräten haben Eingabefelder jetzt eine Schrift von 16 px, so zoomt Safari nicht mehr.

- **Saldo-Karte: Änderung über den gewählten Zeitraum:** Die Karte **Saldo mit Verlauf** zeigt die Änderung
  des Saldos jetzt über den Zeitraum des Verlaufs, „seit 30 Tagen“ oder „seit 90 Tagen“, je nach Einstellung
  der Karte, statt „seit Monatsbeginn“. Sie zählt die Umsätze derselben Tage wie „Letzte 30 Tage“ bzw.
  „Letzte 90 Tage“ in der Umsatzliste.

- **VW Bank: künftige Buchungen sofort als vorgemerkt:** Eine Gutschrift, die die VW Bank sofort im
  Saldo zeigt, aber erst zum nächsten Geschäftstag bucht (etwa eine Echtzeitüberweisung am Wochenende),
  fehlte bis zu diesem Tag in der Umsatzliste. Jetzt erscheint sie beim Abruf gleich als vorgemerkt und am
  Buchungstag als gebucht; Kategorie und eigene Texte bleiben dabei erhalten. Der Kontostand bleibt der der Bank.

### Upgrade

- Migration 0053 ergänzt die Bankanmeldungen um die Einstellung für „Alle abrufen“. Alle bestehenden
  Anmeldungen bleiben dabei.
- Migration 0054 baut das Protokoll neu auf, damit eine Kennung nach dem Löschen alter Einträge nie
  wiederkommt; alle Einträge bleiben. Neu sind die Tabellen für die Umsätze eines Eintrags und für
  Einstellungen der Installation. Einträge von vorher zeigen keine Änderungen und keinen Verweis.
- Migration 0055 ergänzt die Tabelle für Passkeys. Die Schlüsseldatei `keystore.json` erhält je Passkey
  einen eigenen Eintrag, sobald du einen anlegst; ohne Passkey bleibt sie unverändert.
- Migration 0056 ergänzt die Konten um den Kontoinhaber, wie die Bank ihn meldet. Bestehende Bankkonten
  erhalten ihn beim nächsten Abruf.
