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
- **Mehrere Konten und Gruppen:** Die Karten der Übersicht zeigen unter **Konten** jetzt beliebig viele
  Konten und Gruppen zusammen, etwa Girokonto und Tagesgeld; bisher ging nur ein Konto, eine Gruppe oder
  alle. Auch die Umsätze zeigen eine solche Auswahl: Strg-Klick (Mac: ⌘-Klick) im Kontenbaum nimmt ein Konto
  oder eine Gruppe dazu oder wieder heraus, der Kontofilter in der Ansicht einer Kategorie nimmt mehrere.
  Der Kopf zeigt dann den Saldo aller gewählten Konten, „Abrufen“ ruft ihre Bankkonten ab.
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
