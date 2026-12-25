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

- **Rollen und Rechte je Konto:** Benutzer sind jetzt Verwalter oder Mitglied. Verwalter sehen und dürfen alles. Ein Mitglied
  sieht nur die Konten, für die es Zugriff hat, je Konto in einer von drei Stufen: **Ansehen**, **Bearbeiten** (Kategorien
  zuordnen, buchen, importieren, mit eigener Bank-Anmeldung überweisen) und **Verwalten** (umbenennen, auflösen, löschen).
  Salden, Auswertungen, Suche, Aufträge und Protokoll zeigen nur diese Konten. Die Rechte vergibst du unter
  **Einstellungen → Benutzer → Rechte …**, dort auch für eine ganze Gruppe auf einmal, oder im Menü eines Kontos unter
  **Zugriff …**. Jede Änderung bestätigst du mit Code oder Passkey; sie wirkt sofort, auch in offenen Fenstern. Regeln,
  Kategorien, Gruppen, Verknüpfungen, Benutzer und System sind Sache der Verwalter. Liegt die Gegenbuchung in einem Konto
  ohne Zugriff, steht dort nur das, ohne Namen und Betrag.
- **Konto nach der Überweisung abrufen:** Hat die Bank eine Überweisung ausgeführt, ruft MBM das Konto
  gleich danach ab, für den neuen Saldo und die Buchung. Das gilt für Bankzugänge, die bei **Alle abrufen**
  mitgenommen werden. Einen Zugang, den du daraus herausgenommen hast, etwa weil er bei jedem Abruf eine
  Freigabe verlangt, ruft MBM nicht von selbst ab.
- **App für iPhone und iPad (Vorschau):** Eine eigene App zeigt Übersicht, Konten und Umsätze, sucht mit
  derselben Suchsyntax wie der Web-Client, ordnet Kategorien zu und ruft Konten ab. Der Saldoverlauf zeigt Datum und
  Beträge an den Achsen, in den Umsätzen eines oder mehrerer Konten als Balken wie im Web-Client. Passen nicht alle Tage auf den
  Bildschirm, wischst du seitlich zu den älteren. Die Balken umfassen denselben Zeitraum wie die Liste; bei
  **Letzte 12 Monate** und **Alle** steht ein Balken je Monat für den Durchschnitt seiner Tagessalden, ein
  angeschnittener Monat blasser. Die Übersicht übernimmt die Einstellungen der Karten aus dem Web-Client, auch
  mehrere Konten und Gruppen in einer Karte und die Prognose auf der Saldokarte. Du koppelst sie mit
  dem QR-Code, den der Web-Client unter **Einstellungen → Profil → App koppeln** zeigt, oder meldest dich
  in der App mit Passwort und Code an. Nach dem Scan zeigt die App die Server-Adresse aus dem QR-Code und koppelt
  erst, wenn du bestätigst. Erreicht das iPhone diese Adresse nicht, änderst du sie unter **Adresse ändern**. Face ID schützt den Zugang, Bankdaten speichert die App nicht. Die
  App baust du selbst mit Xcode (`clients/apple/README.md`).
- **iPhone-App: Überweisen:** Im neuen Tab **Überweisen** schickst du Überweisungen und Umbuchungen an deine
  Bank: sofort, als Echtzeitüberweisung, zu einem Termin oder regelmäßig als Dauerauftrag, je nachdem, was die
  Bank für das Konto anbietet. Empfänger wählst du aus deiner Liste. Die App zeigt, ob der Name zur IBAN passt,
  und wartet auf deine Freigabe in der App der Bank oder auf die TAN. Fragt MBM vorher noch einmal nach dem
  Passwort, genügt Face ID, wenn du damit entsperrst. Schließt du die App währenddessen, zeigt sie die laufende
  Überweisung beim nächsten Öffnen wieder. Darunter steht der Verlauf; abgelehnte und abgebrochene
  Überweisungen änderst du dort und sendest sie neu.
- **iPhone-App: Aufträge:** Im Tab **Überweisen** zeigt **Aufträge** deine Daueraufträge und Terminüberweisungen
  nach Konto, mit Turnus und nächster Ausführung. In den Details stehen die nächsten Termine. Erlaubt es die Bank,
  änderst oder löschst du den Auftrag dort; vor dem Senden zeigt die App jede Änderung mit altem und neuem Wert.
  **Aufträge abrufen** holt den Stand bei der Bank.
