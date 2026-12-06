# Konten

MBM kennt zwei Arten von Konten: **Bankkonten**, deren Umsätze MBM über FinTS von der Bank holt,
und **Offline-Konten**, die du selbst führst. Beide legst du unter
**Einstellungen → Konto hinzufügen** an.

![Konto hinzufügen: Bank (FinTS) oder Offline-Konto](../assets/screenshots/konto-hinzufuegen-dark.png)

*Konto hinzufügen: ein Bankzugang über FinTS oder ein Offline-Konto.*

## Bankzugang einrichten

Für Banken mit FinTS, etwa Sparkassen und Volksbanken: „Konto hinzufügen → Bank (FinTS)“. PayPal
und andere Banken ohne FinTS richtest du [über PSD2](#bank-über-psd2) ein.

1. **Bank** suchen, nach Name, BLZ oder BIC; das Verzeichnis der Bundesbank kennt alle
   deutschen Banken. Dazu die **FinTS-Adresse**: Sie steht im Online-Banking deiner Bank, meist
   unter „Online-Banking-Software“ oder „HBCI/FinTS“, und beginnt mit `https://`.
2. **Anmeldename und PIN** deines Online-Bankings. „PIN speichern“ kannst du abwählen; dann fragt
   MBM bei jedem Abruf nach der PIN und speichert sie nirgends.
3. **TAN-Verfahren** wählen. Damit gibst du Abrufe und Überweisungen frei. MBM zeigt die Verfahren,
   die deine Bank dir anbietet, und empfiehlt eines mit Freigabe in der App.
   Manche Verfahren gehören zu einem bestimmten Gerät, etwa deinem Handy mit der App: Dann holt
   „Geräte abrufen“ die Namen bei der Bank, und du wählst deins. Beim Abruf der Konten fragt die
   Bank meist nach einer Freigabe.
4. MBM holt die **Liste deiner Konten**. Du wählst, welche es übernimmt und in welche Gruppe.

Danach stehen die Konten im Kontenbaum. Konten, die MBM noch nicht übernehmen kann (etwa ein
Depot), stehen unter „Weitere Konten bei der Bank“.

![Einstellungen, Konten: Status, Bankzugang mit Anmeldungen und Konten, Offline-Konten](../assets/screenshots/einstellungen-konten-dark.png)

*Einstellungen → Konten: Status der Kontoabfrage, der Bankzugang mit den Anmeldungen der Benutzer und seinen Konten, darunter die Offline-Konten.*

### Mehrere Benutzer an einer Bank

Bank, BLZ und FinTS-Adresse gehören allen Benutzern. **Anmeldename und PIN hinterlegt jeder
Benutzer selbst**; sie sind mit einem Schlüssel verschlüsselt, den nur seine eigene Anmeldung an
MBM öffnet. Wer gemeinsame Konten hat, sieht sie einmal, egal wer sie abgerufen hat.

## Bank über PSD2

PayPal und viele andere Banken bieten kein FinTS an. Jede Bank in der EU muss aber eine
Schnittstelle für Kontoinformationen anbieten (PSD2). Nutzen darf sie nur ein zugelassener Dienst;
MBM verwendet dafür **Enable Banking** (Enable Banking Oy, Finnland, unter Aufsicht der finnischen
Finanzaufsicht).

!!! warning "Die Umsätze laufen über Enable Banking"
    Bei einem PSD2-Zugang gehen Saldo und Umsätze dieser Bank durch die Server von Enable Banking.
    Enable Banking sieht sie und speichert nach eigener Aussage nur, was der Zugang technisch
    braucht. Das ist die einzige Ausnahme von „keine Daten über Dritte“ (siehe
    [Sicherheit](../sicherheit.md#keine-daten-über-dritte)). Banken mit FinTS betrifft das nicht.

### Enable Banking vorbereiten

Einmalig, für alle Banken zusammen:

1. Auf enablebanking.com ein Konto anlegen und das **Control Panel** öffnen.
2. Eine **Anwendung** anlegen, Umgebung **Production**. Den privaten Schlüssel lässt du **im
   Browser erzeugen**. Die `.pem`-Datei (benannt nach der Application-ID) lädt der Browser herunter;
   sie verlässt deinen Rechner nicht. Bewahr sie gut auf, Enable Banking hat keine Kopie.
3. Als **Redirect-URL** trägst du eine oder beide Adressen ein, die MBM beim Einrichten anzeigt:
    - `https://<deine-mbm-adresse>/bank-callback`: Die Bank schickt dich nach der Freigabe direkt
      zu MBM zurück.
    - `https://localhost/bank-callback`: Nach der Freigabe lädt die Seite nicht, und du kopierst
      ihre Adresse in MBM. Das geht auch, wenn MBM von außen nicht erreichbar ist.
4. Die weiteren Pflichtangaben der Anwendung (Beschreibung, Datenschutz) füllst du mit deinen
   eigenen Angaben. Die Anwendung nutzt nur du.
5. **Activate by linking accounts:** Du verknüpfst die Anwendung mit deinem eigenen Konto, etwa
   PayPal. Danach läuft sie im kostenlosen **Restricted Mode**: Sie sieht nur Konten, die du so
   verknüpft hast. Für eine weitere Bank verknüpfst du dort zuerst deren Konto.

### In MBM einrichten

![Der erste Schritt: was über Enable Banking läuft, und dein Einverständnis](../assets/screenshots/psd2-einrichten-dark.png)

*Bevor es losgeht, erklärt MBM, was über Enable Banking läuft.*

1. **Konto hinzufügen → Bank über PSD2 (Enable Banking)**. MBM erklärt, was über Enable Banking
   läuft; weiter geht es erst mit deinem Einverständnis.
2. **Application-ID** eintragen und die **`.pem`-Datei** wählen (oder ihren Inhalt einfügen). MBM
   prüft beides sofort bei Enable Banking. Hast du schon einen PSD2-Zugang, wählst du stattdessen
   dessen Anwendung: MBM zeigt jede deiner Anwendungen einmal („Anwendung (App ••••de23)“),
   darunter die Kontoverbindungen, die sie schon nutzen. Eine Anwendung reicht für alle Banken.
3. **Land und Bank** wählen. Die Liste kommt von Enable Banking; „Beta“ heißt, Enable Banking
   bietet die Bank noch nicht lange an.
4. **Bei der Bank freigeben:** MBM öffnet die Freigabeseite. Du meldest dich bei der Bank an und
   bestätigst den Zugriff. Mit „Zurück zu MBM“ landest du danach wieder in MBM; mit „Adresse von
   Hand einfügen“ kopierst du die Adresse der Seite, die nicht lädt, in das Feld in MBM. Die
   Freigabe muss innerhalb von 15 Minuten abgeschlossen sein.
5. MBM holt die **Liste deiner Konten**, und du übernimmst sie wie bei FinTS.

Application-ID und Schlüssel speichert MBM verschlüsselt wie eine PIN. Jeder Benutzer richtet seine
eigene Anwendung und Freigabe ein.

### Mehrere Konten bei einer Bank

Eine Freigabe umfasst die Konten, die du bei der Anmeldung freigibst. Bei PayPal ist das genau das
Konto, mit dem du dich anmeldest. Für ein **zweites PayPal-Konto** verknüpfst du es zuerst in deiner
Anwendung bei Enable Banking („Activate by linking accounts“) und wählst dann in MBM beim Bankzugang
**Weiteres Konto freigeben**. Auf der Freigabeseite meldest du dich mit dem zweiten Konto an; danach
übernimmst du es. Wählst du unter „Konto hinzufügen → Bank über PSD2“ eine Bank, die du schon
eingerichtet hast, führt MBM dich ebenso zur weiteren Freigabe.

Beide Konten stehen dann unter dem einen Bankzugang. Jede Freigabe läuft für sich ab: Bei jedem
Konto steht, bis wann seine gilt. Ist die Freigabe eines Kontos abgelaufen, überspringt der Abruf
dieses Konto, sagt es dir und holt die übrigen trotzdem.

### Freigabe erneuern

Eine Freigabe gilt höchstens so lange, wie die Bank erlaubt, bei PayPal **180 Tage**. Unter
Einstellungen → Konten steht beim Bankzugang „Freigabe bis …“. Zwei Wochen vor dem Ende weist MBM
darauf hin. Ist die Freigabe abgelaufen oder hast du sie bei der Bank widerrufen, steht dort
„Freigabe bei der Bank nötig“. **Freigabe erneuern** (beim Bankzugang oder im Abruf) wiederholt nur
Schritt 4; Konten und Umsätze bleiben.

Hast du mehrere Konten bei der Bank freigegeben, meldest du dich beim Erneuern mit dem Konto an,
dessen Freigabe abläuft; MBM nennt es beim Hinweis. Die neue Freigabe ersetzt nur die alte dieses
Kontos, die anderen bleiben.

Entfernst du deine Anmeldung oder den Bankzugang, beendet MBM alle Freigaben auch bei Enable Banking.
Bei der Bank (etwa unter PayPal → Einstellungen → Datenschutz) kannst du sie jederzeit selbst
widerrufen.

### Was PayPal liefert

- **Saldo** in Euro und alle Umsätze. Der erste Abruf reicht so weit zurück, wie die Bank erlaubt,
  bei PayPal zwei Jahre. Jeder weitere Abruf holt bei PayPal wieder alles ab dem ältesten abgerufenen
  Umsatz, denn PayPal ändert gebuchte Umsätze nachträglich (siehe nächster Punkt).
- **Keinen Verwendungszweck.** MBM schreibt stattdessen die E-Mail-Adresse der Gegenseite dorthin,
  damit du danach suchen kannst. Die PayPal-Transaktionsnummer steht in den Details als
  Bankreferenz.
- Als **Umsatzart** „Zahlung“, „Erstattung“, „Rückzahlung Später bezahlen“ oder „Auszahlung auf
  Bankkonto“. Wird eine Zahlung erstattet, meldet PayPal sie von da an als abgelehnt. MBM [gleicht
  solche Zahlungen und ihre Erstattungen im Saldo aus](umsaetze.md#abgelehnte-zahlung-und-erstattung).
- **Nur Euro.** Umsätze in einer anderen Währung übernimmt MBM nicht und sagt beim Abruf, wie viele
  es waren.
- **Nicht, woher das Geld kam.** PayPal meldet die Zahlung an den Händler, aber nicht die Abbuchung
  von deinem Girokonto oder deiner Karte. Die bucht MBM über Regeln, die du einrichtest (siehe
  unten).

### Abbuchungen von Girokonto und Karte

Zahlst du mit PayPal, holt PayPal das Geld von deinem Girokonto oder deiner Kreditkarte, sofern das
Guthaben nicht reicht. Diese Buchung fehlt in dem, was PayPal über PSD2 schickt. Deine Bank meldet
sie aber: als Lastschrift von PayPal im Girokonto oder als Belastung `PAYPAL *…` auf der Karte. MBM
bucht nur, was sich so belegen lässt. Es rechnet nichts aus dem Saldo nach.

Dafür gibt es unter **Einstellungen → Konten** bei jedem PayPal-Konto den Knopf **Regeln für PayPal
…**. Nach dem Übernehmen eines PayPal-Kontos öffnet sich derselbe Dialog von selbst.

![Der Dialog „Regeln für PayPal“ mit den drei Vorlagen](../assets/screenshots/einstellungen-paypal-regeln-dark.png)

| Vorlage | Was die Regel tut | Was du ergänzt |
|---|---|---|
| **Lastschriften vom Girokonto** | Jede Lastschrift von PayPal bekommt ihre [Gegenbuchung](kategorien-regeln.md#gegenbuchungen-anlegen) im PayPal-Konto | das Mandat nach `mandat:` |
| **Zahlungen über die Kreditkarte** | Jede Belastung und Gutschrift von PayPal auf der Karte bekommt ihre Gegenbuchung im PayPal-Konto | die Karte unter „Gilt für“ |
| **Auszahlungen aufs Bankkonto** | Jede Auszahlung wird mit ihrer Gutschrift bei der Bank [verknüpft](kategorien-regeln.md#gegenbuchungen-verknüpfen), 0 bis 8 Tage später | nichts |

- Jede Vorlage öffnet das Regelformular. Gespeichert ist sie eine Regel wie jede andere: Du kannst sie
  ändern, abschalten oder löschen.
- **Das Mandat** sagt, welche Lastschriften zu welchem PayPal-Konto gehören. Hast du zwei
  PayPal-Konten, hat jedes sein eigenes Mandat. Nach `mandat:` schlägt MBM die Mandate deiner
  Umsätze vor, mit Gegenseite, Konto, Anzahl und Zeitraum.

    ![Die Vorlage für Lastschriften: nach „mandat:“ die Vorschläge](../assets/screenshots/einstellungen-regel-paypal-dark.png)

- **Die Kategorie** ist mit der ersten Kategorie vorbelegt, die nicht in Auswertungen zählt, etwa
  „Umbuchung“. Beide Seiten bekommen sie, so zählt keine Ausgabe doppelt: Gezählt wird die Zahlung an
  den Händler im PayPal-Konto.
- **Die Reihenfolge:** Trifft eine ältere Regel dieselben Umsätze, etwa eine, die PayPal-Lastschriften
  nur eine Kategorie gibt, kommt die Vorlage davor (Schalter „Vor diese Regeln setzen“).
- **Vorhandene Umsätze** ändern sich erst, wenn du die Regel ausführst: „Speichern & ausführen“ zeigt,
  welche Lastschriften eine Gegenbuchung bekommen, und bucht erst nach deiner Bestätigung.

![Das PayPal-Konto mit den Gegenbuchungen der Lastschriften](../assets/screenshots/paypal-dark.png)

Die Gegenbuchung steht am Tag der Bank, meist ein bis drei Tage nach der Zahlung. Bis dahin kann der
Saldoverlauf des PayPal-Kontos kurz unter null gehen. Der Kontostand stimmt immer mit dem von PayPal
überein.

**Was noch fehlt:** Ein Kauf mit **„Später bezahlen“** hat noch keine Buchung für den Kredit. Er
mindert das PayPal-Konto am Tag des Kaufs, die Abbuchung der Rückzahlung bucht die Vorlage für das
Girokonto. Bis MBM den Kredit belegen kann, fängt der Anfangssaldo des Kontos den Unterschied auf.
Ausnahme: Schickst du einen Teil zurück, meldet PayPal den Kauf als abgelehnt. Dann stimmt der Saldo
durch den [Ausgleich](umsaetze.md#abgelehnte-zahlung-und-erstattung).

**Zahlungen ohne Beleg:** Kam das Geld aus einer Quelle, die MBM nicht abruft, etwa aus einem
Gutschein oder von einer anderen Karte, oder liegt die Zahlung vor deinen ersten Umsätzen im
Girokonto, gibt es keine Abbuchung dazu. Solche Zahlungen gleichst du in den Details [mit einer
unbekannten Buchung aus](umsaetze.md#mit-unbekannter-buchung-ausgleichen), auch mehrere auf einmal.

### Was bei PayPal nicht zählen soll

Diese Buchungen sind weder Einnahme noch Ausgabe. Gib ihnen über eine
[Regel](kategorien-regeln.md#umbuchungen) eine Kategorie, die nicht in Auswertungen zählt, etwa
„Umbuchung“. Ohne Kategorie zählen sie mit:

- die Gegenbuchungen der Lastschriften und Kartenumsätze; die Vorlagen geben ihnen schon so eine
  Kategorie
- die **Rückzahlung Später bezahlen**: Gezählt wird der Kauf, am Tag des Kaufs
- die **Auszahlung auf Bankkonto**

Eine Zahlung, die PayPal als **abgelehnt** gemeldet hat, und eine **Erstattung** zählen in
Auswertungen mit ihrer Kategorie. Gib beiden dieselbe, dann heben sie sich ganz oder bis auf den
Betrag auf, den du behalten hast. Ihren Ausgleich im Saldo zählt MBM nicht mit ([Abgelehnte Zahlung
und Erstattung](umsaetze.md#abgelehnte-zahlung-und-erstattung)).

!!! note "Nach dem Update"

    Frühere Versionen haben Abbuchungen von „Bankkonto oder Karte“ und Buchungen „Später bezahlen“
    aus dem Saldo errechnet. Diese Buchungen entfernt MBM beim Update, auch gelöschte, und löst ihre
    Verknüpfungen. Der Kontostand bleibt. Richte danach die [Regeln für
    PayPal](#abbuchungen-von-girokonto-und-karte) ein und führe sie für die vorhandenen Umsätze aus.

## Abrufen

MBM ruft **nur ab, wenn du es auslöst**: im Kopf eines Kontos, einer Gruppe oder mit dem Knopf
unten links für alle Konten. Verlangt die Bank eine Freigabe, zeigt MBM ihren Text, und du gibst
den Abruf in der Banking-App frei. Neue Umsätze bekommen ihre Kategorie über die
[Regeln](kategorien-regeln.md) und sind als [neu](umsaetze.md#neue-umsätze) markiert. Umsätze zwischen deinen
Konten [verknüpft](umsaetze.md#automatisch-beim-abruf) MBM, wenn die Zuordnung sicher ist. Zusammen mit
den Umsätzen holt MBM auch die [Aufträge](auftraege.md).

Der erste Abruf eines Kontos holt alle Umsätze, die die Bank herausgibt. Danach beginnt jeder Abruf
**zwei Wochen vor dem letzten Abruf dieses Kontos**, so kommen auch Buchungen an, die die Bank
verspätet bucht. Nach einer Pause holt MBM die ganze Zeit seither nach. Für Zeiträume über rund
90 Tage verlangen die meisten Banken eine Freigabe, etwa beim ersten Abruf oder nach einer langen
Pause; ein Konto mit seltenen Buchungen löst sie sonst nicht aus.

Bei einem PSD2-Zugang gibt es keine TAN: Die Freigabe bei der Bank deckt jeden Abruf ab, bis sie
endet. MBM nennt der Bank dabei die IP-Adresse und den Browser, von dem aus du den Abruf
startest. So zählt die Bank ihn als von dir ausgelöst; ohne diese Angabe erlauben PSD2-Banken nur
vier Abrufe am Tag.

Solange ein Abruf läuft, dreht sich in der Kontenliste ein Symbol neben jedem Konto, das gerade
aktualisiert wird. Liegt das Konto in einer zugeklappten Gruppe, steht das Symbol an der Gruppe.

## Offline-Konten

Für Bargeld, Sparbuch, Depot und alles ohne Online-Zugang. Ein Offline-Konto hat einen Namen, eine
Gruppe und einen **Anfangssaldo**: den Kontostand vor der ersten Buchung.

![Die Buchungen des Offline-Kontos Bargeld](../assets/screenshots/bargeld-dark.png)

*Ein Offline-Konto: Buchungen erfasst du selbst, importierst sie oder legst sie als Gegenbuchung an.*

- **Buchung erfassen** (++b++ oder im Menü des Kontos): Datum, Betrag, Gegenseite, Zweck,
  Kategorie. Regeln wirken auf Buchungen von Hand nur, wenn du sie beim
  [Ausführen](kategorien-regeln.md#regeln-ausführen) auswählst. Das geht auch bei einem Bankkonto,
  siehe [Buchungen erfassen, ändern und löschen](umsaetze.md#buchungen-erfassen-ändern-und-löschen).
- **Saldo abgleichen:** Du gibst den gezählten Bestand ein, MBM bucht die Differenz.
- **Gegenbuchung:** In den Details eines Umsatzes, etwa einer Abhebung am Geldautomaten, legt
  „Gegenbuchung in Offline-Konto“ denselben Betrag mit umgekehrtem Vorzeichen im Offline-Konto
  an. Im Dialog kannst du eine Kategorie für beide wählen, etwa „Umbuchung“; dann zählen sie nicht als
  Einnahme oder Ausgabe.
  Gibt es die andere Seite schon, [verknüpfst du beide](umsaetze.md#umsätze-verknüpfen) stattdessen.
  Bei jedem Abruf von selbst geht das mit einer [Regel](kategorien-regeln.md#gegenbuchungen-anlegen), etwa
  für alle Abhebungen.
- **Importieren:** siehe [CSV-Import](import.md).

## Konten ordnen

Im Kontenbaum ordnest du Konten in **Gruppen** und Untergruppen, unabhängig von der Bank. Das
Stift-Symbol über dem Baum schaltet in den Bearbeitungsmodus; dort ziehst du Konten und Gruppen
an ihren Platz. Das Menü eines Kontos (Rechtsklick, am Handy langes Drücken) bietet unter anderem
Umbenennen, Symbol und Farbe, Infos, Verschieben, [Auflösen](#konto-auflösen) und Löschen.

**Gruppe auflösen** im Menü einer Gruppe löscht nur die Gruppe: Ihre Konten und Untergruppen rücken eine
Ebene nach oben. [Regeln](kategorien-regeln.md#regeln), die für die Gruppe galten, gelten danach für
diese Konten und Untergruppen.

Dasselbe Menü hat jedes Konto unter **Einstellungen → Konten**: „…“ am Ende der Zeile oder
Rechtsklick. Dort benennst du ein Konto direkt in der Zeile um; ein Klick auf sein Symbol wählt
Symbol und Farbe. Nur verschieben kannst du es dort nicht, das geht im Kontenbaum.

**Infos** sind eigene Merkmale und Notizen zu einem Konto, einer Gruppe oder Kategorie, etwa
Kontoinhaber oder Ansprechpartner. Ob der Kopf der Umsätze sie zeigt, wählst du
[je Ansicht](umsaetze.md#eigene-anzeige-je-konto-gruppe-und-kategorie).

Konten und Kontogruppen haben in den Infos außerdem **Termine**: eine Bezeichnung, ein Datum und
auf Wunsch einen Betrag, etwa „Zinsbindung endet“ oder „Jahresgebühr“. Termine stehen immer nach
Datum sortiert, vergangene blass. Eine Bezeichnung darf mehrmals vorkommen, etwa „Zinszahlung“ zu
jedem Quartal. Die kommenden Termine zeigt die Karte
[Termine](uebersicht.md#die-karten) in der Übersicht.

**Vom Bankzugang lösen** (unter **Einstellungen → Konten**, Symbol in der Zeile des Kontos) macht
aus einem Bankkonto ein Offline-Konto mit allen Buchungen oder löscht es; die Bank meldet es dann
nicht mehr als neu.

## Konto auflösen

Ein Konto, das es bei der Bank nicht mehr gibt oder das du nicht mehr führst, löst du im Menü des
Kontos mit **Konto auflösen …** auf. Du gibst an, ab welchem Tag es nicht mehr zählt. Das geht bei
Bankkonten und Offline-Konten und gilt für alle Benutzer.

- **Umsätze** bleiben sichtbar, durchsuchbar und in den Auswertungen. Du kannst auch weiter
  Buchungen nachtragen oder importieren.
- **Kein Saldo:** Das Konto zeigt nirgends mehr einen Kontostand, auch nicht an den Tagen der
  Umsatzliste. Eine Gruppe und „Alle Konten“ summieren nur offene Konten. Enthält eine Gruppe samt
  Untergruppen nur aufgelöste oder gar keine Konten, zeigt auch sie keinen Saldo.
- **Kein Abruf:** MBM lässt das Konto bei jedem Abruf aus, meldet es nicht als fehlend und weist
  nicht mehr auf seine Freigabe hin.
- **Keine Überweisungen und Aufträge** von diesem Konto. Seine Dauer- und Terminaufträge
  verschwinden aus MBM. Bei der Bank ändert sich nichts: Kündige das Konto und seine Aufträge dort
  selbst. Während eine Überweisung von dem Konto läuft, lässt es sich nicht auflösen.

Der [Verlauf](umsaetze.md#verlauf) bleibt als Rückblick: Das Konto zählt bis zum Tag vor der
Auflösung. Steht dann noch ein Betrag auf dem Konto, fehlt er ab diesem Tag in allen Summen.

**Konto wieder öffnen** im selben Menü macht die Auflösung rückgängig. Der nächste Abruf holt die Zeit
seit dem letzten Abruf nach, so weit die Bank zurückliefert.

Anders als beim Auflösen trennt **Vom Bankzugang lösen** das Konto von der Bank: Es wird zum
Offline-Konto und führt weiter einen Saldo.
