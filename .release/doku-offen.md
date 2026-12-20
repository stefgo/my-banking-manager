<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- iOS-App: Nach dem QR-Scan Adresse bestätigen, „Adresse ändern“ bei nicht erreichbarem Server; Hinweis zur öffentlichen Adresse (guide/ios-app.md, Koppeln)
- iOS-App: Saldodiagramm mit Achsen (Datum unten, Euro rechts) und etwas höher (Bilder ios-uebersicht, ios-umsaetze)
- iOS-App: Karte „Kontogruppen“ zweizeilig (Name oben, darunter Anzahl Konten und Saldo), Untergruppen kleiner und höchstens zwei Stufen eingerückt (Bild ios-uebersicht)
- iOS-App: Übersichtskarten mit den Einstellungen aus dem Web-Client (mehrere Konten und Gruppen, Titel aus der Auswahl, Kontogruppen-Filter, Termine mit Untergruppen), Saldokarte mit Prognose und Legende (guide/ios-app.md, Bild ios-uebersicht)
- iOS-App: Umsatz- und Kontozeile mit Betrag bzw. Saldo in eigener letzter Zeile, Name und Verwendungszweck in voller Breite, Kontoname links neben dem Betrag (Bilder ios-umsaetze, ios-konten, ios-uebersicht falls Umsätze sichtbar)
- iOS-App: Tab „Umsätze“ entfällt, Umsätze nur noch je Konto oder Gruppe über den Tab „Konten“; Zahl der ungelesenen Umsätze jetzt am Tab „Konten“ (guide/ios-app.md, Tabelle der Tabs; Bild ios-umsaetze über Konten aufnehmen, clients/apple/README.md)
- iOS-App: Kontenliste ohne „Alle Konten“; jede Gruppe ein eigener Abschnitt mit Pfad („Privat › Alltag“) und Saldo, Konten ohne Einrückung (guide/ios-app.md, Bild ios-konten)
- iOS-App: Schalter „Mit Face ID entsperren“ (Gerät, Anmelden, Sperrseite), Passwort im Schlüsselbund nur mit Face ID; Sperrseite mit Knopf „Mit Face ID entsperren“ (guide/ios-app.md, Abschnitt Sperren und Sicherheit)
- iOS-App: Karten „Demnächst“ und „Termine“ zweizeilig wie „Kontogruppen“ (Titel oben, darunter Datum · Konto bzw. Besitzer und Betrag), Texte brechen um statt abgeschnitten zu werden (Bild ios-uebersicht)
- Übersicht: Karten füllen frühere Lücken (grid-auto-flow dense), sichtbare Reihenfolge kann von der gespeicherten abweichen (guide/uebersicht.md, Abschnitt Anordnen; Bild uebersicht)