- **iPhone-App: Mit Face ID entsperren:** Auf Wunsch legt die App dein Passwort im Schlüsselbund des
  iPhones ab, nur mit Face ID lesbar. Ist die Sitzung oder der Server gesperrt, öffnet Face ID beides
  dann ohne Tippen. Du schaltest es unter **Gerät**, beim Anmelden oder auf der Sperrseite ein. Hast du
  das Passwort im Web-Client geändert oder Face ID neu eingerichtet, fragt die App einmal neu.
- **iPhone-App: Hell oder dunkel:** Unter **Gerät** wählst du die Darstellung: **Wie System**, **Dunkel**
  oder **Hell**. Die Wahl steht in deinem Profil und gilt für alle iPhones und iPads, auf denen du
  angemeldet bist.
- **iPhone-App: Aufgelöste Konten ausgeblendet:** Die App zeigt aufgelöste Konten und Kontogruppen, in denen
  alle Konten aufgelöst sind, nicht mehr an. Unter **Gerät** oder im Web-Client unter **Einstellungen → Profil**
  (Geräteklasse **iOS**) blendest du sie mit **Aufgelöste Konten zeigen** wieder ein.
- **iPhone-App: läuft mit neueren Servern weiter:** Bringt ein Server-Update neue Felder oder Werte mit,
  etwa ein neues Kontosymbol, zeigt die App die Daten weiter an, statt mit einem Fehler abzubrechen.
  Unbekannte Symbole erscheinen als Kreis, unbekannte Kartenarten der Übersicht blendet sie aus.
- **iPhone-App: passt sie zum Server?** Server und App kennen die Stufe der Schnittstelle, für die sie gebaut
  sind. Bedient der Server die App nicht mehr, bittet sie dich, sie zu aktualisieren. Ist der Server älter als
  die App, weist die Übersicht darauf hin, und die App läuft weiter. Unter **Gerät** stehen die Versionen
  von App und Server. Die App trägt beim Bauen die Version des Repositorys, du musst sie nicht mehr von Hand
  pflegen.
- **iPhone-App: Konto in seinen Umsätzen abrufen:** Oben rechts in den Umsätzen eines Kontos rufst du genau
  dieses Konto bei der Bank ab. Schlägt der Abruf fehl, sagt die App, warum.
- **iPhone-App: Von der Karte zu den Umsätzen:** Ein Tipp auf eine Karte der Übersicht öffnet die Umsätze
  ihres Kontos, ihrer Gruppe oder Auswahl. In **Kontogruppen**, **Demnächst** und **Termine** führt jede
  Zeile zu ihrer Gruppe oder ihrem Konto. **Kategorie im Monat**, **Eingänge und Ausgaben** und **Letzte
  Umsätze** nehmen Zeitraum und Filter der Karte mit; ein Tipp auf einen Filter über der Liste entfernt ihn.
  Neu als Zeitraum sind **Dieser Monat** und **Letzter Monat**. Die Karte **Kategorie im Monat** zählt
  „Ohne Kategorie“ mit, wenn es unter ihrer Kategorie einsortiert ist, wie im Web-Client.
- **iPhone-App: Termine auf einen Blick:** In **Demnächst** und **Termine** steht das Datum als Kachel vor
  jeder Zeile, wie im Web-Client. **Demnächst** zeigt darunter den Verwendungszweck, das Konto nur, wenn die
  Aufträge von mehreren Konten kommen.
- **iPhone-App: Farben wie im Web-Client:** Hintergrund, Karten, Listen und Nebentexte tragen die Farben des
  Web-Clients, im Dunkeln das bläuliche Schwarz statt reinem Schwarz und Grau, oben mit dem leichten Schein in
  Iris. Karten der Übersicht und Zeilen der Listen stehen als Flächen mit feinem Rand darauf.

