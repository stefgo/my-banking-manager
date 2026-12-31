<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Umsätze: „Alle als gelesen markieren“ auch im Menü einer Kontogruppe, samt Untergruppen (guide/umsaetze.md, Neue Umsätze)
- Einstellungen → Verknüpfungen: Zeile „Ohne Regel“ entfernt, „Automatisch verknüpft“ heißt „Per Regel oder Suche verknüpft“ (guide/einstellungen.md, Absatz und Bildunterschrift; Bild der Verknüpfungen prüfen)
- Suche: neues Feld `regel:` und `regel=`, nur für Verwalter (guide/umsaetze.md, Suche); Einstellungen → Verknüpfungen: Knopf je Regel heißt „Umsätze“ und öffnet deren Umsätze statt der Regel (guide/einstellungen.md, Bild der Verknüpfungen)
