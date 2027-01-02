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

- **Eigene Kontogruppen:** Jeder Benutzer hat jetzt seinen eigenen Kontobaum. Gruppen anlegen, Konten hineinziehen und die
  Reihenfolge ändern darf jeder, auch wer die Konten nur ansehen darf, und niemand sonst sieht etwas davon. Auch Angaben,
  Notizen und Termine einer Gruppe gehören dir. Neue Benutzer beginnen ohne Gruppen.
- **Eigener Anzeigename je Konto:** Name, Symbol und Farbe eines Kontos änderst du jetzt nur noch für dich. Das geht mit
  jedem Konto, das du siehst, auch wenn du es nur ansehen darfst. „Ursprünglichen Namen anzeigen“ im
  Kontomenü nimmt deinen Namen wieder zurück.
- **Ident je Konto:** Jedes Konto hat jetzt eine feste zehnstellige Nummer, die MBM zufällig vergibt und die niemand ändern
  kann. Sie steht in der Umsatzliste unter dem Namen, ein Klick kopiert sie. Das Protokoll nennt Konten damit und zeigt
  dazu den Namen, den du dem Konto gegeben hast.
- **Themen für Regeln:** Regeln lassen sich jetzt in Themen gliedern, etwa „Texte“ und „Kategorien“. Alle Themen laufen der Reihe
  nach, eine Kartenzahlung bekommt so den bereinigten Zweck aus einem Thema und die Kategorie aus einem anderen. Je Thema legst
  du fest, ob nur die erste passende Regel wirkt oder alle. Themen lassen sich einzeln ausführen und abschalten, Regeln
  ziehst du von einem ins andere. Beim Öffnen der Seite sind die Themen eingeklappt, ein Klick auf den Namen zeigt die Regeln.
- **Umbuchungen verknüpfen ist jetzt eine sichtbare Regel:** Was MBM bisher nach festen Merkmalen verknüpfte, steht als zwei
  Regeln im Thema „Umbuchungen“. Du kannst sie ändern, abschalten oder um eigene ergänzen. Die Umsatzdetails, „Umsätze verknüpfen“ und
  Einstellungen → Verknüpfungen nennen die Regel, die ein Paar gefunden hat. Gelöschte stellst du unter Regeln wieder her.
- **Neue Suchen für Gegenbuchungen:** `iban:gegen` findet Umsätze, bei denen einer die IBAN des anderen Kontos nennt,
  `referenz:gegen` solche mit derselben Referenz. Bei mehreren Treffern kann eine Regel jetzt den mit dem nächsten Tag nehmen.
- **Von Hand verknüpfte und angelegte Gegenbuchungen finden:** `ist:handverknüpft` findet Umsätze, die du selbst verknüpft hast,
  `ist:gegenbuchung` angelegte Gegenbuchungen samt den Umsätzen dazu. Einstellungen → Verknüpfungen öffnet beide mit „Umsätze“.
- **Umsätze einer Regel finden:** `regel:` findet Umsätze, deren Gegenbuchung eine Regel mit diesem Namen verknüpft oder angelegt
  hat, `regel=` nur die mit genau diesem Namen. Das können Verwalter. Einstellungen → Verknüpfungen öffnet damit je Regel ihre Umsätze.
- **Nachvollziehen, welche Regeln wirken:** „Welche Regeln wirken?“ in den Umsatzdetails zeigt Verwaltern den Weg durch alle
  Themen: welche Regel passt, was sie liefert und was eine Regel weiter oben schon entschieden hat, auch bei Gegenbuchungen.
  Beim Bearbeiten einer Regel steht derselbe Weg je Umsatz in der Probe. Die Regelliste nennt zusätzlich, wie viele
  Verknüpfungen und angelegte Gegenbuchungen heute von einer Regel stammen.
- **Unveränderte Umsätze beim Ausführen von Regeln:** Unter „Änderungen prüfen“ zeigt der neue Filter „Unverändert“ die Umsätze, auf
  die die Regel passt, an denen der Lauf aber nichts ändert, etwa weil sie schon zugeordnet sind, jeweils mit ihrer Kategorie.