- **Sicherung im laufenden Betrieb:** Unter **Einstellungen → System** sichert **Jetzt sichern** die
  Datenbank und den Schlüsselspeicher verschlüsselt ins Datenverzeichnis unter `backups/`, ohne MBM
  anzuhalten. Automatisch geschieht das alle 24 Stunden oder so oft, wie `backupHours` (`MBM_BACKUP_HOURS`) sagt,
  auch während MBM gesperrt ist; die letzten `backupKeep` (`MBM_BACKUP_KEEP`, Standard 7) bleiben.
  Eine Sicherung öffnen die Passwörter, Passkeys und der Wiederherstellungsschlüssel, die beim Sichern
  galten. Kopiere die Sicherungen auch auf ein anderes Gerät.
- **Signierte Images:** Die Images sind mit cosign signiert (ohne Schlüssel, über Sigstore) und tragen
  eine SBOM und die Angaben, wo und woraus sie gebaut wurden. Vor dem Veröffentlichen prüft der Build sie
  auf bekannte Schwachstellen; eine kritische mit verfügbarer Korrektur hält ihn an.
- **Port nur für den eigenen Rechner:** Läuft der Reverse Proxy auf demselben Rechner wie MBM, setzt
  du in der `.env` `MBM_LISTEN=127.0.0.1:3040`. Dann erreicht den Port 3040 nur noch der Rechner
  selbst, nicht mehr das ganze Netz. Ohne Eintrag bleibt es wie bisher. Außerdem laufen alle
  Container jetzt ganz ohne Linux-Capabilities (`cap_drop: ALL`); übernimm das in deine eigene
  `compose.yaml`, wenn du sie angepasst hast.
- **Neue Oberfläche:** Web-Client und iPhone-App bekommen ein ruhigeres, gemeinsames Aussehen. Karten
  heben sich deutlicher vom Grund ab, hell mit weichem Schatten, dunkel mit einer hellen Kante. Große Beträge
  stehen kräftiger da, die Cent kleiner daneben. Termine und Aufträge zeigen ein Kalenderblatt. Text und
  Fokusrahmen haben mehr Kontrast.
- **Übersicht neu geordnet:** Auf der Saldokarte stehen Name und Zeitraum oben, darunter Betrag und Veränderung.
  **Letzte Umsätze** zeigt den Tag am Rand und das Konto mit Symbol, bei mehreren Buchungen auch die Tagessumme.
  **Demnächst** und **Termine** sagen bis 14 Tage im Voraus, wie lange es noch dauert. **Kontogruppen** zeigt die
  Symbole der enthaltenen Konten. Lange Namen brechen um, statt abgeschnitten zu werden. Das gilt für Web-Client
  und iPhone-App.
- **Umsätze neu geordnet:** Die Liste ist nach Monaten gegliedert, der Tag steht am Rand. In breiten Fenstern stehen
  Konto, Kategorie und Zweck, Betrag und Saldo in Spalten. Die Tagessumme steht nur noch an Tagen mit mehreren
  Buchungen. Vorgemerkte Umsätze haben auch in der iPhone-App einen eigenen Block.
- **Kopf der Umsätze:** Der Saldo steht in breiten Fenstern neben dem Diagramm, das dadurch flacher ist. Der Verlauf ist
  jetzt ohne eigene Wahl eine Linie. Wer Balken möchte, wählt sie je Ansicht wie bisher. Ausgaben sind im Diagramm grau
  statt rot, negative Werte nicht mehr rot. Die iPhone-App zeigt Tage als Linie und nennt den letzten Abruf.
- **Umsatzdetails:** Tag und Konto stehen beim Namen, die Angaben der Bank gesammelt darunter.
- **Überweisen und Aufträge neu geordnet:** Der Verlauf ist nach Monaten gegliedert, der Tag steht am Rand. „Neuer
  Auftrag“ ist der Hauptknopf der Aufträge, beim Überweisen ist es jedes Konto unter „Neue Überweisung von“. Beim Prüfen
  und Freigeben steht der Betrag groß beim Empfänger. In der App rufst du Aufträge über das Symbol neben „Neuer Auftrag“ ab.
- **Sagt, was nicht geladen ist:** Antwortet der Server mit einem Fehler, steht das jetzt in der Liste oder Karte,
  mit **Erneut versuchen**. Bisher sah es im Web-Client oft so aus, als gäbe es noch keine Konten, Regeln oder
  Umsätze, die Karte **Dieser Monat** zeigte 0,00 €. In der App gibt es denselben Hinweis.
