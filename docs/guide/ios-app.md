# App für iPhone und iPad

!!! note "Vorschau"
    Die App ist neu. Sie zeigt deine Daten, überweist und verwaltet deine Aufträge. Buchungen von Hand
    folgen später; bis dahin machst du das im Web-Client. Einrichtung, Bankzugänge, Regeln und
    Einstellungen bleiben im Web-Client.

<div class="grid" markdown>

![Die Übersicht in der App](../assets/screenshots/ios-uebersicht-dark.png){ width="240" }
![Die Konten in der App](../assets/screenshots/ios-konten-dark.png){ width="240" }
![Die Umsätze in der App](../assets/screenshots/ios-umsaetze-dark.png){ width="240" }
![Eine Überweisung prüfen in der App](../assets/screenshots/ios-ueberweisen-dark.png){ width="240" }
![Die Aufträge in der App](../assets/screenshots/ios-auftraege-dark.png){ width="240" }

</div>

*Übersicht, Konten, die Umsätze eines Kontos, das Prüfen einer Überweisung und die Aufträge in der App, mit erfundenen Daten.*

Die App spricht nur mit deinem MBM-Server. Sie speichert keine Bankdaten: Im Schlüsselbund des iPhones
liegen nur die Adresse deines Servers, der Zugang dieses Geräts und dein Benutzername, geschützt mit Face ID.
Alles andere hält sie im Arbeitsspeicher, solange sie offen ist.

Auf dem iPad gilt dasselbe wie auf dem iPhone. Hat dein Gerät Touch ID statt Face ID, nennt die App überall Touch
ID.

## Was die App kann

