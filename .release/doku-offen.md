<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Karten „Saldo mit Verlauf“ und „Termine“, Verlauf und Infos zeigen den gebuchten Saldo; die Prognose beginnt dort und zählt vorgemerkte Umsätze an ihrem Tag, im Dialog als „vorgemerkt“; iOS-App ebenso (guide/uebersicht.md Karten und Prognose, guide/umsaetze.md Tagessaldo, „Betrag im Kopf“ und Verlauf, guide/ios-app.md; Bilder uebersicht, umsaetze-verlauf, handy-uebersicht, karte-konten neu, fixtures.ts schon angepasst)