- **Anmelden, Einstellungen und Dialoge überarbeitet:** Die Anmeldung steht auf einer Karte. Braucht der Server
  beim Start länger, sagt der Web-Client das. Auf dem Telefon rücken die Knöpfe in den Einstellungen unter den Text,
  statt ihn zusammenzudrücken. In der App bleibt **Entsperren** über der Tastatur sichtbar.
- **App auf dem iPad:** Die Übersicht zeigt ihre Karten unter dem Saldo in zwei Spalten. Die Texte sprechen vom iPad und
  nennen Touch ID, wo es das statt Face ID gibt.
- **iPhone-App, große Schrift:** Beim Freigeben wird die IBAN nicht mehr gekürzt.
- **Konten in der iPhone-App:** Der Kontostand steht neben dem Namen.
- **iPhone-App: besser lesbar bei großer Schrift:** Diagramme wachsen mit der Schrift, Datumsangaben überlappen nicht
  mehr, und der Saldoverlauf beginnt bei den neuesten Tagen. Die Saldokarte zeigt den Verlauf in seinem
  Wertebereich statt ab 0 €. Die Schrift auf gefüllten Knöpfen ist im hellen Design weiß statt schwarz.
- **Mehrere FinTS-Zugänge bei derselben Bank:** Hast du bei einer Bank mehrere Anmeldungen, etwa privat und
  geschäftlich, legst du für jede einen eigenen Zugang mit eigenem Namen an. Bisher ging nur einer je Bank, und
  ein zweiter Versuch konnte die Zugangsdaten des ersten ersetzen. Gibt es schon einen Zugang ohne deine
  Anmeldung, etwa den deines Partners, kannst du ihn stattdessen mitnutzen. Bankzugänge lassen sich jetzt umbenennen.
- **Kein Konto mehr doppelt:** Ist ein Konto schon über einen anderen Bankzugang in MBM, lässt es sich nicht noch
  einmal übernehmen, auch nicht über einen anderen Weg wie Enable Banking. MBM erkennt es an der IBAN. Ohne IBAN,
  etwa bei Kreditkarten, geht das nur zwischen FinTS-Zugängen derselben Bank. Schon doppelte Konten bleiben, wie sie sind.

### Geändert

- **Strengere Sicherheitsrichtlinie im Browser:** Der Web-Client lässt keine eingeschleusten Styles mehr zu,
  nur noch eigene. Jede Auslieferung der Seite bekommt dafür ein eigenes Zufallsmerkmal (Nonce), mit dem
  Dialoge, Menüs und Auswahllisten ihre Styles einfügen. Die Seite selbst speichert der Browser nicht mehr
  zwischen.

- **Anmeldung: Grenzen auch je Adresse:** Wer von einer Adresse aus einen Namen nach dem anderen
  ausprobiert, wartet nach 20 Fehlversuchen, gleich mit welchen Namen. Von einer Adresse prüft MBM
  höchstens zwei Passwörter gleichzeitig, insgesamt höchstens acht; weitere Versuche lehnt es sofort
  ab. So kann niemand mit vielen Versuchen die Anmeldung der anderen aufhalten. Hinter einem Reverse
  Proxy gehört dafür `MBM_TRUST_PROXY` gesetzt, sonst teilen sich alle die Adresse des Proxys.
- **Übersicht: leisere Überschriften:** Die Überschriften der Karten sind kleiner und grau, im Web-Client
  wie in der iPhone-App. So hebt sich der Inhalt der Karte deutlicher davon ab.
- **Überweisung: Schritte bleiben stehen:** Passt der Überweisungsdialog nicht ganz auf den Bildschirm,
  scrollt nur noch sein Inhalt. Die Schritte **Erfassen – Prüfen – Freigeben** und der Knopf zum Schließen
  bleiben oben sichtbar.
- **Sitzungssperre gilt auch für Apps:** Geräte-Tokens sperren sich nach der eingestellten Zeit ohne
  Eingabe wie ein Browser. Weiter geht es mit dem Passwort.
