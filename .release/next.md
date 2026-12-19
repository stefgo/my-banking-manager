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

- **Zugang aus „Alle abrufen“ herausnehmen:** Im Menü **…** eines Bankzugangs unter **Einstellungen →
  Bankzugänge** schaltet **Bei „Alle abrufen“ mitnehmen** einen Zugang für deine Anmeldung aus. Das passt
  etwa für die VW Bank, die bei jedem Abruf eine Freigabe in ihrer App verlangt. **Alle abrufen** unten
  links lässt den Zugang dann weg. Über seinen eigenen Knopf, eine Kontogruppe oder ein einzelnes Konto
  rufst du ihn weiter ab. Die Anmeldung zeigt dann „nicht bei ‚Alle abrufen‘“.

- **Protokoll zeigt, was sich an Umsätzen geändert hat:** Unter **Einstellungen → Protokoll** steht bei jedem
  Eintrag zu Umsätzen jeder betroffene Umsatz mit den geänderten Feldern, alt und neu, etwa „Betrag
  −40,00 € → −45,00 €“ oder „Kategorie – → Lebensmittel“. Das gilt für Umsätze von Hand, eigene Texte,
  Kategorien, Gegenbuchungen und Verknüpfungen, die Herkunft von Zahlungen und **Regeln anwenden**.
  Folgeänderungen stehen mit dabei, etwa die Gegenbuchung, die dem Betrag folgt. Ein Klick auf den Umsatz
  öffnet ihn in der Umsatzliste mit seinen Details. Ein endgültig gelöschter Umsatz bleibt lesbar, mit dem
  Stand von damals. Ein Import verweist auf die Importe.
- **Protokoll in den Umsatzdetails:** Der aufklappbare Abschnitt **Protokoll** in den Details eines Umsatzes
  zeigt alle Einträge zu diesem Umsatz, jeweils mit dem, was sich daran geändert hat.
- **Aufbewahrung des Protokolls einstellbar:** Unter **Einstellungen → Protokoll** legst du fest, wie lange
  das Protokoll seine Einträge behält: 3 oder 6 Monate, 1, 2, 5 oder 10 Jahre oder unbegrenzt (wie bisher).
  Die Einstellung gilt für alle Benutzer und braucht dein Passwort. Ältere Einträge löscht MBM sofort,
  danach einmal täglich und beim Entsperren.

### Geändert

- **Freigabe in der App ohne Dialog:** Wartet ein Abruf auf eine Freigabe in der App der Bank, öffnet sich
  der Abrufdialog nicht mehr. Ein Hinweis bittet um die Freigabe, und der Knopf **Alle abrufen** trägt einen
  Punkt, bis sie da ist. Ein Klick darauf zeigt den Abruf, dort kannst du ihn auch abbrechen. Läuft die
  Freigabe ab oder lehnst du sie in der App ab, meldet das ein Hinweis. Braucht die Bank eine TAN zum
  Eintippen, öffnet sich der Dialog wie bisher.
- **iPhone: App bleibt in der Bildschirmbreite:** Safari zoomte beim Antippen eines Eingabefelds, etwa der
  Suche, in die Seite hinein und danach nicht wieder heraus; die App war dann breiter als der Bildschirm.
  Auf Touch-Geräten haben Eingabefelder jetzt eine Schrift von 16 px, so zoomt Safari nicht mehr.

### Upgrade

- Migration 0053 ergänzt die Bankanmeldungen um die Einstellung für „Alle abrufen“. Alle bestehenden
  Anmeldungen bleiben dabei.
- Migration 0054 baut das Protokoll neu auf, damit eine Kennung nach dem Löschen alter Einträge nie
  wiederkommt; alle Einträge bleiben. Neu sind die Tabellen für die Umsätze eines Eintrags und für
  Einstellungen der Installation. Einträge von vorher zeigen keine Änderungen und keinen Verweis.
