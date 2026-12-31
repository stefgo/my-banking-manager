<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Regeln: Themen mit Einstellung, Schalter, Ziehen, „Thema ausführen“, Zeile „Thema“ im Formular (guide/kategorien-regeln.md, guide/einstellungen.md; Bilder einstellungen-regeln, einstellungen-regel-gegenbuchung, einstellungen-regel-anlegen, einstellungen-regel-bearbeiten; fixtures.ts mit mehreren Themen)
- development.md: Reihenfolge der Regeln je Thema (evaluateTopics), wo dort „erste passende Regel“ steht
- Regeln: Thema „Umbuchungen“ mit mitgelieferten Regeln, „Bei mehreren Treffern“, `iban:gegen`, `referenz:gegen`, Wiederherstellen (guide/kategorien-regeln.md, Suchsyntax, guide/umsaetze.md; Bilder einstellungen-regeln, einstellungen-regel-gegenbuchung; fixtures.ts mit dem Thema)
- Umsätze verknüpfen und Einstellungen → Verknüpfungen: Regel je Paar, Zahl je Regel, „Ohne Regel“ (guide/einstellungen.md, Bilder der beiden Seiten, fixtures.ts counterLinkSummary)
- development.md: Ablauf beim Abruf (counterByRules, planCounters in rulelink.ts statt fester Merkmale)
- Regeln: „Welche Regeln wirken?“ in den Umsatzdetails, „Weg durch alle Regeln“ in der Probe, Zahlen aus dem Bestand in der Regelliste (guide/umsaetze.md, guide/kategorien-regeln.md; Bilder Umsatzdetails, einstellungen-regeln, einstellungen-regel-*; fixtures.ts: Weg in testRule, Route rulePath)
- Suchsyntax: `<0` Ausgaben, `>0` Eingänge, ohne Vorzeichen sonst beide Richtungen (guide/umsaetze.md, Tabelle der Suche; Bild der Suchhilfe); mitgelieferte Umbuchungsregeln mit `betrag<0`
