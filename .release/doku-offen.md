<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Oberfläche einheitlich (Paket 1: Schrift, Kontrast, Radien, Tipps, Auswahlfelder, runde Auswahl, Zustände): fast alle Bilder neu (npm run screenshots), fixtures.ts nicht nötig
- Zustände als Punkt mit großem Anfang, runde Einfachauswahl: Wortlaut in guide/import.md, guide/umsaetze.md, guide/ueberweisen.md, guide/einstellungen.md, guide/auftraege.md prüfen
- development.md: Bausteine Tip, Select, Choice, Status; Design-Werte (--fs-*, --r-*, Kontrast-Test tokens.test.ts); Datumsregel aus lib/format.ts; withKeys entfällt (Abschnitt Tastenkürzel)
- Oberfläche einheitlich (Paket 2: Seitenkopf als Karte, Fußzeilen der Fenster, Schritte mittig, Einstellungen-Reiter als Umschalter, Verlauf Überweisen nach Tagen, „Heute“ in der Kurve): Bilder neu (npm run screenshots), fixtures.ts nicht nötig
- Einstellungen › Konten: Abruf-Symbole und „…“-Menü des Bankzugangs statt Knopfleiste, „Kontenliste abrufen“: guide/konten.md und docs/index.md Wortlaut, Bild einstellungen-konten
- Umsatz-Details: Aktionen unter „Weitere“ (Regel, Gegenbuchung, Verknüpfen, Herkunft festlegen …): guide/umsaetze.md, guide/kategorien-regeln.md Wege beschreiben, Bilder umsatz-details, herkunft-festlegen
- Filter „…: alle“, Verweis „Umsätze des Monats“, Satz unter der Ausführung, Schrift im Überweisungsformular: guide/umsaetze.md, guide/uebersicht.md, guide/ueberweisen.md
- development.md: Bausteine PageHead, ModalFooter (aside, bar), Steps; Spalten „Abruf-Symbol, …“ (.cc-tools, .mini-gap); Aktionen des Umsatzes in lib/menus.ts (txMoreEntries)
- Einstellungen gegliedert (Liste Daten/Ich/Verwaltung, „Bereich“ schmal), Eintrag „Einstellungen“ in der Seitenleiste: guide/einstellungen.md, docs/index.md, guide/uebersicht.md (Seitenleiste); Bilder einstellungen-*; development.md (SETTINGS_GROUPS, Container-Abfrage)
- Umsätze auf dem Handy kompakt (Kopf einzeilig, Verlauf/Infos im „…“, Filterzeile wischen): guide/umsaetze.md (Handy-Abschnitt), Bild handy-umsaetze; development.md (COMPACT_QUERY)
- Suche: „Suchen oder springen …“, Tipps an Seitenleiste und Listenfeld: guide/uebersicht.md (Tastenkürzel ⌘K), guide/umsaetze.md (Suche nur in der Liste); Bilder mit Seitenleiste
- Umbenennen aus dem Kopf der Umsätze geschieht im Kopf (nicht mehr im Baum): guide/umsaetze.md bzw. guide/konten.md Wortlaut prüfen; development.md (Fokus nach Dialogen über ui.open, noteFocusOrigin)
