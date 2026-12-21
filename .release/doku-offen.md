<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- iOS-App: IBAN steht in den Umsätzen eines Kontos als Untertitel direkt unter dem Kontonamen, über der Suchleiste; die Karte zeigt nur noch den Saldo (Bild ios-umsaetze-dark, falls es ein Konto zeigt)
- iOS-App: Umsätze eines Kontos oder einer Gruppe zeigen den Saldoverlauf als Balken (Bild ios-umsaetze-dark)
- iOS-App: Saldo-Balken in den Umsätzen haben eine Mindestbreite, lassen sich seitlich scrollen und folgen dem Zeitraum der Liste, bei 12 Monaten und Alle je Monat (Bild ios-umsaetze-dark)
- iOS-App: Kontenliste zeigt die IBAN unter dem Kontonamen (Bild ios-konten-dark)
- iOS-App: Kontogruppen in der Kontenliste so groß geschrieben wie die Kontonamen (Bild ios-konten-dark)
- iOS-App: Darstellung (Wie System, Dunkel, Hell) lässt sich in der App unter „Gerät und Verbindung“ wählen, nicht mehr nur im Web-Client (guide/ios-app.md, Absatz „Darstellung und Beträge beim Start ausblenden“)
- iOS-App: aufgelöste Konten und Gruppen mit nur aufgelösten Konten sind ausgeblendet, Schalter „Aufgelöste Konten zeigen“ im Blatt „Gerät“ und im Web-Client unter Profil, Geräteklasse iOS (guide/ios-app.md, guide/einstellungen.md, fixtures.ts: `showClosedAccounts` in den Einstellungen des Profils)
