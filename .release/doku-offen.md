<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Bankzugang mit mehreren Freigaben (PayPal): Frist steht nur noch bei den Konten, nicht mehr im Kopf (guide/konten.md, Abschnitt zur Freigabe; kein Bild)
- Rollen und Rechte je Konto: neue Seite oder Abschnitt zu Verwalter, Mitglied und den Stufen, Vergabe beim Benutzer und beim Konto (Seite zu Benutzern in guide/, Bild benutzer; neues Bild „Rechte von …“); fixtures.ts braucht `role` bei me/listUsers, `access` bei Konten, `noAccess` bei angebotenen Konten und eine Antwort für listAccess
- Rollen: Hinweis auf Seiten zu Regeln, Kategorien, Verknüpfungen, Importformaten und System, dass nur Verwalter sie sehen; Sicherheitsseite: Rechte sind keine Verschlüsselung
