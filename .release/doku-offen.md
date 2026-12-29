<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Umsätze: Der Kopf zeigt den gebuchten Saldo, darunter „vorgemerkt“ statt „davon vorgemerkt“ (guide/umsaetze.md: Absatz zum Tagessaldo, „Betrag im Kopf“, „Am Handy“; guide/konten.md: Kontostand eines Bankkontos; Bilder der Umsatzliste; Konto hat neu `bookedBalance`, fixtures.ts ist ergänzt)
- Details von Umsatz, Auftrag und Überweisung: Karte mit Abstand zum Rand, mindestens fensterhoch, Knöpfe an ihrem Ende, Scrollbalken der Liste daneben (Bild umsatz-details und alle weiteren Bilder mit offenen Details)
