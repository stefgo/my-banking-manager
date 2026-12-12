# Überweisen

Die Seite **Überweisen** ist zweigeteilt: Links stehen unter „Überweisung“ deine Konten als Knöpfe
untereinander, rechts unter „Historie“ der Verlauf aller Überweisungen. In schmalen Fenstern steht beides
untereinander. Ein Klick auf ein Konto öffnet eine neue Überweisung von diesem Konto. ++n++ oder
„Überweisen“ an einem Umsatz öffnen sie ebenfalls; dann wählst du das Konto im Formular. Läuft noch eine
deiner Überweisungen, holt **Laufende Überweisung** unter den Konten sie zurück. Überweisen kann jeder
Benutzer von den Konten, für die seine eigene Bank-Anmeldung das erlaubt.

![Die Seite Überweisen mit den Konten und dem Verlauf](../assets/screenshots/ueberweisen-dark.png)

*Der Verlauf zeigt die Überweisungen aller Benutzer mit Status, Konto und wer sie gestartet hat. Auch angelegte, geänderte und gelöschte Aufträge stehen hier, mit ihrer Art.*

Der Verlauf steht in Tagesgruppen wie die Umsätze („Heute“, „Gestern“, „Mittwoch, 18. November“). Jeder
Eintrag zeigt seinen Zustand als Punkt mit Text, etwa „Ausgeführt“, „Wartet auf die Freigabe“ oder
„Ausgang unbekannt“. Termine in der Zukunft tragen eine Datumskachel. Der Verlauf zeigt zuerst die 20
neuesten Einträge; **Mehr laden** holt jeweils 50 ältere dazu.
Ein Klick auf einen Eintrag öffnet seine Details. Bei einem abgeschlossenen Eintrag entfernt
**Aus Verlauf löschen** ihn aus dem Verlauf. Bei der Bank ändert sich dabei nichts. Laufende
Überweisungen lassen sich nicht löschen.

## Eine Überweisung in drei Schritten

![Das Formular einer neuen Überweisung](../assets/screenshots/ueberweisung-formular-dark.png)

*Erfassen: Empfänger, IBAN, Betrag und Zweck. Das Konto steht fest, wenn du es auf der Seite gewählt hast.*

1. **Erfassen:** Empfänger und IBAN eingeben (das Feld **Empfänger** schlägt beim Tippen deine
   Empfänger vor), Betrag und Verwendungszweck. Das Konto wählst du nur, wenn du das Formular nicht über
   einen Kontoknopf geöffnet hast. MBM prüft die IBAN sofort und nennt die Bank dazu.
   Unter **Ausführung** wählst du **Sofort**, **Echtzeit** (das Geld kommt in Sekunden an, auch am
   Wochenende), **Am Datum** (Terminüberweisung) oder **Regelmäßig** (Dauerauftrag), soweit deine
   Bank es für das Konto anbietet; mehr dazu unter [Aufträge](auftraege.md). Ein Satz unter der Wahl
   sagt, was sie bedeutet, etwa bei „Sofort“: meist am nächsten Bankarbeitstag beim Empfänger. Die IBAN
   steht in Festbreitenschrift, damit du sie leichter vergleichst.
2. **Prüfen:** Die Bank gleicht den Namen des Empfängers mit dem Konto ab
   (**Empfängerüberprüfung**). Passt er, geht es weiter. Weicht er ab, zeigt MBM den Namen, den
   die Bank kennt, und du entscheidest, ob du trotzdem überweist.
3. **Freigeben:** Du gibst die Überweisung in deiner Banking-App frei.

Liegt die letzte Passworteingabe länger zurück (Standard 15 Minuten), fragt MBM vorher noch
einmal dein Passwort ab. Die eigentliche Sicherung bleibt die Freigabe in der Banking-App.

!!! warning "Nichts wird automatisch wiederholt"
    Ist unklar, ob die Bank eine Überweisung ausgeführt hat (etwa weil die Verbindung abriss),
    zeigt MBM **„Ausgang unbekannt“** und sendet sie nicht noch einmal. Prüfe dann die Umsätze:
    Sobald ein Abruf die Buchung bringt, wird daraus „Ausgeführt“.

## Empfänger

Ausgeführte Empfänger merkt sich MBM. Dazu schlägt es Gegenseiten mit IBAN aus deinen Umsätzen
vor, etwa die Stadtwerke. In den Details eines Umsatzes startet „Überweisen an …“ eine
Überweisung an dieselbe Gegenseite.
