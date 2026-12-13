<!--
The hand-written part of the next release: what is new, why it matters, and
what an upgrade needs. It is placed above the list of commits in the GitHub
release and in CHANGELOG.md.

Write below this comment. Use "###" for headings -- "##" is the level of the
version itself. A release with nothing written here is refused. A beta from
dev keeps the text; the stable release from main empties this file again.

Nothing inside an HTML comment is published.
-->

### Neu

- **12 Monate in der Übersicht:** Die Karten **Eingänge und Ausgaben** und **Kategorie im Monat** bieten als
  Zeitraum jetzt auch „Letzte 12 Monate“: die letzten 365 Tage bis heute, wie der Filter „12 Monate“ der Umsätze.
- **Erstattungen senken die Ausgaben:** Im Menü einer Kategorie und im Kopf ihrer Ansicht unter **Umsätze**
  legst du unter **Auswertungen** fest, wie sie zählt: **nach Vorzeichen**, **als Einnahme**, **als Ausgabe**
  oder **nicht**. In einer Ausgaben-Kategorie senkt eine Erstattung, etwa für eine Rücksendung, die Ausgaben,
  statt als Eingang zu zählen; in einer Einnahmen-Kategorie senkt eine Rückforderung die Eingänge.
  Unterkategorien zählen wie die übergeordnete Kategorie, solange du für sie nichts anderes wählst. Das gilt
  für die Karte **Eingänge und Ausgaben**, das Diagramm „Eingänge und Ausgaben“ und den Filter
  „Eingänge“/„Ausgaben“ der Umsatzliste. Umsätze ohne Kategorie zählen weiter nach Vorzeichen. Bestehende
  Kategorien zählen wie bisher; eine neue Installation beginnt mit „Einkommen“ als Einnahme und den übrigen
  Kategorien als Ausgabe.

### Geändert

- **„Zählt in Auswertungen“ wird „Nicht zählen“ und vererbt sich:** Der Schalter im Menü einer Kategorie ist
  jetzt die Wahl „Nicht zählen“ unter **Auswertungen**. Wie die anderen Einstellungen gilt sie auch für die
  Unterkategorien, solange du für sie nichts anderes wählst. Unterkategorien, die bisher unter einer solchen
  Kategorie mitzählten, behalten beim Update „nach Vorzeichen“ als eigene Einstellung; deine Zahlen bleiben
  gleich. In der Programmierschnittstelle ersetzt `flow: "none"` das Feld `excludedFromStats`.
- **Aufträge wie Umsätze:** Über der Liste der Aufträge steht jetzt ein Kopf wie unter **Umsätze**: Symbol,
  Name und bei einem Konto IBAN und Bank, rechts die Zahl der Aufträge und wann sie zuletzt abgerufen
  wurden, darunter „Abrufen“ und „Neuer Auftrag“, beide schlicht. Links steht unter „Konten“ der
  Kontenbaum, nur so breit wie nötig; die Überschriften „Aufträge“ und „Daueraufträge und
  Terminüberweisungen“ entfallen. Ist im Baum nichts gewählt, steht dort wie unter **Umsätze** „Keine
  Ansicht gewählt“ statt aller Aufträge; ein zweiter Klick auf das Gewählte hebt die Auswahl auf.
  „Abrufen“ holt nur die Aufträge der gewählten Konten oder Gruppe, ohne Auswahl die aller Konten.
- **Liste der Aufträge ohne Zwischenüberschriften:** Die Liste zeigt erst die Daueraufträge, dann die
  Terminüberweisungen, ohne Überschriften und Anzahl; die Zeile sagt, ob ein Auftrag regelmäßig oder
  einmalig ist. Geht ein Auftrag auf ein eigenes Konto, nennt die Zeile es hinter dem Symbol ⇆, auch auf
  der Karte **Demnächst**.
- **Überweisen ohne Überschriften:** Über den Konten und dem Verlauf stehen nicht mehr „Überweisung“ und
  „Historie“. Die beiden Spalten von **Überweisen** und **Aufträge** stehen so weit auseinander wie die
  Seite von der Seitenleiste.
- **Einheitlicher Abstand zum Fensterrand:** Seitenleiste und Seite beginnen gleich weit unter dem
  Fensterrand, so weit wie an den Seiten; bisher stand die Seite tiefer, und oben war mehr Rand als
  seitlich. Unter **Umsätze** bleibt die Suchleiste beim Scrollen auf derselben Höhe, statt näher an den
  Rand zu rücken.

### Behoben

- **Kontenbaum neben eingeklappter Seitenleiste:** Unter **Umsätze** endete der Scrollbereich von Konten und
  Kategorien ein Stück über der Unterkante des Fensters, die Umsatzliste daneben reichte bis ganz unten.
  Jetzt scrollen beide bis zur Unterkante.

### Dependency updates

- `@hookform/resolvers` 7.0.5 → 7.0.13
- `@fastify/static` 10.1.12 → 11.0.0
