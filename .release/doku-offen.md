<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- iOS-App: Knopf „Konto abrufen“ oben rechts in den Umsätzen eines Bankkontos (guide/ios-app.md, Tabelle „Umsätze“; das Bild zeigt ein Offline-Konto und bleibt)
- iOS-App: Karten der Übersicht führen zu den Umsätzen, Titel mit Pfeil (guide/ios-app.md, Tabelle „Übersicht“; Bild ios-uebersicht-dark)
- iOS-App: Umsätze übernehmen Zeitraum und Filter der Karte (Filter antippen entfernt sie, Zahl und Summe darüber), neue Zeiträume „Dieser Monat“ und „Letzter Monat“ (guide/ios-app.md, Tabelle „Übersicht“ und „Umsätze“)
