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

- **Mehrere Konten und Gruppen:** Die Karten der Übersicht zeigen unter **Konten** jetzt beliebig viele
  Konten und Gruppen zusammen, etwa Girokonto und Tagesgeld; bisher ging nur ein Konto, eine Gruppe oder
  alle. Auch die Umsätze zeigen eine solche Auswahl: Strg-Klick (Mac: ⌘-Klick) im Kontenbaum nimmt ein Konto
  oder eine Gruppe dazu oder wieder heraus, der Kontofilter in der Ansicht einer Kategorie nimmt mehrere.
  Der Kopf zeigt dann den Saldo aller gewählten Konten, „Abrufen“ ruft ihre Bankkonten ab.

### Verbessert

- **Fehlertoleranz der Prognose:** Die beiden Linien um die Prognose liegen enger. Große Einzelumsätze wie
  ein Autokauf machen sie nicht mehr ein Jahr lang breit, und der Bereich trifft wie gedacht etwa vier von
  fünf Tagen statt fast alle.
