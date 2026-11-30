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

- **Konto auflösen:** Im Menü eines Kontos löst du ein Bank- oder Offline-Konto jetzt auf, das es nicht
  mehr gibt. Es bleibt mit allen Umsätzen in MBM, wird bei keinem Abruf mehr berücksichtigt, zeigt
  keinen Saldo mehr und zählt in keiner Summe mit. Der Verlauf davor bleibt richtig.
  Überweisungen gehen von ihm nicht mehr, seine Dauer- und Terminaufträge verschwinden aus MBM; bei
  der Bank ändert sich nichts. „Konto wieder öffnen“ macht es rückgängig.
- **Regeln für Kontogruppen:** „Gilt für“ einer Regel nimmt neben einzelnen Konten auch Kontogruppen an,
  beliebig gemischt. Eine Gruppe steht immer für alle Konten, die gerade in ihr und ihren Untergruppen
  liegen. Löst du sie auf, gilt die Regel weiter für dieselben Konten.
- **Filter „Auswertung“:** Die Umsatzliste zeigt auf Wunsch nur die Umsätze, die in Auswertungen zählen
  („Auswertbar“), oder nur die anderen („Intern“), etwa Umbuchungen und zurückgegebene Lastschriften.

### Verbessert

- **Umsätze mit Suche und Filtern oben:** Suchfeld und Filter stehen jetzt über dem Kopf und bleiben
  beim Scrollen stehen. Betrag und Verlauf im Kopf richten sich nach ihnen: Mit einer Suche, einer
  Kategorie oder einer Richtung siehst du Summe und Anzahl der gefundenen Umsätze, und das Diagramm
  zählt genau diese, auch Umbuchungen. Mit einem Zeitraum steht dort „Saldo zum …“ mit dem Stand an
  seinem Ende. Die Tage der Liste zeigen ihren Saldo nur noch ohne Suche und Filter oder mit einem
  Zeitraum allein.
- **Eigene Anzeige je Konto, Gruppe und Kategorie:** Suche, Filter, „Verlauf“ (mit Darstellung und
  Gruppierung) und „Infos“ gelten jetzt nur für die Ansicht, in der du sie einstellst. Auch Kategorien
  merken sich ihre Filter. Die Suche geht beim Wechsel des Kontos nicht mehr mit. „Verlauf“ und „Infos“
  beginnen nach dem Update überall ausgeblendet. Ein Filter auf eine gelöschte Kategorie oder ein gelöschtes
  Konto fällt von selbst weg.
- **Kopf der Umsätze:** Name und Betrag beginnen oben auf gleicher Höhe, das Symbol steht mittig zum
  Namen. Verkleinert hält der Kopf zur Liste denselben Abstand wie in voller Größe, aufgeklappt hat er
  auch oben runde Ecken.
- **Kontoname nur bei mehreren Konten:** Die Umsatzliste eines einzelnen Kontos nennt das Konto nicht
  mehr bei jedem Umsatz. Bei Gruppen, „Alle Konten“ und Kategorien steht es weiter unter dem Betrag.
- **Kennungen kommen nie wieder:** Die interne Nummer eines gelöschten Kontos, Auftrags, Imports usw. wird
  nicht mehr neu vergeben. Ein noch offenes Fenster oder ein Lesezeichen trifft so nie etwas anderes. Beim
  ersten Entsperren nach dem Update baut MBM dafür einmalig die Datenbank um; mach vorher ein
  [Backup](https://stefgo.github.io/my-banking-manager/updates/#backup).
- **Kontogruppen ohne Saldo:** Eine Gruppe, die samt Untergruppen nur aufgelöste oder gar keine Konten
  enthält, zeigt keinen Saldo mehr. Bisher stand bei einer leeren Gruppe 0,00.
- **Karte „Kontogruppen“:** Sie zeigt nur noch Gruppen und Untergruppen mit ihren Summen. Einzelne Konten
  stehen nicht mehr darin. In den Einstellungen der Karte legst du fest, ob sie Gruppen ohne Konten und
  Gruppen mit nur aufgelösten Konten anzeigt, ausblendet oder nur diese zeigt.
- **„Zählt in Auswertungen“ je Kategorie:** Die Einstellung gilt nur noch für die Kategorie selbst und
  nicht mehr für ihre Unterkategorien. Umsätze ohne Kategorie zählen immer. Unterkategorien einer
  ausgenommenen Kategorie zählen nach dem Update wieder mit, auch in früheren Zeiträumen; schalte sie bei
  Bedarf einzeln ab.
- **Von der Übersicht zu den Umsätzen:** In der Karte „Eingänge und Ausgaben“ („Dieser Monat“) öffnet ein
  Klick auf einen Betrag oder auf „Umsätze“ genau die Umsätze, die sie zählt. „Kategorie im Monat“ öffnet
  ihre Kategorie jetzt mit dem Zeitraum und dem Konto der Karte.
- **Reihenfolge in der Seitenleiste:** „Suchen“ steht jetzt etwas abgesetzt unter der Navigation:
  Übersicht, Umsätze, Überweisen, Aufträge, Suchen. Das gilt auch für die eingeklappte Symbolleiste.