- **Ganze Kontogruppe als gelesen markieren:** „Alle als gelesen markieren“ steht jetzt auch im Menü einer Kontogruppe und gilt für
  alle Konten darin, auch in ihren Untergruppen.
- **Neue Umsätze an Kontogruppen:** In der Seitenleiste zeigt jetzt auch jede Kontogruppe, wie viele neue Umsätze ihre Konten
  zusammen haben, Untergruppen eingeschlossen.
- **Überweisungen durchsuchen:** Über dem Verlauf unter „Überweisen“ steht jetzt eine Suchleiste. Sie versteht dieselbe Suche wie die
  Umsätze, etwa `>50` oder `datum:vormonat`, und findet auch ältere Überweisungen und den Stand, etwa „abgelehnt“.
  Darunter filterst du nach Konto oder Kontogruppe, Status (auch mehreren) und Zeitraum.
  Auch die Konten, von denen du überweist, lassen sich filtern. Die Filter merkt sich MBM für dich, auch auf anderen Geräten.

### Geändert

- **Einstellungen → Konten übersichtlicher:** Der „Status der Kontoabfrage“ steht jetzt direkt im Kopf des jeweiligen Bankzugangs. Die
  Bankzugänge und die Offline-Konten sind anfangs eingeklappt, ein Klick auf den Kopf zeigt Anmeldungen und Konten.
  Das BLZ-Verzeichnis steht darunter.
- **Überweisung „An Konto“ mit ganzem Pfad:** Die Auswahlliste zeigt jedes Konto mit allen Gruppen, in denen es liegt, etwa
  „Privat › Sparen › Tagesgeld“. Ist der Pfad zu lang, wird er links gekürzt, der Kontoname bleibt lesbar. Die Suche darin findet
  auch Gruppennamen.
- **Treffer beim Anlegen und Bearbeiten einer Regel:** Jeder angezeigte Umsatz nennt jetzt auch Konto, Buchungsdatum und Betrag.
- **`betrag<0` findet Ausgaben, `betrag>0` Eingänge:** Bisher fand `<0` nie etwas und `>0` beide Richtungen. Sonst bleibt es dabei:
  Ohne Vorzeichen zählen Eingänge und Ausgaben (`>50`), mit `+` oder `-` nur eine Richtung (`<-50`, `>+50`). Das gilt auch
  für Regeln: Hast du dort `>0` oder `<0` verwendet, prüfe die Treffer unter Einstellungen → Regeln.
- **Ein Konto lässt sich nicht mehr für alle umbenennen:** Wer keinen eigenen Namen vergibt, sieht den ursprünglichen: den der
  Bank oder den beim Anlegen eingetragenen.
- **Regeln gelten für Konten, nicht mehr für Gruppen:** Ein Klick auf eine Gruppe unter „Gilt für“ wählt jetzt die Konten
  aus, die gerade darin liegen. Legst du später ein Konto in die Gruppe, gilt die Regel dafür erst, wenn du es dort
  auswählst.
- **`konto:` in Regeln findet Konten über Ident, IBAN, Kartennummer, Kontonummer oder die Konto-ID von PayPal**, nicht mehr
  über Namen oder Gruppen. So trifft eine Regel immer dasselbe Konto, egal wer es wie nennt. Tippe weiter den Namen: MBM
  schlägt das Konto vor und setzt den Ident ein, darunter steht, welches gemeint ist. Dasselbe gilt für „Nie auf Kredit“.
  Die Suche in den Umsätzen findet Namen, Gruppen und Nummern.

- **Verknüpfen und „Gegenbuchung anlegen“ folgen der Reihenfolge der Regeln:** Passt auf einen Umsatz beides, gewinnt die Regel,
  die weiter oben steht. „Umbuchungen“ steht ganz oben, die echte Gegenbuchung geht also vor einer angelegten.
- **„Regel ausführen“ gilt genau für die Regel, bei der du es startest:** Die Seite bietet keine andere Regel mehr zur Auswahl und
  auch nicht mehr „Alle aktiven Regeln“. Mehrere Regeln auf einmal startest du mit „Thema ausführen“ im Menü des Themas.
