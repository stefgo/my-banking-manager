# Konten

MBM kennt zwei Arten von Konten: **Bankkonten**, deren Umsätze MBM von der Bank holt (über FinTS,
über PSD2 oder, bei der VW Bank, über ihr Online-Banking), und **Offline-Konten**, die du selbst
führst. Beide legst du unter **Einstellungen → Konto hinzufügen** an.

![Konto hinzufügen: Bank (FinTS), Bank über PSD2, VW Bank oder Offline-Konto](../assets/screenshots/konto-hinzufuegen-dark.png)

*Konto hinzufügen: ein Bankzugang über FinTS, über PSD2 oder zur VW Bank, oder ein Offline-Konto.
Was deine Installation nicht mitbringt, fehlt in der Liste.*

## Bankzugang einrichten

Für Banken mit FinTS, etwa Sparkassen und Volksbanken: „Konto hinzufügen → Bank (FinTS)“. PayPal
und andere Banken ohne FinTS richtest du [über PSD2](#bank-über-psd2) ein, Tages- und Festgeld der
Volkswagen Bank über [„VW Bank (nur Umsätze)“](#vw-bank-nur-umsätze).

1. **Bank** suchen, nach Name, BLZ oder BIC; das Verzeichnis der Bundesbank kennt alle
   deutschen Banken. Dazu die **FinTS-Adresse**: Sie steht im Online-Banking deiner Bank, meist
   unter „Online-Banking-Software“ oder „HBCI/FinTS“, und beginnt mit `https://`.
2. **Anmeldename und PIN** deines Online-Bankings. „PIN speichern“ kannst du abwählen; dann fragt
   MBM bei jedem Abruf nach der PIN und speichert sie nirgends. Lehnt die Bank eine gespeicherte PIN
   ab, sendet MBM sie nicht noch einmal, damit die Bank den Zugang nicht sperrt. Weiter geht es, sobald
   du sie mit **PIN ändern** neu eingetragen hast.
3. **TAN-Verfahren** wählen. Damit gibst du Abrufe und Überweisungen frei. MBM zeigt die Verfahren,
   die deine Bank dir anbietet, und empfiehlt eines mit Freigabe in der App.
   Manche Verfahren gehören zu einem bestimmten Gerät, etwa deinem Handy mit der App: Dann holt
   „Geräte abrufen“ die Namen bei der Bank, und du wählst deins. Beim Abruf der Konten fragt die
   Bank meist nach einer Freigabe.
4. MBM holt die **Liste deiner Konten**. Du wählst, welche es übernimmt und in welche Gruppe.

Danach stehen die Konten im Kontenbaum. Konten, die MBM noch nicht übernehmen kann (etwa ein
Depot oder ein Konto in einer anderen Währung), stehen unter „Weitere Konten bei der Bank“ als „Nicht
unterstützt“.

**Nur Euro:** MBM führt bei jedem Bankzugang nur Konten in Euro. Einzelne Umsätze in einer anderen Währung auf
einem Euro-Konto lässt der Abruf aus und nennt ihre Anzahl.

Unter **Einstellungen → Konten** steht jeder Bankzugang als Karte, anfangs eingeklappt. Der Kopf zeigt dann, ob
der Abruf bereit ist, wann du zuletzt abgerufen hast und wie viele Konten dazugehören. Die Offline-Konten stehen
ebenso in einer Karte darunter, ganz unten das BLZ-Verzeichnis der Bundesbank.

Ein Klick auf den Kopf klappt die Karte auf: deine Anmeldung mit Status und
wann du zuletzt abgerufen hast, für Verwalter die Anmeldungen der anderen Benutzer, und die Konten. Alles, was abruft,
ist ein Symbol in einer Spalte: im Kopf der Karte für den ganzen Bankzugang, in der Zeile eines Kontos
für dieses Konto und bei „Weitere Konten bei der Bank“ für die **Kontenliste** der Bank
(„Kontenliste abrufen“). Die übrigen Aktionen liegen im Menü „…“ im Kopf der Karte, bei FinTS **PIN
ändern** und **Neu einrichten …**, bei PSD2 die [Freigaben](#freigabe-erneuern) und die Zugangsdaten,
bei der VW Bank **Zugangsdaten ändern …**,
dazu **Eigene Anmeldung entfernen**, **Bankzugang umbenennen …** und **Bankzugang entfernen**. Jedes Konto hat sein eigenes Menü
„…“.

**Umbenennen und entfernen** kann einen Bankzugang nur ein [Verwalter](einstellungen.md#rollen-und-rechte).
**Bankzugang entfernen** löscht die Anmeldungen aller Benutzer bei dieser Bank; die Konten bleiben als
Offline-Konten mit ihren Buchungen. Du bestätigst es mit deinem Passwort oder Passkey. Es geht nur, wenn
gerade kein Abruf und keine Überweisung läuft.

Mit **Bei „Alle abrufen“ mitnehmen** im Menü „…“ nimmst du einen Bankzugang für deine Anmeldung aus
dem Knopf **Alle abrufen** unten links heraus, etwa einen, der bei jedem Abruf eine Freigabe
verlangt. Deine Anmeldung zeigt dann „nicht bei ‚Alle abrufen‘“. Über das Abruf-Symbol des
Bankzugangs, eine Kontogruppe oder ein einzelnes Konto rufst du ihn weiter ab. Nach einer
ausgeführten [Überweisung](ueberweisen.md) ruft MBM das Konto eines solchen Zugangs nicht von selbst ab. Ist keiner deiner
Bankzugänge mehr dabei, verschwindet der Knopf. In der aufgeklappten Karte erscheint ein Knopf nur, wenn etwas zu tun ist, etwa „Anmeldung hinzufügen“ oder „Freigabe
erneuern“.

![Einstellungen, Konten: ein aufgeklappter Bankzugang mit Anmeldungen und Konten, die übrigen eingeklappt mit Status im Kopf](../assets/screenshots/einstellungen-konten-dark.png)

*Einstellungen → Konten: ein aufgeklappter Bankzugang mit den Anmeldungen der Benutzer und seinen Konten, darunter eingeklappt die übrigen und die Offline-Konten.*

### Mehrere Zugänge bei derselben Bank

Hast du bei einer Bank mehrere Anmeldungen, etwa privat und geschäftlich, legst du für jede einen
eigenen Bankzugang an: Wähl unter „Konto hinzufügen → Bank (FinTS)“ dieselbe Bank noch einmal und gib dem
Zugang einen Namen, an dem du ihn erkennst. Jeder Zugang hat eigene Zugangsdaten, ein eigenes TAN-Verfahren
und eigene Konten. Mit einem Anmeldenamen, den du bei dieser Bank schon nutzt, geht das nicht.

![Bank hinzufügen: weiterer Zugang mit eigenem Namen bei einer Bank, die es schon gibt](../assets/screenshots/bank-weiterer-zugang-dark.png)

*Die Bank gibt es schon: MBM legt einen weiteren Zugang an, der bisherige bleibt unverändert.*

Über PSD2 und bei der VW Bank gibt es einen Zugang je Bank.

### Ein Konto, ein Bankzugang

Ein Konto läuft immer über genau einen Bankzugang, sonst zählten Saldo und Umsätze doppelt. Erreichst
du es auch über einen anderen, etwa ein Gemeinschaftskonto über deine zweite Anmeldung oder ein Girokonto
über FinTS und PSD2, steht es dort als „Schon in MBM“ und lässt sich nicht noch einmal übernehmen. Abruf und
Überweisungen gehen über den Zugang, der es hat. Übernimm es also dort, wo du auch überweisen darfst.

MBM erkennt das Konto an der **IBAN**, gleich über welchen Weg. Meldet die Bank keine, etwa bei
Kreditkarten, vergleicht MBM nur FinTS-Zugänge mit derselben Bankleitzahl. Sonst entscheidest du selbst: Eine
Karte, die du über FinTS und über PSD2 erreichst, übernimmst du nur einmal. Offline-Konten zählen dabei nicht.

### Mehrere Benutzer an einer Bank

Bank, BLZ und FinTS-Adresse gehören allen Benutzern. **Anmeldename und PIN hinterlegt jeder
Benutzer selbst**; sie sind mit einem Schlüssel verschlüsselt, den nur seine eigene Anmeldung an
MBM öffnet. Wer gemeinsame Konten hat, sieht sie einmal, egal wer sie abgerufen hat. Welche Konten ein Mitglied
sieht, legt ein Verwalter fest ([Rollen und Rechte](einstellungen.md#rollen-und-rechte)).

Erreicht deine Bank-Anmeldung ein Konto, das schon in MBM ist, für das dir aber der Zugriff fehlt, steht es als „Schon in
MBM“ da. Übernehmen kannst du es nicht; bitte einen Verwalter um Zugriff.

Willst du ein gemeinsames Konto selbst abrufen, füg deine Anmeldung zum vorhandenen Bankzugang hinzu: unter
**Einstellungen → Konten** mit **Anmeldung hinzufügen**, oder beim Hinzufügen der Bank mit **„…“ mitnutzen**.
Über einen eigenen, weiteren Zugang geht es nicht, denn dort ist das Konto schon vergeben.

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
Anwendung bei Enable Banking („Activate by linking accounts“) und wählst dann in MBM im Menü „…“ des Bankzugangs
**Weiteres Konto freigeben …**. Auf der Freigabeseite meldest du dich mit dem zweiten Konto an; danach
übernimmst du es. Wählst du unter „Konto hinzufügen → Bank über PSD2“ eine Bank, die du schon
eingerichtet hast, führt MBM dich ebenso zur weiteren Freigabe.

Beide Konten stehen dann unter dem einen Bankzugang. Jede Freigabe läuft für sich ab: Bei jedem
Konto steht, bis wann seine gilt. Ist die Freigabe eines Kontos abgelaufen, überspringt der Abruf
dieses Konto, sagt es dir und holt die übrigen trotzdem.

### Freigabe erneuern

Eine Freigabe gilt höchstens so lange, wie die Bank erlaubt, bei PayPal **180 Tage**. Unter
Einstellungen → Konten steht beim aufgeklappten Bankzugang „Freigabe bis …“, bei mehreren Freigaben stattdessen nur bei jedem Konto
seine eigene. Zwei Wochen vor dem Ende weist MBM
darauf hin. Ist die Freigabe abgelaufen oder hast du sie bei der Bank widerrufen, steht dort
„Freigabe bei der Bank nötig“. **Freigabe erneuern** wiederholt nur Schritt 4; Konten und Umsätze
bleiben. Als Knopf steht es beim aufgeklappten Bankzugang, sobald die Freigabe bald endet, sonst im Menü „…“ des
Bankzugangs und im Abruf.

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
  Bankkonto“. Wird eine Zahlung erstattet, meldet PayPal sie von da an als abgelehnt
  ([Abgelehnte Zahlung und Erstattung](umsaetze.md#abgelehnte-zahlung-und-erstattung)).
- **Nur Euro**, wie bei [jedem Bankzugang](#bankzugang-einrichten): Umsätze in einer anderen Währung
  übernimmt MBM nicht und sagt beim Abruf, wie viele es waren.
- **Nicht, woher das Geld kam.** PayPal meldet die Zahlung an den Händler, aber nicht die Abbuchung
  von deinem Girokonto oder deiner Karte. Die bucht MBM über Regeln, die du einrichtest (siehe
  unten). Ob eine Zahlung über „Später bezahlen“ lief, aus dem Guthaben kam oder erstattet wurde,
  entscheidet MBM selbst ([Herkunft von Zahlungen](#herkunft-von-zahlungen)).

### Abbuchungen von Girokonto und Karte

Zahlst du mit PayPal, holt PayPal das Geld von deinem Girokonto oder deiner Kreditkarte, sofern das
Guthaben nicht reicht. Diese Buchung fehlt in dem, was PayPal über PSD2 schickt. Deine Bank meldet
sie aber: als Lastschrift von PayPal im Girokonto oder als Belastung `PAYPAL *…` auf der Karte. MBM
bucht nur, was sich so belegen lässt. Es rechnet nichts aus dem Saldo nach.

Dafür gibt es unter **Einstellungen → Konten** im Menü „…“ jedes PayPal-Kontos den Eintrag **Regeln für
PayPal …**. Nach dem Übernehmen eines PayPal-Kontos öffnet sich derselbe Dialog von selbst.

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

- **Die Kategorie** wählst du im Formular selbst. Nimm eine, die nicht in Auswertungen zählt, etwa
  „Umbuchung“. Beide Seiten bekommen sie, so zählt keine Ausgabe doppelt: Gezählt wird die Zahlung an
  den Händler im PayPal-Konto.
- **Die Reihenfolge:** Trifft eine ältere Regel dieselben Umsätze, etwa eine, die PayPal-Lastschriften
  nur eine Kategorie gibt, kommt die Vorlage davor (Schalter „Vor diese Regeln setzen“).
- **Vorhandene Umsätze** ändern sich erst, wenn du die Regel ausführst: „Speichern & ausführen“ zeigt,
  welche Lastschriften eine Gegenbuchung bekommen, und bucht erst nach deiner Bestätigung.

![Das PayPal-Konto mit den Gegenbuchungen der Lastschriften](../assets/screenshots/paypal-dark.png)

**Zahlung suchen:** Die Vorlagen für Lastschriften und Kreditkarte lesen den Händler aus der
Abbuchung (Ausschnitt `{haendler}` aus „Ihr Einkauf bei …“ bzw. „PAYPAL \*…“) und suchen damit die
Zahlung im PayPal-Konto: `konto:gleich gegenseite:{haendler} betrag:gegen abstand>=-13 abstand<=1`,
also dieselbe Gegenseite, derselbe Betrag, bis zu 13 Tage vor der Abbuchung. Findet die Suche genau
eine Zahlung, rückt die Gegenbuchung auf deren Tag, und die Zahlung gilt als **bezahlt** durch die
Abbuchung ([Zahlung suchen](kategorien-regeln.md#gegenbuchungen-anlegen)). Regeln, die du vorher aus
den Vorlagen angelegt hast, ändert MBM nicht von sich aus. In **Regeln für PayPal …** steht bei
jeder solchen Regel **Zahlung suchen ergänzen …**: Der Knopf öffnet die Regel im Formular, Ausschnitt
und Suche sind schon eingetragen. Prüfe in der Probe, ob die Suche je Abbuchung genau eine Zahlung
findet, und speichere; **Speichern & ausführen** ordnet auch die vorhandenen Gegenbuchungen zu.

Ohne zugeordnete Zahlung steht die Gegenbuchung am Tag der Bank, meist ein bis drei Tage nach der
Zahlung. Bis dahin kann der Saldoverlauf des PayPal-Kontos kurz unter null gehen. Der Kontostand
stimmt immer mit dem von PayPal überein.

**„Später bezahlen“:** Ein solcher Kauf mindert das PayPal-Konto am Tag des Kaufs, die Abbuchung der
Rückzahlung bucht die Vorlage für das Girokonto. Den Kredit dazwischen bucht MBM, sobald die
Rückzahlung da ist ([Herkunft von Zahlungen](#herkunft-von-zahlungen)).

**Zahlungen ohne Beleg:** Kam das Geld aus einer Quelle, die MBM nicht abruft, etwa aus einem
Gutschein oder von einer anderen Karte, oder liegt die Zahlung vor deinen ersten Umsätzen im
Girokonto, gibt es keine Abbuchung dazu. Für solche Zahlungen legst du die Herkunft [„Andere
Quelle“](#andere-quelle) fest, auch für mehrere auf einmal.

### Herkunft von Zahlungen

Zu manchen PayPal-Zahlungen fehlt im Konto eine Buchung, oder es ist eine zu viel. Welche, hängt davon
ab, **woher das Geld kam**. Nach jedem Abruf entscheidet MBM das je Zahlung, ordnet Erstattungen ihrer
Zahlung und Rückzahlungen ihrem Kauf zu und bucht, was daraus folgt:

| Herkunft | Was MBM an der Zahlung bucht | an jeder Erstattung | an der Rückzahlung |
|---|---|---|---|
| **Später bezahlen** | **Kredit** über den Betrag, am Tag des Kaufs | **Ausgleich**, die Erstattung tilgt den Kredit | nichts, das bucht die Vorlage für das Girokonto |
| **Guthaben** | nichts | nichts | – |
| **Abbuchung** (Girokonto oder Karte) | nichts, das bucht die Vorlage | nichts | – |
| **[Abbuchung und Guthaben](#abbuchung-und-guthaben)** (nur der Rest abgebucht) | nichts, das bucht die Vorlage | nichts | – |
| **[Andere Quelle](#andere-quelle)** (Gutschein, andere Karte …) | **Ausgleich** über den Betrag | **Ausgleich** | – |
| **Erstattet, Herkunft offen** | **Ausgleich** über den Betrag | **Ausgleich** | – |

Kredit und Ausgleich stehen im selben Konto, mit der Gegenseite der Zahlung und der Umsatzart „Kredit“
bzw. „Ausgleich“, **ohne Kategorie**. Sie sind mit ihrer Zahlung verknüpft und zählen nie in
Auswertungen, auch wenn du ihnen eine Kategorie gibst; die Zahlung zählt mit ihrer Kategorie weiter
als Ausgabe. Der Kontostand bleibt der von PayPal, aber der **Saldoverlauf** stimmt: Ein Kauf über 80 €
mit „Später bezahlen“ und seine Rückzahlung ergeben zusammen mit dem Kredit und der Lastschrift im
Girokonto 0 €, nicht −80 €.

**Wie MBM entscheidet:** Es gibt keine feste Regel. Jedes Merkmal bringt Punkte für oder gegen eine
Herkunft, daraus ergibt sich eine Sicherheit:

- eine **Rückzahlung** über den Betrag, meist 30 Tage nach dem Kauf: „Später bezahlen“. Solange der
  Kauf jünger ist als das Suchfenster (60 Tage), spricht eine fehlende Rückzahlung für nichts.
- eine **Abbuchung** in der Nähe, etwa eine Lastschrift von PayPal mit dem Händler im Text:
  Girokonto oder Karte. Bis zu 10 Tage nach der Zahlung wartet MBM darauf. Hat die Suche einer Regel
  die Zahlung zur Abbuchung gefunden, ist sie **belegt**: Herkunft „Abbuchung“, sicher, ohne Punkte.
  Ändern lässt sich das nur, indem du in den Details die Zuordnung löst.
- der **Saldo der Bank** aus dem [Abgleich](#abgleich-mit-dem-saldo-der-bank), ohne die Buchungen von
  MBM selbst: Bleibt im Abschnitt der Zahlung nichts übrig, erklärt der Saldo die Zahlung (Guthaben oder
  Abbuchung). Fehlt genau ihr Betrag und passt keine andere Auswahl von bis zu drei Zahlungen des
  Abschnitts, spricht das für „Später bezahlen“.
- **Erstattungen** und der **Status**: Eine abgelehnte Zahlung ist meist erstattet worden.
- eine Erstattung, die PayPal an Karte oder Girokonto **weitergeleitet** hat
- die **Gegenseite**: welche Herkunft du bei ihr früher festgelegt hast

Für die Zuordnung einer Erstattung zählen Gegenseite, Betrag, Abstand und ob die Zahlung abgelehnt ist.
Ohne solche Hinweise bleibt MBM beim **Startwissen**: Abgelehnte Zahlungen und Erstattungen werden
ausgeglichen, wie es MBM schon vorher tat.

**Sicher, wahrscheinlich, offen:** Ab „wahrscheinlich“ (70 %) ordnet MBM zu und bucht, ohne zu fragen.
Darunter bleibt der Fall **offen**: MBM bucht dann wie beim Startwissen und zeigt dir den Fall. Kommen
neue Umsätze oder Salden, rechnet MBM neu. Eine eigene Zuordnung ändert es nur, wenn sie unter
„möglich“ (30 %) fällt und die neue sicher genug ist; sonst steht an ihr „würde heute anders
zuordnen“. Was du festgelegt hast, ändert MBM nie.

**Kredit schon am Kauf:** Fehlt im Saldo der Bank genau der Betrag einer Zahlung ohne Marke, wird sie
zum Fall, Vorschlag „Später bezahlen“, auch ohne Rückzahlung. Ob MBM den Kredit dann selbst bucht, legt
die Einstellung **Kredit aus dem Saldo schließen** fest: Aus (Vorgabe) bleibt der Fall offen, MBM bucht
nichts, und du übernimmst den Vorschlag mit einem Klick. Ein bucht MBM den Kredit am Tag des Kaufs.
Schalte das nur ein, wenn deine Regeln alle Abbuchungen von Girokonto und Karte erfassen; sonst sähe eine
übersehene Lastschrift oder ein Gutschein aus wie ein Kredit. Kommt die Rückzahlung, gehört sie zum
Kauf, der Kredit bleibt derselbe.

**Kredit ohne Rückzahlung:** Ist ein Kredit älter als das Suchfenster der Rückzahlung und hat noch
keine, steht er unter „Offen“ mit **Kredit ohne Rückzahlung, fehlt ein Beleg?**, und der Hinweis am
Konto zählt ihn („1 ohne Rückzahlung“). MBM nimmt den Kredit nicht selbst weg. Hat eine Regel die
Lastschrift übersehen, passe sie an und wähle in den Details „Herkunft ändern …“, etwa „Abbuchung“;
kam das Geld von außerhalb, wähle [„Andere Quelle“](#andere-quelle).

**Der Hinweis am Konto:** Hat MBM etwas Neues entschieden oder offen gelassen, steht im Kopf des Kontos
etwa **Herkunft: 1 neu, 2 offen**. Er öffnet **Herkunft von Zahlungen**, das du auch jederzeit im Menü
des Kontos findest. „Neu“ und „geändert“ bleiben stehen, bis jemand die Zuordnung bestätigt; das Fenster
nur zu öffnen, ändert nichts daran.

![Der Dialog „Herkunft von Zahlungen“ im Reiter „Zu bestätigen“, mit „Warum?“ zu einem Kauf mit „Später bezahlen“](../assets/screenshots/herkunft-dark.png)

- **Zu bestätigen:** was der Zuordner ohne dich zugeordnet hat, neu oder geändert. Der Reiter steht nur da,
  solange es etwas zu bestätigen gibt, und dann vorne. Prüfe jeden Fall: **Bestätigen** nimmt ihn an,
  **Alle bestätigen** alle Fälle des Reiters. Was nicht stimmt, korrigierst du in den Details des Umsatzes.
  Bestätigt ist für alle Benutzer, egal wer bestätigt hat.
- **Offen:** Fälle unter der Schwelle, Vorschläge aus einer Lücke im Saldo, Fälle mit „würde heute
  anders zuordnen“, Kredite ohne Rückzahlung und Rückzahlungen ohne Kauf. **Vorschlag übernehmen** legt fest, was MBM vorschlägt; bei einer Rückzahlung wählst du auch
  selbst einen Kauf oder **Kein Kauf**, etwa für einen Kauf vor deinen ersten Umsätzen.
- **Zugeordnet:** was MBM über das Startwissen hinaus entschieden hat, mit Herkunft, Sicherheit und
  „automatisch“ oder wer es festgelegt hat („von dir“, „von Ben“). Darunter steht bei einer bestätigten
  Zuordnung, wer sie bestätigt hat und wann, etwa „bestätigt von dir am 11.12.2026“.
- **Beim Startwissen:** Fälle ohne Hinweis, gebucht wie bisher.
- **Warum?** zeigt die Punkte je Merkmal: positiv spricht für die gewählte Herkunft, negativ dagegen.

**Korrigieren** geht in den [Details des Umsatzes](umsaetze.md#herkunft-in-den-details): an der Zahlung
„Herkunft ändern …“, an der Erstattung „Andere Zahlung …“, an der Rückzahlung „Anderer Kauf …“.
Löschst du einen Kredit oder Ausgleich von MBM oder trennst ihn, kommt er nicht wieder.

**Lernen:** Jede Korrektur zählt als Beispiel für das Gewählte und als Gegenbeispiel für das Verworfene.
Eine bestätigte Zuordnung zählt wie eine eigene. Unbestätigte, die 30 Tage lang niemand korrigiert, zählen
mit einem Viertel als richtig. Fälle beim
Startwissen zählen nicht. Mit wenigen Beispielen bestimmt das Startwissen das Ergebnis, mit vielen
bestimmen es deine. **Was MBM gelernt hat** im Dialog zeigt je Merkmal und Wert, wie oft er im
Startwissen und heute vorkommt; **Gelerntes zurücksetzen** nimmt alle bisherigen Zuordnungen aus dem
Lernen, Buchungen und deine Festlegungen bleiben. Gerechnet wird auf deinem Server, ohne Dienst und
ohne Sprachmodell; bei gleichen Daten kommt immer dasselbe heraus.

![„Was MBM gelernt hat“: Werte, die zwei Korrekturen verschoben haben](../assets/screenshots/herkunft-gelernt-dark.png)

**Einstellungen** im Dialog, je Konto:

| Einstellung | Vorgabe | Bedeutung |
|---|---|---|
| Zuordner für dieses Konto | an | Aus: Abgelehnte Zahlungen und Erstattungen werden ausgeglichen wie bisher, was du festgelegt hast, bleibt. |
| Rückzahlung bis Tage nach dem Kauf | 60 | So weit sucht MBM einen Kauf zur Rückzahlung. |
| Erstattung bis Tage nach der Zahlung | 365 | So weit sucht MBM eine Zahlung zur Erstattung. |
| Wartezeit auf eine Abbuchung | 10 Tage | So lange bleibt offen, ob Girokonto oder Karte zahlten. |
| Ruhezeit | 30 Tage | Erst danach zählt eine Zuordnung, die niemand korrigiert oder bestätigt hat, beim Lernen. |
| Toleranz zur Rückzahlung | 0 Cent | Wie weit Kauf und Rückzahlung voneinander abweichen dürfen. |
| Zuordnen ab | wahrscheinlich | Oder erst ab „sicher“. |
| Schwellen | 95 / 70 / 30 % | ab wann „sicher“, „wahrscheinlich“ und „möglich“ gelten |
| Nie auf Kredit | leer | Eine Suche wie `gegenseite:Steam ODER gegenseite:Spotify`. Zahlungen, die sie findet, bekommen keine Rückzahlung und nie „Später bezahlen“; „Warum?“ nennt das. Was du selbst festgelegt hast, bleibt. Darunter steht, wie viele Zahlungen sie jetzt trifft, **Zeigen** öffnet sie in den Umsätzen. `konto:` findet hier wie [in Regeln](kategorien-regeln.md#konten-in-regeln) keine Namen: Steht einer in der Suche, nennt MBM den passenden Ident, und **Zeigen** fehlt so lange. |
| Kredit aus dem Saldo schließen | aus | Ein: Fehlt im Saldo der Bank genau der Betrag einer Zahlung, bucht MBM „Später bezahlen“ schon vor der Rückzahlung. Aus: Der Fall bleibt offen mit dem Vorschlag. |

MBM entscheidet nur in Konten mit Saldo von der Bank. Ratenzahlungen (mehrere Rückzahlungen zu einem
Kauf) erkennt es noch nicht. `herkunft:kredit`, `herkunft:guthaben`, `herkunft:abbuchung`,
`herkunft:erstattet` und `ist:herkunft-offen` in der [Suche](umsaetze.md#suche) finden die Fälle.
`herkunft:abbuchung` findet auch jede Zahlung, die eine Gegenbuchung bezahlt hat, `herkunft:guthaben`
auch die, bei denen sie nur einen Teil bezahlt hat.

#### Andere Quelle

Manchmal kam das Geld einer Zahlung aus einer Quelle, die MBM nicht abruft: ein Gutschein, eine Karte,
die nicht in MBM ist, oder eine Zahlung aus der Zeit, bevor du dein Girokonto in MBM hattest. Es gibt
dafür keinen Beleg, und es wird auch keinen geben. Ohne Ausgleich zeigt der Saldoverlauf vor dem Tag
Geld, das es auf dem Konto nie gab, und der Abgleich meldet „nicht belegt“.

![Der Dialog „Herkunft festlegen“ mit „Andere Quelle“](../assets/screenshots/herkunft-festlegen-dark.png)

- **Herkunft festlegen …** steht unter **Weitere** in den Details einer Zahlung, über die MBM noch nicht
  entschieden hat;
  sonst heißt es „Herkunft ändern …“ in der Zeile **Herkunft**, bei einem offenen Fall „Herkunft
  festlegen …“. Was MBM vorschlägt, ist im Dialog vorausgewählt und als „Vorschlag“ markiert, was gilt,
  als „bisher“. Lässt du die Wahl, wie MBM sie getroffen hat, heißt die Schaltfläche **Bestätigen**: Der
  Fall gilt dann als von dir festgelegt. **Mehrere auf einmal:** Wähle die
  Zahlungen in der Liste aus und klicke in der Auswahlleiste **Herkunft …**. Die Wahl gilt für jede;
  Umsätze, die keine Zahlung sind, vorgemerkt, verknüpft, mit einer Abbuchung belegt
  ([Abbuchung und Guthaben](#abbuchung-und-guthaben)) oder in einem anderen Konto, überspringt MBM.
- **Nur in Konten, in denen der Zuordner arbeitet:** Konten mit Saldo der Bank, in denen MBM schon über
  eine Zahlung entschieden hat oder der Abgleich etwas „nicht belegt“ findet, etwa PayPal. Ein
  Girokonto, das die Bank vollständig liefert, braucht das nicht; dort bietet MBM es nicht an.
- MBM bucht im selben Konto den Gegenbetrag am Tag der Zahlung (Umsatzart „Ausgleich“, ohne Kategorie)
  und an jeder Erstattung ebenso. Der Kontostand bleibt der der Bank, der Verlauf davor ist um den
  Betrag niedriger, am Tag heben sich beide auf.
- **Vorschlag:** Fehlt im Saldo genau der Betrag einer Zahlung und kam auch nach dem Suchfenster keine
  Rückzahlung, schlägt MBM „Andere Quelle“ vor. Hast du die Herkunft bei derselben Gegenseite schon
  einmal so festgelegt, zählt das mit. **Selbst bucht MBM „Andere Quelle“ nie:** Die Lücke kann auch
  eine Abbuchung sein, die eine Regel übersehen hat. Der Fall bleibt offen, bis du den Vorschlag
  übernimmst.
- Taucht später doch ein Beleg auf, etwa eine Lastschrift, ändere die Herkunft, etwa auf „Abbuchung“.

![Details einer Zahlung mit der Herkunft „Andere Quelle“ und ihrem Ausgleich](../assets/screenshots/umsatz-andere-quelle-dark.png)

#### Abbuchung und Guthaben

Reicht das Guthaben für einen Kauf nicht, nimmt PayPal das Guthaben und bucht nur den Rest vom
Girokonto oder von der Karte ab: Kauf 100 €, Guthaben 30 €, Abbuchung 70 €. Die Vorlage bucht die
70 € gegen, der Saldo stimmt also. Die [Suche der Regel](kategorien-regeln.md#gegenbuchungen-anlegen)
findet aber nur Zahlungen über genau den Betrag der Abbuchung, deshalb bleibt die Gegenbuchung ohne
Zahlung, und MBM hält den Kauf meist für „Guthaben“.

- **Festlegen:** Wähle in den Details der Zahlung „Herkunft ändern …“ bzw. „Herkunft festlegen …“ und
  dort **Abbuchung und Guthaben**. Darunter stehen die Gegenbuchungen, die passen, mit dem Anteil aus
  dem Guthaben: im selben Konto, kleiner als die Zahlung, noch keiner anderen Zahlung zugeordnet,
  von einem Tag vor der Zahlung bis zur Wartezeit auf eine Abbuchung danach. Wähle die richtige.
- **Was dann passiert:** Die Gegenbuchung bezahlt die Zahlung und rückt auf ihren Tag, die
  Wertstellung bleibt die der Bank. Die Herkunft ist „Abbuchung, belegt“, die Details zeigen
  **Abbuchung 70,00 € und Guthaben 30,00 €**. MBM bucht nichts dazu, auch nicht an Erstattungen. Hattest
  du für die Zahlung vorher etwas anderes festgelegt, gilt das nicht mehr. Lernen tut MBM daraus nicht:
  Die Gegenbuchung ist ein Beleg, keine Korrektur.
- **Keine passt:** Dann hat keine Regel die Abbuchung gegengebucht, etwa bei einem neuen Mandat. Ergänze
  die Regel; bis dahin stimmt auch der Saldo nicht.
- **Ganzer Betrag:** Unter **Abbuchung** kannst du ebenso eine Gegenbuchung über genau den Betrag
  wählen, etwa wenn die Suche der Regel zwei Zahlungen fand und deshalb keine zugeordnet hat.
- **Rückgängig:** **Lösen** in der Zeile „Bezahlt mit“, eine andere Herkunft als „Abbuchung“ oder unter
  „Abbuchung“ **Keine bestimmte**; der Dialog weist darauf hin. Die Gegenbuchung kehrt auf den Tag der
  Abbuchung zurück, und die Suche der Regel ordnet sie nie wieder zu. Auswählen kannst du sie weiterhin.
  Über die Auswahlleiste ändert sich die Herkunft einer belegten Zahlung nicht, nur in ihren Details.

### Was bei PayPal nicht zählen soll


Diese Buchungen sind weder Einnahme noch Ausgabe. Gib ihnen über eine
[Regel](kategorien-regeln.md#umbuchungen) eine Kategorie, die nicht in Auswertungen zählt, etwa
„Umbuchung“. Ohne Kategorie zählen sie mit:

- die Gegenbuchungen der Lastschriften und Kartenumsätze; die Vorlagen geben ihnen schon so eine
  Kategorie
- die **Rückzahlung Später bezahlen**: Gezählt wird der Kauf, am Tag des Kaufs. Der Kredit dazu
  braucht keine Kategorie, MBM zählt ihn nie mit.
- die **Auszahlung auf Bankkonto**

Eine Zahlung, die PayPal als **abgelehnt** gemeldet hat, und eine **Erstattung** zählen in
Auswertungen mit ihrer Kategorie. Gib beiden dieselbe, dann heben sie sich ganz oder bis auf den
Betrag auf, den du behalten hast. Kredit und Ausgleich zählt MBM nicht mit ([Herkunft von
Zahlungen](#herkunft-von-zahlungen)).

!!! note "Nach dem Update"

    Frühere Versionen haben Abbuchungen von „Bankkonto oder Karte“ und Buchungen „Später bezahlen“
    aus dem Saldo errechnet. Diese Buchungen entfernt MBM beim Update, auch gelöschte, und löst ihre
    Verknüpfungen. Der Kontostand bleibt. Richte danach die [Regeln für
    PayPal](#abbuchungen-von-girokonto-und-karte) ein und führe sie für die vorhandenen Umsätze aus.

## VW Bank (nur Umsätze)

Die Volkswagen Bank bietet weder FinTS noch PSD2 für ihr Tages- und Festgeld an. MBM liest Salden und
Umsätze deshalb über ihr **Online-Banking**, so wie du sie dort im Browser siehst. Der Zugang **liest
nur**: Überweisen, Daueraufträge und Terminüberweisungen gibt es darüber nicht, MBM ruft dort nichts
dergleichen auf.

![Der Dialog „VW Bank hinzufügen“ mit Benutzername und Passwort](../assets/screenshots/vwbank-einrichten-dark.png)

*Benutzername und Passwort des Online-Bankings; jeder Abruf braucht danach eine Freigabe in der App.*

1. **Konto hinzufügen → VW Bank (nur Umsätze)**.
2. **Benutzername und Passwort** wie beim Anmelden im Online-Banking der VW Bank. MBM speichert beides
   verschlüsselt wie eine PIN, nur mit deiner Anmeldung an MBM lesbar. Geprüft wird es im nächsten
   Schritt.
3. MBM meldet sich an und holt die **Liste deiner Konten**. Dafür gibst du die Anmeldung **in der App
   der VW Bank frei**; MBM wartet darauf bis zu fünf Minuten. Danach übernimmst du die Konten wie bei
   FinTS. Konten, für die du nur eine Vollmacht hast, stehen mit in der Liste.

Jeder Benutzer hinterlegt seine eigenen Zugangsdaten. Lehnt die Bank die Anmeldung ab, steht beim
Bankzugang „Benutzername oder Passwort abgelehnt“. MBM versucht es dann nicht von selbst noch einmal,
damit die Bank den Zugang nicht sperrt; **Zugangsdaten ändern** beim Bankzugang oder im Abruf führt zu
neuen.

**Jeder Abruf braucht eine Freigabe in der App**, auch „Alle abrufen“ unten links: MBM meldet sich
bei jedem Abruf neu an und behält keine Sitzung. Eine Freigabe reicht für den ganzen Abruf, alle Konten der VW Bank eingeschlossen.
Danach meldet MBM sich gleich wieder ab. Lässt du die Freigabe verfallen oder lehnst du sie ab, endet
dieser Abruf mit einem Hinweis; die anderen Banken ruft MBM trotzdem ab. Stört dich die Freigabe
bei „Alle abrufen“, nimm die VW Bank mit **Bei „Alle abrufen“ mitnehmen** im Menü „…“ des
Bankzugangs heraus ([Bankzugang einrichten](#bankzugang-einrichten)) und ruf sie gezielt ab.

Was die VW Bank liefert:

- **Umsätze** der letzten 365 Tage, weiter zurück gibt die Bank nichts heraus. Den Verwendungszweck,
  die Gegenseite mit IBAN und die Ende-zu-Ende-Referenz übernimmt MBM wie bei FinTS.
- **Vorgemerkte Umsätze:** Manche Gutschriften schreibt die VW Bank sofort gut, bucht sie aber erst
  zum nächsten Geschäftstag, etwa eine Echtzeitüberweisung am Wochenende. Solche Umsätze mit einem
  Buchungstag in den nächsten 30 Tagen zeigt MBM gleich als vorgemerkt, unter dem Tag ihrer Wertstellung.
  Am Buchungstag werden sie
  gebucht und behalten Kategorie und eigene Texte.
- **Saldo** aus der Kontenliste, mit dem Tag, für den die Bank ihn nennt. Er enthält die vorgemerkten
  Umsätze schon; MBM zählt sie nicht doppelt.

Ändert die VW Bank ihr Online-Banking so, dass MBM eine Antwort nicht mehr versteht, bricht der Abruf
ab, ohne etwas zu übernehmen. Die Meldung nennt die Stelle, die nicht passt (Aufruf und Feld, nie einen
Wert); bis zu einem Update von MBM bleibt der Zugang dann ohne Abruf.

## Abgleich mit dem Saldo der Bank

Jeder Abruf mit Saldo merkt sich den Saldo der Bank für den Tag. Zwischen zwei solchen Tagen sollten die
Umsätze des Kontos erklären, wie sich der Saldo geändert hat: die Umsätze der Bank, die Gegenbuchungen
deiner Regeln, deine Ausgleiche und die Buchungen des Zuordners. Vorgemerkte und gelöschte Umsätze
zählen nicht. Was übrig bleibt, ist eine **Differenz**.

- **Verrechnen:** Differenzen mit entgegengesetztem Vorzeichen, höchstens 13 Tage auseinander, heben sich
  auf, die nächste zuerst. Das ist nur ein anderer Tag bei der Bank, etwa eine Zahlung, die erst im
  nächsten Saldo steht.
- **Vorläufig** ist ein Abschnitt in den ersten 13 Tagen nach seinem Ende, denn bis dahin kann noch etwas
  kommen.
- **Belegt:** Es bleibt nichts übrig.
- **Nicht belegt:** Es kam mehr Geld, als die Umsätze erklären, etwa ein Kauf, zu dem keine Regel eine
  Abbuchung gegenbucht und für den MBM keinen Kredit gebucht hat.
- **Überbelegt:** Es kam weniger Geld, etwa ein Ausgleich, zu dem doch noch ein Beleg kam.

Gibt es etwas, das nicht belegt ist, steht im Kopf des Kontos **„34,80 € nicht belegt“**. Der Hinweis
und **Abgleich mit dem Saldo der Bank …** im Menü des Kontos öffnen den Dialog: je Abschnitt Zeitraum,
Saldo von und bis, die Umsätze, Differenz und Status, mit **Nur offene** auf die nicht und überbelegten
beschränkt. **Umsätze** zeigt die Umsätze des Abschnitts in der Liste; **Herkunft von Zahlungen …**
steht dort, wo der Zuordner eine [Lücke über den Betrag einer Zahlung](#herkunft-von-zahlungen) erkannt
hat. Kam das Geld einer Zahlung von außerhalb, legst du in ihren Details die Herkunft [„Andere
Quelle“](#andere-quelle) fest.

![Der Dialog „Abgleich mit dem Saldo der Bank“ mit einem nicht belegten Abschnitt](../assets/screenshots/abgleich-dark.png)

Der Abgleich gilt für jedes Konto mit einem Saldo der Bank. Bei einem Girokonto, das die Bank vollständig
liefert, bleibt er belegt. Hat ein Abruf keinen Saldo gebracht, steht oben im Dialog, was seitdem fehlt
(siehe [Abruf ohne Saldo](#abruf-ohne-saldo)).

## Abrufen

MBM ruft **nur ab, wenn du es auslöst**: im Kopf eines Kontos, einer Gruppe oder mit dem Knopf
unten links für alle Konten, unter **Einstellungen → Konten** auch mit dem Abruf-Symbol eines Bankzugangs
oder eines Kontos. Bankzugänge, die du aus „Alle abrufen“ herausgenommen hast, lässt der Knopf unten
links weg. Neue Umsätze bekommen ihre Kategorie über die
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

Bei der [VW Bank](#vw-bank-nur-umsätze) braucht jeder Abruf eine Freigabe in der App, auch der Abruf
aller Konten. Der erste Abruf eines Kontos reicht dort 365 Tage zurück.

### Freigabe beim Abruf

Verlangt die Bank eine **Freigabe in ihrer App**, öffnet sich kein Dialog. Oben erscheint eine
Meldung mit dem Text der Bank und bleibt über jeder Seite stehen, bis du freigibst oder die Zeit
abläuft. Gib den Abruf in der Banking-App frei, MBM macht dann von selbst weiter. Mit **Abbrechen**
beendest du den Abruf direkt in der Meldung. Solange er wartet, trägt der Knopf **Alle abrufen** unten
links einen Punkt; ein Klick darauf zeigt den Abruf. Läuft die Freigabe ab oder lehnst du sie in
der App ab, meldet das ein Hinweis, der stehen bleibt, bis du ihn schließt.

Braucht die Bank eine **TAN zum Eintippen**, etwa aus einem TAN-Generator, öffnet sich der
Abrufdialog, und du gibst die TAN dort ein.

Solange ein Abruf läuft, dreht sich in der Kontenliste ein Symbol neben jedem Konto, das gerade
aktualisiert wird. Liegt das Konto in einer zugeklappten Gruppe, steht das Symbol an der Gruppe.

### Abruf ohne Saldo

Der Kontostand eines Bankkontos ist der neueste Saldo der Bank. In der Seitenleiste und im Kopf der Umsätze steht
er ohne die vorgemerkten Umsätze, der Kopf nennt sie [getrennt darunter](umsaetze.md#betrag-im-kopf). Liefert
die Bank bei einem Abruf einmal keinen Saldo, etwa weil ihre Abfrage dafür fehlschlägt, bleibt der
Saldo der vorige. Was der Abruf an gebuchten Umsätzen bringt, fehlt dann im Kontostand, auch ein
vorgemerkter Umsatz, den die Bank inzwischen gebucht hat. Die Tagessalden davor liegen um denselben
Betrag daneben.

Das zeigt MBM dir:

- Das Ergebnis des Abrufs nennt das Konto: „Für „Girokonto“ hat die Bank keinen Saldo geliefert“.
- Im Kopf des Kontos steht **„Saldo der Bank vom 05.12. · seitdem 1 Umsatz“**, in der Kontenliste ein
  Warnzeichen am Kontostand. Der Text dazu nennt den Betrag und den ungefähren Kontostand. Ein Klick
  öffnet den [Abgleich mit dem Saldo der Bank](#abgleich-mit-dem-saldo-der-bank).

Der nächste Abruf mit Saldo gleicht alles aus, dann verschwindet der Hinweis. Liefert die Bank für ein
Konto nie einen Saldo, ist der Kontostand die Summe der Umsätze, und es gibt keinen Hinweis.

### Wenn etwas fehlt

Kommt nicht alles an, sagt das Ergebnis des Abrufs, was fehlt:

| Hinweis | Bedeutung |
|---|---|
| Umsätze **nicht lesbar** | MBM konnte einzelne Umsätze der Bank nicht lesen. Sie fehlen im Konto. |
| Umsätze **unvollständig** | Für ein Konto kam nur ein Teil an. Vorgemerkte Umsätze bleiben stehen, und der nächste Abruf holt den Zeitraum noch einmal. |
| Umsätze **in einer anderen Währung** | MBM führt nur Euro und hat sie nicht übernommen. |

Eine unvollständige Liste von Daueraufträgen oder Terminüberweisungen ersetzt die gespeicherte nicht.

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
  „Gegenbuchung anlegen …“ unter **Weitere** denselben Betrag mit umgekehrtem Vorzeichen im Offline-Konto
  an. Es gelten dieselben Grenzen wie für die [Regel](kategorien-regeln.md#gegenbuchungen-anlegen): nicht
  für vorgemerkte Umsätze, Umsätze über 0,00 € oder Lastschriften, die zurückgegeben wurden, und in ein
  aufgelöstes Konto nur für Umsätze vor dem Tag der Auflösung. Im Dialog kannst du eine Kategorie für beide wählen, etwa „Umbuchung“; dann zählen sie nicht als
  Einnahme oder Ausgabe.
  Gibt es die andere Seite schon, [verknüpfst du beide](umsaetze.md#umsätze-verknüpfen) stattdessen.
  Bei jedem Abruf von selbst geht das mit einer [Regel](kategorien-regeln.md#gegenbuchungen-anlegen), etwa
  für alle Abhebungen.
- **Importieren:** siehe [CSV-Import](import.md).

## Konten ordnen

Im Kontenbaum ordnest du Konten in **Gruppen** und Untergruppen, unabhängig von der Bank. Das
Stift-Symbol über dem Baum schaltet in den Bearbeitungsmodus; dort ziehst du Konten und Gruppen
an ihren Platz. Das Menü eines Kontos (Rechtsklick, am Handy langes Drücken) bietet unter anderem
Anzeigename, Symbol und Farbe, Infos, Verschieben, [Auflösen](#konto-auflösen) und Löschen. Verwalter legen dort mit
**Zugriff …** fest, welches Mitglied das Konto sieht. Mitgliedern zeigt das Menü nur, was ihre
[Stufe](einstellungen.md#rollen-und-rechte) für das Konto erlaubt.

**Der Kontenbaum gehört dir.** Jeder Benutzer hat seine eigenen Gruppen und seine eigene Reihenfolge, auch wer die Konten
nur ansehen darf. Auch Name, Symbol, Farbe und Infos einer Gruppe sieht nur, wer sie angelegt hat. Ein neuer Benutzer
beginnt ohne Gruppen.

**Konto löschen** gibt es nur bei Offline-Konten. Es löscht auch alle Buchungen des Kontos und lässt sich
nicht rückgängig machen; deshalb bestätigst du es mit deinem Passwort oder Passkey. Willst du die Buchungen
behalten, [löst du das Konto auf](#konto-auflösen).

**Gruppe auflösen** im Menü einer Gruppe löscht nur die Gruppe: Ihre Konten und Untergruppen rücken eine
Ebene nach oben. An [Regeln](kategorien-regeln.md#regeln) ändert das nichts, sie gelten für Konten.

Dasselbe Menü hat jedes Konto unter **Einstellungen → Konten**: „…“ am Ende der Zeile oder
Rechtsklick. Den Anzeigenamen änderst du dort direkt in der Zeile; ein Klick auf sein Symbol wählt
Symbol und Farbe. Nur verschieben kannst du es dort nicht, das geht im Kontenbaum.

**Infos** sind eigene Merkmale und Notizen zu einem Konto, einer Gruppe oder Kategorie, etwa
Kontoinhaber oder Ansprechpartner. Ob der Kopf der Umsätze sie zeigt, wählst du
[je Ansicht](umsaetze.md#eigene-anzeige-je-konto-gruppe-und-kategorie).

Konten und Kontogruppen haben in den Infos außerdem **Termine**: eine Bezeichnung, ein Datum und
auf Wunsch einen Betrag, etwa „Zinsbindung endet“ oder „Jahresgebühr“. Statt eines festen Betrags
kann ein Termin den **aktuellen Saldo** zeigen: Schalte dafür im Dialog **Infos** das
Geldbörsen-Symbol neben dem Betrag ein. Angezeigt wird immer der Saldo von heute ohne vorgemerkte Umsätze, wie ein Betrag; bei
einer Gruppe die Summe ihrer offenen Konten samt Untergruppen. Termine stehen immer nach
Datum sortiert, vergangene blass. Eine Bezeichnung darf mehrmals vorkommen, etwa „Zinszahlung“ zu
jedem Quartal. Die kommenden Termine zeigt die Karte
[Termine](uebersicht.md#die-karten) in der Übersicht.

**Vom Bankzugang lösen …** (unter **Einstellungen → Konten**, im Menü „…“ des Kontos) macht
aus einem Bankkonto ein Offline-Konto mit allen Buchungen oder löscht es; die Bank meldet es dann
nicht mehr als neu. Als Offline-Konto behält es IBAN oder Kontonummer, Regeln finden es darüber weiter.

### Name und Ident

**Anzeigename ändern** im Menü eines Kontos ändert den Namen nur für dich, ebenso **Symbol und Farbe …**. Das geht mit
jedem Konto, das du siehst. Ohne eigenen Namen siehst du den ursprünglichen: den der Bank oder den beim Anlegen
eingetragenen. **Ursprünglichen Namen anzeigen** nimmt deinen wieder zurück. Zwei Konten dürfen gleich heißen.

Der **Ident** ist eine feste Nummer aus zehn Ziffern, die MBM jedem Konto zufällig gibt. Er ist für alle Benutzer gleich
und lässt sich nicht ändern. Er steht im Kopf der Umsätze, wo ein Klick ihn kopiert, bei den Konten eines Bankzugangs
unter **Einstellungen → Konten** und im [Protokoll](einstellungen.md#protokoll).
[Regeln](kategorien-regeln.md#konten-in-regeln) finden ein Konto damit, egal wer es wie nennt.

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
