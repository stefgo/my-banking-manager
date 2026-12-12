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
- **12 Monate in der Übersicht:** Die Karten **Eingänge und Ausgaben** und **Kategorie im Monat** bieten als
  Zeitraum jetzt auch „Letzte 12 Monate“: die letzten 365 Tage bis heute, wie der Filter „12 Monate“ der Umsätze.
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
- **Überweisen beginnt mit dem Konto:** Die Seite ist zweigeteilt, ohne Kopf und ohne Überschriften: Links
  stehen deine Konten als gleich große Knöpfe untereinander, rechts der Verlauf. In einem schmalen Fenster steht beides untereinander. Ein Klick öffnet die neue Überweisung von diesem Konto, das Formular fragt
  dann nicht mehr danach. Ebenso „Überweisen“ im Kopf der Umsätze eines Kontos. Öffnest du es anders, etwa
  mit ++n++ oder „Überweisen“ an einem Umsatz, wählst du das Konto wie bisher im Formular. Läuft noch eine Überweisung, holt „Laufende Überweisung“ sie zurück.
  Die Reihe „Zuletzt“ mit den zuletzt genutzten Empfängern entfällt; das Feld „Empfänger“ schlägt sie
  weiter beim Tippen vor.
- **Aufträge mit Kontenbaum:** Die Seite **Aufträge** ist wie **Überweisen** zweigeteilt, ohne Überschriften:
  Links steht unter „Konten“ der Kontenbaum wie unter **Umsätze**, nur so breit wie nötig, ohne Kontostände und nur mit den Konten, deren
  Aufträge MBM bei der Bank abrufen kann, und den Gruppen darüber. Ein Klick auf ein Konto oder eine Gruppe
  zeigt seine Aufträge rechts, Strg-Klick (Mac: ⌘-Klick) nimmt eines dazu oder heraus, ein zweiter Klick auf
  das gewählte hebt die Auswahl auf. Ist nichts gewählt, steht dort wie unter **Umsätze** „Keine Ansicht
  gewählt“. Die Auswahlliste „Konten wählen“ entfällt; nur in einem schmalen Fenster steht sie statt des
  Baums über der Liste, ohne „Alle Konten“. Über der Liste steht ein Kopf wie unter **Umsätze**: Symbol,
  Name und bei einem Konto IBAN und Bank, rechts die Zahl der Aufträge und wann sie zuletzt abgerufen
  wurden, darunter „Abrufen“ und „Neuer Auftrag“, beide schlicht. Ohne Auswahl steht dort nur eine Zeile mit dem Stand
  und den beiden Knöpfen. Die Liste zeigt erst die Daueraufträge, dann die Terminüberweisungen,
  ohne Überschriften und Anzahl; die Zeile sagt, ob ein Auftrag regelmäßig oder einmalig ist. Geht ein Auftrag
  auf ein eigenes Konto, nennt die Zeile es hinter dem Symbol ⇆, auch auf der Karte „Demnächst“. „Abrufen“ holt nur die Aufträge der gewählten Konten oder Gruppe, ohne Auswahl die
  aller Konten. Ist genau ein Konto gewählt, das neue Aufträge annimmt, beginnt der neue Auftrag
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
- **Einheitlicher Abstand zum Fensterrand:** Seitenleiste und Seite beginnen gleich weit unter dem
  Fensterrand, so weit wie an den Seiten; bisher stand die Seite tiefer, und oben war mehr Rand als
  seitlich. Unter **Umsätze** bleibt die Suchleiste beim Scrollen auf derselben Höhe, statt näher an den
  Rand zu rücken.

### Behoben

- **Kontenbaum neben eingeklappter Seitenleiste:** Unter **Umsätze** endete der Scrollbereich von Konten und
  Kategorien ein Stück über der Unterkante des Fensters, die Umsatzliste daneben reichte bis ganz unten.
  Jetzt scrollen beide bis zur Unterkante.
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