- **Profil: Geräteklasse iOS:** Unter **Einstellungen → Profil** stellst du Darstellung und „Beträge beim
  Start ausblenden“ für die iOS-App getrennt ein. In der Konfiguration gibt es dafür `profileDefaults.ios`.
- **Übersicht ohne Lücken:** Eine Karte rückt in eine frühere Lücke, wenn sie dort hineinpasst. Die
  Karten stehen dadurch dichter, ihre Reihenfolge auf dem Bildschirm kann aber von der beim Anordnen
  abweichen.
- **Gleiche Beträge und Daten in Web und iPhone-App:** Auf den Achsen der Diagramme rundet der Web-Client
  negative Beträge jetzt wie positive (−1,50 € ist „−2 €“) und zeigt kein „−0 €“ mehr. Die iPhone-App
  trennt Betrag und „€“ nicht mehr beim Umbruch und kürzt den Monat in der Datumskachel wie der Web-Client
  („Mär“ statt „März“). Ein Test vergleicht beide jetzt laufend.
- **Löschen nur mit Passwort:** Wer ein Offline-Konto löscht oder einen Bankzugang entfernt, bestätigt das jetzt mit
  Passwort oder Passkey. Ein offener Browser reicht dafür nicht mehr.
- **Hinweis beim letzten Passkey:** Vor dem Entfernen sagt MBM, dass es dein letzter ist, und warnt, wenn du dich danach
  außerhalb des Heimnetzes nicht mehr anmelden kannst.

### Behoben

- **Saldo beim falschen Konto:** Lieferte die Bank für eines von mehreren Konten eines Zugangs keinen Saldo, bekam es
  den Saldo des nächsten Kontos. Betroffen waren Zugänge über Enable Banking und die VW Bank. Jetzt ordnet MBM jeden
  Saldo dem Konto zu, das die Bank nennt. Falsche Salden aus früheren Abrufen bleiben im Saldoverlauf stehen.
- **Daueraufträge mit späterem Beginn:** Ein Dauerauftrag, dessen erste Ausführung noch weit in der Zukunft
  liegt, stand als „beendet“ da und ließ sich nicht ändern oder löschen. Jetzt zeigt MBM den ersten Termin.
- **Herkunft: mehrmals „Falsch zugeordnet“:** Hast du bei einer Zahlung nacheinander alle Herkünfte verworfen,
  brach MBM mit einem Fehler ab. Jetzt bleibt der Fall offen, mit „Andere Quelle“ als Vorschlag.
- **Datum statt Betrag:** Punkte und Kommas trennen in Beträgen nur noch Tausender ab. Eine Suche wie
  `>1.3.2026` suchte nach Beträgen über 132.026 €; jetzt weist MBM auf `datum>1.3.2026` hin. Das gilt auch
  für Formulare und den Import.
- **CSV-Import:** MBM erkennt die Spalten „Value Date“ und „EndToEndId“ von selbst.
- **Langer Verwendungszweck beim Ändern und erneuten Senden:** Brauchte ein Verwendungszweck mehr als vier
  Zeilen, gingen beim Ändern eines Auftrags oder beim erneuten Überweisen Leerzeichen mitten in Wörtern an die
  Bank, im Web-Client und in der iPhone-App. Solange du den Text nicht bearbeitest, bleibt er jetzt, wie er war.
- **Alte Sitzungen nach einer Serversperre:** War ein Browser oder eine App länger unbenutzt als erlaubt, ging
  die Sitzung ohne Passwort weiter, sobald ein anderes Gerät den gesperrten Server geöffnet hatte. Jetzt fragt
  sie nach Passwort oder Passkey.
- **Fehlversuche je Sitzung:** Gleichzeitig abgeschickte Passwörter umgingen die Grenze von fünf Fehlversuchen.
  Jetzt prüft MBM je Sitzung nur noch eines zur selben Zeit.
- **Zurückgesetztes Passwort:** Wer mit dem alten Passwort schon begonnen hatte, eine Authenticator-App
  einzurichten, konnte das danach noch abschließen und sich anmelden. Eine begonnene Einrichtung endet jetzt mit
  einem neuen Passwort, einem zurückgesetzten Authenticator und beim Sperren des Servers.
