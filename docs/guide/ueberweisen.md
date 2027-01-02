# Überweisen

Die Seite **Überweisen** ist zweigeteilt: Links stehen deine Konten als Knöpfe untereinander, rechts
der Verlauf aller Überweisungen. In schmalen Fenstern steht beides
untereinander. Ein Klick auf ein Konto öffnet eine neue Überweisung von diesem Konto. ++n++ oder
„Überweisen“ an einem Umsatz öffnen sie ebenfalls; dann ist das erste Konto vorgewählt. Im Formular
wählst du jederzeit ein anderes. Läuft noch eine
deiner Überweisungen, holt **Laufende Überweisung** unter den Konten sie zurück. Überweisen kann jeder
Benutzer von den Konten, für die seine eigene Bank-Anmeldung das erlaubt. Mitglieder brauchen für das Konto außerdem die
Stufe [„Bearbeiten“](einstellungen.md#rollen-und-rechte).

![Die Seite Überweisen mit den Konten und dem Verlauf](../assets/screenshots/ueberweisen-dark.png)

*Der Verlauf zeigt die Überweisungen aller Benutzer von den Konten, die du siehst, mit Status, Konto und wer sie gestartet hat. Auch angelegte, geänderte und gelöschte Aufträge stehen hier, mit ihrer Art.*

Der Verlauf ist wie die Umsätze nach Monaten gegliedert, am Rand steht der Tag, an dem die Überweisung gestartet
wurde. Jeder Eintrag zeigt seinen Zustand als Punkt mit Text, etwa „Ausgeführt“, „Wartet auf die Freigabe“ oder
„Ausgang unbekannt“. Bei einem Termin steht der Tag der Ausführung in der Zeile. Der Verlauf zeigt zuerst die 20
neuesten Einträge; **Mehr laden** holt jeweils 50 ältere dazu.
Ein Klick auf einen Eintrag öffnet seine Details; Meldung, Referenz und Auftragsnummer der Bank stehen dort unter
**Angaben der Bank**. Bei einem abgeschlossenen Eintrag entfernt
**Aus Verlauf löschen** ihn aus dem Verlauf. Bei der Bank ändert sich dabei nichts. Laufende
Überweisungen lassen sich nicht löschen.

## Suchen und filtern

Das Suchfeld über dem Verlauf versteht dieselbe [Suche](umsaetze.md#suche) wie die Umsätze, etwa `miete`, `>50` oder
`datum:vormonat`. `gegenseite:` meint den Empfänger, `datum:` den Tag, an dem die Überweisung gestartet wurde. Ein Wort ohne
Feld findet auch den Status, die Art eines Auftrags und wer die Überweisung gestartet hat. `kategorie:`, `mandat:`, `ist:`,
`herkunft:` und `regel:` gibt es nur bei den Umsätzen.

Darunter stehen drei Filter:

- **Konto:** ein oder mehrere Konten und Kontogruppen.
- **Status:** einer oder mehrere, etwa „Ausgeführt“ und „Abgelehnt“. „Läuft noch“ fasst alles zusammen, was noch gesendet
  wird oder auf deine Bestätigung oder Freigabe wartet.
- **Zeitraum:** wie bei den Umsätzen. Ein Datum in der Suche ersetzt ihn, und **Benutzerdefiniert …** trägt deinen Zeitraum
  ins Suchfeld ein.

Mit dem **×** nimmst du einen Filter zurück. Sobald du suchst oder filterst, lädt MBM auch die älteren Überweisungen.

Hast du mehrere Konten zum Überweisen, steht links über ihnen ein eigener Filter. Er bestimmt nur, welche Konten dort als
Knöpfe stehen. Im Formular wählst du weiter aus allen.

Die Filter speichert MBM in deinem Profil auf dem Server, sie gelten also in jedem Browser. Die Suche, auch mit einem eigenen
Zeitraum, ist beim Verlassen der Seite wieder leer.

## Eine Überweisung in drei Schritten

![Das Formular einer neuen Überweisung](../assets/screenshots/ueberweisung-formular-dark.png)

*Erfassen: Von Konto, An Konto, Empfänger, IBAN, Betrag und Zweck. Ausführung und PIN folgen beim Prüfen.*

1. **Erfassen:** Unter **Von Konto** wählst du das Konto, von dem das Geld abgeht, unter **An Konto**
   das Ziel. Bei mehr als vier Konten stehen sie in einer Liste zum Suchen statt als Kacheln. Unter **An Konto**
   nennt die Liste jedes Konto mit allen Gruppen, in denen es liegt, etwa „Privat › Sparen › Tagesgeld“. Ist
   der Pfad zu lang, wird er links gekürzt. Die Suche findet auch Gruppennamen.
   Vorgewählt ist **Überweisung**, an einen Empfänger deiner Wahl: Empfänger und IBAN eingeben (das
   Feld **Empfänger** schlägt beim Tippen deine Empfänger vor), Betrag und Verwendungszweck. MBM prüft
   die IBAN sofort und nennt die Bank dazu. Wählst du unter **An Konto** eines deiner eigenen Konten,
   wird daraus eine [Umbuchung](#umbuchung).
2. **Prüfen:** MBM fasst die Überweisung zusammen, der Betrag steht groß beim Empfänger. Darunter wählst du die **Ausführung**: **Sofort**
   (meist am nächsten Bankarbeitstag beim Empfänger), **Echtzeit** (das Geld kommt in Sekunden an, auch
   am Wochenende), **Am Datum** (Terminüberweisung) oder **Regelmäßig** (Dauerauftrag), soweit deine
   Bank es für das Konto anbietet; mehr dazu unter [Aufträge](auftraege.md). Speichert die
   Bank-Anmeldung die PIN nicht, gibst du sie hier ein; ++enter++ im PIN-Feld sendet. Die IBAN steht in
   Festbreitenschrift, damit du sie leichter vergleichst. Dann gleicht die Bank den Namen des
   Empfängers mit dem Konto ab (**Empfängerüberprüfung**). Passt er, geht es weiter. Weicht er ab,
   zeigt MBM den Namen, den die Bank kennt, und du entscheidest, ob du trotzdem überweist.
3. **Freigeben:** Du gibst die Überweisung in deiner Banking-App frei.

Hat die Bank eine Überweisung mit **Sofort** oder **Echtzeit** ausgeführt, ruft MBM das Konto gleich
danach ab, für den neuen Saldo und die Buchung. Das gilt nur für Bankzugänge, die bei **Alle abrufen**
mitgehen; einen Zugang, den du [daraus herausgenommen](konten.md#bankzugang-einrichten) hast, etwa weil
er bei jedem Abruf eine Freigabe verlangt, ruft MBM nicht von selbst ab.

Solange die Überweisung auf deine Freigabe wartet, kannst du sie **abbrechen**. Bei einer Freigabe in der App
fragt MBM die Bank dann ein letztes Mal, das kann einige Sekunden dauern. Hast du inzwischen freigegeben, steht
die Überweisung als „Ausgeführt“ da, sonst als abgebrochen. Kommt auf diese Frage keine klare Antwort, ist der
Ausgang unbekannt.

Liegt die letzte Passworteingabe länger zurück (Standard 15 Minuten), fragt MBM vorher noch
einmal dein Passwort oder deinen [Passkey](einstellungen.md#passkeys) ab. Die eigentliche Sicherung
bleibt die Freigabe in der Banking-App.

### Umbuchung

Eine Umbuchung geht auf ein anderes deiner Konten, etwa die Sparrate vom Girokonto aufs Tagesgeld.
**An Konto** zeigt dafür deine Bankkonten in der Reihenfolge der Kontoübersicht. Konten ohne IBAN
(Kreditkarte, PayPal) und Konten ohne Bank-Anmeldung fehlen in der Liste. Die IBAN fällt weg, und
**Empfänger** ist mit dem Kontoinhaber vorbelegt, den die Bank beim Abruf meldet; meldet sie keinen,
mit dem Namen, den du zuletzt für diese IBAN verwendet hast. Den Namen kannst du ändern. Auch eine
Umbuchung kann zu einem Termin oder regelmäßig laufen. Zurück zu einer normalen Überweisung kommst du
mit **Überweisung** unter **An Konto**.

!!! warning "Nichts wird automatisch wiederholt"
    Ist unklar, ob die Bank eine Überweisung ausgeführt hat (etwa weil die Verbindung abriss),
    zeigt MBM **„Ausgang unbekannt“** und sendet sie nicht noch einmal. Prüfe dann die Umsätze:
    Sobald ein Abruf die Buchung bringt, wird daraus „Ausgeführt“.

**Die Buchung hat das letzte Wort.** Kommt zu einer abgebrochenen, abgelehnten oder nicht gesendeten
Überweisung doch die Buchung, gilt sie als ausgeführt. Dasselbe gilt für einen neuen Auftrag, den die Bank in
ihrer Liste führt. Verlauf und Aktivitätsprotokoll nennen die Berichtigung.

## Empfänger

Ausgeführte Empfänger merkt sich MBM. Dazu schlägt es Gegenseiten mit IBAN aus deinen Umsätzen
vor, etwa die Stadtwerke. Die gespeicherten Empfänger gelten für alle; löschen kann sie nur ein Verwalter, und Mitglieder
sehen nur die, die in ihren Konten vorkommen. In den Details eines Umsatzes startet „Überweisen an …“ eine
Überweisung an dieselbe Gegenseite.
