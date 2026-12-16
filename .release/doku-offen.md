<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- VW Bank (nur Umsätze) einrichten und abrufen: Abschnitt in docs/guide/konten.md (neben FinTS und PSD2), Hinweis in docs/index.md, Bilder „Konto hinzufügen“ mit der neuen Auswahl, Dialog VW Bank, Bankzugänge mit VW-Bank-Karte; fixtures.ts (Konnektor vwbank, Zugang kind web)
- Images und Konnektoren: mbm-vwbank und MBM_VWBANK_EMBEDDED/MBM_VWBANK_SOCKET in docs/operations.md, docs/konfiguration.md, docs/schnellstart.md, docs/sicherheit.md (mit wem MBM spricht) und docs/development.md (Image-Tabelle, Smoke-Test, dev:vwbank, vwbank-probe)
- Versionen zeigen den VW-Bank-Konnektor: Bild Einstellungen → Versionen, fixtures.ts
