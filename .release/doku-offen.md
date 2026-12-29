<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Seitenleiste und Karte „Kontogruppen“ der Übersicht zeigen den gebuchten Saldo ohne vorgemerkte Umsätze (guide/umsaetze.md „Betrag im Kopf“, guide/konten.md „Kontostand“, guide/uebersicht.md; Bilder mit Seitenleiste und Übersicht neu, fixtures.ts unverändert)
- Vorgemerkte Umsätze der Bank stehen unter ihrer Wertstellung statt dem Buchungstag (guide/umsaetze.md, guide/konten.md Abschnitt VW Bank; keine Bilder, fixtures.ts unverändert)
