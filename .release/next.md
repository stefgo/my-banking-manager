<!--
The hand-written part of the next release: what is new, why it matters, and
what an upgrade needs. It is placed above the list of commits in the GitHub
release and in CHANGELOG.md.

Write below this comment. Use "###" for headings -- "##" is the level of the
version itself. A release with nothing written here is refused. A beta from
dev keeps the text; the stable release from main empties this file again.

Nothing inside an HTML comment is published.
-->

### Verbessert

- **Freigabe in der App beim Abruf:** Wartet ein Abruf auf die Freigabe in der App deiner Bank, bleibt oben eine große
  Meldung stehen, bis du freigibst oder die Zeit abläuft. Mit „Abbrechen“ beendest du den Abruf direkt dort. Bisher
  verschwand der Hinweis nach wenigen Sekunden.
- **Details neben der Liste:** Umsätze, Aufträge und Überweisungen öffnen sich in breiten Fenstern als Karte mit
  gleichem Abstand zu allen Rändern, mindestens so hoch wie das Fenster. Ist der Inhalt länger, scrollt die ganze
  Karte. Der Scrollbalken der Liste steht neben der Liste statt rechts neben den Details.
- **Umsätze nach Konto und Kategorie filtern:** Öffnest du die Umsatzliste nicht über ein Konto oder eine Kategorie,
  etwa über „Alle Umsätze“, eine Suche, eine Regel oder die Karten „Eingänge und Ausgaben“ und „Letzte Umsätze“,
  stehen jetzt immer beide Filter in der Leiste. Bisher fehlte dort der Kontofilter.
- **Schlankere Docker-Images:** Die Images enthalten kein `npm` mehr. MBM braucht es im Betrieb nicht, und
  Sicherheitslücken in `npm` betreffen die Images damit nicht mehr.

### Behoben

- **Ein fehlender Saldo hält die anderen Konten nicht mehr auf:** Liefert die Bank über FinTS oder Enable
  Banking für ein Konto keinen Saldo, bekam bisher kein Konto dieser Anmeldung etwas Neues. Jetzt bleibt
  nur bei diesem Konto der alte Saldo stehen, und das Ergebnis des Abrufs nennt es.
- **Konten in mehreren Währungen unter einer IBAN (Enable Banking):** MBM hielt sie für ein Konto. Das
  Eurokonto ließ sich dann nicht übernehmen oder blieb ohne Saldo. Jetzt werden sie unterschieden.
  Schon übernommene Konten behalten ihre Kennung.
- **Tagessaldo in der Umsatzliste:** Er zählte vorgemerkte Umsätze mit, die Tagessumme daneben aber nicht. Beide
  passten dann nicht zusammen. Jetzt zählt der Tagessaldo nur gebuchte Umsätze.
- **Kontostand ohne vorgemerkte Umsätze:** Der Kopf der Umsätze, der Verlauf, die Seitenleiste, die Karten der
  Übersicht und die iOS-App zeigen jetzt den gebuchten Saldo, passend zum Tagessaldo. Im Kopf stehen die vorgemerkten
  Umsätze getrennt darunter.
- **Prognose mit vorgemerkten Umsätzen:** Sie beginnt beim gebuchten Saldo von heute und rechnet vorgemerkte Umsätze an
  ihrem Tag ein, überfällige am nächsten. „So entsteht die Prognose“ nennt sie einzeln als „vorgemerkt“.
- **Eingänge und Ausgaben in der Übersicht:** „Letzte 30 Tage“, „Letzte 90 Tage“ und „Letzte 12 Monate“ zählen
  vorgemerkte Umsätze mit einem Datum nach heute nicht mehr mit, im Browser und in der iOS-App. „Dieser Monat“ zählt
  sie weiter.
- **Tag vorgemerkter Umsätze:** Vorgemerkte Umsätze der Bank stehen jetzt unter dem Tag ihrer Wertstellung, wenn die
  Bank einen nennt. Sind sie gebucht, gilt der Buchungstag. Schon vorhandene stellt der nächste Abruf um.
- **Umsatzliste beim Scrollen:** Im hellen Design lief der Schatten der Karte als feine Linie links und rechts neben
  Suche und Filtern vorbei. Jetzt verschwindet er mit der Karte dahinter.
- **„So entsteht die Prognose“:** Ein Datum mit Jahreszahl passt jetzt in seine Spalte und läuft nicht mehr in den Namen
  der Zahlung.

### Dependency updates

- `fast-xml-parser` 5.12.1 → 5.12.2
- `@fontsource-variable/geist` 5.3.1 → 6.0.0
- `@fontsource-variable/geist-mono` 5.3.1 → 6.0.0
