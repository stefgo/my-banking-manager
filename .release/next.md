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

### Geändert

- **Freigabe in der App ohne Dialog:** Wartet ein Abruf auf eine Freigabe in der App der Bank, öffnet sich
  der Abrufdialog nicht mehr. Ein Hinweis bittet um die Freigabe, und der Knopf **Alle abrufen** trägt einen
  Punkt, bis sie da ist. Ein Klick darauf zeigt den Abruf, dort kannst du ihn auch abbrechen. Läuft die
  Freigabe ab oder lehnst du sie in der App ab, meldet das ein Hinweis. Braucht die Bank eine TAN zum
  Eintippen, öffnet sich der Dialog wie bisher.

### Upgrade

- Migration 0053 ergänzt die Bankanmeldungen um die Einstellung für „Alle abrufen“. Alle bestehenden
  Anmeldungen bleiben dabei.