Als [Mitglied](einstellungen.md#rollen-und-rechte) siehst du auch in der App nur deine Konten. Bei der Stufe „Ansehen“ zeigt
sie die Kategorie eines Umsatzes nur an. Rechte vergibst du im Web-Client.

| Bereich | Inhalt |
|---|---|
| **Übersicht** | Die Karten deiner [Übersicht](uebersicht.md) mit ihren Einstellungen aus dem Web-Client: mehrere Konten und Gruppen in einer Karte, der Filter der Kontogruppen und auf der Saldokarte die Prognose mit Legende. Auf dem iPhone stehen die Karten untereinander, auf dem iPad unter dem Saldo in zwei Spalten, bei sehr großer Schrift auch dort untereinander. Ein Tipp auf eine Karte öffnet [ihre Umsätze](#von-der-karte-zu-den-umsätzen). |
| **Konten** | Jede Gruppe ist ein eigener Abschnitt mit ihrem Pfad (etwa „Privat › Alltag“) und ihrem Saldo, darunter ihre Konten mit IBAN, der Kontostand neben dem Namen. Konten ohne Gruppe stehen unter **Ohne Gruppe**. Aufgelöste Konten sind [ausgeblendet](#darstellung-und-aufgelöste-konten). Ein Tipp auf eine Gruppe oder ein Konto öffnet die Umsätze, ein Wisch nach rechts ruft ein Konto ab. Die Zahl am Tab zeigt, wie viele Umsätze du noch nicht gelesen hast. |
| **Umsätze** eines Kontos oder einer Gruppe | Oben der Saldo und sein Verlauf als Linie, beide ohne vorgemerkte Umsätze, darunter die Umsätze nach Monaten mit dem Tag am Rand. An Tagen mit mehreren Umsätzen steht am letzten die Tagessumme, vorgemerkte haben oben einen eigenen Block. Bei einem Konto steht die IBAN unter dem Namen und neben dem Saldo, wann es zuletzt abgerufen wurde. Der Verlauf umfasst denselben Zeitraum wie die Liste. Bei **Letzte 12 Monate** und **Alle** steht stattdessen ein Balken je Monat für den Durchschnitt seiner Tagessalden, ein angeschnittener Monat ist blasser; passen nicht alle auf den Bildschirm, wischst du seitlich zu den älteren. Das Suchfeld oben sucht wie im Web-Client, auch mit Angaben wie `betrag:>100` (siehe [Suche](umsaetze.md)). Unter **Filter** wählst du den Zeitraum, auch **Dieser Monat** und **Letzter Monat**, und **Nur vorgemerkte**. Wirkt ein Filter, steht er über der Liste, zusammen mit Anzahl und Summe der Umsätze; ein Tipp darauf entfernt ihn. Bei einem Konto mit Bankzugang ruft der Knopf mit den zwei Pfeilen oben rechts genau dieses Konto ab. Schlägt das fehl, sagt die App, warum. Ein Wisch nach rechts markiert einen Umsatz als gelesen oder neu, ein Tipp zeigt die Details; dort ordnest du eine Kategorie zu. Lässt sich die Liste nicht laden, sagt die App das und bietet **Erneut versuchen** an. |
| **Überweisen** | Zwei Ansichten: **Überweisungen** mit **Neue Überweisung** und dem Verlauf, **Aufträge** mit deinen Daueraufträgen und Terminüberweisungen. Siehe [Überweisen](#überweisen) und [Aufträge](#aufträge). |

Oben links blendet das **Auge** alle Beträge aus. Oben rechts öffnet das Symbol mit den zwei Pfeilen
**Abrufen**; dort startet **Alle abrufen** den Abruf aller Konten. Während er läuft, steht über der Tableiste „Wird abgerufen …“. Verlangt die Bank eine Freigabe,
steht dort „Bitte in der TAN-App freigeben“. Wechselst du dafür in die App deiner Bank und kommst
innerhalb einer Minute zurück, geht es ohne Face ID weiter. Neue Umsätze erscheinen von selbst, wie im
Web-Client.

### Von der Karte zu den Umsätzen

Die Karten der Übersicht führen zu den Umsätzen ihres Kontos, ihrer Gruppe oder Auswahl. Ein Pfeil neben
dem Titel zeigt, dass du ihn antippen kannst. Steht eine Karte auf **Alle Konten**, umfasst die Liste alle
Konten.

| Karte | Tipp auf | Zeigt |
|---|---|---|
| **Saldo mit Verlauf** | die Karte | die Umsätze der Karte |
| **Kategorie im Monat** | die Karte | die Umsätze der Kategorie und ihrer Unterkategorien im Zeitraum der Karte |
| **Eingänge und Ausgaben** | den Titel oder **Saldo** | die Umsätze im Zeitraum der Karte, die in Auswertungen zählen (Filter **Auswertbar**); bei „Letzte …“ ohne vorgemerkte Umsätze mit einem Datum nach heute |
| | **Eingänge** oder **Ausgaben** | davon nur die Eingänge oder nur die Ausgaben |
| **Letzte Umsätze** | den Titel | alle Umsätze ohne Grenze beim Zeitraum, mit den Filtern der Karte |
| | einen Umsatz | seine Details |
| **Kontogruppen** | eine Gruppe, mit eingestellter Startgruppe auch den Titel | die Umsätze der Gruppe |
| **Demnächst** und **Termine** | den Titel | die Umsätze der Karte |
| | eine Zeile | die Umsätze des Kontos oder der Gruppe, zu der sie gehört |

Bringt die Karte einen Zeitraum mit, gilt er nur, bis du die Umsätze wieder verlässt. Den Zeitraum, den du
sonst unter **Filter** gewählt hast, merkt sich die App weiter.

### Überweisen

**Neue Überweisung** führt dich wie im [Web-Client](ueberweisen.md) durch drei Schritte:

1. **Erfassen:** Konto, Empfänger, IBAN, Betrag und Verwendungszweck. **Empfänger wählen** zeigt die
   Empfänger früherer Überweisungen und Abbuchungen, mit Suche nach Name oder IBAN. Wählst du unter **An**
   eines deiner eigenen Konten, wird daraus eine Umbuchung.
2. **Prüfen:** Die App fasst alles zusammen. Unter **Ausführung** wählst du, was deine Bank für das Konto
   anbietet: sofort, als Echtzeitüberweisung, zu einem Termin oder regelmäßig als Dauerauftrag. Ist die PIN
   nicht gespeichert, gibst du sie hier ein.
3. **Freigeben:** Du gibst die Überweisung in der App deiner Bank frei oder tippst die TAN ein. Passt der
   Name nicht zur IBAN, zeigt die App das vorher, und du entscheidest, ob du trotzdem überweist.

Liegt deine letzte Passworteingabe länger zurück (Standard 15 Minuten), fragt MBM vor dem Senden noch
einmal danach. Nutzt du [Mit Face ID entsperren](#mit-face-id-entsperren), genügt Face ID.

Schließt du die App, während eine Überweisung läuft, zeigt sie sie beim nächsten Öffnen wieder; auch
**Laufende Überweisung** führt zu ihr zurück. Im Verlauf öffnet ein Tipp die Details. **Erneut
überweisen** öffnet dort eine neue Überweisung mit denselben Angaben, etwa wenn die Bank eine abgelehnt hat.

### Aufträge

**Aufträge** zeigt je Konto deine Daueraufträge und Terminüberweisungen mit Turnus und der nächsten
Ausführung als Kalenderblatt. **Neuer Auftrag** legt einen an, das Symbol mit den zwei Pfeilen daneben holt den
Stand bei der Bank. In den Details stehen die nächsten Termine. Erlaubt es deine Bank, findest du dort auch **Ändern** und
**Löschen …**. Vor dem Senden zeigt die App jede Änderung mit altem und neuem Wert. Mehr dazu unter
[Aufträge](auftraege.md).

### Darstellung und aufgelöste Konten

Tippe oben rechts auf das Symbol mit der Person, dann öffnet sich **Gerät**. Dort stellst du ein:

- **Darstellung:** **Wie System**, **Dunkel** oder **Hell**.
- **Aufgelöste Konten zeigen:** Anfangs aus. Die App blendet dann aufgelöste Konten aus, ebenso
  Kontogruppen, in denen alle Konten aufgelöst sind, in der Kontenliste und auf der Karte
  „Kontogruppen“. Hast du für die Karte bestimmte Gruppen oder nur Gruppen mit aufgelösten Konten
  gewählt, zeigt sie diese trotzdem. Die Umsätze aufgelöster Konten bleiben in den Karten der
  Übersicht sichtbar.

Beides steht in deinem Profil und gilt für alle iPhones und iPads, auf denen du angemeldet bist. Du
findest es auch im Web-Client unter [Einstellungen → Profil](einstellungen.md#profil), Geräteklasse
**iOS**. Nur dort stellst du **Beträge beim Start ausblenden** für die App ein.

## Installieren

Die App steht nicht im App Store. Du baust sie selbst mit Xcode auf einem Mac und spielst sie über das
Kabel auf dein iPhone. Eine kostenlose Apple-ID genügt; die App läuft damit sieben Tage, danach spielst
du sie aus Xcode erneut auf. Die Anleitung steht in
[clients/apple/README.md](https://github.com/stefgo/my-banking-manager/blob/main/clients/apple/README.md).

Das iPhone muss deinen Server erreichen, über **HTTPS**. Ohne HTTPS geht es nur im Heimnetz, mit einer
lokalen Adresse wie `http://192.168.1.10:3040`.

### App und Server aktualisieren

App und Server musst du nicht gleichzeitig aktualisieren. Bringt ein neuer Server neue Felder oder Werte
mit, etwa ein neues Kontosymbol, zeigt die App deine Daten weiter an: Ein Symbol, das sie noch nicht
kennt, erscheint als Kreis, eine neue Art von Karte in der Übersicht lässt sie aus.

| Wann | Was die App zeigt | Weiter mit |
|---|---|---|
| Der Server bedient diese App nicht mehr | **App zu alt** | die App aus dem aktuellen Stand neu bauen und aufspielen |
| Die App ist neuer als der Server | oben in der Übersicht und unter **Gerät** den Hinweis, dass der Server älter ist | den Server aktualisieren; bis dahin läuft die App weiter, nur Neues geht noch nicht |

Welche Versionen laufen, steht unter **Gerät** in der Zeile **Version**, etwa „App 0.14.0 · Server
0.14.0“. Die App trägt die Version des Stands, aus dem du sie gebaut hast.

## Koppeln

Beim ersten Start fragt die App, mit welchem Server sie sich verbinden soll. Dafür gibt es drei Wege:

1. **QR-Code scannen:** Im Web-Client unter [Einstellungen → Profil](einstellungen.md#profil) bei
   **App koppeln (iOS)** einen QR-Code erzeugen, etwa mit dem Namen „iPhone“, und ihn in der App
   scannen.
2. **Adresse und Code eingeben:** Dasselbe von Hand, falls die Kamera nicht geht. Der Code steht unter dem
   QR-Code.
3. **Mit Passwort anmelden:** Server-Adresse, Name, Passwort und den Code aus der Authenticator-App
   eingeben. Das iPhone bekommt dann seinen eigenen Zugang.

Der QR-Code gilt fünf Minuten und nur für ein Gerät. Meldet die App, der Code sei schon verwendet, und du
warst das nicht, melde das neue Gerät im Web-Client unter **Meine Geräte** ab.

Nach dem Scan zeigt die App die Server-Adresse aus dem QR-Code und koppelt erst, wenn du bestätigst.
Erreicht das iPhone diese Adresse nicht, etwa weil der Web-Client über eine Adresse im Heimnetz oder
`localhost` läuft, tippst du auf **Adresse ändern** und gibst die Adresse ein, unter der das iPhone den
Server erreicht. Unterwegs ist das die öffentliche HTTPS-Adresse deines Servers.

Beginnt die Adresse mit `http://`, fragt die App vor dem Koppeln und Anmelden nach: Wer im selben Netz
mitliest, sieht dann dein Passwort, den Zugang des Geräts und deine Bankdaten. Nimm besser eine Adresse mit
`https://`.

Das iPhone steht danach im Web-Client unter **Meine Geräte**. Dort meldest du das iPhone auch wieder ab,
etwa wenn es verloren geht.

## Sperren

| Wann | Was die App zeigt | Weiter mit |
|---|---|---|
| Beim Start und nach mehr als einer Minute im Hintergrund | **MBM ist gesperrt** | Face ID oder Gerätecode |
| **10 Minuten** ohne Eingabe (wie im Browser) | **Sitzung gesperrt** | Passwort, bei Bedarf Code |
| Der Server ist gesperrt, etwa nach einem Neustart | **Server gesperrt** | Passwort, bei Bedarf Code |
| Das Gerät wurde im Web-Client abgemeldet | **Gerät abgemeldet** | **Neu koppeln** |

Im App-Umschalter zeigt die App nur ein Schloss, nie deine Daten. Unter dem Symbol oben rechts
(**Gerät und Verbindung**) sperrst du die App von Hand (**App sperren**) oder entkoppelst das iPhone
(**Gerät entkoppeln**): Dann meldet es sich beim Server ab und löscht Adresse und Zugang aus dem
Schlüsselbund.

Bei jeder Sperre verwirft die App alle Bankdaten aus dem Arbeitsspeicher und lädt sie nach dem Entsperren neu.
Nur die Darstellung, hell oder dunkel, behält sie für die Sperrseite.

Passkeys gehen in der App nicht, weil sie ohne Apple-Entwicklerprogramm nicht eingerichtet werden
können. Die App entsperrst du mit Face ID, die Sitzung mit deinem Passwort.

### Mit Face ID entsperren

Damit du bei **Sitzung gesperrt** und **Server gesperrt** nicht jedes Mal das Passwort tippst, kann die App
es im Schlüsselbund des iPhones ablegen, nur mit Face ID lesbar. Du schaltest **Mit Face ID entsperren**
unter **Gerät und Verbindung**, beim Anmelden mit Passwort oder auf der Sperrseite ein. Danach öffnet
Face ID Sitzung und Server ohne Tippen; klappt das einmal nicht, steht auf der Sperrseite der Knopf
**Mit Face ID entsperren**. Verlangt der Server beim Entsperren einen Code aus der Authenticator-App,
entsperrst du wie bisher mit Passwort und Code.

Hast du das Passwort im Web-Client geändert oder Face ID auf dem iPhone neu eingerichtet, passt das
abgelegte Passwort nicht mehr. Die App fragt dann einmal nach dem neuen Passwort. Schaltest du die
Funktion aus oder entkoppelst du das iPhone, löscht die App das Passwort aus dem Schlüsselbund.