- **Telefon verloren: Passkeys gehen mit:** Richtest du nach **Zugang wiederherstellen → Telefon** eine neue
  Authenticator-App ein, entfernt MBM deine Passkeys. Bisher blieb auch der auf dem verlorenen Telefon gültig.
  Du legst sie unter **Einstellungen → Profil** neu an.
- **Anmeldung: Codes zählen je Konto:** Wer dein Passwort kennt, konnte von immer neuen Adressen aus Codes
  durchprobieren. Nach zehn falschen Codes wartet jetzt das Konto, gleich von welcher Adresse sie kamen. Falsche
  Passwörter sperren dich so nicht aus. IPv6-Adressen desselben Netzes (`/64`) zählen bei allen Grenzen als eine.
- **Fehlversuche am gesperrten Server:** Bisher hinterließen sie keine Spur. Jetzt stehen sie nach dem nächsten
  Entsperren im Aktivitätsprotokoll, mit Anzahl und Zeitraum, und sofort mit der Adresse im Server-Log. Auch ein
  falscher Wiederherstellungsschlüssel auf dem Anmeldebildschirm steht jetzt im Protokoll.
- **Warnung bei unverschlüsselter Verbindung:** Die iOS-App fragt nach, bevor sie sich mit einer Adresse koppelt oder dort
  anmeldet, die mit `http://` beginnt. Im Web-Client steht beim Koppeln ein Hinweis, wenn du ihn über `http://` geöffnet hast.
- **Koppeln mit Einmalcode:** Der QR-Code im Profil enthält kein dauerhaftes Geräte-Token mehr, sondern einen Code, der
  fünf Minuten und für ein Gerät gilt. Ein Foto davon nützt danach niemandem. Der Web-Client zeigt die Restzeit und
  meldet, sobald das Gerät gekoppelt ist. Schon gekoppelte Geräte und vorhandene Token gelten weiter; ein Token zum
  Abschreiben erzeugt MBM nicht mehr (`POST /api/devices` entfällt).
- **Überweisung nach Namensabweichung und Neustart:** Startete der Server neu, nachdem du „Trotzdem überweisen“ bestätigt
  hattest, aber bevor die Bank geantwortet hatte, stand die Überweisung als abgebrochen da. Jetzt steht dort
  „Ausgang unbekannt“, und MBM warnt vor dem erneuten Senden.
- **Überweisung abbrechen:** Wartet eine Überweisung auf die Freigabe in der App der Bank, fragt MBM beim Abbrechen dort
  noch einmal nach. Hast du inzwischen freigegeben, steht sie als ausgeführt da und nicht als abgebrochen. Das Abbrechen
  kann dadurch einige Sekunden dauern.
- **Die Buchung hat das letzte Wort:** Kommt zu einer abgebrochenen, abgelehnten oder nicht gesendeten Überweisung doch die
  Buchung, gilt sie als ausgeführt. Dasselbe gilt für einen neuen Auftrag, den die Bank in ihrer Liste führt. Verlauf und
  Aktivitätsprotokoll nennen die Berichtigung.
- **Auftrag gelöscht oder schon ausgeführt?** Kam auf eine Löschung keine Antwort der Bank und fehlte der Auftrag danach,
  meldete MBM ihn immer als gelöscht. Kann er schon ausgeführt sein, bleibt der Ausgang jetzt unbekannt, mit dem Hinweis,
  in den Umsätzen nachzusehen.
- **Widersprüchliche Antwort der Bank:** Nimmt die Bank einen Auftrag an und meldet zugleich an anderer Stelle einen Fehler,
  gilt er nicht mehr als abgelehnt, sondern als „Ausgang unbekannt“.
- **Benutzer entfernen:** Das geht erst, wenn keine Überweisung des Benutzers mehr läuft.
- **Gelöschter Verlaufseintrag:** Kommt dieselbe Anfrage danach noch einmal an, etwa nach einer schlechten Verbindung,
  überweist MBM nicht ein zweites Mal. Das gilt bis zum Neustart des Servers.
- **Anfragen fremder Seiten:** Eine andere Seite unter derselben Domain konnte die Prüfung mit einer anders geschriebenen
  Adresse umgehen, MBM etwa sperren oder mitlesen, was sich ändert. Jetzt gilt die Prüfung für jede Schreibweise.
