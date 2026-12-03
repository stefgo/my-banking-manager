# Einstellungen

Die Einstellungen (++g++ dann ++e++) haben zehn Bereiche.

| Bereich | Inhalt |
|---|---|
| **Konten** | Status der Kontoabfrage, Bankzugänge mit den Anmeldungen, Offline-Konten, BLZ-Verzeichnis. Siehe [Konten](konten.md). |
| **Regeln** | Die Regeln für Kategorien. Siehe [Kategorien und Regeln](kategorien-regeln.md#regeln). |
| **Importe** | Importformate anlegen und bearbeiten, alle CSV-Importe mit Rückgängig und **CSV importieren** für einen neuen Import. Siehe [CSV-Import](import.md). |
| **Verknüpfungen** | Wie viele Umsätze verknüpft sind, und **Umsätze verknüpfen** für vorhandene. Siehe [Verknüpfungen](#verknüpfungen). |
| **Gelöschte** | Alle gelöschten Umsätze nach Konto, mit **Wiederherstellen** und bei Importen **Endgültig löschen** |
| **Profil** | Was nur dich betrifft: Passwort, Authenticator, deine Geräte, Darstellung |
| **Benutzer** | Was andere betrifft: Benutzer anlegen und entfernen, ihnen beim Zugang helfen, ihre Geräte abmelden |
| **System** | Was alle betrifft: Wiederherstellungsschlüssel, MBM für alle sperren |
| **Protokoll** | Wer wann was getan hat |
| **Versionen** | Versionen aller Module, Zustand der Konnektoren, Laufzeit und Datenbankschema |

## Verknüpfungen

![Einstellungen, Verknüpfungen](../assets/screenshots/einstellungen-verknuepfungen-dark.png)

*Die Anzahl der Paare je Art.*

Der Reiter zeigt, wie viele Paare automatisch verknüpft, von Hand verknüpft und als Gegenbuchung angelegt sind.
„Umsätze“ öffnet sie in der Liste. Was eine Verknüpfung ist und was der Abruf selbst verknüpft, steht unter
[Umsätze verknüpfen](umsaetze.md#umsätze-verknüpfen).

**Umsätze verknüpfen** sucht unter den schon vorhandenen Umsätzen, mit denselben Merkmalen wie der Abruf:

1. **Auswahl:** Konten und Zeitraum. Es genügt, wenn eine Seite eines Paars darin liegt.
2. **Prüfen:** Alle gefundenen Paare, noch ist nichts verknüpft. Ein Klick auf eine Zeile zeigt beide Umsätze und
   das Merkmal, dazu Buchungstext, IBAN der Gegenseite und Kategorie. **Eindeutige** Paare sind vorausgewählt.
   Bei **mehrdeutigen** passen mehrere Umsätze; du wählst das richtige Paar. Die Zeile nennt, mit wie vielen anderen
   Paaren es einen Umsatz teilt. Aufgeklappt zeigt **Passt auch zu** diese Paare mit dem jeweils anderen Umsatz und
   dem Abstand in Tagen zum gemeinsamen, das nächste zuerst; dort wählst du auch gleich eins davon. Wählst du ein Paar, das einen Umsatz mit einem anderen gewählten teilt, wird das andere
   abgewählt, denn jeder Umsatz steht nur in einem. **Alle angezeigten** wählt jedes angezeigte Paar, das keinen
   Umsatz mit einem anderen angezeigten teilt. Grenzt du mehrdeutige Paare mit der Suche so ein, dass jedes allein
   steht, wählst du sie damit auf einmal. Die Suche versteht dieselbe [Syntax wie die
   Umsatzliste](umsaetze.md#suche) außer `ist:`. Jeder Suchbegriff gilt, wenn er auf einen der beiden
   Umsätze passt: `konto:giro konto:paypal` findet Paare zwischen diesen Konten, `-paypal` blendet
   jedes Paar aus, in dem PayPal vorkommt.
3. **Verknüpfen:** Kategorien und „neu“ ändern sich dadurch nicht. Hat sich seit der Prüfung etwas geändert,
   speichert MBM nichts und zeigt den neuen Stand.

![Der Schritt Prüfen mit eindeutigen und mehrdeutigen Paaren](../assets/screenshots/umsaetze-verknuepfen-dark.png)

*Eindeutige Paare sind vorausgewählt, bei mehrdeutigen wählst du.*

![Ein aufgeklapptes mehrdeutiges Paar mit „Passt auch zu“](../assets/screenshots/umsaetze-verknuepfen-mehrdeutig-dark.png)

*„Passt auch zu“ zeigt, welche Umsätze sonst noch passen und wie weit sie vom gemeinsamen entfernt liegen.*

Paare, die du früher gelöst hast, schlägt die Suche wieder vor.

## Gelöschte

![Einstellungen, Gelöschte](../assets/screenshots/einstellungen-geloeschte-dark.png)

*Die gelöschten Umsätze, je Konto in der Reihenfolge der Seitenleiste.*

Löschst du einen Umsatz der Bank, eines Imports oder eine Buchung, die MBM für PayPal ergänzt hat,
blendet MBM ihn nur aus (siehe [Buchungen erfassen, ändern und löschen](umsaetze.md#buchungen-erfassen-ändern-und-löschen)). Hier stehen alle diese
Umsätze, gruppiert nach Konto und je Konto der jüngste zuerst, mit Buchungstag, Zeitpunkt des
Löschens und Betrag. Ein Klick auf einen Umsatz öffnet seine Details, **Wiederherstellen** holt ihn
in Liste und Auswertungen zurück. Eine Buchung, die du selbst erfasst hast, ist nach dem Löschen
weg und steht hier nicht.

### Endgültig löschen

Ein gelöschter Umsatz bleibt mit allen Angaben gespeichert, damit ein erneuter Import ihn als
vorhanden erkennt und ein Abruf ihn nicht wiederbringt. Bei einem Umsatz aus einem
[CSV-Import](import.md) entfernt ihn der Papierkorb in seiner Zeile oder **Endgültig löschen** in
seinen Details ganz. Danach lässt er sich nicht mehr wiederherstellen. Importierst du
eine Datei, die ihn enthält, noch einmal, oder liefert ihn die Bank bei einem Abruf, kommt er als
neuer Umsatz wieder. Am Kontostand ändert das nichts, denn ein gelöschter Umsatz zählt schon nicht
mehr.

Umsätze von der Bank und solche, die MBM für PayPal ergänzt hat, lassen sich nicht endgültig
löschen: Der nächste Abruf brächte sie wieder. Bei einem PayPal-Konto geht es für einen
importierten Umsatz, solange die Buchung, die MBM für ihn ergänzt hat, nicht gelöscht ist. Löschst
du die Zahlung, löscht MBM die ergänzte Buchung mit; hast du diese einzeln wiederhergestellt, lösche
sie zuerst. Beim nächsten Abruf rechnet MBM die ergänzten Buchungen ohne den endgültig gelöschten
Umsatz.

## Profil

![Einstellungen, Profil](../assets/screenshots/einstellungen-profil-dark.png)

*Deine Anmeldung, deine Geräte und die Darstellung, getrennt für Browser und macOS.*

**Passwort ändern** und **Authenticator wechseln** bestätigst du mit deinem Passwort und einem Code
aus der Authenticator-App. Deine Bankzugänge bleiben dabei erhalten, deine anderen Sitzungen werden
beendet. Der bisherige Authenticator gilt, bis du den neuen bestätigt hast.

Hast du dein Telefon nicht zur Hand, wechselst du den Authenticator mit Passwort und
[Wiederherstellungsschlüssel](../sicherheit.md#zugang-wiederherstellen).

**Maximale Breite** legt fest, wie breit die Seite auf einem breiten Bildschirm höchstens wird:
Standard sind 1460 Pixel, dazu 1760, 2080 und 2400 Pixel oder die volle Breite des Fensters. Die
Seite steht in der Mitte; auf dem Handy und in schmalen Fenstern ändert die Einstellung nichts.

Unter **Meine Geräte** stehen deine angemeldeten Browser und Geräte-Tokens. Ein **Geräte-Token**
brauchst du für den künftigen macOS-Client. Es gilt, bis du es abmeldest.

## Benutzer

![Einstellungen, Benutzer](../assets/screenshots/einstellungen-benutzer-dark.png)

*Alle Benutzer. Deine eigene Zeile führt in dein Profil.*

Jeder Benutzer kann weitere Benutzer anlegen und entfernen, das Passwort oder den Authenticator
eines anderen zurücksetzen und dessen Geräte abmelden. Du bestätigst das jedes Mal mit dem Code
deiner Authenticator-App oder deinem Passwort. Jedes Passwort öffnet die ganze Datenbank; deshalb
sind mindestens 12 Zeichen Pflicht.

!!! note "Passwort zurückgesetzt"
    Setzt ein anderer Benutzer dein Passwort zurück (oder du mit dem Wiederherstellungsschlüssel),
    gibst du danach Anmeldename und PIN deiner Bank neu ein. Sie waren mit einem Schlüssel aus
    deinem alten Passwort verschlüsselt. Konten und Umsätze bleiben.

## System

![Einstellungen, System](../assets/screenshots/einstellungen-system-dark.png)

*Der Wiederherstellungsschlüssel und die Sperre für alle.*

Es gibt **einen Wiederherstellungsschlüssel für die ganze Installation**. Ein neuer Schlüssel macht
den alten für alle ungültig; du bestätigst ihn mit Passwort und Code. Bewahre ihn wie den ersten
getrennt vom Backup auf. Mehr unter [Sicherheit](../sicherheit.md).

## Protokoll

![Einstellungen, Protokoll](../assets/screenshots/einstellungen-protokoll-dark.png)

*Anmeldungen, Entsperren, angelegte Benutzer und Geräte, Importe und mehr, mit Zeit und Benutzer.*

Auch fehlgeschlagene Anmeldungen und Bestätigungen stehen hier.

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
