# Einstellungen

Die Einstellungen öffnest du im Benutzermenü unten in der Seitenleiste (Klick auf deinen Namen, in der
schmalen Symbolspalte auf deine Initiale), am Handy über das Zahnrad oben rechts, mit ++g++ dann ++e++
oder über die Palette (++cmd+k++).
Für [Verwalter](#rollen-und-rechte) haben sie zehn Bereiche in drei Gruppen: **Daten** (Konten bis Gelöschte), **Ich** (Profil) und
**Verwaltung** (Benutzer bis Versionen). Links steht unter dem Titel „Einstellungen“ die Liste der
Bereiche, in schmalen Fenstern und am Handy wählst du sie oben im Feld **Bereich**. Jeder Bereich beginnt
mit einem eigenen Kopf: sein Name, eine Zeile, worum es geht, und rechts seine Aktionen, etwa **CSV
importieren** unter Importe. [Mitglieder](#rollen-und-rechte) sehen **Regeln**, **Verknüpfungen**, **Benutzer** und
**System** nicht.

Wo MBM zum Bestätigen dein Passwort oder einen Code abfragt (Überweisung nach längerer Pause,
App koppeln, Benutzer anlegen, Rechte ändern, Passwort oder Authenticator eines anderen zurücksetzen, neuer
Wiederherstellungsschlüssel, Aufbewahrung des Protokolls, Offline-Konto löschen, Bankzugang entfernen), steht daneben ein Knopf mit Passkey, etwa
**Mit Passkey bestätigen** oder **Mit Passkey erzeugen**, sobald du einen [Passkey](#passkeys) hast.

| Bereich | Inhalt |
|---|---|
| **Konten** | Bankzugänge mit dem Status des Abrufs und den Anmeldungen, bei PayPal-Konten die [Regeln für PayPal](konten.md#abbuchungen-von-girokonto-und-karte), Offline-Konten, BLZ-Verzeichnis. Siehe [Konten](konten.md). |
| **Regeln** | Nur für Verwalter: die Regeln für Kategorien, Texte und Gegenbuchungen, gegliedert in Themen. Siehe [Kategorien und Regeln](kategorien-regeln.md#regeln). |
| **Importe** | Importformate anlegen und bearbeiten (nur Verwalter), alle CSV-Importe mit Rückgängig und **CSV importieren** für einen neuen Import. Siehe [CSV-Import](import.md). |
| **Verknüpfungen** | Nur für Verwalter: wie viele Umsätze verknüpft sind, und **Umsätze verknüpfen** für vorhandene. Siehe [Verknüpfungen](#verknüpfungen). |
| **Gelöschte** | Alle gelöschten Umsätze nach Konto, mit **Wiederherstellen** und bei Importen **Endgültig löschen** |
| **Profil** | Was nur dich betrifft: Passwort, Authenticator, Passkeys, deine Geräte, Darstellung |
| **Benutzer** | Nur für Verwalter, was andere betrifft: Benutzer anlegen und entfernen, ihre [Rechte](#rollen-und-rechte) festlegen, ihnen beim Zugang helfen, ihre Geräte abmelden |
| **System** | Nur für Verwalter, was alle betrifft: Wiederherstellungsschlüssel, MBM für alle sperren, wie der Server diese Verbindung sieht |
| **Protokoll** | Wer wann was getan hat, bei Umsätzen mit jeder Änderung; Mitglieder sehen ihre eigenen Einträge. Siehe [Protokoll](#protokoll). |
| **Versionen** | Versionen aller Module, Zustand der Konnektoren, Laufzeit und Datenbankschema |

## Verknüpfungen

![Einstellungen, Verknüpfungen](../assets/screenshots/einstellungen-verknuepfungen-dark.png)

*Die Anzahl der Paare je Art, bei per Regel oder Suche verknüpften auch je Regel.*

Diesen Bereich haben nur [Verwalter](#rollen-und-rechte), denn er umfasst alle Konten.

Der Reiter zeigt, wie viele Paare per Regel oder Suche verknüpft, von Hand verknüpft und als Gegenbuchung angelegt sind
und wie viele Umsätze im selben Konto im Saldo ausgeglichen sind, etwa nach der [Herkunft von
Zahlungen](konten.md#herkunft-von-zahlungen). Unter **Per Regel oder Suche verknüpft** steht für jede Regel, wie viele Paare sie
gefunden hat. Die Zahl darüber kann größer sein als ihre Summe: Sie zählt auch Paare aus der Zeit, bevor es dafür Regeln
gab, aus der erweiterten Suche und von Regeln, die du gelöscht hast.
„Umsätze“ öffnet die Paare in der Liste, je Art mit der passenden [Suche](umsaetze.md#suche), etwa `ist:handverknüpft` oder
`ist:gegenbuchung`, bei einer Regel mit `regel=` und ihrem Namen. Was eine Verknüpfung ist und was der Abruf selbst verknüpft, steht unter
[Umsätze verknüpfen](umsaetze.md#umsätze-verknüpfen).

**Umsätze verknüpfen** sucht unter den schon vorhandenen Umsätzen, mit denselben
[Regeln](kategorien-regeln.md#gegenbuchungen-verknüpfen) wie der Abruf:

1. **Auswahl:** Konten und Zeitraum. Es genügt, wenn eine Seite eines Paars darin liegt. Unter **Erweitert:
   Abstand bis** wählst du 3, 7, 15 oder 30 Tage (am Anfang 7) für die erweiterte Suche, siehe unten. Deine Wahl
   merkt sich der Browser.
2. **Prüfen:** Alle gefundenen Paare, noch ist nichts verknüpft. Jede Zeile nennt Gegenseite, Konto, Tag und
   Zweck beider Umsätze und die Regel, die das Paar gefunden hat; bei erweiterten steht dort „Betrag“. Die Filter über der Liste teilen die Paare auf:
    - **Eindeutig:** Die beiden passen nur zueinander. Diese Paare sind vorausgewählt.
    - **Mehrdeutig:** Einer der beiden passt auch zu einem anderen Umsatz, du wählst das richtige Paar. Die Zeile
      nennt, mit wie vielen anderen Paaren es einen Umsatz teilt.
    - **Erweitert:** Paare, die nur im Betrag und im Abstand passen, so wie [Mit Umsatz
      verknüpfen](umsaetze.md#umsätze-verknüpfen) sie vorschlägt: genau entgegengesetzter Betrag auf einem
      anderen Konto, höchstens so viele Tage auseinander wie gewählt, gezählt nach dem Tag der Bank. Umsätze, die
      schon in einem eindeutigen oder mehrdeutigen Paar stehen, kommen hier nicht vor. Erweiterte Paare sind nie
      vorausgewählt; prüfe sie selbst.

    Ein Klick auf eine Zeile stellt beide Umsätze gegenüber: links die Abbuchung, rechts die Gutschrift, je Zeile
    Konto, Tag, Betrag, Gegenseite, Zweck, Buchungstext, IBAN der Gegenseite, Referenz und Kategorie. Nennt eine
    Seite die IBAN eines eigenen Kontos, steht dessen Name mit einem Haken dabei. Hast du einen Buchungstag
    geändert, steht der Tag der Bank daneben. **Warum dieses Paar** sagt in einem Satz, was für das Paar spricht,
    etwa „Die Abbuchung nennt die IBAN von Tagesgeld, die Gutschrift kommt 1 Tag später.“ Dahinter steht die Regel, ein Klick öffnet sie.

    Passt einer der beiden auch zu anderen Umsätzen, stehen diese unter **Andere Möglichkeiten**, und zwar in der
    Spalte des Umsatzes, den sie ersetzen würden: links „Statt dieser Abbuchung, zur selben Gutschrift“, rechts
    „Statt dieser Gutschrift, zur selben Abbuchung“. Jede nennt Gegenseite, Zweck, Konto, Tag und den Abstand zum
    gemeinsamen Umsatz, zum Vergleich auch den des aufgeklappten Paars. Ein Klick auf eine Möglichkeit stellt
    auch dieses Paar gegenüber, mit dem Kästchen wählst du es stattdessen.

    Wählst du ein Paar, das einen Umsatz mit einem anderen gewählten teilt, wird das andere abgewählt, denn jeder
    Umsatz steht nur in einem. **Alle angezeigten** wählt jedes angezeigte Paar, das keinen Umsatz mit einem
    anderen angezeigten teilt. Erweiterte Paare wählt es nur im Filter **Erweitert** mit, sonst wählst du sie
    einzeln. Grenzt du mehrdeutige Paare mit der Suche so ein, dass jedes allein
    steht, wählst du sie damit auf einmal. Die Suche versteht dieselbe [Syntax wie die
    Umsatzliste](umsaetze.md#suche) außer `ist:`. Jeder Suchbegriff gilt, wenn er auf einen der beiden
    Umsätze passt: `konto:giro konto:paypal` findet Paare zwischen diesen Konten, `-paypal` blendet
    jedes Paar aus, in dem PayPal vorkommt.
3. **Verknüpfen:** Kategorien und „neu“ ändern sich dadurch nicht. Hat sich seit der Prüfung etwas geändert,
   speichert MBM nichts und zeigt den neuen Stand.

![Der Schritt Prüfen mit eindeutigen und mehrdeutigen Paaren](../assets/screenshots/umsaetze-verknuepfen-dark.png)

*Eindeutige Paare sind vorausgewählt, bei mehrdeutigen wählst du.*

![Ein aufgeklapptes mehrdeutiges Paar mit „Andere Möglichkeiten“](../assets/screenshots/umsaetze-verknuepfen-mehrdeutig-dark.png)

*Beide Umsätze nebeneinander; „Andere Möglichkeiten“ steht in der Spalte des Umsatzes, den sie ersetzen würden.*

![Ein aufgeklapptes erweitertes Paar](../assets/screenshots/umsaetze-verknuepfen-erweitert-dark.png)

*Unter „Erweitert“ passen nur Betrag und Abstand; diese Paare wählst du selbst.*

Paare, die du früher gelöst hast, schlägt die Suche wieder vor.

## Gelöschte

![Einstellungen, Gelöschte](../assets/screenshots/einstellungen-geloeschte-dark.png)

*Die gelöschten Umsätze, je Konto in der Reihenfolge der Seitenleiste.*

Löschst du einen Umsatz der Bank oder eines Imports, blendet MBM ihn nur aus (siehe [Buchungen erfassen, ändern und löschen](umsaetze.md#buchungen-erfassen-ändern-und-löschen)). Hier stehen alle diese
Umsätze, gruppiert nach Konto und je Konto der jüngste zuerst, mit Buchungstag, Zeitpunkt des
Löschens und Betrag. Ein Klick auf einen Umsatz öffnet seine Details, **Wiederherstellen** holt ihn
in Liste und Auswertungen zurück. Eine Buchung, die du selbst erfasst hast, ist nach dem Löschen
weg und steht hier nicht.

Sind es mehr als 20.000 gelöschte Umsätze, zeigt die Seite die neuesten 20.000 und sagt das in einem
Hinweis darüber.

Als [Mitglied](#rollen-und-rechte) siehst du nur die gelöschten Umsätze deiner Konten. **Wiederherstellen** braucht dort
die Stufe „Bearbeiten“, **Endgültig löschen** die Stufe „Verwalten“.

### Endgültig löschen

Ein gelöschter Umsatz bleibt mit allen Angaben gespeichert, damit ein erneuter Import ihn als
vorhanden erkennt und ein Abruf ihn nicht wiederbringt. Bei einem Umsatz aus einem
[CSV-Import](import.md) entfernt ihn der Papierkorb in seiner Zeile oder **Endgültig löschen** in
seinen Details ganz. Danach lässt er sich nicht mehr wiederherstellen. Importierst du
eine Datei, die ihn enthält, noch einmal, oder liefert ihn die Bank bei einem Abruf, kommt er als
neuer Umsatz wieder. Am Kontostand ändert das nichts, denn ein gelöschter Umsatz zählt schon nicht
mehr.

Umsätze von der Bank lassen sich nicht endgültig löschen: Der nächste Abruf brächte sie wieder.

## Profil

![Einstellungen, Profil](../assets/screenshots/einstellungen-profil-dark.png)

*Deine Anmeldung mit Passwort, Authenticator und Passkeys, deine Geräte und die Darstellung, getrennt für Browser, iOS und macOS.*

**Passwort ändern** und **Authenticator wechseln** bestätigst du mit deinem Passwort und einem Code
aus der Authenticator-App. Deine Bankzugänge bleiben dabei erhalten, deine anderen Sitzungen werden
beendet. Der bisherige Authenticator gilt, bis du den neuen bestätigt hast.

Hast du dein Telefon nicht zur Hand, wechselst du den Authenticator mit Passwort und
[Wiederherstellungsschlüssel](../sicherheit.md#zugang-wiederherstellen).

### Passkeys

Ein **Passkey** öffnet MBM wie dein Passwort, ohne Code: ein Fingertipp oder ein Blick (Face ID,
Touch ID, Windows Hello) oder ein Sicherheitsschlüssel. Er ersetzt Passwort und Code beim Anmelden,
beim Entsperren und beim Bestätigen. Die Liste zeigt je Passkey den Namen, wann du ihn angelegt und
zuletzt benutzt hast.

**Passkey hinzufügen** fragt nach einem Namen (vorgeschlagen ist das Gerät, etwa „iPhone“), deinem
Passwort und einem Code. Danach fragt dein Gerät zweimal nach: einmal zum Anlegen, einmal zum Prüfen.
Mit dem Stift benennst du einen Passkey um, mit dem Papierkorb entfernst du ihn. Im Gerät selbst
bleibt er, bis du ihn dort löschst. Ist es dein letzter, weist MBM darauf hin: Danach meldest du dich
wieder mit Passwort und Code an. Gilt das Passwort nur im Heimnetz (`passwordNetworks`), kommst du dann von
außerhalb nicht mehr hinein.

- **Lege zwei an**, etwa auf Telefon und Rechner: Geht einer verloren, kommst du mit dem anderen
  hinein.
- Der Passkey muss die Erweiterung **PRF** können, denn aus ihr entsteht der Schlüssel zu deinen
  Daten. Aktuelle Geräte von Apple, Google und Microsoft, viele Passwort-Manager und
  Sicherheitsschlüssel können es, aber nicht jeder Anbieter. Kann er es nicht, meldet MBM das beim
  Anlegen. Lege den Passkey dann im Browser, im Schlüsselbund, auf dem Smartphone oder auf einem
  Sicherheitsschlüssel an. Den eben angelegten nutzt MBM nicht: Lösche ihn dort, wo er gespeichert
  wurde.
- Passkeys brauchen **HTTPS** (oder `localhost`). Sonst ist **Passkey hinzufügen** gesperrt.
- Ein **synchronisierter** Passkey (iCloud-Schlüsselbund, Passwort-Manager) gilt auf allen Geräten,
  die dieses Konto nutzen.
- Ein Passkey gilt nur unter der Adresse, unter der du ihn angelegt hast. Ist
  [`passwordNetworks`](../konfiguration.md#die-wichtigsten-einstellungen) gesetzt, legst du den ersten
  im Heimnetz an: Von außerhalb geht die Anmeldung dann nur mit Passkey.

Setzt ein Verwalter dein Passwort oder deinen Authenticator zurück, oder setzt du mit dem
Wiederherstellungsschlüssel ein neues Passwort, entfernt MBM deine Passkeys. Du legst sie danach neu
an.

**Maximale Breite** legt fest, wie breit die Seite auf einem breiten Bildschirm höchstens wird:
Standard sind 1460 Pixel, dazu 1760, 2080 und 2400 Pixel oder die volle Breite des Fensters. Die
Seite steht in der Mitte; auf dem Handy und in schmalen Fenstern ändert die Einstellung nichts.

**Technische Werte zeigen** blendet in den [Details eines Umsatzes](umsaetze.md#technische-werte)
den Abschnitt „Technische Werte“ ein. Der Schalter ist anfangs aus und gilt wie die Darstellung je
Geräteklasse.

**Aufgelöste Konten zeigen** gibt es nur für die Geräteklasse **iOS**: Die
[App für iPhone und iPad](ios-app.md#darstellung-und-aufgelöste-konten) blendet aufgelöste Konten und
Kontogruppen, in denen alle Konten aufgelöst sind, sonst aus.

Unter **Meine Geräte** stehen deine angemeldeten Browser und Apps. Eine gekoppelte App bleibt
angemeldet, bis du sie dort abmeldest.

**App koppeln (iOS)** verbindet die [App für iPhone und iPad](ios-app.md) mit deinem Server: Du gibst dem
Gerät einen Namen und bestätigst mit dem Code deiner Authenticator-App oder deinem Passkey. MBM zeigt dann
einen QR-Code, den du in der App scannst, darunter denselben Code zum Eintippen. Er gilt fünf Minuten und für
ein Gerät; die Restzeit steht daneben. Sobald das Gerät gekoppelt ist, meldet der Web-Client es. Hast du MBM
über `http://` geöffnet, warnt ein Hinweis: Auch die App würde sich dann unverschlüsselt verbinden.

Browser und Apps sperren sich nach einer Weile ohne Eingabe (Standard: 10 Minuten, siehe
[Sperren](../sicherheit.md#sperren)). Dein Passwort öffnet sie wieder.

## Benutzer

![Einstellungen, Benutzer](../assets/screenshots/einstellungen-benutzer-dark.png)

*Alle Benutzer mit ihrer Rolle, bei Mitgliedern mit der Zahl ihrer Konten. Deine eigene Zeile führt in dein Profil.*

Ein [Verwalter](#rollen-und-rechte) kann weitere Benutzer anlegen und entfernen, ihre Rechte ändern, das Passwort
oder den Authenticator eines anderen zurücksetzen und dessen Geräte abmelden. Du bestätigst das jedes Mal mit dem Code
deiner Authenticator-App oder deinem Passwort, oder mit deinem Passkey. Setzt du Passwort oder
Authenticator eines anderen zurück, entfernt MBM auch seine Passkeys. Jedes Passwort öffnet die ganze
Datenbank; deshalb sind mindestens 12 Zeichen Pflicht. Einen Benutzer entfernst du erst, wenn keine
Überweisung von ihm mehr läuft.

Beim Anlegen wählst du gleich Rolle und Konten. Ohne andere Wahl ist ein neuer Benutzer **Mitglied** und sieht noch
kein Konto.

!!! note "Passwort zurückgesetzt"
    Setzt ein Verwalter dein Passwort zurück (oder du mit dem Wiederherstellungsschlüssel),
    gibst du danach Anmeldename und PIN deiner Bank neu ein. Sie waren mit einem Schlüssel aus
    deinem alten Passwort verschlüsselt. Konten und Umsätze bleiben.

### Rollen und Rechte

Jeder Benutzer ist **Verwalter** oder **Mitglied**. Verwalter sehen und dürfen alles, auf allen Konten. Ein Mitglied
sieht nur die Konten, für die es Zugriff hat; je Konto gilt eine von drei Stufen. Jede schließt die vorige ein:

| Stufe | Erlaubt |
|---|---|
| **Kein Zugriff** | Das Konto gibt es für das Mitglied nicht. |
| **Ansehen** | Saldo, Umsätze, Aufträge, Überweisungen und Auswertungen; eigener Name, eigenes Symbol und Platz im eigenen Kontenbaum; Umsätze als gelesen oder neu markieren; mit eigener Bank-Anmeldung abrufen |
| **Bearbeiten** | dazu Kategorien zuordnen, Buchungen erfassen, ändern und löschen, Gegenbuchungen, Herkunft von Zahlungen, CSV-Import; mit eigener Bank-Anmeldung überweisen und Aufträge ändern |
| **Verwalten** | dazu Infos und Anfangssaldo des Kontos ändern, Saldo abgleichen, Umsätze endgültig löschen, das Konto auflösen, vom Bankzugang lösen oder löschen |

![Der Dialog „Rechte von Sam“ mit der Rolle und einer Stufe je Konto](../assets/screenshots/einstellungen-rechte-dark.png)

*Sam ist Mitglied und hat je Konto eine eigene Stufe. „Verschieden“ steht an Gruppen, deren Konten nicht dieselbe haben.*

Die Rechte vergibst du als Verwalter an zwei Stellen:

- **Je Benutzer:** **Einstellungen → Benutzer → Rechte …** zeigt die Rolle und alle Konten. Wählst du eine Stufe
  an einer deiner Kontogruppen, bekommen sie alle Konten darin. Ein Konto, das später in die Gruppe kommt, ist nicht
  dabei.
- **Je Konto:** **Zugriff …** im Menü eines Kontos zeigt, welches Mitglied dort was darf.

Jede Änderung bestätigst du mit Code oder Passkey. Sie wirkt sofort, auch in offenen Fenstern, und steht im
[Protokoll](#protokoll).

**Was nur Verwalter ändern:** Kategorien, Regeln, Importformate,
gespeicherte Empfänger, Benutzer und System. Mitglieder ordnen die vorhandenen Kategorien zu und importieren mit den
vorhandenen Formaten. Auch einen Bankzugang umbenennen oder entfernen kann nur ein Verwalter.

**Was jeder für sich hat:** Kontogruppen, die Reihenfolge im Kontenbaum und Name, Symbol und Farbe jedes Kontos. Andere
sehen davon nichts (siehe [Konten ordnen](konten.md#konten-ordnen)). Ein neuer Benutzer beginnt ohne Gruppen.

**Was Mitglieder sonst bemerken:**

- **Summen** in Übersicht, Verlauf, Prognose und Kategorien zählen nur ihre Konten. Zwei Benutzer sehen deshalb
  unter „Alle Konten“ verschiedene Beträge.
- **Gegenbuchung in einem Konto ohne Zugriff:** In den Details steht nur „in einem Konto ohne Zugriff“, ohne Namen und
  Betrag. Verknüpfen und Lösen braucht „Bearbeiten“ auf beiden Konten, ebenso das Löschen eines Umsatzes mit
  Gegenbuchung.
- **Eigene Konten:** Wer als Mitglied ein Konto anlegt oder von der Bank übernimmt, bekommt dafür „Verwalten“. Andere
  Mitglieder sehen es erst, wenn ein Verwalter ihnen Zugriff gibt.
- **Neue Umsätze:** Gibst du ein Konto frei, gelten seine vorhandenen Umsätze für das Mitglied als gelesen.

**Was nicht geht:** Der letzte Verwalter bleibt Verwalter und lässt sich nicht entfernen. Deine eigenen Rechte ändert
ein anderer Verwalter. Läuft gerade eine Überweisung eines Mitglieds, lässt sich ihm das Recht dafür auf diesem Konto
nicht nehmen.

!!! warning "Rechte sind keine Verschlüsselung"
    Die Rechte regeln, was MBM zeigt und zulässt. Das Passwort eines Mitglieds öffnet trotzdem die ganze Datenbank,
    wenn jemand an ihre Dateien kommt. Mehr unter [Sicherheit](../sicherheit.md#rollen-und-rechte).

## System

![Einstellungen, System](../assets/screenshots/einstellungen-system-dark.png)

*Der Wiederherstellungsschlüssel, die Sicherungen, wie der Server diese Verbindung sieht, und die Sperre für alle.*

Diesen Bereich haben nur [Verwalter](#rollen-und-rechte). MBM für alle sperren kann jeder, mit ++l++.

Es gibt **einen Wiederherstellungsschlüssel für die ganze Installation**. Ein neuer Schlüssel macht
den alten für alle ungültig; du bestätigst ihn mit Passwort und Code. Bewahre ihn wie den ersten
getrennt vom Backup auf. Mehr unter [Sicherheit](../sicherheit.md).

**Sicherung** zeigt die vorhandenen Sicherungen mit Zeit und Größe. **Jetzt sichern** kopiert Datenbank und
Schlüsselspeicher verschlüsselt ins Datenverzeichnis des Servers, ohne MBM anzuhalten. In den Browser kommt
davon nichts. Von selbst sichert MBM alle 24 Stunden. Oben rechts steht der Abstand; du änderst ihn mit
[`backupHours`](../konfiguration.md#die-wichtigsten-einstellungen) oder schaltest die automatische Sicherung
dort ab. Es bleiben die letzten 7, wenn du
nichts anderes einstellst. Eine Sicherung öffnen die Passwörter, Passkeys und der
Wiederherstellungsschlüssel, die beim Sichern galten. Kopiere die Sicherungen auch auf ein anderes Gerät.
Wie das geht und wie du eine Sicherung zurückspielst, steht unter
[Technische Details](../operations.md#backup).

**Diese Verbindung** zeigt die Adresse, von der der Server deinen Browser sieht, und was von dort
geht. Ist [`passwordNetworks`](../konfiguration.md#die-wichtigsten-einstellungen) nicht gesetzt,
gehen Passwort und Code von überall. Sonst heißt es **Intern** (Passwort, Code und
Wiederherstellungsschlüssel gehen) oder **Extern** (nur Passkey). So prüfst du den Reverse Proxy:
einmal von zu Hause, einmal über das Mobilfunknetz. Steht dort die Adresse des Proxys statt deiner
eigenen, stimmt `trustProxy` nicht ([Hinter dem Reverse Proxy](../konfiguration.md#hinter-dem-reverse-proxy)).

## Protokoll

![Einstellungen, Protokoll](../assets/screenshots/einstellungen-protokoll-dark.png)

*Die letzten 200 Einträge mit Zeit und Benutzer, bei Umsätzen mit jeder Änderung; oben die
Aufbewahrung.*

Hier stehen Anmeldungen, Entsperren, angelegte Benutzer und Geräte, Importe und mehr. Auch
fehlgeschlagene Anmeldungen und Bestätigungen stehen hier. Dazu kommt jedes Löschen: von Konten,
Bankzugängen, Kategorien, Regeln, Kontogruppen, Importformaten, Umsätzen, gespeicherten Empfängern
und Einträgen im Verlauf der Überweisungen. Die Karten der Übersicht zählen als Ansicht und
erscheinen nicht.

Konten nennt das Protokoll mit dem Namen, den du ihnen gegeben hast, und ihrem
[Ident](konten.md#name-und-ident), etwa „Bargeld (7320703716)“. So bleibt klar, welches Konto gemeint ist, auch wenn
zwei gleich heißen.

Verwalter sehen alle Einträge, [Mitglieder](#rollen-und-rechte) hier nur ihre eigenen. In den Details eines Umsatzes sehen
Mitglieder auch, was andere an ihm geändert haben.

### Änderungen an Umsätzen

Was an Umsätzen geschieht, kannst du hier nachvollziehen: erfassen, ändern, löschen,
wiederherstellen und endgültig löschen, eigene Texte, Kategorien, Gegenbuchungen und Verknüpfungen,
Herkunft von Zahlungen und **Regeln anwenden**. Unter dem Eintrag steht jeder betroffene Umsatz mit
Konto, Tag, Betrag und Gegenseite, darunter jedes geänderte Feld mit altem und neuem Wert, etwa
„Kategorie: – → Lebensmittel“. Ein neu erfasster Umsatz zeigt alle seine Werte. Was eine Änderung
nach sich zieht, steht mit dabei: Änderst du den Betrag einer Buchung mit Gegenbuchung, steht auch
die Gegenbuchung im Eintrag.

Ein Klick auf einen Umsatz öffnet ihn in der Liste seines Kontos mit den Details. Ein gelöschter
Umsatz trägt den Vermerk **gelöscht** und öffnet nur die Details; ein endgültig gelöschter bleibt
lesbar, aber ohne Link. Nennt ein Eintrag mehr als fünf Umsätze, zeigt **Alle … Datensätze zeigen**
den Rest. Bei **Regeln anwenden** stehen nur die Umsätze, die sich dabei geändert haben.

Ein CSV-Import verweist auf den Import unter **Importe**. Abrufe von der Bank nennen keine einzelnen
Umsätze. Suchen, Texte von Regeln und Geheimnisse stehen nie im Protokoll. Ältere Einträge aus der
Zeit vor dieser Funktion haben keine Änderungen, sie nennen nur, was betroffen war.

Alle Einträge zu einem Umsatz siehst du auch in seinen [Details](umsaetze.md#details-eines-umsatzes).

### Aufbewahrung

Unter **Einträge aufbewahren** legst du fest, wie lange MBM das Protokoll behält: 3 oder 6 Monate,
1, 2, 5 oder 10 Jahre, oder **unbegrenzt** (Vorgabe). Die Einstellung gilt für alle Benutzer; nur
Verwalter sehen und ändern sie, mit Passwort oder Passkey. Vorher nennt MBM, wie viele Einträge dabei sofort
gelöscht werden. Danach räumt MBM beim Entsperren und einmal am Tag auf. Die Änderung steht selbst
im Protokoll.

## Versionen

![Einstellungen, Versionen](../assets/screenshots/einstellungen-versionen-dark.png)

*Server, Web-Client und Konnektoren mit ihren Versionen, darunter die Laufzeit.*

Unter **Module** stehen der Server, der Web-Client, der FinTS-Konnektor und der
Enable-Banking-Konnektor. Bei jedem Konnektor siehst du, ob er im Server eingebettet ist
(Image `mbm-server-full`) oder als eigener Dienst läuft. Ein gelber Punkt zeigt ein Problem: Der
Konnektor antwortet nicht, oder für den FinTS-Konnektor ist keine
[Produkt-ID](../konfiguration.md#fints-produkt-id) eingetragen. Solange das so ist, ruft MBM bei
dieser Art von Bankzugang nichts ab. Ein grauer Punkt heißt: Der Konnektor ist nicht eingerichtet.

Zeigt dein Browserfenster noch eine ältere Oberfläche, als der Server ausliefert, steht beim
Web-Client **veraltet**. Ein Klick auf den Pfeil daneben lädt die neue Oberfläche.

Unter **Laufzeit** stehen die Versionen von Node.js, SQLite und SQLite3 Multiple Ciphers, das die
Datenbank verschlüsselt, dazu die letzte Migration der Datenbank.

**Versionen kopieren** legt alles als Text in die Zwischenablage, etwa für eine Fehlermeldung. Der
Text enthält nur Versionen, keine Bank- oder Personendaten.
