## [0.16.0](https://github.com/stefgo/my-banking-manager/compare/v0.15.0...v0.16.0) (2027-01-02)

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

### Features

* **einstellungen:** Offline-Konten eingeklappt ohne Kontonamen ([ae35931](https://github.com/stefgo/my-banking-manager/commit/ae35931512bc6392cf024136ec04dd5a35ece5f5))
* **einstellungen:** Status der Kontoabfrage im Kopf der Bankzugänge ([2327e38](https://github.com/stefgo/my-banking-manager/commit/2327e3861e6a625fbfad7feaf593f84735d3d17c))
* **konten:** eigener Kontobaum, eigene Anzeigenamen und fester Ident je Konto ([d5a696f](https://github.com/stefgo/my-banking-manager/commit/d5a696f5166ee752c2d3ce2383868336f8e976b4))
* **regeln:** Anzahl gesetzter Kategorien in der Regelliste entfällt ([29ef222](https://github.com/stefgo/my-banking-manager/commit/29ef2225cabd1ffe8aca4dee99a608b78f167270))
* **regeln:** Regel ausführen ohne Regelauswahl ([1c6d50c](https://github.com/stefgo/my-banking-manager/commit/1c6d50c71fb5dd91e5f2e663bac93825f681b69e))
* **regeln:** Themen beim Öffnen der Seite eingeklappt ([89a9327](https://github.com/stefgo/my-banking-manager/commit/89a93277e1757b94f25a90d2052ee49fb4cf2f9b))
* **regeln:** Themen für Regeln ([ba39813](https://github.com/stefgo/my-banking-manager/commit/ba39813072b8d0021e8708ef2a408d57f0b84f7e))
* **regeln:** Treffer der Probe mit Konto, Datum und Betrag ([20c3de1](https://github.com/stefgo/my-banking-manager/commit/20c3de18baabf2b28b4efe209fc24f57b9302355))
* **regeln:** Umbuchungen über sichtbare Regeln verknüpfen ([b96e062](https://github.com/stefgo/my-banking-manager/commit/b96e06293610329118cf8d4ebaaf9df0364fd44c))
* **regeln:** unveränderte Umsätze beim Ausführen anzeigen ([60a73d2](https://github.com/stefgo/my-banking-manager/commit/60a73d22fb5ca6850be64cc9ef678e1387e7922b))
* **regeln:** Weg eines Umsatzes durch die Regeln zeigen ([1e2d842](https://github.com/stefgo/my-banking-manager/commit/1e2d842e475de924cc0f2276d72a2ec181b4d226))
* **seitenleiste:** neue Umsätze auch an Kontogruppen zählen ([659dea0](https://github.com/stefgo/my-banking-manager/commit/659dea0245225fbec7a4a2c5777edcd63085c6a6))
* **sperren:** Name bleibt nach dem Neuladen am gesperrten Server ([2187c49](https://github.com/stefgo/my-banking-manager/commit/2187c49d52102c07762cce130280fb2849f409cf))
* **suche:** betrag<0 findet Ausgaben, betrag>0 Eingänge ([5b0f5e2](https://github.com/stefgo/my-banking-manager/commit/5b0f5e29c0567731c9a7878dab4eb641e5bbb8a3))
* **suche:** Umsätze einer Regel mit regel: finden ([fb437ba](https://github.com/stefgo/my-banking-manager/commit/fb437ba83be100123acf0410e95f7887059d23a4))
* **suche:** von Hand verknüpfte und angelegte Gegenbuchungen finden ([062b44b](https://github.com/stefgo/my-banking-manager/commit/062b44b520a17dc03db35a322eac224f18456dee))
* **überweisen:** „An Konto“ zeigt den ganzen Gruppenpfad ([4246d49](https://github.com/stefgo/my-banking-manager/commit/4246d49060b285769d38e42a3632bf646d6710e9))
* **überweisen:** Konten zum Überweisen filtern ([0550492](https://github.com/stefgo/my-banking-manager/commit/05504921cfe671368b3c94444a49ad00008be46d))
* **überweisen:** Verlauf durchsuchen ([f28d3f9](https://github.com/stefgo/my-banking-manager/commit/f28d3f9b8052545ccaf2469436db310408aae854))
* **überweisen:** Verlauf nach Konto und Zeitraum filtern ([0113daa](https://github.com/stefgo/my-banking-manager/commit/0113daa557ba08f4afaf1f3f5b32dc92ab45bceb))
* **überweisen:** Verlauf nach Status filtern ([e114e72](https://github.com/stefgo/my-banking-manager/commit/e114e72f12654befbd025c16ba75a0ff7db052d2))
* **umsätze:** ganze Kontogruppe als gelesen markieren ([0894538](https://github.com/stefgo/my-banking-manager/commit/089453855b440770b70b726dad8bea01ecb28db4))

### Bug Fixes

* **einstellungen:** BLZ-Verzeichnis mit eigener Überschrift ([cc1bc1f](https://github.com/stefgo/my-banking-manager/commit/cc1bc1fd0c3fddf43b5be16c9e5b5286bddd7c16))
* **meldungen:** deutlicher abgesetzt, lange Angaben brechen um ([3d12221](https://github.com/stefgo/my-banking-manager/commit/3d12221508178dcc1954173edde75ab2ddced675))
* **seitenleiste:** Fokusrahmen nicht mehr abgeschnitten ([eec2f7e](https://github.com/stefgo/my-banking-manager/commit/eec2f7eca7d37d7426d4dfd787056916cc6add4f))
* **seitenleiste:** Zahl neuer Umsätze eingeklappt nicht mehr abgeschnitten ([ea19605](https://github.com/stefgo/my-banking-manager/commit/ea19605053469e6fc235eeadf30ac2eb42267f66))

### Performance

* **regeln:** Treffer erst zählen, wenn Regeln zu sehen sind ([939495b](https://github.com/stefgo/my-banking-manager/commit/939495b59c35eadc174cc826e1f143f02020a2a9))

## [0.15.0](https://github.com/stefgo/my-banking-manager/compare/v0.14.0...v0.15.0) (2026-12-29)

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

### Features

* **abruf:** Freigabe in der App bleibt als Meldung stehen und lässt sich abbrechen ([ca4f34f](https://github.com/stefgo/my-banking-manager/commit/ca4f34f41cb881a73aaad47ab1e889ef09009d56))
* **umsätze:** Konto- und Kategoriefilter in der Liste ohne gewähltes Konto ([4b4d022](https://github.com/stefgo/my-banking-manager/commit/4b4d0225c6365e6c00d300170a5c71d5b4888cd5))

### Bug Fixes

* **abruf:** Konto ohne Saldo hält die anderen nicht mehr auf ([fbc7dfa](https://github.com/stefgo/my-banking-manager/commit/fbc7dfa658837b48ec7e8b557b321e7af18dd3fb))
* **deps:** update dependency fast-xml-parser to v5.12.2 ([#13](https://github.com/stefgo/my-banking-manager/issues/13)) ([85a1d02](https://github.com/stefgo/my-banking-manager/commit/85a1d026655c603a9a4f44fec4f52c5627dad900))
* **deps:** update fontsource monorepo to v6 ([#14](https://github.com/stefgo/my-banking-manager/issues/14)) ([f32fd28](https://github.com/stefgo/my-banking-manager/commit/f32fd28419553d18143014966915335355adcd18))
* **docker:** npm aus den Images entfernt ([29a2624](https://github.com/stefgo/my-banking-manager/commit/29a26246130c77d51090b6345fd92e0974d3d07e))
* **übersicht:** „Letzte …“ ohne künftige vorgemerkte Umsätze ([30ec495](https://github.com/stefgo/my-banking-manager/commit/30ec49510cbcfb74ff3dd2eea46284e8e8bc4b4c))
* **übersicht:** Datum mit Jahreszahl passt in „So entsteht die Prognose“ ([66518a5](https://github.com/stefgo/my-banking-manager/commit/66518a51f3892104d3e73e22f56e7be946f0d483))
* **übersicht:** Saldo heute ohne vorgemerkte Umsätze, Prognose mit ihnen ([15bbdf2](https://github.com/stefgo/my-banking-manager/commit/15bbdf2b8d02f42917293e276e1c40a745467b20))
* **umsätze:** Kartenschatten läuft beim Scrollen nicht neben den Filtern vorbei ([9d13af9](https://github.com/stefgo/my-banking-manager/commit/9d13af9f56b87c0f42858978fae4d032caf22813))
* **umsätze:** Kontostand im Kopf ohne vorgemerkte Umsätze ([91a42d2](https://github.com/stefgo/my-banking-manager/commit/91a42d25ce8c69bdeab5cb069fdbdb0e005a705d))
* **umsätze:** Tagessaldo ohne vorgemerkte Umsätze ([948dd29](https://github.com/stefgo/my-banking-manager/commit/948dd298aa4ebeff3ec64a3f1b80e187ace1647c))
* **umsätze:** Vorgemerkte Umsätze unter ihrer Wertstellung ([351673b](https://github.com/stefgo/my-banking-manager/commit/351673b36afda15bcdd7e6487f10f4d62c024da7))
* **web:** Details als Karte, Scrollbalken neben der Liste ([ab325ad](https://github.com/stefgo/my-banking-manager/commit/ab325ad4c409df332892505803861ae661cbc803))
* **web:** Seitenleiste und Kontogruppen ohne vorgemerkte Umsätze ([5c0a5ee](https://github.com/stefgo/my-banking-manager/commit/5c0a5ee81672e3faee518938b8bff09ad242c0b1))

## [0.14.0](https://github.com/stefgo/my-banking-manager/compare/v0.13.0...v0.14.0) (2026-12-27)

### Neu

- **Rollen und Rechte je Konto:** Benutzer sind jetzt Verwalter oder Mitglied. Verwalter sehen und dürfen alles. Ein Mitglied
  sieht nur die Konten, für die es Zugriff hat, je Konto in einer von drei Stufen: **Ansehen**, **Bearbeiten** (Kategorien
  zuordnen, buchen, importieren, mit eigener Bank-Anmeldung überweisen) und **Verwalten** (umbenennen, auflösen, löschen).
  Salden, Auswertungen, Suche, Aufträge und Protokoll zeigen nur diese Konten. Die Rechte vergibst du unter
  **Einstellungen → Benutzer → Rechte …**, dort auch für eine ganze Gruppe auf einmal, oder im Menü eines Kontos unter
  **Zugriff …**. Jede Änderung bestätigst du mit Code oder Passkey; sie wirkt sofort, auch in offenen Fenstern. Regeln,
  Kategorien, Gruppen, Verknüpfungen, Benutzer und System sind Sache der Verwalter. Liegt die Gegenbuchung in einem Konto
  ohne Zugriff, steht dort nur das, ohne Namen und Betrag.
- **Konto nach der Überweisung abrufen:** Hat die Bank eine Überweisung ausgeführt, ruft MBM das Konto
  gleich danach ab, für den neuen Saldo und die Buchung. Das gilt für Bankzugänge, die bei **Alle abrufen**
  mitgenommen werden. Einen Zugang, den du daraus herausgenommen hast, etwa weil er bei jedem Abruf eine
  Freigabe verlangt, ruft MBM nicht von selbst ab.
- **App für iPhone und iPad (Vorschau):** Eine eigene App zeigt Übersicht, Konten und Umsätze, sucht mit
  derselben Suchsyntax wie der Web-Client, ordnet Kategorien zu und ruft Konten ab. Der Saldoverlauf zeigt Datum und
  Beträge an den Achsen, in den Umsätzen eines oder mehrerer Konten als Balken wie im Web-Client. Passen nicht alle Tage auf den
  Bildschirm, wischst du seitlich zu den älteren. Die Balken umfassen denselben Zeitraum wie die Liste; bei
  **Letzte 12 Monate** und **Alle** steht ein Balken je Monat für den Durchschnitt seiner Tagessalden, ein
  angeschnittener Monat blasser. Die Übersicht übernimmt die Einstellungen der Karten aus dem Web-Client, auch
  mehrere Konten und Gruppen in einer Karte und die Prognose auf der Saldokarte. Du koppelst sie mit
  dem QR-Code, den der Web-Client unter **Einstellungen → Profil → App koppeln** zeigt, oder meldest dich
  in der App mit Passwort und Code an. Nach dem Scan zeigt die App die Server-Adresse aus dem QR-Code und koppelt
  erst, wenn du bestätigst. Erreicht das iPhone diese Adresse nicht, änderst du sie unter **Adresse ändern**. Face ID schützt den Zugang, Bankdaten speichert die App nicht. Die
  App baust du selbst mit Xcode (`clients/apple/README.md`).
- **iPhone-App: Überweisen:** Im neuen Tab **Überweisen** schickst du Überweisungen und Umbuchungen an deine
  Bank: sofort, als Echtzeitüberweisung, zu einem Termin oder regelmäßig als Dauerauftrag, je nachdem, was die
  Bank für das Konto anbietet. Empfänger wählst du aus deiner Liste. Die App zeigt, ob der Name zur IBAN passt,
  und wartet auf deine Freigabe in der App der Bank oder auf die TAN. Fragt MBM vorher noch einmal nach dem
  Passwort, genügt Face ID, wenn du damit entsperrst. Schließt du die App währenddessen, zeigt sie die laufende
  Überweisung beim nächsten Öffnen wieder. Darunter steht der Verlauf; abgelehnte und abgebrochene
  Überweisungen änderst du dort und sendest sie neu.
- **iPhone-App: Aufträge:** Im Tab **Überweisen** zeigt **Aufträge** deine Daueraufträge und Terminüberweisungen
  nach Konto, mit Turnus und nächster Ausführung. In den Details stehen die nächsten Termine. Erlaubt es die Bank,
  änderst oder löschst du den Auftrag dort; vor dem Senden zeigt die App jede Änderung mit altem und neuem Wert.
  **Aufträge abrufen** holt den Stand bei der Bank.
- **iPhone-App: Mit Face ID entsperren:** Auf Wunsch legt die App dein Passwort im Schlüsselbund des
  iPhones ab, nur mit Face ID lesbar. Ist die Sitzung oder der Server gesperrt, öffnet Face ID beides
  dann ohne Tippen. Du schaltest es unter **Gerät**, beim Anmelden oder auf der Sperrseite ein. Hast du
  das Passwort im Web-Client geändert oder Face ID neu eingerichtet, fragt die App einmal neu.
- **iPhone-App: Hell oder dunkel:** Unter **Gerät** wählst du die Darstellung: **Wie System**, **Dunkel**
  oder **Hell**. Die Wahl steht in deinem Profil und gilt für alle iPhones und iPads, auf denen du
  angemeldet bist.
- **iPhone-App: Aufgelöste Konten ausgeblendet:** Die App zeigt aufgelöste Konten und Kontogruppen, in denen
  alle Konten aufgelöst sind, nicht mehr an. Unter **Gerät** oder im Web-Client unter **Einstellungen → Profil**
  (Geräteklasse **iOS**) blendest du sie mit **Aufgelöste Konten zeigen** wieder ein.
- **iPhone-App: läuft mit neueren Servern weiter:** Bringt ein Server-Update neue Felder oder Werte mit,
  etwa ein neues Kontosymbol, zeigt die App die Daten weiter an, statt mit einem Fehler abzubrechen.
  Unbekannte Symbole erscheinen als Kreis, unbekannte Kartenarten der Übersicht blendet sie aus.
- **iPhone-App: passt sie zum Server?** Server und App kennen die Stufe der Schnittstelle, für die sie gebaut
  sind. Bedient der Server die App nicht mehr, bittet sie dich, sie zu aktualisieren. Ist der Server älter als
  die App, weist die Übersicht darauf hin, und die App läuft weiter. Unter **Gerät** stehen die Versionen
  von App und Server. Die App trägt beim Bauen die Version des Repositorys, du musst sie nicht mehr von Hand
  pflegen.
- **iPhone-App: Konto in seinen Umsätzen abrufen:** Oben rechts in den Umsätzen eines Kontos rufst du genau
  dieses Konto bei der Bank ab. Schlägt der Abruf fehl, sagt die App, warum.
- **iPhone-App: Von der Karte zu den Umsätzen:** Ein Tipp auf eine Karte der Übersicht öffnet die Umsätze
  ihres Kontos, ihrer Gruppe oder Auswahl. In **Kontogruppen**, **Demnächst** und **Termine** führt jede
  Zeile zu ihrer Gruppe oder ihrem Konto. **Kategorie im Monat**, **Eingänge und Ausgaben** und **Letzte
  Umsätze** nehmen Zeitraum und Filter der Karte mit; ein Tipp auf einen Filter über der Liste entfernt ihn.
  Neu als Zeitraum sind **Dieser Monat** und **Letzter Monat**. Die Karte **Kategorie im Monat** zählt
  „Ohne Kategorie“ mit, wenn es unter ihrer Kategorie einsortiert ist, wie im Web-Client.
- **iPhone-App: Termine auf einen Blick:** In **Demnächst** und **Termine** steht das Datum als Kachel vor
  jeder Zeile, wie im Web-Client. **Demnächst** zeigt darunter den Verwendungszweck, das Konto nur, wenn die
  Aufträge von mehreren Konten kommen.
- **iPhone-App: Farben wie im Web-Client:** Hintergrund, Karten, Listen und Nebentexte tragen die Farben des
  Web-Clients, im Dunkeln das bläuliche Schwarz statt reinem Schwarz und Grau, oben mit dem leichten Schein in
  Iris. Karten der Übersicht und Zeilen der Listen stehen als Flächen mit feinem Rand darauf.

- **Sicherung im laufenden Betrieb:** Unter **Einstellungen → System** sichert **Jetzt sichern** die
  Datenbank und den Schlüsselspeicher verschlüsselt ins Datenverzeichnis unter `backups/`, ohne MBM
  anzuhalten. Automatisch geschieht das alle 24 Stunden oder so oft, wie `backupHours` (`MBM_BACKUP_HOURS`) sagt,
  auch während MBM gesperrt ist; die letzten `backupKeep` (`MBM_BACKUP_KEEP`, Standard 7) bleiben.
  Eine Sicherung öffnen die Passwörter, Passkeys und der Wiederherstellungsschlüssel, die beim Sichern
  galten. Kopiere die Sicherungen auch auf ein anderes Gerät.
- **Signierte Images:** Die Images sind mit cosign signiert (ohne Schlüssel, über Sigstore) und tragen
  eine SBOM und die Angaben, wo und woraus sie gebaut wurden. Vor dem Veröffentlichen prüft der Build sie
  auf bekannte Schwachstellen; eine kritische mit verfügbarer Korrektur hält ihn an.
- **Port nur für den eigenen Rechner:** Läuft der Reverse Proxy auf demselben Rechner wie MBM, setzt
  du in der `.env` `MBM_LISTEN=127.0.0.1:3040`. Dann erreicht den Port 3040 nur noch der Rechner
  selbst, nicht mehr das ganze Netz. Ohne Eintrag bleibt es wie bisher. Außerdem laufen alle
  Container jetzt ganz ohne Linux-Capabilities (`cap_drop: ALL`); übernimm das in deine eigene
  `compose.yaml`, wenn du sie angepasst hast.
- **Neue Oberfläche:** Web-Client und iPhone-App bekommen ein ruhigeres, gemeinsames Aussehen. Karten
  heben sich deutlicher vom Grund ab, hell mit weichem Schatten, dunkel mit einer hellen Kante. Große Beträge
  stehen kräftiger da, die Cent kleiner daneben. Termine und Aufträge zeigen ein Kalenderblatt. Text und
  Fokusrahmen haben mehr Kontrast.
- **Übersicht neu geordnet:** Auf der Saldokarte stehen Name und Zeitraum oben, darunter Betrag und Veränderung.
  **Letzte Umsätze** zeigt den Tag am Rand und das Konto mit Symbol, bei mehreren Buchungen auch die Tagessumme.
  **Demnächst** und **Termine** sagen bis 14 Tage im Voraus, wie lange es noch dauert. **Kontogruppen** zeigt die
  Symbole der enthaltenen Konten. Lange Namen brechen um, statt abgeschnitten zu werden. Das gilt für Web-Client
  und iPhone-App.
- **Umsätze neu geordnet:** Die Liste ist nach Monaten gegliedert, der Tag steht am Rand. In breiten Fenstern stehen
  Konto, Kategorie und Zweck, Betrag und Saldo in Spalten. Die Tagessumme steht nur noch an Tagen mit mehreren
  Buchungen. Vorgemerkte Umsätze haben auch in der iPhone-App einen eigenen Block.
- **Kopf der Umsätze:** Der Saldo steht in breiten Fenstern neben dem Diagramm, das dadurch flacher ist. Der Verlauf ist
  jetzt ohne eigene Wahl eine Linie. Wer Balken möchte, wählt sie je Ansicht wie bisher. Ausgaben sind im Diagramm grau
  statt rot, negative Werte nicht mehr rot. Die iPhone-App zeigt Tage als Linie und nennt den letzten Abruf.
- **Umsatzdetails:** Tag und Konto stehen beim Namen, die Angaben der Bank gesammelt darunter.
- **Überweisen und Aufträge neu geordnet:** Der Verlauf ist nach Monaten gegliedert, der Tag steht am Rand. „Neuer
  Auftrag“ ist der Hauptknopf der Aufträge, beim Überweisen ist es jedes Konto unter „Neue Überweisung von“. Beim Prüfen
  und Freigeben steht der Betrag groß beim Empfänger. In der App rufst du Aufträge über das Symbol neben „Neuer Auftrag“ ab.
- **Sagt, was nicht geladen ist:** Antwortet der Server mit einem Fehler, steht das jetzt in der Liste oder Karte,
  mit **Erneut versuchen**. Bisher sah es im Web-Client oft so aus, als gäbe es noch keine Konten, Regeln oder
  Umsätze, die Karte **Dieser Monat** zeigte 0,00 €. In der App gibt es denselben Hinweis.
- **Anmelden, Einstellungen und Dialoge überarbeitet:** Die Anmeldung steht auf einer Karte. Braucht der Server
  beim Start länger, sagt der Web-Client das. Auf dem Telefon rücken die Knöpfe in den Einstellungen unter den Text,
  statt ihn zusammenzudrücken. In der App bleibt **Entsperren** über der Tastatur sichtbar.
- **App auf dem iPad:** Die Übersicht zeigt ihre Karten unter dem Saldo in zwei Spalten. Die Texte sprechen vom iPad und
  nennen Touch ID, wo es das statt Face ID gibt.
- **iPhone-App, große Schrift:** Beim Freigeben wird die IBAN nicht mehr gekürzt.
- **Konten in der iPhone-App:** Der Kontostand steht neben dem Namen.
- **iPhone-App: besser lesbar bei großer Schrift:** Diagramme wachsen mit der Schrift, Datumsangaben überlappen nicht
  mehr, und der Saldoverlauf beginnt bei den neuesten Tagen. Die Saldokarte zeigt den Verlauf in seinem
  Wertebereich statt ab 0 €. Die Schrift auf gefüllten Knöpfen ist im hellen Design weiß statt schwarz.
- **Mehrere FinTS-Zugänge bei derselben Bank:** Hast du bei einer Bank mehrere Anmeldungen, etwa privat und
  geschäftlich, legst du für jede einen eigenen Zugang mit eigenem Namen an. Bisher ging nur einer je Bank, und
  ein zweiter Versuch konnte die Zugangsdaten des ersten ersetzen. Gibt es schon einen Zugang ohne deine
  Anmeldung, etwa den deines Partners, kannst du ihn stattdessen mitnutzen. Bankzugänge lassen sich jetzt umbenennen.
- **Kein Konto mehr doppelt:** Ist ein Konto schon über einen anderen Bankzugang in MBM, lässt es sich nicht noch
  einmal übernehmen, auch nicht über einen anderen Weg wie Enable Banking. MBM erkennt es an der IBAN. Ohne IBAN,
  etwa bei Kreditkarten, geht das nur zwischen FinTS-Zugängen derselben Bank. Schon doppelte Konten bleiben, wie sie sind.

### Geändert

- **Strengere Sicherheitsrichtlinie im Browser:** Der Web-Client lässt keine eingeschleusten Styles mehr zu,
  nur noch eigene. Jede Auslieferung der Seite bekommt dafür ein eigenes Zufallsmerkmal (Nonce), mit dem
  Dialoge, Menüs und Auswahllisten ihre Styles einfügen. Die Seite selbst speichert der Browser nicht mehr
  zwischen.

- **Anmeldung: Grenzen auch je Adresse:** Wer von einer Adresse aus einen Namen nach dem anderen
  ausprobiert, wartet nach 20 Fehlversuchen, gleich mit welchen Namen. Von einer Adresse prüft MBM
  höchstens zwei Passwörter gleichzeitig, insgesamt höchstens acht; weitere Versuche lehnt es sofort
  ab. So kann niemand mit vielen Versuchen die Anmeldung der anderen aufhalten. Hinter einem Reverse
  Proxy gehört dafür `MBM_TRUST_PROXY` gesetzt, sonst teilen sich alle die Adresse des Proxys.
- **Übersicht: leisere Überschriften:** Die Überschriften der Karten sind kleiner und grau, im Web-Client
  wie in der iPhone-App. So hebt sich der Inhalt der Karte deutlicher davon ab.
- **Überweisung: Schritte bleiben stehen:** Passt der Überweisungsdialog nicht ganz auf den Bildschirm,
  scrollt nur noch sein Inhalt. Die Schritte **Erfassen – Prüfen – Freigeben** und der Knopf zum Schließen
  bleiben oben sichtbar.
- **Sitzungssperre gilt auch für Apps:** Geräte-Tokens sperren sich nach der eingestellten Zeit ohne
  Eingabe wie ein Browser. Weiter geht es mit dem Passwort.
- **Profil: Geräteklasse iOS:** Unter **Einstellungen → Profil** stellst du Darstellung und „Beträge beim
  Start ausblenden“ für die iOS-App getrennt ein. In der Konfiguration gibt es dafür `profileDefaults.ios`.
- **Übersicht ohne Lücken:** Eine Karte rückt in eine frühere Lücke, wenn sie dort hineinpasst. Die
  Karten stehen dadurch dichter, ihre Reihenfolge auf dem Bildschirm kann aber von der beim Anordnen
  abweichen.
- **Gleiche Beträge und Daten in Web und iPhone-App:** Auf den Achsen der Diagramme rundet der Web-Client
  negative Beträge jetzt wie positive (−1,50 € ist „−2 €“) und zeigt kein „−0 €“ mehr. Die iPhone-App
  trennt Betrag und „€“ nicht mehr beim Umbruch und kürzt den Monat in der Datumskachel wie der Web-Client
  („Mär“ statt „März“). Ein Test vergleicht beide jetzt laufend.
- **Löschen nur mit Passwort:** Wer ein Offline-Konto löscht oder einen Bankzugang entfernt, bestätigt das jetzt mit
  Passwort oder Passkey. Ein offener Browser reicht dafür nicht mehr.
- **Hinweis beim letzten Passkey:** Vor dem Entfernen sagt MBM, dass es dein letzter ist, und warnt, wenn du dich danach
  außerhalb des Heimnetzes nicht mehr anmelden kannst.

### Behoben

- **Saldo beim falschen Konto:** Lieferte die Bank für eines von mehreren Konten eines Zugangs keinen Saldo, bekam es
  den Saldo des nächsten Kontos. Betroffen waren Zugänge über Enable Banking und die VW Bank. Jetzt ordnet MBM jeden
  Saldo dem Konto zu, das die Bank nennt. Falsche Salden aus früheren Abrufen bleiben im Saldoverlauf stehen.
- **Daueraufträge mit späterem Beginn:** Ein Dauerauftrag, dessen erste Ausführung noch weit in der Zukunft
  liegt, stand als „beendet“ da und ließ sich nicht ändern oder löschen. Jetzt zeigt MBM den ersten Termin.
- **Herkunft: mehrmals „Falsch zugeordnet“:** Hast du bei einer Zahlung nacheinander alle Herkünfte verworfen,
  brach MBM mit einem Fehler ab. Jetzt bleibt der Fall offen, mit „Andere Quelle“ als Vorschlag.
- **Datum statt Betrag:** Punkte und Kommas trennen in Beträgen nur noch Tausender ab. Eine Suche wie
  `>1.3.2026` suchte nach Beträgen über 132.026 €; jetzt weist MBM auf `datum>1.3.2026` hin. Das gilt auch
  für Formulare und den Import.
- **CSV-Import:** MBM erkennt die Spalten „Value Date“ und „EndToEndId“ von selbst.
- **Langer Verwendungszweck beim Ändern und erneuten Senden:** Brauchte ein Verwendungszweck mehr als vier
  Zeilen, gingen beim Ändern eines Auftrags oder beim erneuten Überweisen Leerzeichen mitten in Wörtern an die
  Bank, im Web-Client und in der iPhone-App. Solange du den Text nicht bearbeitest, bleibt er jetzt, wie er war.
- **Alte Sitzungen nach einer Serversperre:** War ein Browser oder eine App länger unbenutzt als erlaubt, ging
  die Sitzung ohne Passwort weiter, sobald ein anderes Gerät den gesperrten Server geöffnet hatte. Jetzt fragt
  sie nach Passwort oder Passkey.
- **Fehlversuche je Sitzung:** Gleichzeitig abgeschickte Passwörter umgingen die Grenze von fünf Fehlversuchen.
  Jetzt prüft MBM je Sitzung nur noch eines zur selben Zeit.
- **Zurückgesetztes Passwort:** Wer mit dem alten Passwort schon begonnen hatte, eine Authenticator-App
  einzurichten, konnte das danach noch abschließen und sich anmelden. Eine begonnene Einrichtung endet jetzt mit
  einem neuen Passwort, einem zurückgesetzten Authenticator und beim Sperren des Servers.
- **Telefon verloren: Passkeys gehen mit:** Richtest du nach **Zugang wiederherstellen → Telefon** eine neue
  Authenticator-App ein, entfernt MBM deine Passkeys. Bisher blieb auch der auf dem verlorenen Telefon gültig.
  Du legst sie unter **Einstellungen → Profil** neu an.
- **Anmeldung: Codes zählen je Konto:** Wer dein Passwort kennt, konnte von immer neuen Adressen aus Codes
  durchprobieren. Nach zehn falschen Codes wartet jetzt das Konto, gleich von welcher Adresse sie kamen. Falsche
  Passwörter sperren dich so nicht aus. IPv6-Adressen desselben Netzes (`/64`) zählen bei allen Grenzen als eine.
- **Fehlversuche am gesperrten Server:** Bisher hinterließen sie keine Spur. Jetzt stehen sie nach dem nächsten
  Entsperren im Aktivitätsprotokoll, mit Anzahl und Zeitraum, und sofort mit der Adresse im Server-Log. Auch ein
  falscher Wiederherstellungsschlüssel auf dem Anmeldebildschirm steht jetzt im Protokoll.
- **Warnung bei unverschlüsselter Verbindung:** Die iOS-App fragt nach, bevor sie sich mit einer Adresse koppelt oder dort
  anmeldet, die mit `http://` beginnt. Im Web-Client steht beim Koppeln ein Hinweis, wenn du ihn über `http://` geöffnet hast.
- **Koppeln mit Einmalcode:** Der QR-Code im Profil enthält kein dauerhaftes Geräte-Token mehr, sondern einen Code, der
  fünf Minuten und für ein Gerät gilt. Ein Foto davon nützt danach niemandem. Der Web-Client zeigt die Restzeit und
  meldet, sobald das Gerät gekoppelt ist. Schon gekoppelte Geräte und vorhandene Token gelten weiter; ein Token zum
  Abschreiben erzeugt MBM nicht mehr (`POST /api/devices` entfällt).
- **Überweisung nach Namensabweichung und Neustart:** Startete der Server neu, nachdem du „Trotzdem überweisen“ bestätigt
  hattest, aber bevor die Bank geantwortet hatte, stand die Überweisung als abgebrochen da. Jetzt steht dort
  „Ausgang unbekannt“, und MBM warnt vor dem erneuten Senden.
- **Überweisung abbrechen:** Wartet eine Überweisung auf die Freigabe in der App der Bank, fragt MBM beim Abbrechen dort
  noch einmal nach. Hast du inzwischen freigegeben, steht sie als ausgeführt da und nicht als abgebrochen. Das Abbrechen
  kann dadurch einige Sekunden dauern.
- **Die Buchung hat das letzte Wort:** Kommt zu einer abgebrochenen, abgelehnten oder nicht gesendeten Überweisung doch die
  Buchung, gilt sie als ausgeführt. Dasselbe gilt für einen neuen Auftrag, den die Bank in ihrer Liste führt. Verlauf und
  Aktivitätsprotokoll nennen die Berichtigung.
- **Auftrag gelöscht oder schon ausgeführt?** Kam auf eine Löschung keine Antwort der Bank und fehlte der Auftrag danach,
  meldete MBM ihn immer als gelöscht. Kann er schon ausgeführt sein, bleibt der Ausgang jetzt unbekannt, mit dem Hinweis,
  in den Umsätzen nachzusehen.
- **Widersprüchliche Antwort der Bank:** Nimmt die Bank einen Auftrag an und meldet zugleich an anderer Stelle einen Fehler,
  gilt er nicht mehr als abgelehnt, sondern als „Ausgang unbekannt“.
- **Benutzer entfernen:** Das geht erst, wenn keine Überweisung des Benutzers mehr läuft.
- **Gelöschter Verlaufseintrag:** Kommt dieselbe Anfrage danach noch einmal an, etwa nach einer schlechten Verbindung,
  überweist MBM nicht ein zweites Mal. Das gilt bis zum Neustart des Servers.
- **Anfragen fremder Seiten:** Eine andere Seite unter derselben Domain konnte die Prüfung mit einer anders geschriebenen
  Adresse umgehen, MBM etwa sperren oder mitlesen, was sich ändert. Jetzt gilt die Prüfung für jede Schreibweise.
- **Abgelehnte PIN:** Hat die Bank eine gespeicherte PIN abgelehnt, sendet MBM sie nicht mehr bei jedem Abruf und jeder
  Überweisung erneut. So sperrt die Bank den Zugang nicht nach einigen Versuchen. Weiter geht es, sobald du die PIN unter
  **Bankzugänge** neu einträgst, bei der VW Bank Benutzername und Passwort.
- **Passkeys nicht mehr blockierbar:** Wer ohne Anmeldung sehr viele Passkey-Anfragen stellte, konnte fünf Minuten lang alle
  von der Anmeldung und vom Bestätigen aussperren. Jetzt gilt eine Grenze je Adresse, und angemeldete Sitzungen haben eigene Plätze.
- **Einstellungen `0`, `no` und `off`:** `MBM_BANK_DIRECTORY_UPDATE=0` ließ den Abruf bei der Bundesbank an. Jetzt lesen alle
  Ja/Nein-Variablen `1/true/yes/on` und `0/false/no/off` gleich.
- **Gescheitertes Update:** Brach ein Update der Datenbank mittendrin ab, überschrieb der nächste Versuch die Kopie von vor dem
  Update. Jetzt bleibt sie, bis das Update ganz durchgelaufen ist, und MBM sagt beim Entsperren, was los ist.
- **Ältere Version von MBM:** Sie öffnet eine Datenbank nicht mehr, die eine neuere Version schon umgestellt hat, und schreibt
  nichts hinein.
- **Stromausfall:** Schlüsseldatei, Sicherungen und jede Änderung an der Datenbank liegen jetzt sicher auf der Platte, bevor es
  weitergeht. Bisher konnte eine gerade gesendete Überweisung danach im Verlauf fehlen.
- **Wertstellung am 30. Februar:** Banken nennen bei Zinsen manchmal Tage, die es nicht gibt. Eine solche Buchung ließ jeden
  Abruf des Kontos scheitern. Jetzt zählt der letzte Tag des Monats.
- **Nichts fehlt mehr ohne Hinweis:** Umsätze, die MBM nicht lesen konnte, fielen still weg. Jetzt nennt der Abruf ihre
  Anzahl. Kommt von den Umsätzen eines Kontos nur ein Teil an, sagt MBM das, behält die vorgemerkten Umsätze und holt den
  Zeitraum beim nächsten Abruf noch einmal. Eine unvollständige Liste von Daueraufträgen oder Terminüberweisungen ersetzt
  die gespeicherte nicht mehr.
- **Nur Euro:** Konten in anderer Währung ließen sich übernehmen, und 1.000 USD zählten als 1.000 €. Jetzt lehnt MBM solche
  Konten ab. Umsätze in anderer Währung auf einem Euro-Konto lässt es bei jedem Bankzugang aus und nennt ihre Anzahl.
- **„Heute“ nach Mitternacht:** Im Container rechnete MBM von 0 bis 1 Uhr, im Sommer bis 2 Uhr, noch mit dem Vortag. Die
  Images laufen jetzt in deutscher Zeit.
- **Viele Umsätze:** Mit sehr vielen Umsätzen, etwa 100.000, brauchten Konten, Saldoverlauf und Umsatzliste je rund eine
  Sekunde und hielten so lange alles andere auf. Jetzt sind es weniger als 0,1 Sekunden. Der Server darf dafür mehr
  Arbeitsspeicher nutzen: je nach Größe der Datenbank bis zu 128 MB statt 16 MB.
- **Server kurz nicht erreichbar:** Eine Fehlerseite ersetzte die ganze App, und angefangene Eingaben waren weg, oder die
  App zeigte ohne Hinweis alte Daten. Jetzt bleibt alles stehen, und ein Hinweis sagt, dass die Verbindung fehlt. Bei der
  Rückkehr zum Fenster und mit **Erneut versuchen** verbindet sich die App sofort neu.
- **Vorleseprogramme:** Die Symbole in der Seitenleiste gelten nicht mehr als Tasten ohne Namen. Die Pfeile zum Auf- und
  Zuklappen nennen ihren Eintrag.
- **Schlüssel im Arbeitsspeicher:** Nach dem Sperren und nach jeder Anmeldung blieben einzelne Schlüssel im Speicher liegen.
  Jetzt überschreibt MBM sie alle, sobald es sie nicht mehr braucht.
- **Antworten der Banken:** Eine fehlerhafte oder bösartige Adresse konnte endlos Daten schicken und den Server zum Absturz
  bringen. MBM bricht jetzt bei 20 MB ab. Reißt die Verbindung mitten in der Antwort ab, sagt der Abruf das, statt einen
  internen Fehler zu melden.
- **FinTS-Adressen im eigenen Netz:** Über die FinTS-Adresse eines Bankzugangs ließ sich prüfen, welche Geräte in deinem Netz
  antworten. MBM spricht jetzt nur noch mit Banken im Internet.
- **iPhone-App:** Sperrt sich die Sitzung oder der Server, behält die App keine Bankdaten mehr im Speicher.
- **Freigabe bei mehreren PayPal-Konten:** In den Einstellungen nannte der Kopf des Bankzugangs nur die
  Freigabe des Kontos, das zuerst abläuft. Jetzt steht jede Frist nur noch beim jeweiligen Konto.

### Upgrade

- **Alle bisherigen Benutzer werden Verwalter:** Beim Update ändert sich für niemanden etwas. Soll jemand nur bestimmte Konten
  sehen, mach daraus unter **Einstellungen → Benutzer → Rechte …** ein Mitglied und wähle die Konten. Neue Benutzer sind
  ohne andere Wahl Mitglieder ohne Konten. Mindestens ein Verwalter bleibt immer. Die Rechte regeln, was MBM zeigt und
  zulässt; wer an den Server selbst und seinen Schlüssel kommt, kommt weiter an alle Daten.
- **Tägliche Sicherung ist an:** Ohne eigene Einstellung legt MBM beim ersten Start eine Sicherung unter `backups/` an, danach
  alle 24 Stunden. Die letzten sieben bleiben, von Hand angelegte zählen mit. Eine, die du länger behalten willst, kopierst
  du vorher woanders hin, oder du erhöhst `MBM_BACKUP_KEEP`. Plane im Datenverzeichnis Platz für sieben Kopien der Datenbank
  ein. `MBM_BACKUP_HOURS=0` schaltet die automatische Sicherung ab.
- **MBM prüft die Konfiguration beim Start strenger:** Steht in deiner `config.yaml` ein unbekannter oder vertippter Schlüssel,
  startet MBM nicht und nennt ihn im Log. Bisher blieb zum Beispiel `passwordNetwork` statt `passwordNetworks` ohne Wirkung und
  ohne Hinweis. Ebenso bricht der Start ab bei Listen ohne Eintrag (`MBM_PASSWORD_NETWORKS=","`), bei Ja/Nein-Variablen mit
  anderen Werten und bei `MBM_TRUST_PROXY=1`; dort gehört die Adresse des Proxys hin. Vor unbekannten `MBM_…`-Variablen warnt
  das Log nur.
- **Zurück zu einer älteren Version:** Die neue Sperre für neuere Datenbanken wirkt erst ab dieser Version. Gehst du auf 0.13.0
  oder älter zurück, warnt noch nichts: Spiel dafür vorher die Kopie `mbm.db.before-…` oder eine Sicherung zurück.
- **Konten in anderer Währung:** Hast du schon ein solches Konto in MBM, wird es nicht mehr abgerufen; der Abruf nennt es.
  Gelöscht wird nichts, der bisherige Saldo zählt aber weiter mit, als wäre er in Euro. Löse das Konto vom Bankzugang und
  lösche es, oder löse es auf.
- **Zeitzone der Images:** Sie ist jetzt `Europe/Berlin` statt UTC. Eine andere setzt du mit `TZ` in Compose, bei getrennten
  Containern in jedem.
- **FinTS-Adresse im eigenen Netz:** Nutzt du einen Bankzugang mit einer privaten Adresse, etwa für einen Banksimulator, setz
  `MBM_FINTS_PRIVATE_ADDRESSES=1` beim Container mit dem FinTS-Konnektor. Echte Banken sind nicht betroffen.

### Features

* **apple:** Kategorie nur mit Recht zum Bearbeiten ändern ([6f484be](https://github.com/stefgo/my-banking-manager/commit/6f484bec61e95dcb13ad1487339f06faa0ebbe74))
* **bankzugänge:** mehrere FinTS-Zugänge bei derselben Bank ([49a0bec](https://github.com/stefgo/my-banking-manager/commit/49a0bec09e28e3323a85286c94461144940645ee))
* **benutzer:** Rechte im Web-Client vergeben und beachten ([07dc704](https://github.com/stefgo/my-banking-manager/commit/07dc70464950eec9ffaa77eab68cc3e59a9418e4))
* **benutzer:** Rollen und Rechte je Konto auf dem Server ([ce210bf](https://github.com/stefgo/my-banking-manager/commit/ce210bfa967078cac6fb5e8f5e08c1afdf8d739f))
* **docker:** Adresse des Ports wählbar, ohne Capabilities ([6266493](https://github.com/stefgo/my-banking-manager/commit/62664934a6ade8dd54d343f54ef990263615f08a))
* **ios:** App für iPhone und iPad (Vorschau, Stufe 1) ([78f4068](https://github.com/stefgo/my-banking-manager/commit/78f40680ccb6061a0681d8079bcbdfe96a449508))
* **ios:** App liest Antworten neuerer Server ([8cf24dc](https://github.com/stefgo/my-banking-manager/commit/8cf24dca04b5d80c1367294c4858b866c8d035a8))
* **ios:** App und Server prüfen, ob sie zusammenpassen ([8aeea9a](https://github.com/stefgo/my-banking-manager/commit/8aeea9a83e4c798dacdbc0de1f831c5a938aa133))
* **ios:** aufgelöste Konten ausblenden, Schalter im Profil ([24a7a57](https://github.com/stefgo/my-banking-manager/commit/24a7a5732671fda2d6d73e2a0bc51c0bd68584eb))
* **ios:** Aufträge in der iPhone-App ([7b613ac](https://github.com/stefgo/my-banking-manager/commit/7b613ac5f111d8e138506aeaf4ef637b2e4173fe))
* **ios:** Darstellung hell, dunkel oder wie System in der App wählen ([172cc33](https://github.com/stefgo/my-banking-manager/commit/172cc338b5fb8851ee990d64e7b1ca64dd57c9bc))
* **ios:** Farben wie im Web-Client ([3af2111](https://github.com/stefgo/my-banking-manager/commit/3af2111eff3ed0ceb171d00278b551d7d3c58f75))
* **ios:** Karten der Übersicht führen zu ihren Umsätzen ([6343f37](https://github.com/stefgo/my-banking-manager/commit/6343f3799ba9374c45e1696102f11f3b29730c2c))
* **ios:** Kontenliste ohne „Alle Konten“, Gruppen als Abschnitte mit Pfad ([2ec3ca2](https://github.com/stefgo/my-banking-manager/commit/2ec3ca2c3543dde426c541e061aa84226053433e))
* **ios:** Konto in seinen Umsätzen abrufen ([e0970e2](https://github.com/stefgo/my-banking-manager/commit/e0970e205f7be19906460261270e960020c01dc1))
* **ios:** Passwort optional mit Face ID entsperren ([ade7b54](https://github.com/stefgo/my-banking-manager/commit/ade7b54b5f63ea6a2d9a1952327739a70366a67d))
* **ios:** Saldobalken folgen dem Zeitraum und scrollen seitlich ([2a8af97](https://github.com/stefgo/my-banking-manager/commit/2a8af97172d3ac70d97bca5acb56ecb27b45b804))
* **ios:** Saldoverlauf in den Umsätzen als Balken ([3a42ad4](https://github.com/stefgo/my-banking-manager/commit/3a42ad48274def6c1d5c0b238205a83fef693702))
* **ios:** Tab „Umsätze“ entfernen ([66d877a](https://github.com/stefgo/my-banking-manager/commit/66d877ab6d3e8319a0088dfd13ef93eaef314220))
* **ios:** Überweisen in der iPhone-App ([bc1c3a0](https://github.com/stefgo/my-banking-manager/commit/bc1c3a09c24811c382d4cd0cb213e94d76d1340d))
* **kopplung:** QR-Code mit Einmalcode statt Geräte-Token ([25c61de](https://github.com/stefgo/my-banking-manager/commit/25c61de22b8d15b4920e28417a506708917aeb18))
* Oberfläche von Web-Client und App überarbeiten ([31d0e2c](https://github.com/stefgo/my-banking-manager/commit/31d0e2c3996cf664629052dde91e40c6f1099516))
* **server:** Sicherung im laufenden Betrieb ([ffb255e](https://github.com/stefgo/my-banking-manager/commit/ffb255e289315e15bc2d7a5e2f3e385d0d08924f))
* **sicherheit:** Löschen von Konto und Bankzugang bestätigen ([4ec81a6](https://github.com/stefgo/my-banking-manager/commit/4ec81a6a098552b384f99befdb2c6211c111b524))
* **sicherheit:** Styles nur mit Nonce je Auslieferung ([704f2f3](https://github.com/stefgo/my-banking-manager/commit/704f2f34a1570f166396fcc405c4468a6126ef94))
* **sicherung:** täglich sichern, wenn nichts anderes eingestellt ist ([68a6ccd](https://github.com/stefgo/my-banking-manager/commit/68a6ccd3b93e86c87b46436b5898220550e262fa))
* **übersicht:** Karten füllen frühere Lücken ([ed6280a](https://github.com/stefgo/my-banking-manager/commit/ed6280a0937c492158f77759963c7d59d13912cc))
* **übersicht:** Termine mit Datumskachel, leisere Kartenüberschriften ([f99de79](https://github.com/stefgo/my-banking-manager/commit/f99de7915a76a0a55d1d0a83b5ea3610774980e0))
* **überweisung:** Konto nach ausgeführter Überweisung abrufen ([6bcf58a](https://github.com/stefgo/my-banking-manager/commit/6bcf58a308de02d038640a6818234b2e66ddcc41))
* **web:** vor dem Entfernen des letzten Passkeys warnen ([e3ae9e8](https://github.com/stefgo/my-banking-manager/commit/e3ae9e8f651d1070f18d8c4516a75b05daa76344))

### Bug Fixes

* **abruf:** nichts blockiert, fehlt oder zählt falsch ohne Hinweis ([1643964](https://github.com/stefgo/my-banking-manager/commit/1643964f5185387bc41576662a4337939b3c627b))
* **abruf:** Salden über die Konto-ID zuordnen ([be34251](https://github.com/stefgo/my-banking-manager/commit/be34251e20971f3db7b832d917b2cb63736658d1))
* **anmeldung:** begonnene TOTP-Einrichtung endet mit neuem Passwort ([2e6cd1f](https://github.com/stefgo/my-banking-manager/commit/2e6cd1ffd6ad8ba4b412b400e8c2adbdc4350004))
* **anmeldung:** falsche Codes zählen je Konto über alle Adressen ([ef11d00](https://github.com/stefgo/my-banking-manager/commit/ef11d000e741a32792127cd43432b735b25ba6e1))
* **anmeldung:** Fehlversuche am gesperrten Server hinterlassen eine Spur ([45d8ff9](https://github.com/stefgo/my-banking-manager/commit/45d8ff9bee18adab8ffc2e6c2fe17de31cded18f))
* **anmeldung:** Grenze der Fehlversuche gilt auch parallel ([b8c9fb9](https://github.com/stefgo/my-banking-manager/commit/b8c9fb926107f16c0dd8e1edcbe75c0854372e10))
* **anmeldung:** Passkeys gehen mit dem verlorenen Telefon ([661c20e](https://github.com/stefgo/my-banking-manager/commit/661c20eb0862e07556bbf83506c03b1349294906))
* **anmeldung:** Untätigkeit zählt über Serversperre und Neustart hinweg ([0ecfa9e](https://github.com/stefgo/my-banking-manager/commit/0ecfa9ee37f7c0cfd573d89b2824c94dd66e85ab))
* **anmeldung:** Versuche je Adresse begrenzen ([eab927a](https://github.com/stefgo/my-banking-manager/commit/eab927a7342a5b57209623fa0eb04771b7d7e58d))
* **apple:** Bankdaten bei jeder Sperre aus dem Speicher nehmen ([8b21adf](https://github.com/stefgo/my-banking-manager/commit/8b21adfc9cfa7ede168eb0f4bc8912113d07c450))
* **aufträge:** Beginn in der Ferne, dazu Herkunft, Beträge und CSV-Spalten ([e7ed776](https://github.com/stefgo/my-banking-manager/commit/e7ed776dcbf8f8ad7b86cf78590e0c203bacbb01))
* **bankzugang:** abgelehnte gespeicherte PIN nicht erneut an die Bank senden ([de530cf](https://github.com/stefgo/my-banking-manager/commit/de530cfeb92d61320fbe5fd0e222334255d16653))
* **bankzugänge:** Frist bei mehreren Freigaben nur noch beim Konto ([c5fad85](https://github.com/stefgo/my-banking-manager/commit/c5fad85fcc47b0387299fb2c76371c6970e8f2c4))
* **benutzer:** Gegenbuchung in fremdem Konto nicht mitändern ([9ce0246](https://github.com/stefgo/my-banking-manager/commit/9ce024637467c976f8b3c7d9da5cef6b0181a3e9))
* **datenbank:** Updates und Schlüsseldatei überstehen Abbruch und Stromausfall ([c39fed0](https://github.com/stefgo/my-banking-manager/commit/c39fed07c3fa65060db6c9d07923800d3ae2c327))
* **deps:** semver über umzug auf 7.8.6 heben (GHSA-rfgr-cjwv-66j6) ([bf7122f](https://github.com/stefgo/my-banking-manager/commit/bf7122faba4f2e974fd3c241e363c51fa0251f6f))
* **docker:** Images rechnen „heute“ in deutscher Zeit ([543479e](https://github.com/stefgo/my-banking-manager/commit/543479eca39b653ae09ba291e866f717688421a8))
* **ios:** Absturz des Swift-Compilers 6.3 beim Bau umgangen ([511b9f1](https://github.com/stefgo/my-banking-manager/commit/511b9f1d495436f9aa8855a01013951a4c591db5))
* **ios:** Achsen mit Datum und Beträgen im Saldodiagramm zeigen ([14c07b9](https://github.com/stefgo/my-banking-manager/commit/14c07b903fc18e489141b7627d78ee36a75461f3))
* **ios:** Achsenbeschriftung im Saldodiagramm in den Farben des Web-Clients ([60d8862](https://github.com/stefgo/my-banking-manager/commit/60d8862fa472bd01da772b40ec969c8975ef43b7))
* **ios:** Betrag in Umsatz- und Kontoliste in eigener Zeile ([67f5998](https://github.com/stefgo/my-banking-manager/commit/67f5998050b6fba0c05a81177bad910f4f3e4317))
* **ios:** Datumskachel fester und dezenter ([a0e33b9](https://github.com/stefgo/my-banking-manager/commit/a0e33b98a44304cbda06c7d1dec64043642da277))
* **ios:** Einstellungen der Übersichtskarten wie im Web-Client berücksichtigen ([2220aaa](https://github.com/stefgo/my-banking-manager/commit/2220aaa617118a381395e121038485fe64d271b9))
* **ios:** Gruppenpfad in der Kontenliste nicht mehr abschneiden ([afb0394](https://github.com/stefgo/my-banking-manager/commit/afb0394fe0dd2f747d5bb54561b2f2e411750c67))
* **ios:** IBAN als Untertitel unter dem Kontonamen ([4276109](https://github.com/stefgo/my-banking-manager/commit/427610908060af6e87d2b1cee11f79c9527a248b))
* **ios:** IBAN unter dem Kontonamen statt unter dem Saldo ([c0da2e1](https://github.com/stefgo/my-banking-manager/commit/c0da2e12e8eed9186c9afdedce187d3b2db6c1d5))
* **ios:** Karten „Demnächst“ und „Termine“ nicht mehr abschneiden ([49cd120](https://github.com/stefgo/my-banking-manager/commit/49cd120885dc3bf00f832dd7e48bf12df7ad5786))
* **ios:** Konten in Untergruppen im Kontenbaum zeigen ([32254d0](https://github.com/stefgo/my-banking-manager/commit/32254d0ba0b20be692a8df72d48c38caab2391e7))
* **ios:** Kontogruppen in der Übersicht zweizeilig zeigen ([2b4580b](https://github.com/stefgo/my-banking-manager/commit/2b4580bc55d677c092ee6e6414d4ac2df6555521))
* **ios:** Kontogruppen so groß wie die Kontonamen ([8983551](https://github.com/stefgo/my-banking-manager/commit/89835513b3ea16a0343976d9e4e1874785207564))
* **ios:** Name und Kategorie in der Umsatzliste nicht mehr abschneiden ([573cac1](https://github.com/stefgo/my-banking-manager/commit/573cac16bd17defd11b84ac310fe35e57b9a6071))
* **ios:** Server-Adresse nach dem QR-Scan bestätigen ([47bada0](https://github.com/stefgo/my-banking-manager/commit/47bada03edec88414784ba6c26c9f76a10287c44))
* **ios:** tiefsten Stand der Prognose nicht mehr auf der Saldokarte zeigen ([d188401](https://github.com/stefgo/my-banking-manager/commit/d18840114b30bc8342ee4581b3f43a53520e5de2))
* **ios:** weniger Abstand über der Betragskarte in den Umsatzdetails ([416f3e4](https://github.com/stefgo/my-banking-manager/commit/416f3e49737fe9797faec73cb611b4547be6a0e5))
* **ios:** Zeile „Kategorie“ in den Umsatzdetails nicht mehr übergroß ([299be14](https://github.com/stefgo/my-banking-manager/commit/299be145f95e119a494d5f341cbefb4ad82fcf94))
* **ios:** Zeile „Verbindung“ in der Geräte-Ansicht so hoch wie die anderen ([37f84dd](https://github.com/stefgo/my-banking-manager/commit/37f84dde74f1a2e87e6334c7f03fd16b19074ed0))
* **konfiguration:** falsche Einstellungen beim Start melden ([56bff46](https://github.com/stefgo/my-banking-manager/commit/56bff46118b5b477f5a057ab72107d2d81e78adc))
* **konnektoren:** Bankantworten begrenzen, Adressen im eigenen Netz ablehnen ([8ae784a](https://github.com/stefgo/my-banking-manager/commit/8ae784abcacd1616f804549eb11df3767a6ac5e3))
* **kopplung:** Warnung vor unverschlüsselter Verbindung ([504b46f](https://github.com/stefgo/my-banking-manager/commit/504b46f7c6a87057ef4b14266528ad11f4b509ba))
* **log:** geheime Felder auf fünf Ebenen schwärzen ([4ac13d1](https://github.com/stefgo/my-banking-manager/commit/4ac13d10b8907a6d0c41644cb5f89cd23415911c))
* **passkeys:** Anmeldung lässt sich nicht mehr für alle blockieren ([1f7bd9a](https://github.com/stefgo/my-banking-manager/commit/1f7bd9a40bbeee591ec4ce68bfde37163df8e6fa))
* **server:** kleinere Anfragegrenze außer beim Import ([fbfb154](https://github.com/stefgo/my-banking-manager/commit/fbfb1548beb0c2ff48198122c9e4235a5052f26f))
* **sicherheit:** Prüfung fremder Seiten gilt für jede Schreibweise der Adresse ([9391740](https://github.com/stefgo/my-banking-manager/commit/9391740b00ecd28cafef6758511061bcdeb07e24))
* **sicherheit:** Schlüssel nach Gebrauch im Speicher überschreiben ([4a72562](https://github.com/stefgo/my-banking-manager/commit/4a7256275208618a835924f1cac6d40f84f16374))
* **überweisen:** Befunde aus dem Review vor dem Release behoben ([09f80b9](https://github.com/stefgo/my-banking-manager/commit/09f80b97f0221ead50a50b31aeb93390c86a5dfc))
* **überweisungen:** Ausgang nie zu früh als abgebrochen, abgelehnt oder gelöscht melden ([5880e0d](https://github.com/stefgo/my-banking-manager/commit/5880e0df10e6c135675f5cbc04b05dc61e3307b4))
* **überweisung:** Schritte im Dialog bleiben beim Scrollen sichtbar ([ed27035](https://github.com/stefgo/my-banking-manager/commit/ed2703519ef9d5a334c604a6a819d52513770f04))
* **web:** Ankreuzfeld in „Was MBM gelernt hat“ steht wieder neben dem Text ([3b87eed](https://github.com/stefgo/my-banking-manager/commit/3b87eedba7eb5f8ebe45dc3fb7ef320efc79ecc7))
* **web:** App bleibt stehen, wenn der Server nicht erreichbar ist ([b3a4860](https://github.com/stefgo/my-banking-manager/commit/b3a48602c1ddaa1905715d8995cbab252ca4482e))
* **web:** Symbole und Pfeile der Seitenleiste für Vorleseprogramme ([7154acf](https://github.com/stefgo/my-banking-manager/commit/7154acff0423453267ea9754b74f13ab4914d897))

### Performance

* **server:** Konten, Verlauf und Umsatzliste auch mit 100.000 Umsätzen schnell ([e2d574b](https://github.com/stefgo/my-banking-manager/commit/e2d574ba5f744be4ff2c40b1b13a93c6b3897b3b))

## [0.13.0](https://github.com/stefgo/my-banking-manager/compare/v0.12.1...v0.13.0) (2026-12-20)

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
- **Anmelden mit Passkey:** Unter **Einstellungen → Profil → Passkeys** legst du nach Passwort und Code
  einen Passkey an, etwa mit Face ID, Touch ID, Windows Hello, einem Passwort-Manager oder einem
  Sicherheitsschlüssel. Er ersetzt beim Anmelden Passwort und Code und entsperrt auch einen gesperrten
  Server. Der Passkey muss die Erweiterung PRF beherrschen: Aus ihr leitet MBM einen eigenen Schlüssel für
  deine Daten ab, wie aus dem Passwort. Nicht jeder Passwort-Manager kann das. Dann sagt MBM es gleich beim
  Anlegen, und du legst den Passkey etwa im Browser, im Schlüsselbund oder auf dem Smartphone an. Auch
  Bestätigungen, etwa für Überweisungen, ein Geräte-Token oder einen neuen Benutzer, gehen mit dem Passkey
  statt Passwort oder Code. Lege am besten zwei an. Passkeys
  brauchen HTTPS (oder `localhost`). Setzt jemand anderes dein Passwort oder deinen Authenticator zurück
  oder nutzt du den Wiederherstellungsschlüssel, entfernt MBM deine Passkeys.
- **Passwort nur aus dem Heimnetz:** Mit `passwordNetworks` (bzw. `MBM_PASSWORD_NETWORKS`) nennst du
  die Netze, aus denen Passwort und Wiederherstellungsschlüssel gelten, etwa `192.168.0.0/16`. Von
  außerhalb geht die Anmeldung dann nur mit einem Passkey; Geräte-Tokens gelten weiter. Hinter einem Proxy
  braucht das `trustProxy` mit der Adresse des Proxys. Unter **Einstellungen → System → Diese Verbindung** siehst du, wie MBM deine
  Verbindung einordnet. Ohne Einstellung ändert sich nichts.
- **Aufbewahrung des Protokolls einstellbar:** Unter **Einstellungen → Protokoll** legst du fest, wie lange
  das Protokoll seine Einträge behält: 3 oder 6 Monate, 1, 2, 5 oder 10 Jahre oder unbegrenzt (wie bisher).
  Die Einstellung gilt für alle Benutzer und braucht dein Passwort. Ältere Einträge löscht MBM sofort,
  danach einmal täglich und beim Entsperren.

- **Umbuchung auf ein eigenes Konto:** Im Überweisungsdialog wählst du unter **An Konto**, wohin das Geld
  geht: **Überweisung** an einen beliebigen Empfänger (wie bisher, vorgewählt) oder eines deiner anderen
  Bankkonten, in der Reihenfolge der Kontoübersicht. Bei einem Konto entfallen Empfänger-Suche und IBAN.
  Den Empfänger trägt MBM mit dem Kontoinhaber vor, den die Bank meldet; fehlt er, mit dem Namen, den du
  zuletzt für diese IBAN verwendet hast. Konten ohne IBAN, etwa Kreditkarten, stehen nicht in der Liste.
  Das geht auch als Terminüberweisung oder Dauerauftrag, etwa für eine monatliche Sparrate.

- **Termine mit aktuellem Saldo:** In den Infos eines Kontos oder einer Kontogruppe kann ein Termin statt
  eines festen Betrags den aktuellen Saldo zeigen, etwa „Zinsbindung endet – Saldo“. Schalte dafür im
  Dialog **Infos** beim Termin das Geldbörsen-Symbol neben dem Betrag ein. Angezeigt wird immer der Saldo
  von heute, wie ein Betrag, im Infos-Feld der Umsatzliste und in der Karte **Termine** der Übersicht. Bei
  einer Kontogruppe ist es die Summe ihrer offenen Konten samt Untergruppen.

### Geändert

- **Überweisung: Ausführung und PIN beim Prüfen:** Ob sofort, in Echtzeit, am Datum oder regelmäßig, und die
  PIN, falls deine Bank sie verlangt, wählst bzw. gibst du jetzt im Schritt **Prüfen** ein, direkt vor
  **An die Bank senden**. Das Formular davor wird dadurch kürzer. **Von Konto** zeigt immer alle Konten zur
  Auswahl, auch wenn du die Überweisung über ein Konto gestartet hast; dieses ist dann vorgewählt.

- **Freigabe in der App ohne Dialog:** Wartet ein Abruf auf eine Freigabe in der App der Bank, öffnet sich
  der Abrufdialog nicht mehr. Ein Hinweis bittet um die Freigabe, und der Knopf **Alle abrufen** trägt einen
  Punkt, bis sie da ist. Ein Klick darauf zeigt den Abruf, dort kannst du ihn auch abbrechen. Läuft die
  Freigabe ab oder lehnst du sie in der App ab, meldet das ein Hinweis. Braucht die Bank eine TAN zum
  Eintippen, öffnet sich der Dialog wie bisher.
- **iPhone: App bleibt in der Bildschirmbreite:** Safari zoomte beim Antippen eines Eingabefelds, etwa der
  Suche, in die Seite hinein und danach nicht wieder heraus; die App war dann breiter als der Bildschirm.
  Auf Touch-Geräten haben Eingabefelder jetzt eine Schrift von 16 px, so zoomt Safari nicht mehr.

- **Saldo-Karte: Änderung über den gewählten Zeitraum:** Die Karte **Saldo mit Verlauf** zeigt die Änderung
  des Saldos jetzt über den Zeitraum des Verlaufs, „seit 30 Tagen“ oder „seit 90 Tagen“, je nach Einstellung
  der Karte, statt „seit Monatsbeginn“. Sie zählt die Umsätze derselben Tage wie „Letzte 30 Tage“ bzw.
  „Letzte 90 Tage“ in der Umsatzliste.

- **VW Bank: künftige Buchungen sofort als vorgemerkt:** Eine Gutschrift, die die VW Bank sofort im
  Saldo zeigt, aber erst zum nächsten Geschäftstag bucht (etwa eine Echtzeitüberweisung am Wochenende),
  fehlte bis zu diesem Tag in der Umsatzliste. Jetzt erscheint sie beim Abruf gleich als vorgemerkt und am
  Buchungstag als gebucht; Kategorie und eigene Texte bleiben dabei erhalten. Der Kontostand bleibt der der Bank.

### Upgrade

- Migration 0053 ergänzt die Bankanmeldungen um die Einstellung für „Alle abrufen“. Alle bestehenden
  Anmeldungen bleiben dabei.
- Migration 0054 baut das Protokoll neu auf, damit eine Kennung nach dem Löschen alter Einträge nie
  wiederkommt; alle Einträge bleiben. Neu sind die Tabellen für die Umsätze eines Eintrags und für
  Einstellungen der Installation. Einträge von vorher zeigen keine Änderungen und keinen Verweis.
- Migration 0055 ergänzt die Tabelle für Passkeys. Die Schlüsseldatei `keystore.json` erhält je Passkey
  einen eigenen Eintrag, sobald du einen anlegst; ohne Passkey bleibt sie unverändert.
- Migration 0056 ergänzt die Konten um den Kontoinhaber, wie die Bank ihn meldet. Bestehende Bankkonten
  erhalten ihn beim nächsten Abruf.

### Features

* **abruf:** App-Freigabe im Hintergrund, Zugang aus „Alle abrufen“ herausnehmen ([6388584](https://github.com/stefgo/my-banking-manager/commit/638858478cf33a2450fdf9fa79473057fcc9e390))
* **anmeldung:** Passkeys mit PRF, Passwort nur aus internen Netzen ([2ad9f17](https://github.com/stefgo/my-banking-manager/commit/2ad9f17b64177c61fa65e14d7fd2824060cb558b))
* **infos:** Termine mit aktuellem Saldo statt festem Betrag ([0d92a1f](https://github.com/stefgo/my-banking-manager/commit/0d92a1f65722c8c82dcb87fb2b76b0444702036e))
* **protokoll:** Änderungen an Umsätzen mit Verweis, Aufbewahrung einstellbar ([ac256d5](https://github.com/stefgo/my-banking-manager/commit/ac256d51bf9a12a31bff65ac788ca9e9ca3aa1b1))
* **übersicht:** Saldo-Änderung über den gewählten Zeitraum statt seit Monatsbeginn ([d9cd11f](https://github.com/stefgo/my-banking-manager/commit/d9cd11f5f0245698fc3d8539090dffdcc9ded238))
* **überweisung:** Umbuchung auf ein eigenes Konto, Ausführung beim Prüfen ([657307b](https://github.com/stefgo/my-banking-manager/commit/657307b3317fb3d06642a09e11ed885a106c98c5))

### Bug Fixes

* **infos:** Saldo eines Termins wie einen Betrag zeigen ([6771e32](https://github.com/stefgo/my-banking-manager/commit/6771e326c721497f31b1a30cf77d39a356cd922d))
* **passkeys:** ausführlicherer Fehlertext ohne PRF ([a305652](https://github.com/stefgo/my-banking-manager/commit/a305652aaa1bafb3ec243c377441e05b26718d6d))
* **vwbank:** künftige Buchungen als vorgemerkt übernehmen ([7e451fb](https://github.com/stefgo/my-banking-manager/commit/7e451fb8ed20e51ef495f68e39c9af1df31347bf))
* **web:** App auf dem iPhone in Bildschirmbreite halten ([2464bd8](https://github.com/stefgo/my-banking-manager/commit/2464bd8f42ad3958bc9ce38a263bff3440ab4d2e))

## [0.12.1](https://github.com/stefgo/my-banking-manager/compare/v0.12.0...v0.12.1) (2026-12-17)

### Neu

- **VW Bank (nur Umsätze):** Tages- und Festgeld der Volkswagen Bank lassen sich jetzt abrufen, über
  **Konto hinzufügen → VW Bank (nur Umsätze)**. Die VW Bank bietet weder FinTS noch PSD2 an. MBM liest
  deshalb Salden und Umsätze über ihr Online-Banking, mit deinem Benutzernamen und Passwort; beides liegt
  verschlüsselt auf dem Server. Jeder Abruf braucht eine Freigabe in der App der VW Bank, auch bei
  **Alle abrufen**. Danach meldet MBM sich gleich wieder ab. Der Zugang liest nur: Überweisen und Aufträge
  gibt es darüber nicht. Lehnt die Bank die Anmeldung ab, führt **Zugangsdaten ändern** in den
  Bankzugängen und im Abrufdialog zu neuen Zugangsdaten. Ändert die Bank ihr Online-Banking, bricht der
  Abruf ab, ohne etwas zu übernehmen, und nennt die Stelle, die nicht mehr passt.

### Upgrade

- Migration 0052 nimmt die neue Zugangsart „Online-Banking“ in die Bankzugänge auf. Bestehende Zugänge
  bleiben, wie sie sind.
- `mbm-server-full` enthält den VW-Bank-Konnektor. Er spricht nur mit dem Online-Banking der VW Bank und
  nur, wenn jemand diesen Zugang einrichtet. `MBM_VWBANK_EMBEDDED=0` lässt ihn weg.
- Für getrennte Container (`compose.split.yaml`) gibt es das neue Image `mbm-vwbank` mit dem Dienst
  `vwbank` und `MBM_VWBANK_SOCKET` am Server. Offizielle Images: `MBM_IMAGE_VWBANK` in `.env`. Ohne
  diesen Dienst bietet MBM die VW Bank nicht an.

### Geändert

- **Prognose ohne einmalige Ausschläge des Vorjahrs:** Die gleichen 30 Tage des Vorjahrs zählen in der
  Prognose nur noch so weit über oder unter dem Jahresmittel, wie es auch vor zwei Jahren an diesen Tagen der
  Fall war. Was jedes Jahr wiederkommt, etwa Weihnachten oder der Sommerurlaub, bleibt. Einmaliges wie ein
  Kurzurlaub aus mehreren Buchungen oder eine Erstattung lässt die Prognose dagegen weg, auch wenn jede
  Buchung für sich klein ist. Unter **So entsteht die Prognose** steht dann „Einmaliges im Vorjahr nicht
  gezählt“ mit dem Betrag je Tag. Das gilt für Konten mit mindestens zwei Jahren Umsätzen.

- **Navigation:** Wartet eine deiner Überweisungen auf Bestätigung oder Freigabe, zeigt jetzt auch die
  Tableiste auf schmalen Bildschirmen den Punkt an **Überweisen**. Die Überweisungsseite hat das neue
  Tastenkürzel **G Ü** und steht in der Befehlspalette unter „Gehe zu“; **N** öffnet wie bisher eine
  neue Überweisung. Das Augensymbol in der Befehlspalette zeigt wie die Knöpfe, ob Beträge ausgeblendet sind.
- **Einheitliche Begriffe und Rückfragen:** Es heißt überall „Bankzugang“ und „Kontogruppe“. Rückfragen
  stellen ihre Frage im Titel; rot ist eine Rückfrage nur noch, wenn dabei Daten verloren gehen. Deshalb ist
  **Standard wiederherstellen** auf der Übersicht jetzt rot, **Gruppe auflösen** dagegen nicht mehr.

### Behoben

- **Übersicht, „seit Monatsbeginn“:** Die Änderung zählt jetzt ab dem Saldo am Ende des Vormonats. Bisher
  fehlten die Buchungen vom 1. des Monats, bei „30 Tage“ am 30. und 31. auch die vom 2. Solange der Wert
  lädt, steht dort nichts mehr statt „+0,00 €“.
- **Fenster ohne Inhalt:** Wird ein Konto, eine Kontogruppe, Kategorie, Karte, ein Umsatz, Auftrag oder
  eine Überweisung gelöscht, während das zugehörige Fenster oder die Details offen sind, schließen sie sich
  mit einem Hinweis. Bisher blieben sie unsichtbar offen, und die Tastenkürzel reagierten nicht mehr.
- **Buchung ändern:** Lädt MBM die Buchung neu, etwa nach einer Änderung auf einem anderen Gerät, bleibt im
  Formular stehen, was du schon getippt hast. Öffnet sich **Buchung erfassen**, bevor die Konten geladen
  sind, ist das vorgegebene Konto trotzdem gewählt. Beim Ändern eines Umsatzes erscheint nicht mehr kurz
  das Formular für Buchungen von Hand, solange der Umsatz noch lädt.
- **Einstellungen, Importe:** **Rückgängig**, **Entfernen** und **Löschen** sind jetzt rot, wie die übrigen
  Knöpfe, die etwas endgültig löschen.
- **Neu und gelesen:** Einzeln geladene Umsätze zeigen die Markierung jetzt sofort, nicht erst nach dem
  nächsten Laden.

### Bug Fixes

* **buchung:** kein falsches Formular, solange der Umsatz lädt ([a10b468](https://github.com/stefgo/my-banking-manager/commit/a10b46889ffd91f1536c187501112ea2f571ffad))
* einheitliche Begriffe und Bestätigungsdialoge ([98e9b8c](https://github.com/stefgo/my-banking-manager/commit/98e9b8c74ac9e4acfff51f9afeff9fe2663a54dc))
* **einstellungen:** rote Knöpfe unter Importe ([fb8a8d6](https://github.com/stefgo/my-banking-manager/commit/fb8a8d63f70807a926da33a8e2ff85db20a28847))
* Fenster ohne Gegenstand schließen sich, Tastenkürzel bleiben nutzbar ([07d88b2](https://github.com/stefgo/my-banking-manager/commit/07d88b2f459851ef49c6b7ca7338966f00333ccc))
* Jahr in dayLabel aus today ([f1fadce](https://github.com/stefgo/my-banking-manager/commit/f1fadce463b8d6205bc2a6b952a9ecdb746c3fba))
* **navigation:** Hinweis auf wartende Überweisung auch in der Tableiste ([b115d8a](https://github.com/stefgo/my-banking-manager/commit/b115d8a4875f030c5ec9fbd3a22cbc1d1f15de3b))
* **prognose:** Vorjahr gegen das Vorvorjahr prüfen, einmalige Ausschläge zählen nicht ([363a3ee](https://github.com/stefgo/my-banking-manager/commit/363a3eebc64530414515ef165bd5c2f85d02c14c))
* **übersicht:** Saldo-Änderung seit Monatsbeginn ab Vormonatsende ([c0308a3](https://github.com/stefgo/my-banking-manager/commit/c0308a35ab06d303238c312751160c9fc23e048a))
* **umsätze:** neu/gelesen auch an einzeln geladenen Umsätzen ([0bbe3ad](https://github.com/stefgo/my-banking-manager/commit/0bbe3adae3f05105f6dce0d7127c8bccc254fa7b))
* **vwbank:** Token statt Cookies, Verwendungszweck nur aus Text ([2bcae48](https://github.com/stefgo/my-banking-manager/commit/2bcae48599fe8582eee4865e24b92c9472172f61))

## [0.12.0](https://github.com/stefgo/my-banking-manager/compare/v0.11.0...v0.12.0) (2026-12-13)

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

### ⚠ BREAKING CHANGES

* **kategorien:** excludedFromStats entfällt, flow: "none" ersetzt es

### Features

* **aufträge:** Kopf wie unter Umsätze, Kontenbaum unter „Konten“, Abruf der Auswahl ([8804324](https://github.com/stefgo/my-banking-manager/commit/88043244ad6d6ebdc785058aae9b0e36eaf4fd79))
* **kategorien:** Art je Kategorie, Erstattungen senken die Ausgaben ([a1774c9](https://github.com/stefgo/my-banking-manager/commit/a1774c967847fc0a1de83a7f9f3a97a68fea9d9d))
* **kategorien:** Untermenü Auswertungen, „Nicht zählen“ als Art ([7e9173e](https://github.com/stefgo/my-banking-manager/commit/7e9173ee6c89c8d849ceeaca26deb81bd8fe4656))
* **übersicht:** Zeitraum „Letzte 12 Monate“ für Eingänge und Ausgaben ([557a8a3](https://github.com/stefgo/my-banking-manager/commit/557a8a39300ff33dfd9fb93fa4ce18f157a12c0c))
* **überweisen:** Seite ohne Überschriften „Überweisung“ und „Historie“ ([7049115](https://github.com/stefgo/my-banking-manager/commit/7049115faafa6cb59955c4d32d97f12f2a2b4222))

### Bug Fixes

* **deps:** update dependency @fastify/static to v11 ([#7](https://github.com/stefgo/my-banking-manager/issues/7)) ([4ba154d](https://github.com/stefgo/my-banking-manager/commit/4ba154dd0c8d4bf728f5b71b650d700edc0ae1c7))
* **deps:** update dependency @hookform/resolvers to v7.0.13 ([#2](https://github.com/stefgo/my-banking-manager/issues/2)) ([9ccaca5](https://github.com/stefgo/my-banking-manager/commit/9ccaca5ac15e11fbcac64db168f57203d73b3f8d))
* **oberfläche:** Abstand zum Fensterrand oben einheitlich 16 px ([730cc1f](https://github.com/stefgo/my-banking-manager/commit/730cc1fc6738df07880bc64a9c07ba58a4fcc2f7))
* **oberfläche:** Spalten von Überweisen und Aufträgen so weit auseinander wie zur Seitenleiste ([de89a6b](https://github.com/stefgo/my-banking-manager/commit/de89a6b7219fa7e2f83117996566c3a0cbf7de5a))
* **umsätze:** Kontenbaum neben eingeklappter Seitenleiste scrollt bis zur Unterkante ([9158565](https://github.com/stefgo/my-banking-manager/commit/915856564912230c54fc0809411a40495a87b644))

## [0.11.0](https://github.com/stefgo/my-banking-manager/compare/v0.10.0...v0.11.0) (2026-12-12)

### Neu

- **Mehrere Konten und Gruppen:** Die Karten der Übersicht zeigen unter **Konten** jetzt beliebig viele
  Konten und Gruppen zusammen, etwa Girokonto und Tagesgeld; bisher ging nur ein Konto, eine Gruppe oder
  alle. Auch die Umsätze zeigen eine solche Auswahl: Strg-Klick (Mac: ⌘-Klick) im Kontenbaum nimmt ein Konto
  oder eine Gruppe dazu oder wieder heraus, der Kontofilter in der Ansicht einer Kategorie nimmt mehrere.
  Der Kopf zeigt dann den Saldo aller gewählten Konten, „Abrufen“ ruft ihre Bankkonten ab.
- **Letzter Abruf im Kopf:** Bei einem Bankkonto zeigt der Kopf der Umsätze unter dem Kontostand,
  wann MBM die Umsätze zuletzt abgerufen hat, mit Datum und Uhrzeit.
- **Einträge im Verlauf löschen:** In den Details einer Überweisung unter **Überweisen** entfernt
  „Aus Verlauf löschen“ einen abgeschlossenen Eintrag aus dem Verlauf. Bei der Bank ändert sich dabei nichts.
  Laufende Überweisungen lassen sich nicht löschen.

### Geändert

- **Herkunft von Zahlungen bestätigen:** Was der Zuordner ohne dich zugeordnet hat, bleibt „neu“ oder
  „geändert“, bis es jemand bestätigt. Das Fenster **Herkunft von Zahlungen** zeigt diese Fälle im neuen
  Reiter **Zu bestätigen**, mit „Bestätigen“ je Fall und „Alle bestätigen“. Bestätigt ist für alle Benutzer,
  egal wer bestätigt hat. Am Fall steht, wer ihn bestätigt hat und wann, bei eigenen Festlegungen, wer sie
  getroffen hat. Eine bestätigte Zuordnung zählt beim Lernen wie eine eigene. Bisher verschwand „neu“
  schon beim Öffnen des Fensters, und zwar nur für dich. Nach dem Update stehen alle bisherigen
  automatischen Zuordnungen einmal unter **Zu bestätigen**.
- **„Abrufen“ nur mit eigener Anmeldung:** Der Kopf der Umsätze zeigt „Abrufen“ nur noch, wenn du für das Konto
  eine nutzbare eigene Bank-Anmeldung hast; bei einer Gruppe oder Auswahl, wenn mindestens ein Konto darin so
  abrufbar ist. Bisher erschien der Button auch ohne Anmeldung und führte nur zu einem Hinweis.
- **Mehr im Protokoll:** Unter **Einstellungen → Protokoll** steht jetzt jedes Löschen, auch von Regeln,
  Kontogruppen, Importformaten, gespeicherten Empfängern und Einträgen im Verlauf der Überweisungen. Dazu
  kommen Umsätze, die du von Hand anlegst oder änderst, eigene Texte am Umsatz und von Hand zugewiesene
  Kategorien, jeweils mit Konto, Tag und Betrag, ohne die Texte selbst. Einträge wie „Bankzugang angelegt“,
  „Anmeldung beim Bankzugang hinterlegt“ und „Regeln angewendet“ erscheinen jetzt mit Namen statt als
  interner Code.
- **„Ausgang unbekannt“ nachvollziehbar:** Endet eine Überweisung oder ein Auftrag mit „Ausgang
  unbekannt“, schreiben Konnektor und Server jetzt eine Zeile ins Log: an welcher Stelle (etwa bei der
  Empfängerüberprüfung oder der Freigabe) und welche Rückmeldecodes die Bank geschickt hat, ohne
  Namen, IBAN oder Beträge. `bank-info` zeigt die Parameter der Empfängerüberprüfung einzeln.

- **Prognose ohne Fehlertoleranz:** Die beiden gestrichelten Linien um die Prognose und der Abschnitt
  „Fehlertoleranz“ unter „So entsteht die Prognose“ entfallen. Die Prognose zeigt nur noch den erwarteten
  Saldo.

- **Verlauf beim Überweisen in Seiten:** Der Verlauf zeigt zuerst die 20 neuesten Einträge, „Mehr laden“
  holt jeweils 50 ältere dazu. Bisher zeigte er bis zu 100 Einträge, ältere gar nicht.

- **Echtzeit als Ausführung:** Unter **Überweisen** steht die Echtzeitüberweisung jetzt als eigene Wahl
  „Echtzeit“ neben „Sofort“, „Am Datum“ und „Regelmäßig“, statt als Schalter darunter.
- **Überweisungsformular:** Die IBAN steht in Festbreitenschrift, Empfänger, Betrag und Verwendungszweck
  in normaler Schrift; die Zeilen des Verwendungszwecks liegen enger beieinander. Unter der Wahl der
  Ausführung sagt ein Satz, was sie bedeutet, etwa bei „Sofort“: meist am nächsten Bankarbeitstag beim
  Empfänger.
- **Sperren räumt den Speicher auf:** Sperrt sich MBM, verwirft es jetzt auch die zuletzt bei der Bank
  abgerufene Kontoliste, wartende Freigaben beim Einrichten eines Zugangs und die Liste der Abrufe.
  Ein Abruf, der gerade auf eine TAN wartet, wird abgebrochen. Nach dem Entsperren rufst du die Konten
  bei Bedarf neu ab.
- **Schlüssel kürzer im Speicher:** Den Schlüssel für deine Bank-Anmeldungen überschreibt der Server jetzt
  nach jeder Anfrage, die ihn braucht, mit Nullen, etwa beim Einrichten eines Zugangs oder beim Ändern der
  PIN. Bisher tat er das nur bei Abruf und Überweisung.
- **Einheitlichere Oberfläche:** Schriftgrößen, Ecken und Farben folgen jetzt einer festen Skala, hell
  und dunkel. Blasse Texte sind kräftiger und erreichen überall den Mindestkontrast nach WCAG AA, die
  kleinste Schrift ist 11,5 px groß. Im hellen Design sind Grün, Gelb und Rot etwas dunkler.
- **Tipps an Symbolknöpfen:** Knöpfe, die nur ein Symbol zeigen, erklären sich mit einem Tipp, auch
  wenn du sie mit der Tastatur ansteuerst, und nennen ihr Tastenkürzel, wo es eins gibt.
- **Auswahlfelder:** Die Auswahlfelder in den Regeln, beim Überweisen, beim Import, in den Karten der
  Übersicht und bei der PSD2-Einrichtung öffnen eine Liste wie die Menüs, mit Haken am aktuellen Wert.
  Pfeiltasten und Anfangsbuchstaben wählen wie gewohnt.
- **Eine Wahl aus mehreren:** Listen, in denen genau eine Möglichkeit gilt (Herkunft festlegen,
  Gegenbuchung lösen, Verknüpfen, TAN-Verfahren, PSD2-Zugangsdaten), zeigen einen runden Auswahlpunkt
  statt eines Hakens. Tab springt auf die gewählte Möglichkeit, die Pfeiltasten wechseln sie.
  Kästchen bleiben dort, wo du mehreres wählst.
- **Zustände einheitlich:** Zustände stehen als Punkt mit Text, der groß beginnt („Ausgeführt“, „Neu“,
  „Mehrdeutig · 2“): in Import prüfen, Regeln ausführen, Verknüpfen, im Verlauf beim Überweisen und bei
  den weiteren Konten einer Bank.
- **IBAN und Datum:** IBANs stehen überall in Vierergruppen. Ein Datum ohne Jahr („12.03.“) steht nur
  noch für das laufende Jahr, sonst mit Jahr.
- **Details:** Die Beschriftungen in den Details eines Umsatzes, einer Überweisung oder eines Auftrags
  nehmen nur so viel Breite wie nötig; die IBAN bricht nicht mehr um.
- **Seitenköpfe:** Überweisen, Aufträge, Import und die übrigen Seiten beginnen mit einem schmalen Kopf
  als Karte: Symbol, Titel und rechts die Aktionen der Seite.
- **Überweisen beginnt mit dem Konto:** Die Seite ist zweigeteilt: Links steht schlicht „Überweisung“, ohne
  Kopf als Karte, darunter deine Konten als gleich große Knöpfe untereinander; rechts unter „Historie“ der
  Verlauf. In einem schmalen Fenster steht beides untereinander. Ein Klick öffnet die neue Überweisung von diesem Konto, das Formular fragt
  dann nicht mehr danach. Ebenso „Überweisen“ im Kopf der Umsätze eines Kontos. Öffnest du es anders, etwa
  mit ++n++ oder „Überweisen“ an einem Umsatz, wählst du das Konto wie bisher im Formular. Läuft noch eine Überweisung, holt „Laufende Überweisung“ sie zurück.
  Die Reihe „Zuletzt“ mit den zuletzt genutzten Empfängern entfällt; das Feld „Empfänger“ schlägt sie
  weiter beim Tippen vor.
- **Aufträge mit Kontenbaum:** Die Seite **Aufträge** ist wie **Überweisen** zweigeteilt: Links steht
  schlicht „Aufträge“, darunter der Kontenbaum wie unter **Umsätze**, ohne Kontostände und nur mit den Konten, deren
  Aufträge MBM bei der Bank abrufen kann, und den Gruppen darüber. Ein Klick auf ein Konto oder eine Gruppe
  filtert die Aufträge rechts, Strg-Klick (Mac: ⌘-Klick) nimmt eines dazu oder heraus, ein zweiter Klick auf
  das gewählte zeigt wieder alle. Die Auswahlliste „Konten wählen“ entfällt; nur in einem schmalen Fenster steht sie statt des
  Baums über der Liste. Rechts stehen unter „Daueraufträge und Terminüberweisungen“ der Stand, „Abrufen“
  und „Neuer Auftrag“. Ist genau ein Konto gewählt, das neue Aufträge annimmt, beginnt der neue Auftrag
  von diesem Konto.
- **Einstellungen mit Kopf je Bereich:** „Einstellungen“ steht schlicht über der Liste der Bereiche.
  Jeder Bereich beginnt mit einem eigenen Kopf: sein Name, eine Zeile, worum es geht, und rechts seine
  Aktion, etwa „Konto hinzufügen“ oder „Regel hinzufügen“. Bisher stand die Aktion im Kopf der Seite.
  In der Liste stehen die Bereiche hell unter kleinen, blassen Gruppennamen, damit sich beides klar
  unterscheidet.
- **Knöpfe in Fenstern:** Alle Fenster ordnen ihre Knöpfe gleich: „Zurück“ und Nebenaktionen links,
  „Abbrechen“ und der Hauptknopf rechts, der Hauptknopf zuletzt. Die Schrittanzeige steht immer mittig.
- **Einstellungen:** Die Bereiche stehen links in drei Gruppen: Daten, Ich und Verwaltung; in schmalen
  Fenstern und auf dem Handy wählst du sie oben unter „Bereich“. Unter **Konten** ruft je ein
  Symbol den ganzen Bankzugang, ein einzelnes Konto oder die Kontenliste der Bank ab. Die übrigen Aktionen
  liegen im „…“-Menü des Bankzugangs (PIN ändern, Neu einrichten, Freigaben, Anmeldung oder Bankzugang
  entfernen) und jedes Kontos; die Knopfleiste unten entfällt. Sichtbare Knöpfe erscheinen nur, wenn etwas zu
  tun ist, etwa „Freigabe erneuern“. „Konten abrufen“ heißt jetzt „Kontenliste abrufen“.
- **Details eines Umsatzes:** Neben „Bearbeiten“ sammelt „Weitere“ die übrigen Aktionen: Regel daraus
  machen, Überweisen, Gegenbuchung, Verknüpfen, Herkunft festlegen, als neu oder gelesen markieren, Kopieren
  und Löschen.
- **Beschriftungen:** Filter ohne Wahl heißen „Kategorie: alle“, „Auswertung: alle“, „Richtung: alle“ und
  „Zeitraum: alle“. Die Karte „Dieser Monat“ der Übersicht verweist mit „Umsätze des Monats“ auf ihre
  Umsätze.
- **Verlauf beim Überweisen nach Tagen:** Der Verlauf steht in Tagesgruppen wie die Umsätze („Heute“,
  „Gestern“, „Mittwoch, 18. November“), ohne Datumskachel. Die Kachel bleibt bei Terminen in der Zukunft,
  unter **Aufträge** und auf der Karte „Demnächst“.
- **Verlaufskurve:** Die Linie am heutigen Tag heißt „Heute“, die Fläche der Prognose ist blasser als die des
  Verlaufs.
- **Umsätze auf dem Handy kompakter:** Der Kopf zeigt Symbol, Name und Saldo in einer Zeile, darunter klein
  IBAN, Bank und „davon vorgemerkt“; den letzten Abruf siehst du auf dem Handy unter **Einstellungen →
  Bankzugänge**. „Verlauf“ und „Infos“ liegen im „…“-Menü. Die Filter stehen in einer Zeile, die du seitlich
  wischst. So steht die erste Buchung schon in der oberen Hälfte des Bildschirms.
- **Seitenleiste ein- und ausblenden:** Der Knopf oben links zeigt jetzt das Symbol einer Seitenleiste statt
  der drei Striche und bleibt beim Umschalten an seiner Stelle. Eingeklappt steht darunter direkt die
  Navigation, ohne das Logo, das dort bisher unter dem Knopf stand. Das Umschalten ist animiert: Die
  Seitenleiste schrumpft zur Symbolspalte, die Seite gleitet mit. Wer im System „Bewegung reduzieren“
  eingestellt hat, sieht wie bisher sofort den neuen Zustand.
- **Zwei Suchen, klar benannt:** Das Suchfeld der Seitenleiste und die Palette (⌘K) heißen „Suchen oder
  springen …“ und finden Konten, Kategorien, Umsätze und Befehle. Das Suchfeld über den Umsätzen sucht nur in
  dieser Liste und sagt das in seinem Tipp.

### Behoben

- **Gewählte Zeile unter Aufträge und Überweisen:** Ein gewählter Auftrag oder ein gewählter Eintrag im Verlauf
  der Überweisungen trug einen blauen Rahmen. Jetzt sieht die Auswahl aus wie bei den Umsätzen: nur farbig
  hinterlegt. Mit der Tastatur zeigt eine feine Linie, wo du gerade bist.
- **Auswahl des Kontos unter Überweisen:** Hatte die Auswahl des Auftraggeberkontos den Fokus, lag über
  ihrem farbigen Rand noch ein zweiter blauer Rahmen. Jetzt zeigt sie den Fokus wie die anderen Felder.
- **Fokus nach dem Schließen eines Fensters:** Schließt du die Suche (⌘K), die Tastenkürzel oder ein anderes
  Fenster, steht der Fokus wieder dort, von wo aus du es geöffnet hast, etwa auf dem Suchfeld oder dem
  „…“-Knopf. Bisher sprang er an den Anfang der Seite, und mit der Tastatur musstest du neu hinnavigieren.
- **Umbenennen im Kopf der Umsätze:** „Umbenennen“ im „…“-Menü eines Kontos oder einer Gruppe öffnet das
  Feld jetzt direkt im Kopf. Bisher öffnete es sich im Kontenbaum der Seitenleiste, auf dem Handy also
  unsichtbar.
- **Zahl der Umsätze einer Kategorie nach dem Abruf:** Nach einem Abruf nannte die Rückfrage beim Löschen
  einer Kategorie („12 Umsätze wandern in …“) noch die Zahl von vorher, wenn Regeln neuen Umsätzen
  Kategorien gegeben hatten. Jetzt lädt MBM die Kategorien nach jedem Abruf neu.
- **Herkunft von Zahlungen nach Ändern oder Verknüpfen gleich aktuell:** Hast du den Betrag oder das Datum
  eines Umsatzes geändert oder zwei Umsätze von Hand verknüpft, zeigte „Herkunft von Zahlungen“ bis zum
  nächsten Abruf noch die alte Einschätzung, etwa „Abbuchung“ für eine Zahlung, die die Abbuchung nicht mehr
  bezahlt. Jetzt schätzt MBM die Herkunft sofort neu ein. Das gilt auch für Umsätze von Hand, eigene Texte,
  Gegenbuchungen, „Umsätze verknüpfen“ sowie einen CSV-Import und seine Rücknahme.
- **Abruf wartete ohne Ende auf die TAN:** Gab niemand die TAN ein, etwa weil das Fenster geschlossen
  wurde, wartete der Abruf unbegrenzt. Solange sperrte sich MBM nicht von selbst. Jetzt bricht der Abruf
  nach gut fünf Minuten mit „Die Freigabe ist abgelaufen“ ab, wie es Überweisungen schon taten.
- **Saldo bei „12 Monate“ und anderen Zeiträumen bis heute:** Eine Überweisung von heute bucht die Bank
  oft mit dem Datum von morgen, ihr Kontostand enthält sie aber schon. MBM beendete den Zeitraum heute und
  zeigte deshalb einen Saldo ohne sie, obwohl die Liste sie zeigte. Jetzt reicht ein Zeitraum bis heute bis
  zum letzten Umsatz: Der Kopf zeigt den Kontostand der Bank, der Tag des Umsatzes hat seinen Saldo, und
  Verlauf, „Eingänge und Ausgaben“ und „Kategorie im Monat“ zählen ihn mit. Die Prognose beginnt, wo der
  Verlauf endet.
- **Überweisungen bei der Sparkasse endeten mit „Ausgang unbekannt“:** Liefert die Bank das Ergebnis
  der Empfängerüberprüfung erst auf Nachfrage, wie die Sparkasse, brach MBM nach der Nachfrage ab,
  statt die Überweisung zur Freigabe zu senden. Ausgeführt wurde dabei nichts. Jetzt geht es weiter:
  Weicht der Name ab, fragt MBM dich zuerst, dann kommt die Freigabe in der App.
- **Button „Mit diesem Namen neu einreichen“:** Bei „Name passt fast“ nennt der Button den Namen der
  Bank nicht mehr, er steht schon im Text darüber. Bei langen Namen wurde der Button sonst viel zu breit.
- **Bestätigte Abweichung beim Freigeben ausgeblendet:** Hast du „Name passt fast“, „Name passt nicht“ oder
  „Name konnte nicht geprüft werden“ bestätigt, zeigt der Schritt „Freigeben“ den Hinweis nicht noch einmal.
  „Name passt“ bleibt neben der Freigabe stehen. In den Details der Überweisung steht das Ergebnis weiter.
- **Veraltete Anzeige nach unterbrochener Verbindung:** War die Verbindung zum Server weg, etwa im
  Ruhezustand, beim Wechsel des WLANs oder während eines Neustarts des Servers, zeigte MBM danach weiter den
  alten Stand. Änderungen anderer Geräte und neue Umsätze aus einem Abruf erschienen erst beim nächsten
  Wechsel der Seite. Jetzt lädt MBM alles Gezeigte neu, sobald die Verbindung wieder steht.
- **Fehler legten die ganze App lahm:** Ging beim Anzeigen eines Fensters etwas schief, blieb nur noch
  „Something went wrong!“ stehen. Jetzt schließt sich das Fenster mit einer Meldung, und eine Seite zeigt
  „Hier ist etwas schiefgegangen“ mit „Erneut versuchen“, während Navigation und Seitenleiste bedienbar
  bleiben. Antwortet statt des Servers ein vorgeschalteter Proxy mit einer Fehlerseite, heißt es jetzt
  „Der Server ist nicht erreichbar“ statt einer unverständlichen Meldung.
- **Sicherheitslücken in Abhängigkeiten geschlossen:** Der Server nutzt jetzt `ws` 8.23.2. Ältere Versionen
  ließen sich mit sehr vielen Pings dazu bringen, immer mehr Speicher zu belegen, bis der Server ausfiel
  ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)).
  Ebenso aktualisiert: `glob` 14.0.9 und `minimatch` 11.0.12, mit denen der Server die Dateien des
  Web-Clients ausliefert ([GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c),
  [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g),
  [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w)).
- **Sehr lange Umsatzlisten still gekürzt:** Passen mehr als 20.000 Umsätze zur Ansicht, etwa bei „Alle
  Konten“ über viele Jahre, zeigte die Liste nur die neuesten, ohne es zu sagen. Jetzt steht darüber, wie
  viele von wie vielen zu sehen sind und dass Zeitraum, Filter oder Suche die älteren zeigen. Summe und
  Saldo im Kopf zählten schon immer alle. Dasselbe gilt für die gelöschten Umsätze in den Einstellungen.

### Features

* **einstellungen:** flacher Seitenkopf, Kopf je Bereich mit Beschreibung und Aktion ([8d8971d](https://github.com/stefgo/my-banking-manager/commit/8d8971d2b84031db54ecad3f82d1a85342261537))
* **herkunft:** Zuordnungen bestätigen, mit wer und wann ([aa86e6d](https://github.com/stefgo/my-banking-manager/commit/aa86e6db2be4fbd0ca67134bae84502f6753e23c))
* **oberfläche:** einheitliche Design-Werte und Bausteine ([e6bc879](https://github.com/stefgo/my-banking-manager/commit/e6bc879f7c8f954906d56d90f7995cb741331002))
* **oberfläche:** einheitliche Seiten, Fenster und Aktionen ([a34dbab](https://github.com/stefgo/my-banking-manager/commit/a34dbab938ae5890295e7e1943be8718212f0a2d))
* **oberfläche:** Einstellungen gegliedert, Umsätze auf dem Handy kompakt, Suche klar benannt ([942d5e3](https://github.com/stefgo/my-banking-manager/commit/942d5e31e6579300f50a11f8933338bf8f38ef15))
* **oberfläche:** Einstellungen nicht mehr fest in der Seitenleiste ([06de413](https://github.com/stefgo/my-banking-manager/commit/06de41379a9c2b7444f726e5a76f2e21f90272c4))
* **oberfläche:** Seitenleiste mit eigenem Umschalter, eingeklappt ohne Logo, animiert ([ff06090](https://github.com/stefgo/my-banking-manager/commit/ff060903c9ad519f38041cf8574ba9e063d6b78e))
* **oberfläche:** Überweisen und Aufträge zweigeteilt, Aufträge mit Kontenbaum ([41d0b64](https://github.com/stefgo/my-banking-manager/commit/41d0b645f765bf5f2f82825f6703dc8ffb78a25d))
* **prognose:** Fehlertoleranz entfernt ([ab698d3](https://github.com/stefgo/my-banking-manager/commit/ab698d377584ea157f217d9d7b17b0d97d0ba80a))
* **protokoll:** jedes Löschen und Änderungen von Hand im Protokoll ([7224ea5](https://github.com/stefgo/my-banking-manager/commit/7224ea57ce46ab05e58541922cdd4d8364474554))
* **übersicht:** mehrere Konten und Gruppen in Karten und Umsätzen ([00a6bba](https://github.com/stefgo/my-banking-manager/commit/00a6bba942ee0830c12cf32c3b1e6d8664621a42))
* **überweisen:** flacher Titel, Konto auf der Seite wählen, ohne „Zuletzt“ ([ea4dff0](https://github.com/stefgo/my-banking-manager/commit/ea4dff0a7008b8f4059f0557225902b60358e597))
* **überweisungen:** Echtzeit als eigene Ausführung, Formular kompakter ([7e3406a](https://github.com/stefgo/my-banking-manager/commit/7e3406a0f30c7a97c4f12865857651017e9db617))
* **überweisungen:** Verlauf in Seiten laden und Einträge löschen ([2c32639](https://github.com/stefgo/my-banking-manager/commit/2c3263939646171513a6d42ae738c85c9990e077))
* **umsätze:** letzter Abruf im Kopf eines Bankkontos ([ac3cab9](https://github.com/stefgo/my-banking-manager/commit/ac3cab9faba42537b28d34d70d9130042363a0fd))

### Bug Fixes

* **abruf:** Warten auf die TAN mit Zeitlimit ([e7c1b71](https://github.com/stefgo/my-banking-manager/commit/e7c1b7182f7451b3e3e776d1cc3c056541fab3f2))
* feste Uhr im Test der Zahlungssuche, Bild des Überweisungsformulars ([02ef0bf](https://github.com/stefgo/my-banking-manager/commit/02ef0bf7974635f6c8e9141b9337e74b40ff2f57))
* **herkunft:** Zuordner nach jeder Änderung an Buchungen ([f37ebeb](https://github.com/stefgo/my-banking-manager/commit/f37ebeb75a0935dc3708b36d6c5581f8f70e2480))
* **oberfläche:** Auswahl unter Aufträge und Überweisen ohne blauen Rahmen ([6d7c91c](https://github.com/stefgo/my-banking-manager/commit/6d7c91cd5a0727fd1810ab78a674b4e698f972bf))
* **oberfläche:** Fokus nach Fenstern zurück, Umbenennen im Kopf der Umsätze ([1747b9a](https://github.com/stefgo/my-banking-manager/commit/1747b9aad5b0a50c65573fe160bdf73964906f02))
* **prognose:** Fehlertoleranz enger ([bca252e](https://github.com/stefgo/my-banking-manager/commit/bca252e4a22503bb17d49f49d6b753ec30e28c5e))
* **server:** glob und minimatch auf behobene Versionen aktualisiert ([2452610](https://github.com/stefgo/my-banking-manager/commit/24526108b9deb2c57c65d4175d1ad76dc72783bd))
* **server:** ws auf 8.23.2 gegen Speicherüberlauf durch Pings ([199d72a](https://github.com/stefgo/my-banking-manager/commit/199d72a354b6556cc4315e1841c4e37f0dc5d7c9))
* **sicherheit:** Benutzerschlüssel nach jeder Anfrage genullt ([ebaa94b](https://github.com/stefgo/my-banking-manager/commit/ebaa94be971807fce58a2a52cf9f4e9550e390d1))
* **sicherheit:** Zwischenstände der Bank-Abläufe beim Sperren verwerfen ([e281f6f](https://github.com/stefgo/my-banking-manager/commit/e281f6f773c6a63e3c01a864885adf35eb92d3e0))
* **überweisen:** Fokus der Kontoauswahl wie bei den anderen Feldern ([8665791](https://github.com/stefgo/my-banking-manager/commit/8665791e0040264c465874f2149dd363f6919f21))
* **überweisungen:** Empfängerüberprüfung mit Nachfrage bei der Sparkasse ([c806e2c](https://github.com/stefgo/my-banking-manager/commit/c806e2cacda806c2dbad5fc2f39b364d145162eb))
* **überweisungen:** Hinweise der Empfängerüberprüfung im Dialog ([4b096ef](https://github.com/stefgo/my-banking-manager/commit/4b096efcefd81edf7541d55d9c466c57537dfd46))
* **umsätze:** „Abrufen“ im Kopf nur mit eigener Anmeldung ([b156679](https://github.com/stefgo/my-banking-manager/commit/b1566796539cb66d08413d636466274ee6455e18))
* **umsätze:** Abruf meldet geänderte Kategorien ([cea18f0](https://github.com/stefgo/my-banking-manager/commit/cea18f05b67b361c6eb126449be12a9fd8f1d9ff))
* **umsätze:** Hinweis bei gekappter Liste, Route für einen einzelnen Umsatz ([a8356bf](https://github.com/stefgo/my-banking-manager/commit/a8356bf3d4ce3fbb349af3fd9d5d8d5985e0ab3f))
* **umsätze:** Saldo bei Zeiträumen bis heute wie der Kontostand der Bank ([4190537](https://github.com/stefgo/my-banking-manager/commit/41905372b2db878d8b5a5035bb9de149d8a6b924))
* **web:** Resilienz bei Verbindungsabbruch und Render-Fehlern ([0520931](https://github.com/stefgo/my-banking-manager/commit/0520931d4d999325c6fe66d94f627d8b256c33be))

## [0.10.0](https://github.com/stefgo/my-banking-manager/compare/v0.9.0...v0.10.0) (2026-12-08)

### Neu

- **Termine:** Die Infos eines Kontos oder einer Kontogruppe haben neben Merkmalen und Notiz jetzt Termine:
  eine Bezeichnung, ein Datum und auf Wunsch einen Betrag, etwa „Zinsbindung endet“ oder „Jahresgebühr“. Die
  neue Karte „Termine“ in der Übersicht zeigt die kommenden, wählbar für alle Konten, eine Gruppe oder ein
  Konto und standardmäßig für die nächsten 90 Tage. Ein Klick führt zu den Infos des Kontos bzw. der Gruppe.
- **Prognose des Saldos:** Die gestrichelte Linie in „Saldo mit Verlauf“ zeigt jetzt den erwarteten Saldo der
  nächsten 30 Tage (bisher nur die Dauer- und Terminaufträge, in der 90-Tage-Ansicht 90 Tage). Sie enthält
  Aufträge, gebuchte Umsätze mit späterem Datum, gesendete Überweisungen, erkannte monatliche Zahlungen wie
  Gehalt und Verträge und für alles andere einen Betrag je Tag aus den letzten zwölf Monaten und dem Vorjahr.
  Zwei gestrichelte Linien zeigen die Fehlertoleranz, darunter steht der tiefste Stand. Verlauf und Prognose
  zeichnen sich beim Öffnen und beim Wechsel des Zeitraums in einem Zug. Verlauf und Prognose sind zur
  Nulllinie hin eingefärbt, auch bei negativem Saldo; liegt sie im Ausschnitt, ist sie eingezeichnet. „So entsteht die Prognose“ zeigt
  jeden Posten. Für den Betrag je Tag und die Fehlertoleranz braucht MBM 13 Wochen Umsätze. Berechnet wird
  alles auf deinem Server, gespeichert wird nichts davon.
- **Maximale Breite:** Unter Einstellungen → Profil wählst du, wie breit die Seite auf einem breiten
  Bildschirm höchstens wird: Standard (1460 Pixel), 1760, 2080, 2400 Pixel oder die volle Breite. Die
  Wahl gilt in jedem Browser, in dem du dich anmeldest; `profileDefaults.web.maxWidth` in `config.yaml` setzt
  den Startwert.
- **Regeln für Kontogruppen:** „Gilt für“ einer Regel nimmt neben einzelnen Konten auch Kontogruppen an,
  beliebig gemischt. Eine Gruppe steht immer für alle Konten, die gerade in ihr und ihren Untergruppen
  liegen. Löst du sie auf, gilt die Regel weiter für dieselben Konten.
- **Filter „Auswertung“:** Die Umsatzliste zeigt auf Wunsch nur die Umsätze, die in Auswertungen zählen
  („Auswertbar“), oder nur die anderen („Intern“), etwa Umbuchungen und zurückgegebene Lastschriften.
- **Umsätze verknüpfen:** Zwei vorhandene Umsätze lassen sich als Gegenbuchung verknüpfen, auf verschiedenen
  eigenen Konten oder im selben Konto, auch zwischen zwei Bankkonten oder zwischen Bankkonto und PayPal. „Mit Umsatz verknüpfen“
  in den Details schlägt Umsätze mit genau entgegengesetztem Betrag vor, wählbar 3, 7, 15 oder 30 Tage um das Datum
  oder alle; die Wahl merkt sich der Browser, am Anfang sind es 7 Tage. Gezählt wird nach dem Tag der Bank, auch
  wenn du einen Buchungstag geändert hast. Kategorien ändert das nicht. Sind in der
  Liste genau zwei passende Umsätze ausgewählt, geht es auch über die Auswahlleiste. Umsätze mit Gegenbuchung
  tragen in der Liste ein Symbol, `ist:verknüpft` in der Suche findet sie.
- **Automatisch verknüpfen:** Der Abruf verknüpft Umsätze zwischen deinen Konten selbst, wenn einer die IBAN des
  anderen Kontos nennt und die Zuordnung eindeutig ist. `ist:autoverknüpft` in der Suche findet sie.
  Kategorien ändert das nicht, und im Zweifel bleibt ein Paar offen.
- **Verknüpfen per Regel:** Regeln haben die neue Aktion „Mit Gegenbuchung verknüpfen“. „Wenn“ beschreibt den
  Umsatz, die Aktion eine eigene Suche der Gegenseite mit `betrag:gegen`, `abstand:3` (Tage davor oder danach,
  auch `abstand>=-2`), `konto:gleich` bzw. `konto:anders` und Ausschnitten der Regel wie `zweck:{bestellung}`.
  Die Gegenseite hat immer genau den entgegengesetzten Betrag. MBM verknüpft nur eindeutige Paare: Findet die
  Suche mehr als einen Umsatz oder findet ein anderer Umsatz denselben, bleibt das Paar offen. Der Abruf prüft
  neue Umsätze nach dem automatischen Verknüpfen auch mit diesen Regeln; „Regeln ausführen“ zeigt die
  Gegenbuchung als eigenes Feld, eindeutige Paare vorausgewählt, mehrdeutige im Filter „Mehrere Treffer“. Die
  Probe im Formular zeigt die gefundene Gegenbuchung, die Details „verknüpft durch Regel …“.
- **Gegenbuchung anlegen per Regel:** Regeln haben die neue Aktion „Gegenbuchung anlegen“. Sie bucht den
  entgegengesetzten Betrag in einem gewählten Konto und verknüpft beide, etwa jede Abhebung am Geldautomaten in
  dein Offline-Konto „Bargeld“. Die Kategorie der Regel bekommen beide Seiten. Der Abruf legt die Gegenbuchung an,
  wenn ein Umsatz gebucht ankommt, noch vor dem Verknüpfen; für vorhandene Umsätze zeigt „Regeln ausführen“ sie im
  Filter „Gegenbuchung anlegen“. Die Probe im Formular nennt je Umsatz das Konto oder den Grund, warum keine
  entsteht. Eine Regel legt die Gegenbuchung entweder an oder verknüpft sie, nicht beides. Zielkonten sind
  Offline-Konten und PayPal-Konten.
- **Regeln für PayPal:** PayPal meldet nur die Zahlung an den Händler, nicht die Abbuchung vom Girokonto oder von
  der Kreditkarte. Unter Einstellungen → Bankzugänge hat jedes PayPal-Konto jetzt „Regeln für PayPal …“ mit drei
  Vorlagen: Lastschriften vom Girokonto (nach dem Mandat, das du nach `mandat:` wählst), Zahlungen über die
  Kreditkarte (die Karte wählst du unter „Gilt für“) und Auszahlungen aufs Bankkonto. Die ersten beiden legen die
  Gegenbuchung im PayPal-Konto an, die dritte verknüpft die Auszahlung mit der Gutschrift bei der Bank. Jede
  Vorlage öffnet das Regelformular mit der ersten Kategorie, die nicht in Auswertungen zählt; gespeichert ist es
  eine Regel wie jede andere. Nach dem Einrichten eines PayPal-Zugangs öffnen sich die Vorlagen von selbst.
- **„Vor diese Regeln setzen“:** Trifft eine neue Regel Umsätze, die schon eine andere Regel bekommt, setzt ein
  Schalter im Formular sie vor diese Regel. Bei den Vorlagen für PayPal ist er an.
- **Abgelehnte Zahlungen und Erstattungen:** Wird eine Zahlung erstattet, ganz oder teilweise, meldet PayPal sie von
  da an als abgelehnt. MBM übernimmt solche Zahlungen jetzt als gebuchte Umsätze („Als abgelehnt gemeldet“,
  `ist:abgelehnt`), Erstattungen als „Als Erstattung gemeldet“. In Auswertungen zählen beide mit ihrer Kategorie. Was
  MBM im Saldo dazu bucht, entscheidet die Herkunft der Zahlung (nächster Punkt), meist einen Ausgleich über den
  umgekehrten Betrag im selben Konto. Hatte MBM die Zahlung schon als gebucht, wird aus ihr die abgelehnte, statt dass
  sie doppelt dasteht: MBM erkennt PayPal-Umsätze jetzt an der Transaktionsnummer, auch zwei gleiche Zahlungen am
  selben Tag; dafür ruft jeder Abruf PayPal ab dem ältesten abgerufenen Umsatz ab. Nach dem Update ruft MBM jedes
  PSD2-Konto einmal ab seiner ältesten abgerufenen Buchung ab, damit die abgelehnten Zahlungen nachkommen (bei PayPal
  höchstens zwei Jahre zurück); Zahlungen, die dabei doppelt gespeichert wurden, führt es zusammen. Der Buchungstext
  „Erstattung zu abgelehnter Zahlung“ wird wieder PayPals „Erstattung“; eine Regel mit
  `umsatzart:"erstattung zu abgelehnter"` trifft nichts mehr, vergebene Kategorien bleiben.
- **Herkunft von Zahlungen, „Später bezahlen“:** PayPal meldet nicht, woher das Geld einer Zahlung kam. Nach jedem
  Abruf entscheidet MBM das je Zahlung, in Konten mit Saldo von der Bank, ordnet Erstattungen ihrer Zahlung und
  Rückzahlungen ihrem Kauf zu und bucht, was folgt. So stimmt der Saldoverlauf, der Kontostand bleibt der von PayPal.
  - **Später bezahlen:** ein Kredit über den Betrag am Tag des Kaufs (Umsatzart „Kredit“), Erstattungen tilgen ihn.
    Erkannt an der Rückzahlung, auch nach Teilerstattungen; Ratenzahlungen noch nicht.
  - **Guthaben** oder **Abbuchung** (Girokonto, Karte): nichts dazu, die Abbuchung bucht die Regel für PayPal.
  - **Andere Quelle:** Kam das Geld aus einer Quelle, die MBM nicht abruft (ein Gutschein, eine andere Karte, die
    Zeit vor deinen ersten Umsätzen im Girokonto), legst du das in den Details mit „Herkunft festlegen …“ fest, für
    mehrere Zahlungen über „Herkunft …“ in der Auswahlleiste. MBM gleicht die Zahlung und jede Erstattung im Saldo
    aus. Fehlt im Saldo genau ihr Betrag und kam nach dem Suchfenster keine Rückzahlung, schlägt MBM sie vor; selbst
    bucht es sie nie. Nur in Konten, in denen der Zuordner arbeitet, etwa PayPal.
  - **Erstattet, Herkunft offen:** ein Ausgleich an der Zahlung und an jeder Erstattung (Umsatzart „Ausgleich“). Das
    ist das Startwissen, solange kein Merkmal anderes zeigt.
  - Kredit und Ausgleich haben keine Kategorie und zählen nie in Auswertungen, auch wenn du ihnen eine gibst. Das
    Update nimmt ihnen eine Kategorie, die ohnehin nicht zählte, etwa „Umbuchung“.
  - **Ohne Bestätigung:** Ab „wahrscheinlich“ (70 %) ordnet MBM selbst zu. Unsichere Fälle bleiben offen und buchen
    wie beim Startwissen. Was du festgelegt hast, ändert MBM nie.
  - **Korrigieren** in den Details unter **Herkunft**: „Herkunft ändern …“, „Rückzahlung …“ und „Falsch zugeordnet“
    an der Zahlung, „Andere Zahlung …“ und „Keine“ an der Erstattung, „Anderer Kauf …“ und „Kein Kauf“ an der
    Rückzahlung. Ein Kredit oder Ausgleich, den du löschst oder trennst, kommt nicht wieder. MBM lernt aus jeder
    Korrektur, Zuordnungen ohne Korrektur zählen nach 30 Tagen mit einem Viertel. Bei einem offenen Fall heißt es
    „Herkunft festlegen …“, MBMs Vorschlag ist als „Vorschlag“ vorausgewählt; lässt du die Wahl, wie MBM sie
    getroffen hat, heißt die Schaltfläche „Bestätigen“.
  - **Hinweis am Konto** wie „Herkunft: 1 neu, 2 offen“. Er öffnet „Herkunft von Zahlungen“, auch im Menü des Kontos:
    die Reiter Offen, Zugeordnet und Beim Startwissen, je Fall „Warum?“ mit den Punkten je Merkmal, dazu
    Einstellungen und „Was MBM gelernt hat“.
  - **Nie auf Kredit:** In den Einstellungen nennt eine Suche wie `gegenseite:Steam` die Zahlungen, die nie mit
    „Später bezahlen“ laufen. Sie bekommen keine Rückzahlung und keinen Kredit.
  - **Zahlung suchen:** Die Aktion „Gegenbuchung anlegen“ einer Regel kann die Zahlung suchen, die die Abbuchung
    bezahlt hat. Findet die Suche genau eine, rückt die Gegenbuchung auf den Tag der Zahlung, und die Zahlung gilt als
    belegt durch die Abbuchung. Die Details zeigen „Bezahlt mit“ bzw. „Bezahlt“, in der Liste tragen beide das
    Verknüpfungssymbol. „Lösen“ hebt die Zuordnung für
    immer auf. Die PayPal-Vorlagen für Lastschriften und Kreditkarte bringen Händler-Ausschnitt und Suche mit;
    vorhandene Regeln ändert MBM nicht von sich aus. In „Regeln für PayPal …“ öffnet „Zahlung suchen ergänzen …“
    eine solche Regel mit Ausschnitt und Suche schon eingetragen; du prüfst die Probe und speicherst.
  - **Abbuchung und Guthaben:** Reichte das Guthaben nicht und wurde nur der Rest abgebucht, wählst du in
    „Herkunft ändern …“ bzw. „Herkunft festlegen …“ die Herkunft „Abbuchung und Guthaben“ und die Gegenbuchung der
    Abbuchung. Sie bezahlt dann einen Teil der Zahlung und rückt auf deren Tag; die Details zeigen etwa „Abbuchung
    70,00 € und Guthaben 30,00 €“. Unter „Abbuchung“ wählst du ebenso eine Gegenbuchung über den vollen Betrag, wenn
    die Suche der Regel keine eindeutige Zahlung fand. Eine andere Herkunft als „Abbuchung“ oder dort „Keine
    bestimmte“ löst die Zuordnung für immer; der Dialog weist darauf hin. „Herkunft …“ in der Auswahlleiste
    überspringt Zahlungen, die eine Abbuchung belegt.
  - **Kredit schon am Kauf:** Fehlt im Saldo der Bank genau der Betrag einer Zahlung, schlägt MBM „Später
    bezahlen“ vor, auch vor der Rückzahlung. Mit der Einstellung „Kredit aus dem Saldo schließen“ bucht MBM den
    Kredit selbst (Vorgabe: aus, der Fall bleibt offen). Ein Kredit ohne Rückzahlung nach dem Suchfenster steht unter
    „Offen“ und im Hinweis am Konto („1 ohne Rückzahlung“); MBM nimmt ihn nicht selbst weg.
  - **Suche:** `herkunft:kredit`, `herkunft:guthaben`, `herkunft:abbuchung`, `herkunft:erstattet`,
    `ist:herkunft-offen` und `ist:bezahlt`. `herkunft:abbuchung` findet auch Zahlungen, die eine Gegenbuchung
    bezahlt hat, `herkunft:guthaben` auch die teilweise bezahlten.
  - Berechnet wird alles auf deinem Server, ohne Dienst und ohne Sprachmodell.
  - Die bisherige Zeile „Herkunft“ in den Details (Abruf, Import, von Hand) heißt jetzt „Quelle“.
- **Abgleich mit dem Saldo der Bank:** MBM vergleicht die Salden der Bank zwischen zwei Abrufen mit den Umsätzen.
  Was nicht belegt ist, steht im Kopf des Kontos („34,80 € nicht belegt“); der Dialog zeigt je Abschnitt Saldo,
  Umsätze, Differenz und Status. Differenzen, die sich binnen 13 Tagen aufheben, verrechnet MBM. Für alle Konten mit
  Saldo von der Bank, im Menü unter „Abgleich mit dem Saldo der Bank …“.
- **Rücklastschrift entfernt angelegte Gegenbuchung:** Gibt die Bank eine Lastschrift zurück, für die MBM eine
  Gegenbuchung angelegt hat (von Hand oder per Regel), entfernt MBM diese, denn das Geld ist nie angekommen. Die
  Details der Lastschrift nennen das. Hast du die Gegenbuchung geändert, bleibt sie, und die Details bieten
  „Gegenbuchung entfernen“ an. Das gilt für Rücklastschriften ab dem Update.
- **Suchfeld `mandat:`:** Die Suche findet Lastschriften nach ihrem Mandat, etwa `mandat:PP-1234*`, englisch
  `mandate:`; Leerzeichen zählen nicht. Nach `mandat:` schlägt MBM die Mandate deiner Umsätze vor, jeweils mit
  Gegenseite, Konto, Anzahl und Zeitraum. So trennt eine Regel zwei Mandate desselben Gläubigers.
- **Suche nach vorgemerkten Umsätzen:** `ist:vorgemerkt` (englisch `is:pending`) findet die Umsätze, die die Bank
  noch nicht gebucht hat, `-ist:vorgemerkt` nur die gebuchten. Auch zusammen mit anderen Begriffen, etwa
  `ist:vorgemerkt konto:giro`.
- **Kategorie ohne Unterkategorien suchen:** `kat:Haushalt` findet wie bisher die Kategorie samt
  Unterkategorien, `kat=Haushalt` (auch `kategorie=`, englisch `category=`) nur die Umsätze direkt in ihr.
  `-kat=Haushalt` lässt nur diese weg, die Unterkategorien bleiben. Nach `kat=` schlägt MBM die Kategorien vor.
- **Vorhandene Umsätze verknüpfen:** Einstellungen → Verknüpfungen schlägt in Schritten Paare unter den schon
  gespeicherten Umsätzen vor. Eindeutige sind vorausgewählt, bei mehrdeutigen wählst du; verknüpft wird erst nach
  deiner Prüfung. „Erweitert“ zeigt dazu die Paare, die wie bei „Mit Umsatz verknüpfen“ nur im Betrag und im
  Abstand passen (3, 7, 15 oder 30 Tage, wählbar im ersten Schritt); sie sind nie vorausgewählt. „Alle angezeigten“
  wählt auch mehrdeutige Paare, sobald die Suche sie so eingrenzt, dass keins einen Umsatz mit einem anderen
  angezeigten teilt; erweiterte nur im Filter „Erweitert“. Die Zeile zeigt neben der Gegenseite auch den Zweck. Aufgeklappt stehen beide Umsätze
  nebeneinander, je Zeile Konto, Tag, Betrag, Gegenseite, Zweck, Buchungstext, IBAN der Gegenseite, Referenz und
  Kategorie; ein Satz sagt, was für das Paar spricht. Passt einer der beiden auch zu anderen Umsätzen, stehen diese
  unter „Andere Möglichkeiten“ in der Spalte des Umsatzes, den sie ersetzen würden, mit dem Abstand in Tagen, zum
  Vergleichen und direkten Wählen.
- **Technische Werte:** Unter Einstellungen → Profil schaltest du „Technische Werte zeigen“ ein. Dann haben die
  Details eines Umsatzes den aufklappbaren Abschnitt „Technische Werte“: alles, was MBM zu der Buchung
  gespeichert hat, mit den Namen der Datenbank, dazu `raw`, die Anteile an Kategorien und die Änderungen an
  Gegenseite und Zweck. „Als JSON kopieren“ legt alles in die Zwischenablage. Der Schalter ist anfangs aus.
  `raw` enthält jetzt, was die Bank (PSD2, MT940, camt, Kreditkarte) oder die CSV-Datei zu der Buchung geliefert
  hat, unverändert. Bisher war es eine Auswahl von Werten, die auch in eigenen Spalten stehen. Ältere Buchungen
  bekommen es beim nächsten Abruf, solange die Bank sie noch liefert. Früher importierte Buchungen bleiben ohne.
- **Suche und Filter anpinnen:** Die Stecknadel rechts in der Filterleiste der Umsätze lässt Suche und Filter beim
  Wechsel von Konto, Gruppe oder Kategorie stehen, bis du sie mit einem weiteren Klick darauf wieder löst. Die eigenen Filter
  der Ansichten bleiben solange unberührt. Die angepinnten Filter merkt sich der Browser, den Suchtext nur bis
  zum Neuladen.

### Verbessert

- **Gegenbuchung von Hand:** Die Schaltfläche in den Details heißt immer „Gegenbuchung anlegen …“ (bisher je nach
  Zielkonten auch „Gegenbuchung in Offline-Konto …“). Sie gilt jetzt für dieselben Umsätze und Konten wie die
  Regelaktion: nicht für vorgemerkte Umsätze, Umsätze über 0,00 € und zurückgegebene Lastschriften samt ihrer
  Rückbuchung; ein aufgelöstes Konto bietet der Dialog nur für Umsätze vor dem Tag der Auflösung an. Bisher ließ
  sich auch eine Gegenbuchung in ein aufgelöstes Konto anlegen.

- **Zeitraum „Aktuelles Jahr“ und „Vorjahr“:** Der Zeitraum-Filter der Umsätze bietet jetzt auch das laufende
  Kalenderjahr bis heute und das ganze Vorjahr. Beim Vorjahr zeigt der Kopf den Saldo zum 31. Dezember.

- **PayPal-Regelvorlagen ohne vorgewählte Kategorie:** Die Vorlagen für Lastschriften, Kreditkarte und
  Auszahlungen belegen die Kategorie nicht mehr mit der ersten Kategorie vor, die nicht in Auswertungen zählt.
  Du wählst sie im Regelformular selbst, etwa „Umbuchung“.

- **Saldo eines Bankkontos:** Er ist jetzt immer der neueste Saldo der Bank plus die vorgemerkten Umsätze. Löschst
  du einen vorgemerkten Umsatz, zählt er sofort nicht mehr im Kontostand; bisher erst nach dem nächsten Abruf. Liefert
  die Bank bei einem Abruf einmal keinen Saldo, bleibt der Kontostand der zuletzt gemeldete, und die neuen Umsätze
  verschieben nur den Verlauf davor; bisher änderten sie den Kontostand. Dann steht im Kopf des Kontos „Saldo der
  Bank vom … · seitdem … Umsätze“ mit dem ungefähren Kontostand, in der Kontenliste ein Warnzeichen am Konto, und
  der Abruf meldet das Konto ohne Saldo. Der nächste Abruf mit Saldo gleicht es aus.
- **Vorgemerkte Umsätze behalten beim Buchen ihre Kennung:** Bucht die Bank einen vorgemerkten Umsatz, bleibt
  er derselbe, mit Verknüpfungen und der Entscheidung über die Herkunft der Zahlung; offene Details bleiben offen.
  Bisher ersetzte jeder Abruf die vorgemerkten Umsätze durch neue, und nur Kategorie, Änderungen und Lesestand
  gingen über. In den technischen Werten stehen Betrag und Tag der Bank im Datensatz (`transaction_records`),
  getrennt von der Buchung (bisher `original_amount` und `original_booking_date`, nur nach einer Änderung
  gesetzt); die Buchung nennt ihn mit `record_id`.
- **Regeln als „Wenn … dann …“:** Das Formular einer Regel hat nur noch „Wenn“ und „Dann“. Unter „Dann“
  stehen alle Aktionen nummeriert untereinander: Ausschnitte bilden, Gegenseite ändern, Zweck ändern und
  Kategorie setzen. Jede Aktion, auch die Kategorie, fügst du über „Aktion hinzufügen“ hinzu; „Kategorie
  setzen“ ohne gewählte Kategorie lässt sich nicht speichern. Hinweise nennen die Nummer der Aktion. Die Regelliste zeigt auch die Namen der Ausschnitte. Vorhandene Regeln bleiben unverändert.
- **Suche beim Import und beim Verknüpfen:** Die Suchfelder im Import-Schritt „Prüfen“ und in „Umsätze
  verknüpfen“ verstehen jetzt dieselbe Syntax wie die Umsatzliste: Felder wie `gegenseite:`, `iban:`,
  `konto:` und `kategorie:`, Betrag und Datum mit `>` und `<`, `UND`, `ODER`, `NICHT` und Klammern. Dazu
  gibt es die Hilfe am ⓘ, Vorschläge beim Tippen und einen Hinweis bei einer ungültigen Eingabe. Beim
  Verknüpfen gilt jeder Begriff, wenn er auf einen der beiden Umsätze passt, etwa
  `konto:giro konto:paypal`. Die Suche beim Verknüpfen achtet nicht mehr auf Akzente und ß.
- **Kategorien nur noch über Regeln:** Der Abruf gibt Überweisungen zwischen eigenen Konten und Buchungen bei PayPal
  keine Kategorie mehr von selbst; die Einstellung „Vorbelegung für Gegenbuchungen“ an den Kategorien entfällt. Regeln
  gelten dafür jetzt auch für PayPals Rückzahlungen und Auszahlungen. Vergebene Kategorien bleiben. **Vor dem Update:**
  Lege je eigenem Konto eine Regel mit seiner IBAN und der Kategorie „Umbuchung“ an, sonst zählen neue Überweisungen als
  Einnahme und Ausgabe. Für PayPal deckt die Vorlage aus „Regeln für PayPal …“ die Auszahlungen ab. Prüfe, ob eine allgemeinere
  Regel diese Buchungen nun trifft.
- **PayPal nur noch über Regeln:** MBM ergänzt bei PayPal keine Abbuchungen von Girokonto oder Karte und keine
  Buchungen „Später bezahlen“ mehr; der automatische Abgleich mit PayPal entfällt. Das Update entfernt die bisher
  ergänzten Buchungen. Damit der Saldo stimmt, verrechnet MBM ihre Summe im Anfangssaldo des PayPal-Kontos.
  Verknüpfungen mit ihnen löst das Update. **Nach dem Update:** Lege für jedes PayPal-Konto die Regeln aus
  „Regeln für PayPal …“ an und wähle „Speichern & ausführen“, damit auch vorhandene Umsätze ihre Gegenbuchung
  bekommen. Den Kredit eines Kaufs mit „Später bezahlen“ bucht MBM selbst (siehe „Herkunft von Zahlungen“).
- **Gegenbuchung lösen:** „Lösen“ fragt jetzt immer, ob nur die Verbindung getrennt oder die Gegenbuchung gelöscht
  werden soll; bisher löschte es sie sofort. Wer die API selbst nutzt: `DELETE /api/transactions/:id/counter`
  braucht jetzt `mode=keep` oder `mode=delete`.
- **Karte „Kontogruppen“:** Sie zeigt nur noch Gruppen und Untergruppen mit ihren Summen. Einzelne Konten
  stehen nicht mehr darin. In den Einstellungen der Karte legst du fest, ob sie Gruppen ohne Konten und
  Gruppen mit nur aufgelösten Konten anzeigt, ausblendet oder nur diese zeigt. Mit „Einzeln“ wählst du
  stattdessen jede Gruppe und Untergruppe, die in der Karte stehen soll, selbst aus.
- **„Zählt in Auswertungen“ je Kategorie:** Die Einstellung gilt nur noch für die Kategorie selbst und
  nicht mehr für ihre Unterkategorien. Umsätze ohne Kategorie zählen immer. Unterkategorien einer
  ausgenommenen Kategorie zählen nach dem Update wieder mit, auch in früheren Zeiträumen; schalte sie bei
  Bedarf einzeln ab.
- **Von der Übersicht zu den Umsätzen:** In der Karte „Eingänge und Ausgaben“ („Dieser Monat“) öffnet ein
  Klick auf einen Betrag oder auf „Umsätze“ genau die Umsätze, die sie zählt. „Kategorie im Monat“ öffnet
  ihre Kategorie jetzt mit dem Zeitraum und dem Konto der Karte.
- **Dateirechte im Datenverzeichnis:** Der Server legt Datenbank, WAL-Dateien und BLZ-Verzeichnis jetzt nur
  für seinen eigenen Benutzer an (`600`) und schränkt beim Start das Datenverzeichnis auf `700` ein, auch ein
  schon vorhandenes. Bisher waren sie je nach System für andere Benutzer lesbar. Kann er die Rechte nicht
  ändern, steht eine Warnung im Log. Siehe Technische Details → Dateirechte.
- **Details auf breiten Bildschirmen:** Öffnest du die Details eines Umsatzes oder Auftrags, bleibt die
  Seite stehen, solange rechts daneben Platz ist. Bisher rückte sie ganz nach rechts an die Details, auf
  einem 4K-Bildschirm um mehr als 700 Pixel.
- **Details nur zum ausgewählten Umsatz der Liste:** Die Details eines Umsatzes sind nur noch offen, solange
  er in der Umsatzliste steht und dort ausgewählt ist. Fällt er heraus, etwa durch eine neue Kategorie in einer
  Kategorieansicht, eine Bearbeitung, die die Suche nicht mehr trifft, oder einen Abruf, schließen sie sich.
  „Gegenbuchung“, „Rückgabe von“, „Zurückgegeben durch“, „Abbuchung“ und „Für Zahlung“ wechseln zum Konto der
  anderen Buchung, mit Zeitraum „Alle“ und ohne Suche und Filter, und wählen sie dort aus; steht sie schon in
  der Liste, bleibt diese. In der Karte „Letzte Umsätze“ ist der geöffnete Umsatz markiert, und seine Details
  schließen sich, sobald er nicht mehr in der Karte steht.
- **Regeln beim Löschen einer Kategorie, eines Kontos oder einer Gruppe:** MBM löscht keine Regel mehr von
  selbst. Bleibt einer Regel nach dem Löschen keine Aktion, schaltet MBM sie ab; du kannst sie ansehen und neu
  einstellen. Bisher löschte MBM beim Löschen einer Kategorie jede Regel ohne Kategorie und ohne Textänderung,
  auch eine, die nur verknüpft oder nur eine Gegenbuchung anlegt. Ebenso wird eine Regel abgeschaltet, deren
  Konten und Gruppen alle gelöscht sind; bisher blieb sie an und traf still nichts mehr.
- **Reihenfolge in der Seitenleiste:** „Suchen“ steht jetzt etwas abgesetzt unter der Navigation:
  Übersicht, Umsätze, Überweisen, Aufträge, Suchen. Das gilt auch für die eingeklappte Symbolleiste.
- **Sicherung vor einem Umbau der Datenbank:** Bringt ein Update Änderungen an der Datenbank mit, kopiert der
  Server `mbm.db` vorher nach `mbm.db.before-<Migration>` im Datenverzeichnis. Die Kopie ist verschlüsselt wie die
  Datenbank, es bleibt nur die jüngste. Klappt die Kopie nicht, baut der Server nichts um und meldet beim Entsperren
  einen Fehler. Wie du im Notfall zur Kopie zurückkehrst, steht unter Technische Details › Backup.
- **Neue Anwendung bei Enable Banking:** Trägst du für einen PSD2-Zugang eine neue Anwendung ein, zeigt MBM
  bei den Konten keine Freigabe der alten Anwendung mehr an. Bisher stand dort weiter „Freigabe bis …“, obwohl
  diese Freigabe mit der neuen Anwendung nicht mehr gilt.
- **Wer ausgeglichen hat:** „Von MBM ausgeglichen“ steht nur noch an einem Ausgleich, den MBM selbst gebucht
  hat. Hast du eine abgelehnte oder erstattete Zahlung von Hand ausgeglichen, steht dort jetzt „Von dir
  ausgeglichen“, bisher fälschlich „Von MBM ausgeglichen“.
- **Quelle eines Umsatzes:** Die Zeile „Quelle“ in den Details unterscheidet jetzt alles, was MBM selbst
  bucht: „als Gegenbuchung angelegt“, „vom Zuordner gebucht“ und „Saldo-Abgleich“. Bisher stand bei
  allen „von Hand erfasst“.
- **Technische Werte nach Tabellen:** Die technischen Werte eines Umsatzes zeigen die Zeile aus
  `transactions` und ihren Datensatz aus `transaction_records` getrennt, dazu die Verknüpfungen und die
  Entscheidungen des Zuordners, zu denen er gehört. „Als JSON kopieren“ liefert dieselben Tabellen.
- **Überweisung und ihr Auftrag:** Meldet die Bank einen Dauer- oder Terminauftrag nicht mehr, verweist die
  Überweisung, die ihn angelegt oder geändert hat, nicht mehr auf ihn, und „Zum Auftrag“ entfällt. Bisher
  führte der Knopf zu einem Auftrag, den es nicht mehr gab.
- **Bereich auswählen ohne Textmarkierung:** Wählst du in der Umsatzliste mit gedrückter Umschalttaste einen
  Bereich von Umsätzen aus, markiert der Browser den Text dazwischen nicht mehr mit.
- **Summe der Auswahl:** Die Auswahlleiste der Umsatzliste zeigt neben der Anzahl die Summe der ausgewählten
  Beträge, beides in einer Zeile.
- **Auswahlleiste neben den Details:** Stehen die Details als Seitenleiste rechts neben der Liste, liegt die
  Auswahlleiste mittig im Platz links davon und nicht mehr teils über den Details.
- **Scrollbalken der Seitenleiste:** Der Scrollbalken neben Konten und Kategorien ist wieder ganz zu sehen
  und liegt neben den Beträgen, nicht darüber. Bisher schnitt die Seitenleiste seinen rechten Rand ab. Der
  Trenner zur Seite rückt näher an die Beträge, die Seite rückt bis 5 Pixel an ihn heran.

### Änderungen an der API

Nur wichtig, wenn du die API selbst nutzt; der Web-Client ist angepasst. Die Datei `contracts/server-api.yaml`
beschreibt den neuen Stand.

- **Umsätze (`Transaction`):**
  - `source` unterscheidet jetzt `bank`, `import`, `manual`, `counter`, `matcher` und `adjustment`;
    bisher stand bei allem, was MBM selbst bucht, `manual`.
  - Die Felder der Gegenbuchung `counterTransactionId`, `counterRole`, `counterAccountId`, `counterAuto`,
    `counterRule` und `counterEdited`, dazu `settlement` und `autoSettled`, sind ein Objekt `counter`
    (`transactionId`, `accountId`, `made`, `origin`, `rule`, `edited`, `paidReleased`) oder null.
  - `declined` und `refund` stehen in `marks`, zusammen mit `transfer`.
  - `paidTxId` heißt `paidId`, `paidBy` heißt `paidById`, `createdAt` heißt `firstSeenAt`; `currency` entfällt.
  - `funding.role` sagt `entry` statt `booking`.
  - Die technischen Werte liefern `booking` und `record` statt `columns`, dazu `links` und `fundingMembers`.
- **Bankzugänge (`BankConnection`):** ein Objekt je Art. Bei `kind: "fints"` stehen `blz`, `fintsUrl` und `bic`
  in `fints`, bei `kind: "psd2"` stehen `aspsp` und `country` in `psd2`; leere Felder der anderen Art entfallen.
  Ebenso die Anmeldung (`myLogin`, `login`): `tanMethod`, `tanMedium` und `savePin` in `fints`, `consentUntil`
  und `accountConsents` in `psd2`.
- **Konten (`Account`):** `currency` ist die Währung des Kontos statt immer `EUR`. `openingBalance` gibt es nur
  noch bei Offline-Konten, bei Bankkonten ist es null.
- **Regeln (`Rule`):** `create.matchQuery` ist immer da, null ohne Suche nach der Zahlung.
- **Herkunft von Zahlungen:** In „Was MBM gelernt hat“ heißt `corrected[].rejects` jetzt `rejections`, je Eintrag
  `{ part, transactionId }` statt eines Texts wie `refund:42`. Die Herkunft kennt `external` („Andere Quelle“), das
  Modell hat die Version 3. Neu sind `Account.fundingActive` und `POST /api/funding/source` für mehrere Zahlungen;
  dort überspringt MBM Zahlungen, die eine Gegenbuchung bezahlt (`reason: "paid"`). `POST
  /api/transactions/:id/funding/source` mit `source: "debit"` ohne `counterId` löst eine solche Gegenbuchung.
- **Gegenbuchung anlegen (`POST /api/transactions/:id/counter`):** lehnt ab wie die Regelaktion, mit den Fehlern
  `pending`, `zero`, `returned`, `same_account` und, für ein am Tag des Umsatzes aufgelöstes Konto, `account_closed`.
- **PayPal-Regelvorlagen (`PaypalTemplate`):** `categoryId` entfällt; die Vorlagen geben keine Kategorie vor.
- **Überweisungen und Importe:** `Transfer.createdBy` und `ImportRecord.userName` heißen `createdByName`.

### ⚠ BREAKING CHANGES

* **kategorien:** Category und UpdateCategoryRequest haben kein counterDefault
mehr. Fehlt categoryId beim Anlegen einer Gegenbuchung, bleibt sie ohne
Kategorie.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
* **umsätze:** DELETE /api/transactions/:id/counter verlangt mode=keep oder
mode=delete.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **datenbank:** Sicherung vor Migrationen und Prüfwerkzeug ([019de74](https://github.com/stefgo/my-banking-manager/commit/019de74918b4960cbc7ebfe4e84e5fe440e4a7d2))
* **einstellungen:** vorhandene Umsätze in Schritten verknüpfen ([24936ec](https://github.com/stefgo/my-banking-manager/commit/24936ec7f178e3d90ab0e4d5ac30afc62675aa2b))
* **herkunft:** „Andere Quelle“ statt „Mit unbekannter Buchung ausgleichen“ ([ac0a900](https://github.com/stefgo/my-banking-manager/commit/ac0a900d6fabf1db5ebd8d7ce8a8c05e9dde77aa))
* **herkunft:** Abbuchung und Guthaben von Hand festlegen ([a77acc5](https://github.com/stefgo/my-banking-manager/commit/a77acc54403e45d035c2bbeedb8a84bd4657ac77))
* **herkunft:** Dialog „Herkunft festlegen“ kompakter ([2fd4967](https://github.com/stefgo/my-banking-manager/commit/2fd4967d1d16132096718c90fa36c67945e81518))
* **kategorien:** „Zählt in Auswertungen“ gilt nur für die Kategorie selbst ([f6f1a4d](https://github.com/stefgo/my-banking-manager/commit/f6f1a4d933c267e20ca3cb78fc884566886d08eb))
* **kategorien:** Kategorien vergeben nur noch Regeln ([4bf95a3](https://github.com/stefgo/my-banking-manager/commit/4bf95a3ddcd3b15c7d1eff79d44b22b02f6c7f23))
* **konten:** Abgleich mit dem Saldo der Bank, Kredit aus einer Lücke im Saldo ([2b553d5](https://github.com/stefgo/my-banking-manager/commit/2b553d5375d03d6f9d0e3827fa2edbbff7871846))
* **konten:** Hinweis, wenn der Saldo der Bank nicht aktuell ist ([3b6de26](https://github.com/stefgo/my-banking-manager/commit/3b6de263e2d16411000e691aa2512ca19b32d2cb))
* **konten:** Saldo der Bank als Stichtage, kein gespeicherter Anfangssaldo bei Bankkonten ([ecc1f84](https://github.com/stefgo/my-banking-manager/commit/ecc1f8474f4a861536559f23da2877623edc18ad))
* **konten:** Termine in den Infos und Karte „Termine“ ([0385faa](https://github.com/stefgo/my-banking-manager/commit/0385faa602fc5cc3621d42373ffed7faca827d31))
* **paypal:** Abgelehnte Zahlungen als Ausgabe übernehmen ([b66fb2f](https://github.com/stefgo/my-banking-manager/commit/b66fb2fc423fb3e853d2a7bb330049ee70cbbe44))
* **paypal:** Abgelehnte Zahlungen und Erstattungen im Saldo ausgleichen ([7b3056d](https://github.com/stefgo/my-banking-manager/commit/7b3056d67e561a182d9923958843227377b150fa))
* **paypal:** Abruf verknüpft Abbuchungen und Auszahlungen mit der Bank ([2725d92](https://github.com/stefgo/my-banking-manager/commit/2725d9204fc96f55d7c45487a3768d0cb1dc5b55))
* **paypal:** Einstellung „Nie auf Kredit“ für den Zuordner ([dab1b7d](https://github.com/stefgo/my-banking-manager/commit/dab1b7df4f4f3bf6cbd9740bc0e0e5ed625eaaba))
* **paypal:** Erstattung zu abgelehnter Zahlung nur als Hinweis ([eb7c70c](https://github.com/stefgo/my-banking-manager/commit/eb7c70c19a1eca2b2820987949d3a6c73bf0c8cf))
* **paypal:** Herkunft von Zahlungen in Details, Dialog, Hinweis und Suche ([6667290](https://github.com/stefgo/my-banking-manager/commit/6667290c9e772e8ae095417f207130eb7b932920))
* **paypal:** Kern des Zuordners für die Herkunft von Zahlungen, Messung in paypal-info ([3780b8a](https://github.com/stefgo/my-banking-manager/commit/3780b8ada38cf07fe9ef4d82ef88dfeed0bcef1d))
* **paypal:** Vorlage-Regeln statt errechneter Abbuchungen ([739b04a](https://github.com/stefgo/my-banking-manager/commit/739b04a1f1c773c2c450964d9e1a290745b03ce4))
* **paypal:** Zahlung suchen in bestehenden Regeln ergänzen ([374df92](https://github.com/stefgo/my-banking-manager/commit/374df925461efec2c00f9f8f1add04b27be2901b))
* **paypal:** Zuordner bucht Kredit und Ausgleich, ersetzt den festen Ausgleich aus 0033 ([67b7bcd](https://github.com/stefgo/my-banking-manager/commit/67b7bcd40a81c2d1164e9d76be6c50e8a131d91a))
* **profil:** maximale Breite der Seite wählbar ([01c47f6](https://github.com/stefgo/my-banking-manager/commit/01c47f6ad997f5fc5efa379cbcbdd92d2ed1ceff))
* **regeln:** Aktion „Gegenbuchung anlegen“, Rücklastschrift und Suchfeld mandat: ([bdbc6b1](https://github.com/stefgo/my-banking-manager/commit/bdbc6b1cc0e17c844db009a315110887341c3675))
* **regeln:** Aktion „Mit Gegenbuchung verknüpfen“ ([d2d7eac](https://github.com/stefgo/my-banking-manager/commit/d2d7eacc83f6f93e067be8cae11ffa1c34bf1bf7))
* **regeln:** auf Kontogruppen beschränken ([531e30a](https://github.com/stefgo/my-banking-manager/commit/531e30a54cc394cca53dad2ff8ea9ae43891e6ab))
* **regeln:** Formular als „Wenn … dann …“ mit Aktionen ([9367dac](https://github.com/stefgo/my-banking-manager/commit/9367dacd735369316f7469d4175b8b3ff96ccbe7))
* **regeln:** Regel als Dokument, Verweise gesichert ([206edac](https://github.com/stefgo/my-banking-manager/commit/206edacdb68e33d3d6b0047314cad67fe940d970))
* **regeln:** Zahlung suchen an „Gegenbuchung anlegen“, Zahlung belegt durch Abbuchung ([59f6c47](https://github.com/stefgo/my-banking-manager/commit/59f6c47da9486e76268cff30c3901261973b35f9))
* **salden:** Saldo der Bank je Konto und Tag speichern ([2f63fc8](https://github.com/stefgo/my-banking-manager/commit/2f63fc8ab61d1ed6020e579f2c4f3b3df13e5ef9))
* **seitenleiste:** „Suchen“ abgesetzt unter der Navigation ([56b15ec](https://github.com/stefgo/my-banking-manager/commit/56b15ec590992c9f2b69a2bc3fd0d9aa19c16210))
* **server:** vorhandene Umsätze nach Prüfung verknüpfen ([6306d0a](https://github.com/stefgo/my-banking-manager/commit/6306d0a2ba4d8e7b74f55cfb15f95b39b1546746))
* **server:** zusammengehörige Umsätze eigener Konten erkennen ([f585bc1](https://github.com/stefgo/my-banking-manager/commit/f585bc1e397d2c77f59cfe3a5f3ac462b4bae20e))
* **suche:** Suchsyntax beim Import und beim Verknüpfen ([3687695](https://github.com/stefgo/my-banking-manager/commit/3687695292f554c014511bb5b7a9c0cee5ebbfd0))
* **übersicht:** Gruppen der Karte „Kontogruppen“ einzeln auswählbar ([d2f0237](https://github.com/stefgo/my-banking-manager/commit/d2f0237c90eb2bec99e29bc6ed8d51aaf8907657))
* **übersicht:** Karte „Kontogruppen“ nur mit Gruppen, leere und aufgelöste filterbar ([f44380a](https://github.com/stefgo/my-banking-manager/commit/f44380aaf16aff2180b376d5738f96c8564fb478))
* **übersicht:** Prognose des Saldos für 30 Tage mit Fehlertoleranz ([5189a16](https://github.com/stefgo/my-banking-manager/commit/5189a16d302cc0e91e54f7a7911c48aed82d5d30))
* **umsätze:** „Alle angezeigten“ wählt auch eingegrenzte mehrdeutige Paare ([f8d9b0a](https://github.com/stefgo/my-banking-manager/commit/f8d9b0af1dc6701c8f604abbbf5d74db4a51837f))
* **umsätze:** Abruf verknüpft Umsätze zwischen eigenen Konten ([eb980c3](https://github.com/stefgo/my-banking-manager/commit/eb980c3e5efd73baff2d447eb91c43e420703b85))
* **umsätze:** Anpinnen nur noch als Stecknadel ([90f8ce8](https://github.com/stefgo/my-banking-manager/commit/90f8ce831d7e47cb369cff3886ace12c709f8554))
* **umsätze:** Buchung in der API mit Paar, Marken und echter Herkunft ([d697fdb](https://github.com/stefgo/my-banking-manager/commit/d697fdb6b7751086fc02adab75e5c5db9e31c8d9))
* **umsätze:** Daten der Quelle als eigener Datensatz, vorgemerkte Umsätze behalten ihre Kennung ([e83fc48](https://github.com/stefgo/my-banking-manager/commit/e83fc4821030a9b87a24b2c693e283e88bf17298))
* **umsätze:** erweiterte Suche und übersichtliche Details beim Verknüpfen ([f1418fe](https://github.com/stefgo/my-banking-manager/commit/f1418fe29a422f4f0a03bcc17a025ad3e66d5b34))
* **umsätze:** Filter „Auswertung“, von der Übersicht direkt zu den gezählten Umsätzen ([20c394a](https://github.com/stefgo/my-banking-manager/commit/20c394a432a7ca7a4c851f5d1165fe821dd5225f))
* **umsätze:** Kategorie ohne Unterkategorien mit kat= suchen ([5dbbcf9](https://github.com/stefgo/my-banking-manager/commit/5dbbcf9f50bd19242bbcf4a1cba864f35d9fd742))
* **umsätze:** mehrdeutige Paare zeigen, wozu sie sonst passen ([3dfdc0b](https://github.com/stefgo/my-banking-manager/commit/3dfdc0b49c4b3166df5303ac654dd2baa17d6824))
* **umsätze:** Mit unbekannter Buchung ausgleichen ([c1fb3ef](https://github.com/stefgo/my-banking-manager/commit/c1fb3efebf74b39e65af5fb61ff61e18cc23cd49))
* **umsätze:** raw enthält, was Bank oder CSV-Datei geliefert hat ([f54d47d](https://github.com/stefgo/my-banking-manager/commit/f54d47d95b0c82520b902cf4a4f33841f2302aba))
* **umsätze:** Suche und Filter anpinnen ([dc9d848](https://github.com/stefgo/my-banking-manager/commit/dc9d84899f564a11bd624cd840f55b4ba10bf16f))
* **umsätze:** Summe der Auswahl, Auswahlleiste neben den Details ([0baff18](https://github.com/stefgo/my-banking-manager/commit/0baff186d1eb7b2f67140953224ec00e6792c23d))
* **umsätze:** Symbol an verknüpften Umsätzen und Suche ist:verknüpft ([23ca7c6](https://github.com/stefgo/my-banking-manager/commit/23ca7c6535d3cc7ed5efe4332cf35b54f450add8))
* **umsätze:** Technische Werte in den Details, im Profil einschaltbar ([e15c5d7](https://github.com/stefgo/my-banking-manager/commit/e15c5d73606e709ec839617db5fad76e3ccb0ae2))
* **umsätze:** Verknüpfen ändert keine Kategorien ([d3be653](https://github.com/stefgo/my-banking-manager/commit/d3be653a2ba0f83b9619bba779c1682724f7f5d8))
* **umsätze:** vorgemerkte Umsätze mit ist:vorgemerkt suchen ([8da31d2](https://github.com/stefgo/my-banking-manager/commit/8da31d2fb4ce947c7e4836b5238c50d61a504676))
* **umsätze:** vorhandene Umsätze zweier Konten verknüpfen ([d4e5525](https://github.com/stefgo/my-banking-manager/commit/d4e55252d7d9ae0c7e7a75551d8449062be0e4f4))
* **umsätze:** Vorschläge beim Verknüpfen nach Tagen eingrenzen ([1e49608](https://github.com/stefgo/my-banking-manager/commit/1e49608107de13ba62049df1419f6e7c5c8d018f))
* **umsätze:** Zeitraum „Aktuelles Jahr“ und „Vorjahr“ ([f3cd9a7](https://github.com/stefgo/my-banking-manager/commit/f3cd9a796b7bcbcec9511079dc845d9a1c536f4f))
* **werkzeuge:** Auswertung paypal-info ([9f3fe74](https://github.com/stefgo/my-banking-manager/commit/9f3fe749a84615af5ee4b1fb744a48b8c66e447b))
* **werkzeuge:** eb-info prüft die Form von Käufen mit „Später bezahlen“ ([7368220](https://github.com/stefgo/my-banking-manager/commit/7368220034c09dd82454ec0803316e6fb82db89f))
* **werkzeuge:** paypal-info teilt nach Herkunft auf ([be56d60](https://github.com/stefgo/my-banking-manager/commit/be56d6092a60c2618ae2a7e167a73808f6d340fb))
* **werkzeuge:** paypal-info zählt Erstattungen zu abgelehnten Zahlungen ([7a1dc57](https://github.com/stefgo/my-banking-manager/commit/7a1dc5751e45393809eed1e855704f8d8a926cd5))

### Bug Fixes

* **aufträge:** Verweis der Überweisung auf ihren Auftrag mit Fremdschlüssel ([91733d8](https://github.com/stefgo/my-banking-manager/commit/91733d8fcb6161efe0acbcefcc182995d366b295))
* **herkunft:** Dialog „Herkunft festlegen“ mit Scrollbereich statt Detailbereich ([175539c](https://github.com/stefgo/my-banking-manager/commit/175539ce208cdbfdb4ef973efe080c618f342476))
* **herkunft:** Dialog „Herkunft festlegen“ springt nicht beim Wechsel ([8df64c6](https://github.com/stefgo/my-banking-manager/commit/8df64c692758aaa6207da64d38541116437bf3a0))
* **konten:** Auflösung auch im Server nur bis heute ([df162f1](https://github.com/stefgo/my-banking-manager/commit/df162f1857d0739b184922d76ce372e0c25bc5ae))
* **paypal:** Abgelehnte Zahlung ist meist erstattet, beide stehen lassen ([12f844a](https://github.com/stefgo/my-banking-manager/commit/12f844aed2f77332861cc0c807d720df7866ea8d))
* **seitenleiste:** Scrollbalken der Bäume ganz sichtbar, Trenner näher an der Seite ([852a807](https://github.com/stefgo/my-banking-manager/commit/852a8074e27fefeb069fd84d4eba6b02d58294c0))
* **server:** Datenverzeichnis nur für den eigenen Benutzer ([397a39b](https://github.com/stefgo/my-banking-manager/commit/397a39bca5199edb1a5878eb19fba74e311b0a90))
* **übersicht:** Fehlertoleranz der Prognose als gestrichelte Linien ([a833561](https://github.com/stefgo/my-banking-manager/commit/a8335615550bd3c7d3ddeb46f07e58bca35cc390))
* **übersicht:** Prognose im Saldoverlauf auf die Nulllinie beziehen ([934fd76](https://github.com/stefgo/my-banking-manager/commit/934fd7647ae5a5e92faea2de53da0eb34801eb8d))
* **übersicht:** Verlauf und Prognose in einem Zug einblenden ([f6116fb](https://github.com/stefgo/my-banking-manager/commit/f6116fb4df70d5ff311a7d35530884434769a8b8))
* **umsätze:** Bereichsauswahl mit Umschalttaste markiert keinen Text ([f2dc025](https://github.com/stefgo/my-banking-manager/commit/f2dc02525196e96d0b57bd20cd4a3363acc38c34))
* **umsätze:** Details nur zum ausgewählten Umsatz der Liste ([df56ed7](https://github.com/stefgo/my-banking-manager/commit/df56ed7ca093ec6bae6240136fe70884f03ad9da))
* **umsätze:** Herkunft, Gegenbuchung und Verknüpfen schlüssig angeboten ([30573ca](https://github.com/stefgo/my-banking-manager/commit/30573ca4cd1b35a1ad0443c223632cfaa013f33a))
* **umsätze:** Ketten-Symbol auch für „Bezahlt mit“ und „Bezahlt“ ([de4864c](https://github.com/stefgo/my-banking-manager/commit/de4864ca4a1552a34e5ba81bddc6488d52a1b354))

## [0.9.0](https://github.com/stefgo/my-banking-manager/compare/v0.8.0...v0.9.0) (2026-11-30)

### Neu

- **Konto auflösen:** Im Menü eines Kontos löst du ein Bank- oder Offline-Konto jetzt auf, das es nicht
  mehr gibt. Es bleibt mit allen Umsätzen in MBM, wird bei keinem Abruf mehr berücksichtigt, zeigt
  keinen Saldo mehr und zählt in keiner Summe mit. Der Verlauf davor bleibt richtig.
  Überweisungen gehen von ihm nicht mehr, seine Dauer- und Terminaufträge verschwinden aus MBM; bei
  der Bank ändert sich nichts. „Konto wieder öffnen“ macht es rückgängig.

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

### Features

* **datenbank:** Kennungen gelöschter Zeilen nie neu vergeben ([f7a767d](https://github.com/stefgo/my-banking-manager/commit/f7a767d00166b783b3d9b614e1d18f9be4ff3b16))
* **konten:** Konten auflösen, ohne Abruf und Saldo ([3f8fd9f](https://github.com/stefgo/my-banking-manager/commit/3f8fd9f21a546e5c604cb02e3a570ebc9d4e8227))
* **umsätze:** eigene Anzeige je Konto, Gruppe und Kategorie ([4c58fe8](https://github.com/stefgo/my-banking-manager/commit/4c58fe82fb6e18eb25361ffcece5559d2e42b96c))
* **umsätze:** Kontoname nur in Listen mit mehreren Konten ([8d421a7](https://github.com/stefgo/my-banking-manager/commit/8d421a7c1d9bd0a16854278340f7fc01163d0c92))
* **umsätze:** Suche und Filter oben, Kopf folgt Suche und Filter ([1d04458](https://github.com/stefgo/my-banking-manager/commit/1d04458b5e86ce0025856d2e3ad207973b8512da))
* **umsätze:** Tagessaldo nur ohne Filter oder mit Zeitraum allein ([554a2d2](https://github.com/stefgo/my-banking-manager/commit/554a2d2fdc8edb1102404f8acef8058a4200b1b8))

### Bug Fixes

* **umsätze:** Abstände um den verkleinerten Kopf ([cd5c6e7](https://github.com/stefgo/my-banking-manager/commit/cd5c6e709a857cd9118635a109a05d1f621a4975))
* **umsätze:** Name und Betrag im Kopf oben bündig ([c32f3f6](https://github.com/stefgo/my-banking-manager/commit/c32f3f6f26ec3f96e19e7264f0966134c3046c08))
* **umsätze:** runde Ecken am aufgeklappten Kopf ([437a119](https://github.com/stefgo/my-banking-manager/commit/437a1190488b42c9697f45a0cc2d8be1315df8b2))
* **umsätze:** Symbol im Kopf mittig zum Namen ([636c8d7](https://github.com/stefgo/my-banking-manager/commit/636c8d71223ab6ba69473cfdf07630ef07ae637c))

## [0.8.0](https://github.com/stefgo/my-banking-manager/compare/v0.7.0...v0.8.0) (2026-11-28)

### Verbessert

- **Verlauf bei Kategorien:** Auch der Kopf einer Kategorie hat jetzt **Verlauf**. Balken und
  Linie zeigen die Summe der Kategorie je Tag, Monat, Quartal oder Jahr, „Eingänge und Ausgaben“
  beide getrennt. Kontofilter, Richtung und Zeitraum der Liste gelten mit, und ein Klick auf einen
  Wert springt in der Liste zu seinem Zeitraum.
- **Konten in den Einstellungen:** Unter Einstellungen → Konten hat jedes Konto jetzt das Menü
  aus der Seitenleiste („…“ oder Rechtsklick): umbenennen direkt in der Zeile, Symbol und Farbe
  (auch per Klick auf das Symbol), Infos, bei Offline-Konten Anfangssaldo, Saldo abgleichen,
  Importieren und Löschen.
- **Betrag eingeben:** Beträge stehen in den Eingabefeldern jetzt rechtsbündig. „1“ oder „1,1“
  ergänzt MBM beim Verlassen des Felds zu „1,00“ und „1,10“, in Buchungen, Überweisungen,
  Anfangssaldo und Saldo-Abgleich. Beim Ändern einer Buchung oder eines Umsatzes ist auch 0,00
  erlaubt.
- **Kontoauswahl:** Beim Importieren von Umsätzen, in einer Buchung von Hand und in der
  Gegenbuchung stehen die Konten in derselben Reihenfolge wie in der Seitenleiste.

- **Gelöschte endgültig löschen:** Einen gelöschten Umsatz aus einem CSV-Import kannst du unter
  Einstellungen → Gelöschte oder in seinen Details jetzt endgültig löschen. Er lässt sich dann nicht
  mehr wiederherstellen, und ein erneuter Import derselben Datei bringt ihn als neuen Umsatz wieder.
  Das geht auch in PayPal-Konten, solange die Buchung, die MBM für die Zahlung ergänzt hat, mit
  gelöscht ist. Bank-Umsätze bleiben ausgenommen.
- **Gelöschte, offene Details:** Unter Einstellungen → Gelöschte ist der Umsatz, dessen Details
  offen sind, jetzt markiert wie in der Umsatzliste.

### Behoben

- **PayPal-Details:** Der Text bei „Für Zahlung“ steht jetzt linksbündig, auch wenn er
  umbricht. Bisher stand er mittig.
- **Gelöschte wiederherstellen:** Stellst du einen gelöschten Umsatz wieder her oder löschst ihn
  endgültig, schließen sich seine Details, auch aus der Liste unter Einstellungen → Gelöschte.
  Bisher blieben sie offen.
- **Gelöschte, Spalten:** Unter Einstellungen → Gelöschte stehen Betrag, „Wiederherstellen“ und
  „Endgültig löschen“ jetzt über alle Konten hinweg untereinander, auch wenn ein Umsatz nicht
  endgültig gelöscht werden kann.

- **Importe entfernen:** „Entfernen“ und „Rückgängig“ unter Einstellungen → Importe fragen jetzt
  nach, wenn dabei gelöschte Umsätze des Imports endgültig verschwinden. Bisher entfernte
  „Entfernen“ sie ohne Hinweis, und ein erneuter Import brachte sie wieder.

- **Neue Umsätze:** Gelöschte Umsätze zählen nicht mehr als neu, weder in der Zahl an
  „Umsätze“ und an den Konten noch bei der Suche `ist:neu`. Sie lassen sich auch nicht mehr als
  neu markieren.

- **Mehrere PayPal-Konten:** Ein PSD2-Zugang hält jetzt mehrere Freigaben, bei PayPal eine je
  Konto. „Weiteres Konto freigeben“ beim Bankzugang fügt ein zweites PayPal-Konto hinzu, ohne die
  Freigabe des ersten zu beenden. Bisher ersetzte eine neue Freigabe die alte, und das erste Konto
  ließ sich nicht mehr abrufen. Jedes Konto zeigt, bis wann seine Freigabe gilt; ist sie
  abgelaufen, überspringt der Abruf nur dieses Konto. Hast du ein zweites PayPal-Konto schon so
  eingerichtet, gib nach dem Update einmal „Weiteres Konto freigeben“ und melde dich mit dem
  ersten Konto an.
- **Bank über PSD2:** Beim Einrichten eines weiteren PSD2-Zugangs steht jede eigene
  Enable-Banking-Anwendung nur noch einmal zur Auswahl („Anwendung (App ••••de23)“, darunter die
  Banken, die sie schon nutzen), statt einmal je bestehendem Zugang.
- **CSV-Import:** Umsätze, bei denen die Bank die Gegenseite nur mit einer Kontonummer nennt (etwa
  Darlehenszinsen), erkennt der Import jetzt als vorhanden, wenn die Kontonummern gleich sind. Er
  liest Kontonummer und BLZ wie der Abruf von der Bank, speichert sie bei neuen Umsätzen und ergänzt
  sie bei vorhandenen ohne IBAN. Eine BLZ gilt nicht mehr als BIC; auch bei Überweisungen muss eine
  BIC mit sechs Buchstaben beginnen.

### Features

* **einstellungen:** Konten unter Einstellungen → Konten änderbar ([093e882](https://github.com/stefgo/my-banking-manager/commit/093e882384470a5cabcabe543e840d0680516025))
* **einstellungen:** offenen Umsatz in „Gelöschte“ markieren ([913ba4b](https://github.com/stefgo/my-banking-manager/commit/913ba4b1cf73c7f71e2fdc6850813a07531b7f73))
* **konten:** Kontoauswahl in der Reihenfolge der Seitenleiste ([05eaeec](https://github.com/stefgo/my-banking-manager/commit/05eaeecafe4d5c91c4a236133a13d3f800ec937b))
* **psd2:** Auswahl nach Anwendung mit Liste der genutzten Banken ([f30234e](https://github.com/stefgo/my-banking-manager/commit/f30234e7a87224492cf0e85c192bb221ed02db09))
* **psd2:** Hinweis und Aufzählung der Kontoverbindungen je Anwendung ([757a148](https://github.com/stefgo/my-banking-manager/commit/757a148312eca05ad100453122b56d0163a56964))
* **umsätze:** Betrag 0,00 beim Ändern, rechtsbündig und mit aufgefüllten Cent ([df74633](https://github.com/stefgo/my-banking-manager/commit/df746331bf4fe7004687bd0bb1d47ea759eb3595))
* **umsätze:** gelöschte Import-Umsätze endgültig löschen ([7520d29](https://github.com/stefgo/my-banking-manager/commit/7520d29e2b6b448e53931b20a8a69e195eb1274e))
* **umsätze:** Verlauf auch für Kategorien ([f4e4bda](https://github.com/stefgo/my-banking-manager/commit/f4e4bda88390835831521ecd8fd293f551e30c4d))

### Bug Fixes

* **einstellungen:** Spalten der gelöschten Umsätze über alle Konten in einer Linie ([978484b](https://github.com/stefgo/my-banking-manager/commit/978484bf1a7438b979b678f8af12b8de9da458b9))
* **import:** Kontonummer und BLZ wie beim Bankabruf lesen und vergleichen ([8e5b4e4](https://github.com/stefgo/my-banking-manager/commit/8e5b4e4510ca1f16b5229e7d7307fa4bf88dd6d5))
* **psd2:** jede eigene Anwendung nur einmal zur Auswahl ([44762ce](https://github.com/stefgo/my-banking-manager/commit/44762ce796af20d4d21067c44352a7101bb1146f))
* **psd2:** mehrere Freigaben je Zugang, etwa für ein zweites PayPal-Konto ([a8f36c6](https://github.com/stefgo/my-banking-manager/commit/a8f36c6c5dfce7985648a2847cb7ec20e41a068b))
* **screenshots:** jede Aufnahme in eigenem Browser-Kontext ([00bcba5](https://github.com/stefgo/my-banking-manager/commit/00bcba5084f7248800f5d1b4b8a0fd39eace8bae))
* **umsätze:** „Für Zahlung“ in den Details linksbündig ([b8363e1](https://github.com/stefgo/my-banking-manager/commit/b8363e1ff662bc4981d8854c4b384f54682e31c9))
* **umsätze:** Details schließen nach dem endgültigen Löschen aus der Liste ([aa45588](https://github.com/stefgo/my-banking-manager/commit/aa455885d3e596af4f258c567c23465bbcd16047))
* **umsätze:** Details schließen nach dem Wiederherstellen ([cea86fb](https://github.com/stefgo/my-banking-manager/commit/cea86fb9c66308e4787baf617237ae69d2705112))
* **umsätze:** gelöschte Import-Umsätze auch in PayPal-Konten endgültig löschen ([25489bb](https://github.com/stefgo/my-banking-manager/commit/25489bb55aa0b4d72c55ab69687556b891906e1a))
* **umsätze:** gelöschte Umsätze zählen nicht als neu ([0031527](https://github.com/stefgo/my-banking-manager/commit/00315271ecc514646850ac1c01d77ec441795989))

## [0.7.0](https://github.com/stefgo/my-banking-manager/compare/v0.6.0...v0.7.0) (2026-11-28)

### Neu

- **Dauer- und Terminaufträge anlegen, ändern und löschen:** Im Dialog „Überweisen“ wählst du die
  Ausführung **Sofort**, **Am Datum** oder **Regelmäßig** (Turnus, Ausführungstag, erste und
  optional letzte Ausführung, mit Vorschau der nächsten Termine). Auf der Seite „Aufträge“ legst du
  über **Neuer Auftrag** einen an und änderst oder löschst einen Auftrag in seinen Details. Alles
  geht mit Empfängerüberprüfung und Freigabe wie eine Überweisung und nur so, wie deine Bank es für
  das Konto erlaubt. Danach ruft MBM die Aufträge neu ab; kam die Antwort der Bank nicht an, klärt
  der neue Bestand, ob der Auftrag angekommen ist.
- **PayPal und weitere Banken über PSD2:** Unter „Konto hinzufügen → Bank über PSD2 (Enable
  Banking)“ richtest du Banken ohne FinTS ein, allen voran PayPal. MBM ruft sie über die
  PSD2-Schnittstelle ab, die jede Bank in der EU anbieten muss. Dazwischen steht der zugelassene
  Dienst Enable Banking, durch dessen Server die Umsätze dieser Banken laufen. Du brauchst dafür
  eine eigene, kostenlose Anwendung bei Enable Banking. Du gibst den Zugriff bei der Bank frei, und
  danach ruft MBM Saldo und Umsätze wie bei jeder Bank ab, nur lesend. Der erste Abruf holt so weit
  zurück, wie die Bank erlaubt (bei PayPal zwei Jahre). Die Freigabe gilt höchstens 180 Tage; zwei
  Wochen vorher erinnert MBM daran, und „Freigabe erneuern“ verlängert sie.
- **PayPal: woher das Geld kam.** PayPal meldet über PSD2 nur die Zahlung an den Händler, nicht die
  Abbuchung von deinem Bankkonto oder deiner Karte. MBM ergänzt sie nach der Regel „Guthaben
  zuerst“ als „Abbuchung von Bankkonto oder Karte“; Liste und Saldoverlauf des PayPal-Kontos stimmen
  damit. Ein Kauf mit **Später bezahlen** zählt einmal, am Tag des Kaufs; die Rückzahlung rund
  30 Tage später zählt nicht und trägt die Abbuchung. Auszahlungen aufs Bankkonto und Erstattungen zu
  abgelehnten Zahlungen zählen ebenfalls nicht als Einnahme oder Ausgabe. Sie alle bekommen die
  Vorbelegung für Gegenbuchungen (anfangs „Umbuchung“).
- **Buchungen erfassen, ändern und löschen bei jedem Konto:** „Buchung erfassen“ gibt es jetzt
  auch bei Bankkonten, dort im Menü des Kontos und mit B; den Button im Kopf der Umsatzliste
  haben nur Offline-Konten. **Bearbeiten** in den Details öffnet bei jedem Umsatz einen Dialog für
  Betrag, Datum, Gegenseite und Verwendungszweck; er ersetzt „Anzeige ändern“. Bei Umsätzen von
  der Bank, aus einem Import oder von MBM für PayPal ergänzt zählen geänderte Werte statt der
  ursprünglichen, die Details zeigen diese, und „Ursprüngliche Werte“ nimmt die Änderung zurück.
  Datum und Betrag vorgemerkter Umsätze änderst du, sobald sie gebucht sind. **Löschen** geht bei jedem Umsatz: Umsätze
  der Bank und aus Importen blendet MBM aus, sie kommen bei keinem Abruf und keinem Import wieder.
  Unter **Einstellungen → Gelöschte** stehen sie nach Konto, dort stellst du sie wieder her. Bei Bankkonten bleibt der
  Kontostand der Bank; was du erfasst, änderst oder löschst, verschiebt nur den Saldoverlauf davor.
  Liefert die Bank eine Buchung, die du schon von Hand erfasst hast, übernimmt sie diese, statt sie
  doppelt anzulegen.
- **Import: nach Datum suchen:** Im Schritt „Prüfen“ findet die Suche Zeilen auch nach dem
  Buchungsdatum, mit derselben Schreibweise wie die Umsatzliste: `datum>=1.3.2026`,
  `datum<1.4.2026`, `datum:3.2026` oder `datum:vormonat`, auch zusammen mit Suchtext.
- **Verlauf: Eingänge und Ausgaben:** Der Verlauf im Kopf der Umsatzliste hat eine dritte
  Darstellung. Sie zeigt je Tag, Monat, Quartal oder Jahr die Summe der Eingänge als grünen und die
  der Ausgaben als roten Balken, dazu den Saldo des Zeitraums als Linie. Umbuchungen zählen wie bei
  der Karte „Eingänge und Ausgaben“ der Übersicht nicht mit. Die Darstellung folgt den Filtern
  Kategorie (bei aufgeteilten Buchungen nur der passende Anteil) und Richtung, nicht dem
  Suchtext. Das Diagramm ist jetzt immer so hoch wie die Schalter daneben.
- **Vom Verlauf in die Liste:** Ein Klick auf einen Balken oder Punkt im Verlauf scrollt die
  Umsatzliste zu diesem Tag, Monat, Quartal oder Jahr. Oben steht der jüngste Tag des Zeitraums
  mit Buchungen, darunter folgen die älteren.
- **Kopf der Umsatzliste beim Scrollen:** Scrollt der Kopf aus dem Bild, bleibt oben eine schmale
  Leiste mit Symbol, Name und Kontostand bzw. Summe. Fährst du mit der Maus darüber, gleitet der
  ganze Kopf mit Abrufen, Überweisen, Verlauf und Menü herein. Am Handy tippst du die Leiste an.
- **Hinweis auf eine neue Oberfläche:** Nach einem Update merkt ein offenes Browserfenster, dass der
  Server eine neue Version der Oberfläche ausliefert, und bietet **Neu laden** an. Vor der Anmeldung
  lädt es von selbst neu.
- **Einstellungen → Versionen:** Ein eigener Bereich zeigt die Versionen von Server, Web-Client,
  FinTS- und Enable-Banking-Konnektor, ob ein Konnektor eingebettet ist oder als eigener Dienst
  läuft, und ob er antwortet. Darunter stehen Node.js, SQLite, die Verschlüsselung und das
  Datenbankschema. **Versionen kopieren** legt alles als Text in die Zwischenablage. Die Zeile mit
  den Versionen unten auf jeder Einstellungsseite und die Hinweise auf Konnektor-Probleme über den
  Bankzugängen gibt es dafür nicht mehr.

### Behoben

- **Reihenfolge der Konten in den Einstellungen:** Unter „Einstellungen → Konten“ stehen die Konten
  eines Bankzugangs und die Offline-Konten jetzt in der Reihenfolge der Seitenleiste. Bisher waren
  Konten aus verschiedenen Gruppen durcheinander, sobald sie in mehreren Gruppen lagen.
- **Löschen ohne Wartezeit:** „Import rückgängig“, das Löschen eines Kontos und ein Abruf mit vielen
  vorgemerkten Umsätzen hielten den Server bei vielen Buchungen sekundenlang an. Jetzt geht das
  sofort.
- **Gelöste Kreditkarte bleibt Kreditkarte:** Löst du ein Konto von seinem Bankzugang, behält es
  seine Kontoart. Eine Kreditkarte zeigt also weiter ihre Kartennummer statt nur „Offline-Konto“.
- **Rahmen des Felds „Wenn“:** Beim Bearbeiten einer Regel zeigte das Feld „Wenn“ beim Tippen
  einen zweiten Rahmen innerhalb des eigenen. Jetzt hat es wie die Suche nur einen.
- **Kein Rahmen um den Verlauf:** Ein Klick auf einen Balken im Verlauf rahmte das ganze Diagramm
  blau ein. Jetzt bleibt es ohne Rahmen.

### Upgrade

- Beim ersten Start räumt MBM die Datenbank auf (Migrationen 0011–0014). Es löscht dabei nichts:
  Sollte eine Buchung doppelt gespeichert sein, bleiben beide stehen, und nur die jüngere verliert
  ihren Abgleich mit der Bank. Ein bereits gelöstes Konto mit Kartennummer wird wieder eine
  Kreditkarte, andere Offline-Konten bekommen die Kontoart „Sonstiges“.
- Migration 0015 baut die Tabellen der Bankzugänge für PSD2 um. Bestehende FinTS-Zugänge bleiben,
  wie sie sind.
- Migration 0016 bereitet die ergänzten PayPal-Buchungen vor. Der erste Abruf eines PayPal-Kontos
  danach reicht einmal so weit zurück, wie PayPal erlaubt: Schon gespeicherte Umsätze bekommen ihre
  neue Umsatzart und Kategorie, keiner kommt doppelt. Eine selbst gewählte Kategorie bleibt.
- Migration 0017 ergänzt die Spalten für gelöschte und geänderte Umsätze. Gespeicherte Umsätze
  bleiben unverändert.
- **PayPal:** Eine ergänzte Abbuchung, deren berechneter Betrag oder deren Art sich ändert, behält
  jetzt ihre ID, statt neu angelegt zu werden.
- **API:** `PATCH /api/transactions/:id` ändert auch Umsätze der Bank und aus Importen (nur
  `amount` und `bookingDate`), `DELETE` löscht jeden Umsatz, neu ist
  `POST /api/transactions/:id/restore`. `Transaction` hat die neuen Felder `original` und
  `deletedAt`, `GET /api/transactions` den Parameter `deleted`. `POST /api/accounts/:id/transactions`
  geht bei jedem Konto.
- **Getrennte Container (`compose.split.yaml`):** Neu ist der Dienst `enablebanking` mit dem Image
  `mbm-enablebanking` (in der `.env`: `MBM_IMAGE_ENABLEBANKING`). Übernimm die neue
  `compose.split.yaml`, oder lass den Dienst und `MBM_ENABLEBANKING_SOCKET` weg, wenn du kein PSD2
  willst.
- **Enable Banking abschalten:** Im Image `mbm-server-full` ist der Konnektor eingebaut; mit
  `MBM_ENABLEBANKING_EMBEDDED=0` bietet MBM keine PSD2-Zugänge an und spricht nie mit Enable
  Banking.
- **API:** Neu ist `GET /api/system/versions` mit den Versionen aller Module. `ConnectorStatus`
  (`GET /api/connectors`) hat das neue Feld `embedded`.
- **API:** Neu ist `GET /api/stats/flows`: Eingänge und Ausgaben je Tag über dieselben Tage wie
  `GET /api/stats/series`, ohne Umbuchungen.
- **API:** Die Kontoart `offline` gibt es nicht mehr. Ein Konto ist offline, wenn `connectionId`
  leer ist. Selbst angelegte Konten haben die neue Art `other`.

### Lizenz

- **FinTS-Produkt-ID ausgenommen:** Die neue Datei `NOTICE` stellt klar, dass die Produkt-ID in den
  offiziellen Images von `mbm-server-full` nicht unter der MIT-Lizenz steht. Du darfst sie nur mit dem
  unveränderten offiziellen Image nutzen. Alle Images enthalten jetzt `LICENSE` und `NOTICE` unter `/app/`.

### ⚠ BREAKING CHANGES

* **konten:** Die API kennt die Kontoart „offline“ nicht mehr. Ein
Konto ist offline, wenn connectionId leer ist; selbst angelegte Konten
haben die Art „other“.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### refactor

* **konten:** Kontoart von der Herkunft trennen ([6258822](https://github.com/stefgo/my-banking-manager/commit/6258822ce88beb069da0442fc38c3eb6abaa4b1c))

### Features

* **aufträge:** Dauer- und Terminaufträge im Web-Client anlegen, ändern und löschen ([da7b267](https://github.com/stefgo/my-banking-manager/commit/da7b267d2118ff47f4389cc05179dd5be5f579be))
* **einstellungen:** eigener Bereich „Versionen“ mit allen Modulen ([7e9047c](https://github.com/stefgo/my-banking-manager/commit/7e9047c8832dccc47aeb946da3aaf47c7363034a))
* Hinweis, wenn der Server eine neue Oberfläche ausliefert ([0ca2773](https://github.com/stefgo/my-banking-manager/commit/0ca27737350bb074e8722120af9322c07e49d81e))
* **import:** beim Prüfen nach Datum suchen ([aaae228](https://github.com/stefgo/my-banking-manager/commit/aaae2284363ba3d5530533fd45cd8a701cf22702))
* **konnektor:** Dauer- und Terminaufträge anlegen, ändern und löschen ([d55d2d7](https://github.com/stefgo/my-banking-manager/commit/d55d2d7d311473f35d5063e98197085c90acc218))
* PayPal und weitere Banken über PSD2 (Enable Banking) ([573e774](https://github.com/stefgo/my-banking-manager/commit/573e774fd8f72ac60c9cb89a57cf4be136b2c91b))
* **paypal:** Abbuchungen und „Später bezahlen“ aus dem Saldo ergänzen ([5a929cd](https://github.com/stefgo/my-banking-manager/commit/5a929cd69ba72927549257652aaf26a8cc2f1286))
* **server:** Dauer- und Terminaufträge über den Zahlungsablauf schreiben ([f06903f](https://github.com/stefgo/my-banking-manager/commit/f06903f32b7807060ae1cc506680eee839e57812))
* **umsätze:** „Buchung erfassen“ im Kopf der Umsatzliste nur bei Offline-Konten ([83c551f](https://github.com/stefgo/my-banking-manager/commit/83c551f69bbfa0a2317320a809fede585d6ecc0a))
* **umsätze:** Buchungen bei jedem Konto erfassen, Umsätze löschen, Datum und Betrag ändern ([2ee9760](https://github.com/stefgo/my-banking-manager/commit/2ee9760dcad5ec9e7783ed17483c2560014c1703))
* **umsätze:** ein Dialog „Bearbeiten“ für Datum, Betrag und Texte ([c42abe5](https://github.com/stefgo/my-banking-manager/commit/c42abe5722ed65693908d9c7a017b76fbc4b10d7))
* **umsätze:** Eingänge und Ausgaben im Verlauf folgen den Filtern der Liste ([2aecfff](https://github.com/stefgo/my-banking-manager/commit/2aecfff9c32e4de9e0b8aab006a90d3031931607))
* **umsätze:** gelöschte Umsätze in den Einstellungen statt als Filter der Liste ([ad142d4](https://github.com/stefgo/my-banking-manager/commit/ad142d433f5340e63367e4c338cd344fb0a4d2b1))
* **umsätze:** Klick im Verlauf scrollt die Umsatzliste zum Zeitraum ([2201c45](https://github.com/stefgo/my-banking-manager/commit/2201c45cc144dc2bfdf568535fe05d8a239e6e79))
* **umsätze:** Kopf der Umsatzliste bleibt beim Scrollen als schmale Leiste ([2ede60f](https://github.com/stefgo/my-banking-manager/commit/2ede60f783d52087073f5bfff922cc24df3b7cb8))
* **umsätze:** Verlauf zeigt Eingänge und Ausgaben je Zeitraum ([f3543c6](https://github.com/stefgo/my-banking-manager/commit/f3543c61b2ab212677dffb2788b21d2ac31192c6))

### Bug Fixes

* **einstellungen:** Konten in der Reihenfolge der Seitenleiste zeigen ([54ebf99](https://github.com/stefgo/my-banking-manager/commit/54ebf990f86ebee606c9161002694c445597276f))
* **regeln:** nur ein Rahmen am Feld „Wenn“ ([4bf6898](https://github.com/stefgo/my-banking-manager/commit/4bf689864ae8545297c3b21a54255eade203b6e0))
* **server:** aufgeteilte Buchungen überall vertragen, Fingerabdruck eindeutig ([e4c3c33](https://github.com/stefgo/my-banking-manager/commit/e4c3c3317c960d2a35e553c5b25edc6fce6c9283))
* **umsätze:** kein Rahmen um den Verlauf nach Klick auf einen Balken ([a3f5882](https://github.com/stefgo/my-banking-manager/commit/a3f58825135d802c7c2b5074d2322303f1add01f))
* **umsätze:** Verlauf so hoch wie die Schalter daneben ([555dc7a](https://github.com/stefgo/my-banking-manager/commit/555dc7a4175aa7bba03313936f5eaa5d504078ed))

### Performance

* **server:** Indizes auf Fremdschlüssel-Spalten ([7125cec](https://github.com/stefgo/my-banking-manager/commit/7125cec5ed09a2be334443a9651d82e86c81f08e))

## [0.6.0](https://github.com/stefgo/my-banking-manager/compare/v0.5.0...v0.6.0) (2026-11-25)

### Neu

- Die Suche und Regeln finden die Umsatzart der Bank mit `umsatzart:` (kurz `art:`, englisch `type:`), etwa `umsatzart:lastschrift`. Ein Wort ohne Feld sucht weiterhin nicht in der Umsatzart, bestehende Regeln treffen also dieselben Umsätze wie bisher.
- Die Details eines Umsatzes zeigen neben der Referenz (End-to-End) auch die **Kundenreferenz** (KREF) und die **Bankreferenz**, soweit die Bank sie beim Abruf liefert. Die Kundenreferenz kommt aus `KREF+` im Verwendungszweck oder bei camt aus der Referenz des Auftrags (`PmtInfId`). Bereits gespeicherte Umsätze bekommen die Bankreferenz beim Update; die Kundenreferenz nur, wenn ein Abruf sie noch einmal holt, also ab zwei Wochen vor dem letzten Abruf.
- Importformate ordnen unter **Zahlungsdetails** neben der End-to-End-Referenz auch die **Kundenreferenz** und die **Bankreferenz** je einer eigenen Spalte zu. Für jede Referenz stellst du ein, in welchen Referenzen eines vorhandenen Umsatzes MBM nachsieht, ob ihr Wert schon da ist. Mischt eine Datei die Arten in einer Spalte (etwa `Referenz:` bei MoneyMoney), steht ein Wert, den ein Umsatz schon als Kunden- oder Bankreferenz hat, nicht mehr zusätzlich als End-to-End-Referenz da. Das gilt anfangs für alle Formate, auch die gespeicherten; das bisherige Feld „Referenz“ heißt jetzt „End-to-End-Referenz“.

### Verbessert

- Konten mit seltenen Buchungen verlangen beim Abruf nicht mehr jedes Mal eine Freigabe in der App: Ein Abruf beginnt jetzt zwei Wochen vor dem letzten Abruf des Kontos statt zwei Wochen vor seiner neuesten Buchung, die Monate zurückliegen kann. Nach dem Update gilt für jedes Konto beim ersten Abruf noch die alte Regel.
- Das Fenster „Abruf“, das sich für eine Freigabe öffnet, schließt sich nach einem erfolgreichen Abruf von selbst; das Ergebnis meldet wie gewohnt eine Nachricht. Offen bleibt es nur, wenn es etwas zu lesen gibt, etwa neue oder fehlende Konten bei der Bank. Statt „Alle abrufen“ bietet es bei einem fehlgeschlagenen Abruf „Erneut abrufen“ für diesen Bankzugang an.
- Über der Umsatzliste steht nicht mehr die Zeile mit Anzahl und Summe der Umsätze. Die Summe einer Kategorie zeigt weiterhin ihr Kopf.
- In den Details eines Umsatzes steht sein Name rechts neben dem Symbol der Kategorie statt darunter.
- Suchfeld und Filter der Umsatzliste bleiben beim Scrollen am oberen Rand stehen, auch am Handy unter der oberen Leiste.

### Behoben

- Das X zum Leeren der Suche in der Umsatzliste sitzt mittig in seinem Kreis.
- Wählst du in der Umsatzliste über das Symbol eines Umsatzes eine Kategorie, öffnen sich nicht mehr zusätzlich die Details des Umsatzes.
- In den Details eines Umsatzes bricht eine Kategorie mit langem Namen oder Pfad sauber um: bevorzugt zwischen den Ebenen, das Feld wächst mit, und die Auswahlliste ist mindestens so breit wie das Feld.

### Features

* **abruf:** ab dem letzten Abruf des Kontos statt ab der neuesten Buchung ([90da434](https://github.com/stefgo/my-banking-manager/commit/90da434f2b80b87b2d567b529cd90afc8e8b151d))
* **import:** Kunden- und Bankreferenz zuordnen und vorhandene Referenzen prüfen ([517acea](https://github.com/stefgo/my-banking-manager/commit/517acea18167663307dcaadbe5e81e5583410bf8))
* **umsätze:** Kundenreferenz und Bankreferenz speichern und anzeigen ([de8b440](https://github.com/stefgo/my-banking-manager/commit/de8b440d477d336750e1086c9ded21b074e498f1))
* **umsätze:** nach Umsatzart suchen ([95e53e4](https://github.com/stefgo/my-banking-manager/commit/95e53e40a210d9d44dc11e2a9f68286ece1c4fe7))
* **umsätze:** Name neben dem Symbol und voller Kategoriepfad in den Details ([dd4b8aa](https://github.com/stefgo/my-banking-manager/commit/dd4b8aaf8c0000f793b25017d6ee1a763e76867e))
* **umsätze:** Suche und Filter bleiben beim Scrollen oben stehen ([8fac2ca](https://github.com/stefgo/my-banking-manager/commit/8fac2ca48adda715b3340f4216f5cd92ba051c1c))
* **umsätze:** Zeile mit Anzahl und Summe über der Umsatzliste entfernen ([fd3542a](https://github.com/stefgo/my-banking-manager/commit/fd3542a2c034a7bdc6de3f7514fae3ef824a5a6c))

### Bug Fixes

* **abruf:** Fenster „Abruf“ nach erfolgreichem Abruf schließen ([114b63f](https://github.com/stefgo/my-banking-manager/commit/114b63f6eb6bfaf98f508520f0a22930c79acce0))
* **umsätze:** Kategorieauswahl öffnet nicht mehr die Details des Umsatzes ([3704082](https://github.com/stefgo/my-banking-manager/commit/3704082fbf72b0874393a25413640b597b9d47e3))
* **umsätze:** X zum Leeren der Suche mittig im Kreis ([afa7e83](https://github.com/stefgo/my-banking-manager/commit/afa7e8352fb78d7074c4d6a64e5d7346a78f893d))

## [0.5.0](https://github.com/stefgo/my-banking-manager/compare/v0.4.0...v0.5.0) (2026-11-24)

### Regeln können jetzt mehr

- Regeln ändern neben der Kategorie auch die angezeigte Gegenseite und den Verwendungszweck. Muster, Trennzeichen und Trennwörter lösen dafür Teile wie Händler, Ort oder Rechnungsnummer aus dem Text.
- Regeln gelten für alle oder für ausgewählte Konten. Je Umsatz wirkt die erste passende Regel.
- „Regeln ausführen“ zeigt jede Änderung zur Prüfung und schreibt nur, was du übernimmst. Gibt es nichts zu ändern oder ist nichts gewählt, beendest du den Lauf ohne Änderung.
- Jede Regel lässt sich über ihr Menü „…“ einzeln ausführen, dort liegen jetzt alle ihre Aktionen. Neue Regeln legst du über „Regel hinzufügen“ oben rechts an.
- „Speichern“ ändert nur die Regel. „Speichern & ausführen“ wendet sie danach auf vorhandene Umsätze an, und die Ausführen-Seite zeigt zuerst, was die Regel tut und wie viele Umsätze sie trifft.
- Die Details zeigen die Originaldaten der Bank. Dort kannst du das Original wieder verwenden oder einen eigenen Text setzen. Überweisungen nutzen immer die Daten der Bank.

### Zugang und Sicherheit neu geordnet

- Die Einstellungen trennen jetzt, wen etwas betrifft: **Profil** (nur du), **Benutzer** (andere) und **System** (alle). „Geräte“ und „Sicherheit“ gehen darin auf, alte Links führen weiter.
- Eigenes Passwort und eigenen Authenticator änderst du im Profil mit Passwort und Code. Der bisherige Authenticator gilt, bis der neue bestätigt ist, und du bleibst dabei angemeldet.
- „Zugang wiederherstellen“ auf dem Anmeldebildschirm hilft jetzt auch, wenn das Telefon fehlt oder Passwort und Telefon fehlen. Bisher kam ein einzelner Benutzer ohne Telefon auch mit dem Wiederherstellungsschlüssel nicht mehr hinein.
- Ein neuer Wiederherstellungsschlüssel braucht jetzt Passwort und Code, weil er den bisherigen für alle Benutzer ersetzt.
- Behoben: Das eigene Passwort über die Benutzerliste zu setzen löschte die gespeicherten Bank-Anmeldedaten. Dasselbe konnte passieren, wenn sich MBM während einer Passwortänderung sperrte.

### Geändertes Verhalten

- Buchungen von Hand durchlaufen Regeln nicht mehr von selbst, auch nicht beim Lösen einer Gegenbuchung.
- Eine verknüpfte Rücklastschrift erbt beim CSV-Import jetzt wie beim Abruf die Kategorie ihrer Buchung.
- Beim Löschen einer Kategorie bleiben Regeln mit weiteren Aktionen erhalten.
- Die Suche mit `*` und `?` kann den Server nicht mehr durch ungünstige Muster blockieren.
- Beim Ändern einer Buchung von Hand bleiben Felder, die nicht mitgesendet werden, jetzt erhalten.
- Überschrift und Beschreibung der Seiten für den Import und das Ausführen von Regeln nutzen jetzt in jedem Schritt die volle Breite.
- „Benutzer hinzufügen“ liegt jetzt wie bei Konten und Regeln oben rechts in den Einstellungen.

### Update

Die Datenbank wird beim Start migriert. Bestehende Regeln gelten unverändert für alle Konten, und kein Umsatz ändert sich dabei.

### ⚠ BREAKING CHANGES

* **einstellungen:** changePassword und newRecoveryKey verlangen einen
TOTP-Code. setUserPassword und resetUserTotp lehnen das eigene Konto mit
409 self ab. recover antwortet mit RecoverResponse.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
* **regeln:** Regel-Routen der API ändern sich. previewRules liefert
Änderungen je Feld mit Prüfsumme, applyRules verlangt mode und planHash.
Rule hat neue Felder, categoryId darf null sein.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **einstellungen:** Benutzer über den Seitenkopf hinzufügen ([d32398e](https://github.com/stefgo/my-banking-manager/commit/d32398e16455423001b09d592f212685ff66897b))
* **einstellungen:** Zugang und Sicherheit nach Wirkung neu ordnen ([60b8da2](https://github.com/stefgo/my-banking-manager/commit/60b8da28627236b253b0f182578428b9e5461643))
* **regeln:** Speichern und Ausführen von Regeln trennen ([a9d3055](https://github.com/stefgo/my-banking-manager/commit/a9d30557c6f103f7a8ecc093611baf42fd5fd2e3))
* **regeln:** Umsätze regelbasiert anpassen und Regeln geprüft ausführen ([2e3650b](https://github.com/stefgo/my-banking-manager/commit/2e3650b6f7ce3b8e7ddef6e3b9504e009b7e4b28))

### Bug Fixes

* **regeln:** Prüfung auch ohne gewählte Änderungen beenden ([62441ec](https://github.com/stefgo/my-banking-manager/commit/62441eca725968fab10abfa39c46e112af8f1663))

## [0.4.0](https://github.com/stefgo/my-banking-manager/compare/v0.3.0...v0.4.0) (2026-11-23)

### Umsätze: Kontokopf in schmalen Fenstern

Passt die IBAN oder Kontonummer nicht mehr in eine Zeile, entfällt im Kopf der Umsatzliste das Symbol.
Kontodaten und Kontostand stehen dann untereinander, sodass die Nummer nicht mehr umbricht. Auf sehr
schmalen Displays laufen die Umsatzseite und die Regeln in den Einstellungen außerdem nicht mehr
seitlich über, und die Kategorie im Regel-Formular bleibt in einer Zeile.

### Umsätze: Liste bleibt beim Öffnen der Details stehen

Öffnest oder schließt du die Details eines Umsatzes, bleibt die ausgewählte Zeile an ihrer Stelle,
auch wenn Kopfbereich und Filter dabei umbrechen. Mit `J` und `K` scrollt die Liste jetzt immer mit,
die aktuelle Zeile bleibt vollständig sichtbar.

### Umsätze: Buchungen ohne IBAN richtig anzeigen

MBM übernimmt jetzt genauer, was die Bank zu Buchungen ohne IBAN liefert.

- Nennt die Bank statt der IBAN eine Kontonummer oder BLZ, stehen sie in den Details. Bei vorhandenen
  Umsätzen kommen sie mit dem nächsten Abruf dazu, solange die Bank den Umsatz noch liefert.
- Eine Sammelbuchung zeigt die Gesamtsumme mit der Anzahl der Posten. Sie steht nicht mehr unter Name
  und IBAN des ersten Empfängers. Vorhandene Sammelbuchungen korrigiert der nächste Abruf, ihre
  Kategorie bleibt. Was die Bank nicht mehr liefert, bleibt unverändert.
- Eine vorgemerkte Buchung ohne Namen gibt Kategorie und Gelesen-Status nicht mehr an eine fremde
  Buchung mit gleichem Betrag weiter.

### Umsätze: Rücklastschriften erkennen und richtig auswerten

MBM erkennt jetzt, wenn die Bank eine Lastschrift zurückgibt, und verknüpft die Rückbuchung mit der
ursprünglichen Buchung.

- Die Rückbuchung nennt die richtige Gegenseite und übernimmt die Kategorie der Lastschrift.
- In den Details stehen der Rückgabegrund und ein Sprung zur anderen Buchung.
- Ein verknüpftes Paar zählt nicht mehr in „Eingänge und Ausgaben“ und in den Kategoriesummen, auch
  über Monatsgrenzen. Die Zahlen des ursprünglichen Monats sinken also, sobald die Rückgabe eintrifft.
  Saldo und Umsatzliste bleiben unverändert.
- Eine zurückgekommene Buchung bestätigt keine Überweisung mehr als ausgeführt.
- Vorhandene Rücklastschriften werden beim nächsten Abruf oder Import des Kontos verknüpft.

### Import: Umsätze ohne Gegenseite genauer erkennen

Fehlt bei einem Vergleich der Name der Gegenseite, gilt ein Umsatz nicht mehr automatisch als schon
vorhanden. Der Verwendungszweck aus der Datei muss jetzt im Verwendungszweck des Umsatzes in MBM
enthalten sein. Das gilt auch, wenn die Bank später einen Umsatz liefert, der schon aus einer Datei da
ist.

### Kontenliste: Laufende Aktualisierung sichtbar

Während eines Abrufs dreht sich neben jedem betroffenen Konto ein Symbol. Liegt das Konto in einer
zugeklappten Gruppe, steht das Symbol an der Gruppe. Nach einer unterbrochenen Verbindung holt MBM den
aktuellen Stand der Abrufe nach, sodass kein Symbol hängen bleibt.

### Server-Log: Wer den Server entsperrt hat

Die Log-Zeilen `unlocked` und `unlocked with the recovery key` nennen jetzt die Benutzer-ID der
Anmeldung, die den Server entsperrt hat. Der Name steht bewusst nicht im Log, weil Logs nicht
verschlüsselt sind. Im Terminal stehen solche Angaben jetzt in derselben Zeile, zum Beispiel
`unlocked (userId: 1)`.

### Docker: Start mit Terminal

Läuft der Container mit Terminal (`docker run -t` oder `tty: true`), startet der Server jetzt
zuverlässig und schreibt sein Log wie gewohnt als JSON.

### Umsätze: Details schließen sich mit der Auswahl

Wechselst du das Konto oder änderst Suche oder Filter und der geöffnete Umsatz steht nicht mehr in
der Liste, schließen sich seine Details. Bleibt er in der Liste, bleiben sie offen.

### Import: Saldo von Bankkonten bleibt richtig

Importierst du ältere Umsätze in ein Bankkonto, bleibt der heutige Saldo jetzt auf dem Stand der Bank,
und der Verlauf stimmt sofort. Das gilt auch, wenn du einen Import rückgängig machst.

- Liefert die Bank einen Umsatz, der schon aus einer Datei da ist, steht er nicht mehr doppelt in der
  Liste. Er behält seine Kategorie und lässt sich nicht mehr über „Import rückgängig“ entfernen.
- Vorgemerkte Zeilen aus einer Datei übernimmt MBM bei Bankkonten nicht mehr, weil die Bank sie selbst
  liefert.
- Schon vorhandene doppelte Umsätze bleiben bestehen. Du kannst den betroffenen Import rückgängig
  machen und die Datei neu einspielen.

### Import: Kategorien direkt in der Zeilenauswahl entscheiden

Im Schritt „Prüfen“ entscheidest du jetzt je Zeile, ob eine abweichende Kategorie ersetzt wird. Die
Sammeloption „abweichende Kategorien überschreiben“ entfällt.

- Abweichende Kategorien stehen im Filter **Abweichend** und sind anfangs nicht gewählt, deine
  Kategorie bleibt also erhalten.
- Vorhandene Umsätze **ohne Kategorie** bekommen die Kategorie aus der Datei jetzt als normale
  Ergänzung. Wenn du das nicht möchtest, wählst du die Zeile ab.
- Bei einer Zeile mit abweichender Kategorie und leeren Angaben entscheidest du in den Details getrennt
  über beides.

### Features

* **import:** Kategorien beim Prüfen je Zeile entscheiden ([2c210f4](https://github.com/stefgo/my-banking-manager/commit/2c210f4d679efcecbaab1d38959eae79e96a06a9))
* **konten:** Laufende Aktualisierung in der Kontohierarchie anzeigen ([de678ad](https://github.com/stefgo/my-banking-manager/commit/de678adf243ba0df44e8c5bbc1467901c024fbe5))
* **server:** Benutzer-ID beim Entsperren ins Log schreiben ([4a82bfd](https://github.com/stefgo/my-banking-manager/commit/4a82bfd92b96cd9d57b0cf761dd2ce65e0f7f518))
* **server:** Log-Felder im Terminal in einer Zeile ausgeben ([5a3107f](https://github.com/stefgo/my-banking-manager/commit/5a3107f65a6b8b6903c0fd3eaba6cd58044e6cb4))
* **umsätze:** Rücklastschriften erkennen und verrechnen ([3e823e3](https://github.com/stefgo/my-banking-manager/commit/3e823e35abfb67a7efb7d353bd8440985e281d80))

### Bug Fixes

* **import:** Doppelten Hinweis auf Abweichungen aus der Leiste entfernen ([22dc9ec](https://github.com/stefgo/my-banking-manager/commit/22dc9ece53db57ca686cfa1407248d07b4aa115f))
* **import:** Saldo von Bankkonten beim Import korrekt halten ([0a8ab25](https://github.com/stefgo/my-banking-manager/commit/0a8ab252e7ccf9f0ce724a5f4415dcc1a7b2e788))
* **import:** Umsätze ohne Gegenseite über den Verwendungszweck vergleichen ([3117b99](https://github.com/stefgo/my-banking-manager/commit/3117b99075351d1d23a721927215fdba3e519af4))
* **umsätze:** Buchungen ohne IBAN richtig abbilden ([5375626](https://github.com/stefgo/my-banking-manager/commit/5375626913411c81af0a2b1906526052adcc587a))
* **umsätze:** Details nur bei gültiger Auswahl anzeigen ([6f29535](https://github.com/stefgo/my-banking-manager/commit/6f2953579bd34e404667160606f9292c3ba01bdb))
* **umsätze:** Kontokopf und Überlauf in schmalen Fenstern beheben ([ad8c4e5](https://github.com/stefgo/my-banking-manager/commit/ad8c4e51f04fb261a1a580a06a1ac2dae3d3cd66))
* **umsätze:** Zeile beim Öffnen der Details an ihrer Stelle halten ([38d880f](https://github.com/stefgo/my-banking-manager/commit/38d880f92a100e081f97de71ac30e2b62a1665e0))

## [0.3.0](https://github.com/stefgo/my-banking-manager/compare/v0.2.0...v0.3.0) (2026-11-21)

### Neu

- Der CSV-Import arbeitet mit **Importformaten**: Du legst Trennzeichen und Trennwörter in bis zu
  fünf Stufen fest, ordnest die Teile den Feldern zu und speicherst das Format. Die Standardformate
  „MoneyMoney (CSV)“ und „Sparkasse CSV-CAMT“ sind dabei und werden anhand der Kopfzeile erkannt.
  Formate bearbeitest du auch direkt unter Einstellungen → Importe, mit oder ohne Beispieldatei.
  Alle Bereiche des Editors sind dabei zu Beginn aufgeklappt, und ein Standardformat übernimmst du
  mit „Als neues Format speichern“. Die Beispielzeile zeigt alle Spalten der Datei und daneben das
  Ergebnis des Imports.
- Der Import ist jetzt eine eigene, übersichtliche Seite mit den Schritten Datei, Format, Konto und
  Prüfen. Ein erkanntes Format ist vorgewählt und wird von dir bestätigt. Beim Prüfen filterst und
  durchsuchst du die Zeilen und wählst einzeln, was du übernimmst. Bei abweichenden Kategorien und
  zu ergänzenden Angaben siehst du den aktuellen Wert neben dem aus der Datei und ob der Import ihn
  übernimmt.
- Umsätze zeigen jetzt auch Referenz, Mandat, Gläubiger-ID und BIC, aus dem Bankabruf wie aus dem
  Import.
- Der CSV-Import übernimmt die Umsatzart. Bei vorhandenen Umsätzen ergänzt er sie und die neuen
  Angaben, wenn sie noch fehlen, und überschreibt nie vorhandene.

### Wichtig beim Update

- Das Format „MoneyMoney (CSV)“ speichert als Verwendungszweck nur den freien Text. Regeln, die dort
  nach Text wie `Umsatzart: Lastschrift` suchen, greifen bei neu importierten Umsätzen nicht mehr.

### Geändert

- Das Menü eines Bankkontos ist aufgeräumt: „Importieren“ und „Vom Bankzugang lösen“ stehen dort
  nicht mehr. Importieren geht weiter über Einstellungen → Importe oder die Befehlspalette, das
  Lösen über Einstellungen → Konten.
- Das Menü der Online-Dokumentation ist übersichtlicher: Gruppen und Einträge sind klar abgesetzt,
  die geöffnete Seite ist hervorgehoben, und die Seiten stehen in einer sinnvolleren Reihenfolge.
  „Betrieb im Detail“ heißt jetzt „Technische Details“.

### Behoben

- Die Details eines Umsatzes schließen sich jetzt, wenn du die Seite verlässt.
- Der CSV-Import hält Spalten wie „Umsatzart“ oder „Buchungstext“ nicht mehr für Betrag oder Datum.

### Features

* **import:** Beispielzeile zeigt alle Spalten als einfache Liste ([e0268a3](https://github.com/stefgo/my-banking-manager/commit/e0268a311d8027eea4a2598f28dbd0392a16e6f5))
* **import:** Format-Editor mit offenen Karten und allen Spalten ([c737cb5](https://github.com/stefgo/my-banking-manager/commit/c737cb53dd3246462d801bdd1b2f99bf9e8fbbdc))
* **import:** Import als eigene Seite und Formate in den Einstellungen ([3746db5](https://github.com/stefgo/my-banking-manager/commit/3746db52067ef433a53c7012f9c26ec097bdcad9))
* **import:** Importformate mit Stufen und Standardformaten ([767ffc1](https://github.com/stefgo/my-banking-manager/commit/767ffc17e60e9b353055c691253680b0b2e971e8))
* **import:** Umsatzart aus CSV-Dateien übernehmen ([ba1c76a](https://github.com/stefgo/my-banking-manager/commit/ba1c76aa6cb43fbb10e8f6ecb81a57b0623a0bbe))
* **import:** Vier klare Schritte und Zeilenauswahl beim Prüfen ([5de0502](https://github.com/stefgo/my-banking-manager/commit/5de05027f53b6e5ad504bed252d4536f1e01166e))
* **import:** Vorher und Nachher beim Prüfen anzeigen ([55b1c91](https://github.com/stefgo/my-banking-manager/commit/55b1c91289263a3d8518ef7f5bd20ef54300394d))
* **konten:** Menü von Bankkonten aufräumen ([19eb4c8](https://github.com/stefgo/my-banking-manager/commit/19eb4c8feadc8373d4262d1d7a36e61be65540c8))

### Bug Fixes

* **umsätze:** Details schließen sich beim Verlassen der Seite ([65d7d09](https://github.com/stefgo/my-banking-manager/commit/65d7d09335a59870dc9aa10f6bccfd225ef0d635))

## [0.2.0](https://github.com/stefgo/my-banking-manager/compare/v0.1.0...v0.2.0) (2026-11-21)

### Verbessert

- **Umsätze:** Die Details zeigen die Umsatzart der Bank („Kartenzahlung“, „Lastschrift“ …).
- **Umsätze:** Meldet die Bank einen abweichenden Empfänger oder Auftraggeber, etwa den Händler
  einer Kartenzahlung statt der abwickelnden Landesbank, zeigt MBM ihn in Liste und Titel. Der
  Abwickler steht in den Details als „Kontoinhaber“; `gegenseite:` und Regeln finden beide Namen.
  Beides gilt für Umsätze, die ab dieser Version abgerufen werden; schon gespeicherte bleiben, wie
  sie sind.
- **CSV-Import:** Die Vorschau zeigt bei schon vorhandenen Umsätzen, wenn die Datei eine andere
  Kategorie nennt („bisher: … → Datei: …“). Auf Wunsch übernimmt MBM die Kategorie aus der Datei;
  aufgeteilte Buchungen bleiben unverändert.
- **CSV-Import:** Unter Einstellungen → Importe startest du über „CSV importieren“ direkt einen
  neuen Import; das Konto wählst du im Dialog.
- **Offline-Konten:** Unter Einstellungen → Konten öffnet der Knopf neben einem Offline-Konto jetzt
  den CSV-Import für dieses Konto (statt „Buchung erfassen“).
- **CSV-Import:** Die Liste der zu importierenden Umsätze ist nur so hoch, dass der ganze Dialog
  ins Fenster passt; „Importieren“ bleibt ohne Scrollen erreichbar.
- **Bankzugang einrichten:** Im Schritt „Konten übernehmen“ scrollt bei vielen Konten nur die
  Liste; Gruppe und „Konten übernehmen“ bleiben im Fenster sichtbar.
- **Umsätze:** Bei einer Kategorie zeigen die Tage in der Umsatzliste keinen Saldo mehr, nur die
  Tagessumme. Der Saldo der Konten passte dort nicht zu den gezeigten Buchungen.
- **Suche und Regeln:** Die Hilfe zur Suchsyntax nennt jetzt auch `AND`, `OR` und `NOT`; sie
  funktionierten schon bisher wie `UND`, `ODER` und `NICHT`.
- **Suche und Regeln:** Die Felder gibt es jetzt auch mit englischen Namen: `counterparty:`,
  `purpose:`, `account:`, `category:` (`cat:`), `amount:`, `date:` und `is:new`, ebenso die
  Zeiträume (`today`, `lastmonth`, `-30d`, `-1y` …).
- **Regeln:** Nach „Regel anlegen“ wird neben der Abfrage auch die gewählte Kategorie
  zurückgesetzt.
- **Bankzugang einrichten:** Der Schritt „TAN-Verfahren wählen“ erklärt jetzt, wozu die Auswahl
  dient, kennzeichnet das empfohlene Verfahren und sagt, wann die Bank nach einem Gerät oder einer
  Freigabe fragt.
- **Symbol und Farbe:** Das Fenster bleibt immer ganz im Browserfenster. In der Seitenleiste öffnet
  es sich jetzt neben dem Symbol statt darunter.

### Features

* **bankzugang:** Schritt „TAN-Verfahren wählen“ verständlicher machen ([59608d0](https://github.com/stefgo/my-banking-manager/commit/59608d08abf9fb8b2da7090d24cbd5eae3172ad7))
* **import:** abweichende Kategorien vorhandener Umsätze zeigen und überschreiben ([e321b36](https://github.com/stefgo/my-banking-manager/commit/e321b369a0cadc8ea9edd64cb8348362b8bffdf5))
* **import:** CSV-Import aus Einstellungen → Importe starten ([bec3081](https://github.com/stefgo/my-banking-manager/commit/bec30818c12ce7027f5e1afd2005783c2b726d7e))
* **konten:** Offline-Konten in den Einstellungen mit Knopf „Buchungen importieren“ ([ad34716](https://github.com/stefgo/my-banking-manager/commit/ad34716903a89279d2f55cce23419678383aa526))
* **suche:** englische Feldnamen und Datumswörter ([8f74194](https://github.com/stefgo/my-banking-manager/commit/8f74194f6e304093dd7b95477fb272f2fe962e59))
* **umsätze:** Umsatzart und abweichenden Empfänger anzeigen ([5cba6c3](https://github.com/stefgo/my-banking-manager/commit/5cba6c33ec26f720b9a26b7e9ad7e6981ea9760d))

### Bug Fixes

* **bankzugang:** Kontenliste in „Konten übernehmen“ scrollt im Fenster ([f293060](https://github.com/stefgo/my-banking-manager/commit/f29306075a8397aedb6d413b9beef36e63c01571))
* **import:** Umsatzliste passt sich der Fensterhöhe an ([11d0154](https://github.com/stefgo/my-banking-manager/commit/11d0154968e0bb18897ef620314744ff793e02c0))
* **konten:** Fenster für Symbol und Farbe bleibt im sichtbaren Bereich ([ff41fb6](https://github.com/stefgo/my-banking-manager/commit/ff41fb66c88135eb672c102cea2a4e1a0a53f6b6))
* **regeln:** Kategorie nach dem Anlegen einer Regel zurücksetzen ([9a00880](https://github.com/stefgo/my-banking-manager/commit/9a008801ce5c5306441297d7b88dcc2daec30f20))
* **umsätze:** kein Saldo in den Tageszeilen bei Kategorien ([d10dca4](https://github.com/stefgo/my-banking-manager/commit/d10dca465608a46f04ae40645949f27402fd2162))

## 0.1.0 (2026-11-20)

### Erste Version

My Banking Manager ist ein Homebanking, das du selbst betreibst. Alle Daten liegen verschlüsselt
auf deinem eigenen Server. MBM verbindet sich selbst und direkt mit deiner Bank: Kein fremder
Dienstleister ruft deine Konten ab oder bekommt deine Zugangsdaten, deine Daten liegen auf keinem
Server eines Anbieters im Internet, und MBM sendet keine Nutzungsdaten (keine Telemetrie).

### Enthalten

- **Verschlüsselte Datenbank** (SQLite3 Multiple Ciphers, AES-256). Nach jedem Start ist MBM
  gesperrt, bis sich ein Benutzer anmeldet. Anmeldung mit Passwort und TOTP,
  Wiederherstellungsschlüssel, weitere Benutzer.
- **Bankzugänge über FinTS** mit eigenem Konnektor (getestet mit Freigabe in der App):
  Konten übernehmen, Saldo und Umsätze abrufen, nur von Hand ausgelöst.
- **Offline-Konten** (Bargeld, Sparbuch, Depot …) mit Buchungen, Saldoabgleich und Gegenbuchungen.
- **Umsätze** mit Konten- und Kategorienbaum, Suche und Filtern, Kategorien und Regeln,
  **CSV-Import** in jedes Konto.
- **Neue Umsätze** sind markiert: ein Punkt in der Umsatzliste und die Anzahl neuer Umsätze an
  „Umsätze“ in der Seitenleiste und an jedem Konto. Gelesen ist ein Umsatz, sobald du seine Details
  öffnest; von Hand geht das in den Details, bei mehreren ausgewählten Umsätzen oder mit „Alle als
  gelesen markieren“ im Kontomenü. Die Suche `ist:neu` zeigt nur neue Umsätze.
- **Überweisen** mit Empfängerüberprüfung, Empfängerliste und Verlauf; **Aufträge**: Dauer- und
  Terminaufträge abrufen und ansehen.
- **Übersicht** aus Karten mit Saldoverlauf, Vorschau aus Aufträgen und „Demnächst“.
- **Ohne Bankverbindung** zeigen Übersicht, Umsätze, Überweisen und Aufträge denselben Hinweis mit
  „Bankverbindung einrichten“; Übersicht und Umsätze bieten zusätzlich ein Offline-Konto an.
- **Versionsanzeige** unten in den Einstellungen, für My Banking Manager und den FinTS-Konnektor.
- **Images** für amd64 und arm64:
  - `mbm-server-full`: Server, Web-Client und FinTS-Konnektor in einem Container
    (`compose.yaml`). Das offizielle Image eines Releases bringt die registrierte
    FinTS-Produkt-ID mit.
  - `mbm-server` und `mbm-fints`: Server und Konnektor in zwei Containern (`compose.split.yaml`).
    `mbm-fints` enthält keine Produkt-ID; du brauchst eine eigene (fints.org) in
    `MBM_FINTS_PRODUCT_ID`.

### Upgrade

Erste Version, kein Upgrade nötig. Einrichtung siehe README und `docs/operations.md`. Vor dem
ersten Einsatz das Backup von `/data` einrichten und den Wiederherstellungsschlüssel getrennt
aufbewahren. Ohne Docker brauchst du Node.js 26 oder neuer.