- **Abgelehnte PIN:** Hat die Bank eine gespeicherte PIN abgelehnt, sendet MBM sie nicht mehr bei jedem Abruf und jeder
  Überweisung erneut. So sperrt die Bank den Zugang nicht nach einigen Versuchen. Weiter geht es, sobald du die PIN unter
  **Bankzugänge** neu einträgst, bei der VW Bank Benutzername und Passwort.
- **Passkeys nicht mehr blockierbar:** Wer ohne Anmeldung sehr viele Passkey-Anfragen stellte, konnte fünf Minuten lang alle
  von der Anmeldung und vom Bestätigen aussperren. Jetzt gilt eine Grenze je Adresse, und angemeldete Sitzungen haben eigene Plätze.
- **Einstellungen `0`, `no` und `off`:** `MBM_BANK_DIRECTORY_UPDATE=0` ließ den Abruf bei der Bundesbank an. Jetzt lesen alle
  Ja/Nein-Variablen `1/true/yes/on` und `0/false/no/off` gleich.
- **Gescheitertes Update:** Brach ein Update der Datenbank mittendrin ab, überschrieb der nächste Versuch die Kopie von vor dem
  Update. Jetzt bleibt sie, bis das Update ganz durchgelaufen ist, und MBM sagt beim Entsperren, was los ist.
- **Ältere Version von MBM:** Sie öffnet eine Datenbank nicht mehr, die eine neuere Version schon umgestellt hat, und schreibt
  nichts hinein.
- **Stromausfall:** Schlüsseldatei, Sicherungen und jede Änderung an der Datenbank liegen jetzt sicher auf der Platte, bevor es
  weitergeht. Bisher konnte eine gerade gesendete Überweisung danach im Verlauf fehlen.
- **Wertstellung am 30. Februar:** Banken nennen bei Zinsen manchmal Tage, die es nicht gibt. Eine solche Buchung ließ jeden
  Abruf des Kontos scheitern. Jetzt zählt der letzte Tag des Monats.
- **Nichts fehlt mehr ohne Hinweis:** Umsätze, die MBM nicht lesen konnte, fielen still weg. Jetzt nennt der Abruf ihre
  Anzahl. Kommt von den Umsätzen eines Kontos nur ein Teil an, sagt MBM das, behält die vorgemerkten Umsätze und holt den
  Zeitraum beim nächsten Abruf noch einmal. Eine unvollständige Liste von Daueraufträgen oder Terminüberweisungen ersetzt
  die gespeicherte nicht mehr.
- **Nur Euro:** Konten in anderer Währung ließen sich übernehmen, und 1.000 USD zählten als 1.000 €. Jetzt lehnt MBM solche
  Konten ab. Umsätze in anderer Währung auf einem Euro-Konto lässt es bei jedem Bankzugang aus und nennt ihre Anzahl.
- **„Heute“ nach Mitternacht:** Im Container rechnete MBM von 0 bis 1 Uhr, im Sommer bis 2 Uhr, noch mit dem Vortag. Die
  Images laufen jetzt in deutscher Zeit.
- **Viele Umsätze:** Mit sehr vielen Umsätzen, etwa 100.000, brauchten Konten, Saldoverlauf und Umsatzliste je rund eine
  Sekunde und hielten so lange alles andere auf. Jetzt sind es weniger als 0,1 Sekunden. Der Server darf dafür mehr
  Arbeitsspeicher nutzen: je nach Größe der Datenbank bis zu 128 MB statt 16 MB.
- **Server kurz nicht erreichbar:** Eine Fehlerseite ersetzte die ganze App, und angefangene Eingaben waren weg, oder die
  App zeigte ohne Hinweis alte Daten. Jetzt bleibt alles stehen, und ein Hinweis sagt, dass die Verbindung fehlt. Bei der
  Rückkehr zum Fenster und mit **Erneut versuchen** verbindet sich die App sofort neu.
- **Vorleseprogramme:** Die Symbole in der Seitenleiste gelten nicht mehr als Tasten ohne Namen. Die Pfeile zum Auf- und
  Zuklappen nennen ihren Eintrag.
