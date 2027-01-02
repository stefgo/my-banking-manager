<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Überweisen: Liste „An Konto“ (ab fünf Einträgen) zeigt den ganzen Gruppenpfad je Konto, links gekürzt, Suche findet Gruppen (guide/ueberweisen.md, Bild der Erfassung prüfen)
- Regelliste: „x Kategorien“ unter den Umsätzen entfällt, es bleiben „x verknüpft“ und „x angelegt“ (guide/kategorien-regeln.md „Zahlen in der Liste“, Bild der Regelliste; fixtures.ts ist angepasst)
- Regel ausführen, „Änderungen prüfen“: neuer Filter „Unverändert“ mit Umsätzen und ihrer heutigen Kategorie (guide/kategorien-regeln.md „Regeln ausführen“, Bild der Prüfung, falls vorhanden; fixtures.ts, falls die Vorschau dort vorkommt)
