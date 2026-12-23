<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Offline-Konto löschen und Bankzugang entfernen verlangen Passwort oder Passkey (sicherheit.md, guide/konten.md)
- Hinweis beim Entfernen des letzten Passkeys (guide/einstellungen.md)
- Automatische Sicherung täglich als Standard, `0` schaltet ab (konfiguration.md, operations.md; Bild der Einstellungen → System prüfen, falls vorhanden)
- Kopie vor dem Update liegt auf derselben Platte und hilft nicht bei Plattenschaden (updates.md, operations.md)
