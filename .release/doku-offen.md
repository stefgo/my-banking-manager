<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Seitenleiste: Zahl neuer Umsätze auch an Kontogruppen, Summe samt Untergruppen (guide/umsaetze.md „Neue Umsätze“; development.md: „nie an Kontogruppen“ stimmt nicht mehr; Bilder mit Seitenleiste und neuen Umsätzen)
- Einstellungen → Konten: „Status der Kontoabfrage“ entfällt, Status steht im Kopf der eingeklappten Bankzugänge und Offline-Konten, BLZ-Verzeichnis als eigene Karte darunter (guide/einstellungen.md, guide/konten.md samt Bildunterschrift, operations.md „BLZ-Verzeichnis“; Bild einstellungen-konten; capture.ts: für einstellungen-paypal-regeln und einstellungen-regel-paypal den Bankzugang „PayPal“ zuerst aufklappen)