- **Schlüssel im Arbeitsspeicher:** Nach dem Sperren und nach jeder Anmeldung blieben einzelne Schlüssel im Speicher liegen.
  Jetzt überschreibt MBM sie alle, sobald es sie nicht mehr braucht.
- **Antworten der Banken:** Eine fehlerhafte oder bösartige Adresse konnte endlos Daten schicken und den Server zum Absturz
  bringen. MBM bricht jetzt bei 20 MB ab. Reißt die Verbindung mitten in der Antwort ab, sagt der Abruf das, statt einen
  internen Fehler zu melden.
- **FinTS-Adressen im eigenen Netz:** Über die FinTS-Adresse eines Bankzugangs ließ sich prüfen, welche Geräte in deinem Netz
  antworten. MBM spricht jetzt nur noch mit Banken im Internet.
- **iPhone-App:** Sperrt sich die Sitzung oder der Server, behält die App keine Bankdaten mehr im Speicher.
- **Freigabe bei mehreren PayPal-Konten:** In den Einstellungen nannte der Kopf des Bankzugangs nur die
  Freigabe des Kontos, das zuerst abläuft. Jetzt steht jede Frist nur noch beim jeweiligen Konto.

### Upgrade

- **Alle bisherigen Benutzer werden Verwalter:** Beim Update ändert sich für niemanden etwas. Soll jemand nur bestimmte Konten
  sehen, mach daraus unter **Einstellungen → Benutzer → Rechte …** ein Mitglied und wähle die Konten. Neue Benutzer sind
  ohne andere Wahl Mitglieder ohne Konten. Mindestens ein Verwalter bleibt immer. Die Rechte regeln, was MBM zeigt und
  zulässt; wer an den Server selbst und seinen Schlüssel kommt, kommt weiter an alle Daten.
- **Tägliche Sicherung ist an:** Ohne eigene Einstellung legt MBM beim ersten Start eine Sicherung unter `backups/` an, danach
  alle 24 Stunden. Die letzten sieben bleiben, von Hand angelegte zählen mit. Eine, die du länger behalten willst, kopierst
  du vorher woanders hin, oder du erhöhst `MBM_BACKUP_KEEP`. Plane im Datenverzeichnis Platz für sieben Kopien der Datenbank
  ein. `MBM_BACKUP_HOURS=0` schaltet die automatische Sicherung ab.
- **MBM prüft die Konfiguration beim Start strenger:** Steht in deiner `config.yaml` ein unbekannter oder vertippter Schlüssel,
  startet MBM nicht und nennt ihn im Log. Bisher blieb zum Beispiel `passwordNetwork` statt `passwordNetworks` ohne Wirkung und
  ohne Hinweis. Ebenso bricht der Start ab bei Listen ohne Eintrag (`MBM_PASSWORD_NETWORKS=","`), bei Ja/Nein-Variablen mit
  anderen Werten und bei `MBM_TRUST_PROXY=1`; dort gehört die Adresse des Proxys hin. Vor unbekannten `MBM_…`-Variablen warnt
  das Log nur.
- **Zurück zu einer älteren Version:** Die neue Sperre für neuere Datenbanken wirkt erst ab dieser Version. Gehst du auf 0.13.0
  oder älter zurück, warnt noch nichts: Spiel dafür vorher die Kopie `mbm.db.before-…` oder eine Sicherung zurück.
- **Konten in anderer Währung:** Hast du schon ein solches Konto in MBM, wird es nicht mehr abgerufen; der Abruf nennt es.
  Gelöscht wird nichts, der bisherige Saldo zählt aber weiter mit, als wäre er in Euro. Löse das Konto vom Bankzugang und
  lösche es, oder löse es auf.
- **Zeitzone der Images:** Sie ist jetzt `Europe/Berlin` statt UTC. Eine andere setzt du mit `TZ` in Compose, bei getrennten
  Containern in jedem.
- **FinTS-Adresse im eigenen Netz:** Nutzt du einen Bankzugang mit einer privaten Adresse, etwa für einen Banksimulator, setz
  `MBM_FINTS_PRIVATE_ADDRESSES=1` beim Container mit dem FinTS-Konnektor. Echte Banken sind nicht betroffen.