- **Bleibt offen, welche Gegenbuchung passt, entscheidest du:** Keine Regel weiter unten verknüpft den Umsatz dann noch oder legt
  eine Gegenbuchung an.
- **Regeln verknüpfen keine Rücklastschriften und keine Saldokorrekturen mehr.** Von Hand geht das weiter.
- **Neu laden, während MBM gesperrt ist:** Der Dialog „MBM ist gesperrt“ kennt dich danach weiter und fragt nur nach Passwort oder
  Passkey, nicht mehr nach dem Namen. Nur nach einem Neustart des Servers gibst du ihn wieder ein.

### Behoben

- **Mehrere Konten oder Kategorien filtern:** Die Auswahl über den Umsätzen bleibt nach dem ersten Klick offen. Bisher schloss sie sich,
  und du musstest sie für das zweite Konto erneut öffnen.
- **Protokoll:** Wer ein Konto mit dem früheren Namen eines fremden Kontos anlegte, konnte im Protokoll Angaben zu dessen
  gelöschten Buchungen sehen. Der Name spielt dafür keine Rolle mehr.
- **Seitenleiste mit der Tab-Taste:** Der Rahmen um die gewählte Schaltfläche ist überall ganz zu sehen. Bisher war er etwa bei
  „Übersicht“, „Überweisen“ und „Konten und Gruppen bearbeiten“ teilweise abgeschnitten.
- Bei eingeklappter Seitenleiste und niedrigem Fenster war die Zahl neuer Umsätze an „Umsätze“ rechts abgeschnitten, etwa „99+“.
- **Fehlermeldungen:** Lange technische Angaben in einer eingeblendeten Meldung, etwa Adressen oder Kennungen, ragen nicht mehr
  über deren Rand hinaus, sondern werden umbrochen.
- **Einstellungen → Regeln öffnet schneller:** Die Regeln erscheinen sofort. Wie viele Umsätze eine Regel trifft, zählt MBM erst,
  wenn du ein Thema aufklappst, und trägt die Zahlen kurz danach ein. Auch das Speichern und Umschalten einer Regel wartet
  nicht mehr darauf.
- **Meldungen:** Eingeblendete Meldungen heben sich mit farbigem Rand und Hintergrund deutlicher von der Seite ab, Fehler in Rot.

### Nach dem Update

- Alle bisherigen Regeln stehen im Thema „Allgemein“, in dem nur die erste passende wirkt. Darüber steht das neue Thema „Umbuchungen“.
- Schon verknüpfte Paare bleiben verknüpft. Welches Merkmal sie gefunden hat, ist nicht gespeichert, sie zählen
  unter Einstellungen → Verknüpfungen nur bei „Per Regel oder Suche verknüpft“ mit.
- Im Protokoll sehen Mitglieder Angaben zu Buchungen und Importen nicht mehr, die schon vor dem Update endgültig gelöscht
  waren. Zu welchem Konto sie gehörten, lässt sich nicht sicher belegen. Verwalter sehen sie weiter.
- Jeder sieht seine Konten zunächst so geordnet wie vorher. Der erste Verwalter behält die bisherigen Gruppen, alle anderen
  bekommen eine Kopie. Bei ihnen klappt die Seitenleiste Gruppen einmalig wieder auf, und Lesezeichen auf eine Gruppe
  führen ins Leere.
- Regeln mit Kontogruppen stellt MBM auf die Konten um, die beim Update darin liegen, ebenso `konto:` mit dem Namen einer
  Gruppe oder eines Kontos: Dort steht danach der Ident. Lässt sich eine Regel nicht umstellen oder
  bleibt kein Konto übrig, schaltet MBM sie ab. Das Protokoll nennt jede geänderte Regel unter „Regel auf Konten
  umgestellt“.
- Regeln, die ein Konto über einen Ausschnitt suchen, etwa mit `konto:{ziel}`, schaltet MBM immer ab: Ein Ausschnitt mit
  einem Kontonamen findet nichts mehr. Liefert er eine IBAN oder Kontonummer, schalte die Regel einfach wieder ein.
