<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->

- Neue Oberfläche, Schritt 1 (Farben, Karten, große Beträge, Kalenderblatt): alle Bilder in docs/assets/screenshots/ neu aufnehmen, auch ios-*-dark.png; Texte unverändert
- Übersicht neu geordnet (guide zur Übersicht: Saldokarte, Tag am Rand, Dauer bis 14 Tage, Kontosymbole in Kontogruppen; Bilder uebersicht und ios-uebersicht-dark)
- Umsätze neu geordnet (guide zu Umsätzen: Monatsköpfe, Tag am Rand, Spalten ab 840/940 px, Kopf in drei Stufen, Linie als Vorgabe, Ausgaben grau; Umsatzdetails mit „Angaben der Bank“; Konten in der App; Bilder umsaetze, details, verlauf, auftraege, ios-umsaetze, ios-konten)
- Überweisen und Aufträge neu geordnet (guide zu Überweisungen und Aufträgen: „Neue Überweisung von“, Verlauf nach Monaten mit Tag am Rand, „Neuer Auftrag“ als Hauptknopf, „Angaben der Bank“ in den Details, Aufträge abrufen in der App als Symbol; Bilder ueberweisen, auftraege, Prüfen/Freigeben und die der App)
- Einstellungen, Anmelden und Zustände überarbeitet (guide zu Anmeldung, Einstellungen und App: Anmeldekarte, Hinweis „nicht geladen“ mit „Erneut versuchen“, zweispaltige Übersicht auf dem iPad, Touch ID; Bilder anmelden, einrichten, alle Einstellungen und Dialoge, umsaetze-verknuepfen, import-pruefen)
