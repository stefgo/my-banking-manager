# Übersicht

Die Übersicht ist die Startseite von MBM. Sie besteht aus **Karten**, die jeder Benutzer für sich
zusammenstellt.

![Die Übersicht mit Saldo und Verlauf, Kontogruppen, letzten Umsätzen, Eingängen und Ausgaben und den nächsten Aufträgen](../assets/screenshots/uebersicht-dark.png)

*Die Karten, mit denen jeder Benutzer beginnt: Saldo mit Verlauf, Kontogruppen, letzte Umsätze, „Dieser Monat“ und „Demnächst“.*

## Die Karten

| Karte | Zeigt |
|---|---|
| **Saldo mit Verlauf** | Saldo eines Kontos, einer Gruppe, einer [Auswahl](#konten-einer-karte) oder aller Konten, ohne [vorgemerkte Umsätze](umsaetze.md#betrag-im-kopf), die Änderung über den Zeitraum des Verlaufs („seit 30 Tagen“ oder „seit 90 Tagen“, ab dem Saldo am Ende des Tags davor) und den Verlauf über 30 oder 90 Tage, bis zum letzten gebuchten Umsatz, auch wenn die Bank ihn erst für morgen bucht. Die gestrichelte Linie ist die [Prognose](#prognose) der nächsten 30 Tage; sie beginnt, wo der Verlauf endet. Eine Linie „Heute“ markiert den heutigen Tag, die Fläche der Prognose ist blasser als die des Verlaufs. Oben rechts wechselst du zwischen **30 Tage** und **90 Tage**. |
| **Kontogruppen** | Deine [Kontogruppen](konten.md#konten-ordnen) mit ihren Summen, ohne [vorgemerkte Umsätze](umsaetze.md#betrag-im-kopf), bis zu vier Ebenen tief. Unter einer Gruppe stehen die Symbole ihrer Konten oder, wenn sie Untergruppen hat, die Zahl der Konten. |
| **Letzte Umsätze** | Die neuesten Umsätze, auf Wunsch nur eines Kontos, einer Kategorie oder nur vorgemerkte. Der Tag steht am Rand neben seinem ersten Umsatz, das Konto mit Symbol unter dem Namen; bei mehreren Umsätzen an einem Tag steht am letzten die Summe des Tages. Ein Klick öffnet die Details; sie schließen sich, sobald der Umsatz nicht mehr in der Karte steht. |
| **Eingänge und Ausgaben** | Summen im Monat, Vormonat, in 30 oder 90 Tagen oder in den letzten 12 Monaten (365 Tage bis heute, wie der Filter „12 Monate“ unter Umsätze), ohne Umbuchungen zwischen eigenen Konten und ohne [zurückgegebene Lastschriften](umsaetze.md#details-eines-umsatzes). Eine Erstattung in einer Kategorie, die [als Ausgabe zählt](kategorien-regeln.md#wie-kategorien-zählen), senkt die Ausgaben, statt als Eingang zu zählen; übersteigen die Erstattungen die Ausgaben, steht dort ein Plus. Ein Klick auf einen Betrag oder auf den Verweis unten, etwa **Umsätze des Monats** oder **Umsätze der 30 Tage**, zeigt, was darin steckt. |
| **Demnächst** | Die nächsten Termine der Dauer- und Terminaufträge, jeder mit seinem Tag als Kalenderblatt. Bis zu 14 Tage im Voraus steht dabei, wie lange es noch dauert, etwa „in 5 Tagen“. Geht ein Auftrag auf ein eigenes Konto, steht es hinter ⇆. |
| **Kategorie im Monat** | Die Summe einer Kategorie im gewählten Zeitraum, ohne zurückgegebene Lastschriften. Ein Klick darauf zeigt die Umsätze der Kategorie in diesem Zeitraum. |
| **Termine** | Die kommenden [Termine](konten.md#konten-ordnen) aus den Infos der Konten und Kontogruppen, standardmäßig die nächsten 90 Tage. Für eine Gruppe zählen auch ihre Untergruppen und deren Konten, aufgelöste Konten nicht. Auch hier steht bis zu 14 Tage im Voraus, wie lange es noch dauert. Ein Termin mit Saldo zeigt den Saldo von heute, ohne vorgemerkte Umsätze. Ein Klick auf einen Termin zeigt die Umsätze des Kontos oder der Gruppe mit aufgeklappten Infos. |

[Aufgelöste Konten](konten.md#konto-auflösen) zählen in keinem Saldo mit. Ohne ein offenes Konto
zeigen „Saldo mit Verlauf“ und „Kontogruppen“ keinen Betrag.

## Prognose

Hakst du in den Einstellungen von „Saldo mit Verlauf“ **Prognose** an, zeigt die gestrichelte Linie den
erwarteten Saldo der nächsten 30 Tage. Unter dem Diagramm steht der tiefste Stand mit Datum. Ein Klick darauf
oder **So entsteht die Prognose** im Menü `…` der Karte zeigt, woraus sie sich zusammensetzt.
Sie beginnt beim gebuchten Saldo von heute. Dazu kommen:

- **Feste Zahlungen** an ihrem Tag: Umsätze, die die Bank schon für später gebucht hat, mit MBM gesendete
  Überweisungen, Terminüberweisungen und Daueraufträge, dazu Zahlungen, die jeden Monat kommen, etwa Gehalt,
  Miete oder Abos. Diese erkennt MBM an Mandat, IBAN oder Namen, an ihrem Tag und ihrem Betrag.
- **Vorgemerkte Umsätze** am Tag ihrer Wertstellung. Ist der Tag schon da oder vorbei, zählen sie am nächsten Tag. Sie
  stehen unter „Feste Zahlungen“ als „vorgemerkt“.
- **Alles andere** als Betrag je Tag, getrennt nach Eingängen und Ausgaben: je zur Hälfte das Mittel der
  letzten 12 Monate und die gleichen 30 Tage des Vorjahrs, mit der Steigerung eines Jahres. Ein einzelner
  Umsatz über einem durchschnittlichen Monat, etwa ein Autokauf, zählt nicht mit.
- **Einmaliges im Vorjahr:** Ab zwei Jahren Umsätzen vergleicht MBM die Tage des Vorjahrs mit denselben Tagen
  vor zwei Jahren. Was nur im Vorjahr über oder unter dem Jahresmittel lag, etwa ein Kurzurlaub aus mehreren
  Buchungen, zählt nicht; was jedes Jahr wiederkommt, wie Weihnachten, bleibt. Der Betrag dafür steht als
  „Einmaliges im Vorjahr nicht gezählt“.

Umbuchungen zwischen den Konten der Karte ändern die Prognose nicht. Hat kein Konto der Karte mindestens
13 Wochen Umsätze, fehlt „Alles andere“, und die Legende sagt „Prognose ohne Alltag“. Ist der letzte Abruf
älter als drei Tage, steht das unter dem Diagramm.

## Konten einer Karte

Unter **Konten** in den Einstellungen einer Karte wählst du, welche Konten sie zeigt: alle oder beliebig viele
Konten und Gruppen zusammen. Das gilt für alle Karten außer „Kontogruppen“. Jeder Klick in der Liste nimmt ein
Konto oder eine Gruppe dazu oder wieder heraus, **Alle Konten** setzt die Auswahl zurück. Eine Gruppe steht für
alles darin; was in einer gewählten Gruppe liegt, ist mit angehakt und als „über Gruppe“ markiert.

Die Karte heißt dann nach der Auswahl, etwa „Girokonto, Tagesgeld“ oder „Girokonto und 3 weitere“. Führt ein
Klick in der Karte zu den Umsätzen, zeigen sie [dieselbe Auswahl](umsaetze.md#mehrere-konten-und-gruppen).

![Die Einstellungen der Karte „Saldo mit Verlauf“ mit Girokonto und Tagesgeld als Konten](../assets/screenshots/karte-konten-dark.png)

*Girokonto und Tagesgeld zusammen in „Saldo mit Verlauf“.*

Von „Eingänge und Ausgaben“ kommst du mit dem [Filter](umsaetze.md#filter) **Auswertbar** in die Umsätze,
damit die Summe dort zur Karte passt. Umsätze, die die Bank mit einem Datum nach heute bucht, etwa eine
Überweisung von heute, zählen beide mit. [Vorgemerkte Umsätze](umsaetze.md#betrag-im-kopf) mit einem Datum nach
heute zählt die Karte nur bei „Dieser Monat“: „Letzte 30 Tage“, „Letzte 90 Tage“ und „Letzte 12 Monate“ blicken
zurück und lassen sie weg. Gibt es solche Umsätze, öffnet der Klick die Liste mit einer passenden Suche, etwa
`datum>=-30t NICHT (ist:vorgemerkt datum>heute)`.

Bei „Kontogruppen“ bestimmst du unter **Auswahl**, welche Gruppen die Karte zeigt:

- **Nach Ebenen:** alle Gruppen ab einem Startknoten bis zur gewählten Tiefe. Neue Gruppen kommen von
  selbst dazu.
- **Einzeln:** genau die Gruppen und Untergruppen, die du anhakst, in der Reihenfolge der Seitenleiste.
  Beim Umschalten sind die bisher gezeigten schon angehakt. Die Summe einer Gruppe enthält weiter alle
  ihre Untergruppen, auch nicht angehakte.

Mit „Nach Ebenen“ legst du für Gruppen ohne Konten und für Gruppen mit nur aufgelösten Konten getrennt
fest, ob die Karte sie anzeigt, ausblendet oder nur diese zeigt. Untergruppen zählen dabei mit. Steht
beides auf „Nur diese“, zeigt die Karte beide Arten. Fehlt eine übergeordnete Gruppe in der Karte, rücken
ihre Untergruppen auf.

**Karte hinzufügen** und **Anordnen** stehen unter den Karten. Das Menü `…` einer Karte stellt
Konto, Zeitraum, Anzahl und Titel ein. Beim Anordnen ziehst du Karten an ihren Platz und änderst
Breite und Höhe. Eine Karte rückt in eine frühere Lücke, wenn sie hineinpasst. Die Karten stehen
dadurch dicht, ihre Reihenfolge auf dem Bildschirm kann aber von der beim Anordnen abweichen.
„Standard wiederherstellen“ setzt die Übersicht zurück.

## Beträge ausblenden

Das Auge unten links neben deinem Namen (oder ++h++) blendet alle Beträge aus, praktisch, wenn jemand mitschaut. Unter
*Einstellungen → Profil* kannst du einstellen, dass MBM immer mit ausgeblendeten Beträgen startet.

## Seitenleiste

Die Seitenleiste führt zu Übersicht, Umsätzen, Überweisen und Aufträgen. Darunter stehen das Suchfeld
**Suchen oder springen …** (++cmd+k++), der Konten- und der Kategorienbaum, unten der feste Eintrag
[Einstellungen](einstellungen.md) und dein Name mit Abrufen und dem Auge. ++cmd+b++ klappt sie zur
schmalen Symbolspalte ein. Wartet eine deiner Überweisungen auf Bestätigung oder Freigabe, trägt
„Überweisen“ einen Punkt.

## Ohne Verbindung

Erreicht MBM den Server länger als etwa fünf Sekunden nicht, steht oben **„Keine Verbindung zum Server. Die
Anzeige ist vielleicht nicht aktuell.“** Du kannst weiterlesen, und was du gerade eintippst, bleibt stehen.
**Erneut versuchen** und die Rückkehr zum Fenster verbinden sofort neu. Steht die Verbindung wieder,
verschwindet der Hinweis von selbst, und MBM lädt den neuen Stand. Hat der Server neu gestartet, meldest du
dich wieder an; Eingaben gehen dann verloren.

## Wenn etwas nicht geladen ist

Solange Daten unterwegs sind, stehen an ihrer Stelle graue Platzhalter. Antwortet der Server mit einem
Fehler, sagt die Karte oder Liste, was fehlt, etwa **„Umsätze nicht geladen“**. **Erneut versuchen** daneben
lädt nur das Fehlende noch einmal; alles andere auf der Seite bleibt benutzbar. „Noch keine Umsätze“ und ähnliche Hinweise
erscheinen erst, wenn der Server geantwortet hat. Das gilt für alle Seiten von MBM.

## Am Handy

![Die Übersicht am Handy mit der Tableiste unten](../assets/screenshots/handy-uebersicht-dark.png)

*Am Handy stehen die Karten untereinander; die Tableiste unten führt zu Umsätzen, Konten, Überweisen und Aufträgen. Wie in der Seitenleiste trägt „Überweisen“ einen Punkt, solange eine deiner Überweisungen wartet.*

## Tastenkürzel

++question++ zeigt alle Tastenkürzel. Knöpfe, die nur ein Symbol zeigen, erklären sich mit einem Tipp,
wenn du mit der Maus darauf zeigst oder sie mit der Tastatur ansteuerst; gibt es ein Kürzel dafür, steht
es im Tipp. Schließt du ein Fenster, etwa die Suche oder die Tastenkürzel, steht der Fokus wieder dort,
von wo aus du es geöffnet hast. Die wichtigsten Kürzel:

| Kürzel | Wirkung |
|---|---|
| ++cmd+k++ | **Suchen oder springen …**: Konten, Kategorien, Umsätze und Befehle finden, wie das gleichnamige Suchfeld der Seitenleiste |
| ++slash++ | Ins Suchfeld über den Umsätzen; es sucht nur in dieser Liste |
| ++g++ dann ++o++ / ++u++ / ++"Ü"++ / ++a++ / ++r++ / ++e++ | Zur Übersicht, zu den Umsätzen, zur Überweisung, zu Aufträgen, Regeln, Einstellungen |
| ++n++ | Neue Überweisung |
| ++b++ | Buchung in einem Offline-Konto erfassen |
| ++h++ | Beträge ausblenden |
| ++l++ | MBM für alle sperren |
| ++cmd+b++ | Seitenleiste ein- und ausblenden |
