# Aufträge

Unter **Aufträge** stehen die **Daueraufträge** und **Terminüberweisungen** deiner Bankkonten,
so wie die Bank sie beim letzten Abruf gemeldet hat. Du kannst hier neue Aufträge anlegen und
bestehende ändern oder löschen. Die Bank bleibt dabei die Quelle: MBM schickt jede Änderung an die
Bank und ruft danach ihre Liste neu ab.

Die Seite ist zweigeteilt: Links steht unter „Konten“ der Kontenbaum wie unter
[Umsätze](umsaetze.md), ohne Kontostände und nur mit den Konten, deren Aufträge MBM bei der Bank abrufen
kann, und den Gruppen darüber. Rechts stehen die Aufträge der Auswahl im Baum. Darüber steht ein Kopf wie
unter Umsätze: Symbol und Name, bei einem Konto auch IBAN und Bank, die Zahl der Aufträge und
wann sie zuletzt abgerufen wurden, dazu **Neuer Auftrag** und **Abrufen**. Ist im Baum nichts
gewählt, steht rechts „Keine Ansicht gewählt“.

Die Liste zeigt erst die Daueraufträge, dann die Terminüberweisungen; die Zeile sagt, ob ein Auftrag
regelmäßig oder einmalig ist. Geht ein Auftrag auf ein eigenes Konto, nennt die Zeile es hinter dem
Symbol ⇆, ebenso die Karte „Demnächst“ der [Übersicht](uebersicht.md).

![Dauer- und Terminaufträge mit dem nächsten Termin](../assets/screenshots/auftraege-dark.png)

*Jeder Auftrag mit seinem nächsten Termin als Kalenderblatt, dem Turnus und dem Verwendungszweck. Hinter ⇆ steht das eigene Konto, auf das ein Auftrag geht.*

- **Abrufen:** Die Aufträge kommen mit jedem Abruf der Umsätze. Verlangt deine Bank für die
  Auftragsliste jedes Mal eine Freigabe, holt sie nur der Knopf „Abrufen“ auf dieser Seite. Er holt
  die Aufträge der gewählten Konten oder Gruppe, ist nichts gewählt, die aller Konten.
- **Auswahl:** Ein Klick auf ein Konto oder eine Gruppe im Kontenbaum zeigt deren Aufträge.
  Mit ++ctrl++-Klick (Mac: ++cmd++-Klick) nimmst du weitere dazu oder wieder heraus; ein zweiter Klick
  auf das Gewählte hebt die Auswahl auf. In schmalen Fenstern wählst du im Feld über der Liste.
- **Details:** Ein Klick zeigt Empfänger, IBAN, ersten und letzten Termin und die nächsten
  Termine.

![Die Details eines Dauerauftrags mit den nächsten Terminen](../assets/screenshots/auftrag-details-dark.png)

*Die nächsten Termine berechnet MBM aus dem Turnus. Fällt einer auf ein Wochenende oder einen Feiertag, rückt er auf den nächsten Bankarbeitstag; die Bank kann im Einzelfall abweichen.*

## Neuer Auftrag

**Neuer Auftrag** öffnet denselben Dialog wie [Überweisen](ueberweisen.md), mit der Ausführung
**Regelmäßig**, wenn deine Bank Daueraufträge annimmt, sonst **Am Datum**. Ist im Kontenbaum genau ein
Konto gewählt, das neue Aufträge annimmt, ist dieses Konto vorgewählt; unter **Von Konto** wählst du
ein anderes. Unter **An Konto** wird daraus mit einem deiner Konten eine
[Umbuchung](ueberweisen.md#umbuchung), etwa als monatliche Sparrate.

Empfänger, Betrag und Zweck erfasst du wie bei einer Überweisung. Wann die Bank ausführt, wählst du
im Schritt **Prüfen**: Für eine einmalige Zahlung an einem bestimmten Tag **Am Datum**, für einen
Dauerauftrag **Regelmäßig**.

![Ein neuer Dauerauftrag im Schritt Prüfen mit Turnus, Ausführungstag und den nächsten Terminen](../assets/screenshots/auftrag-neu-dark.png)

*Im Schritt Prüfen: Turnus und Ausführungstag bietet MBM nur so an, wie deine Bank sie erlaubt. Darunter stehen die nächsten Termine.*

- **Regelmäßig (Dauerauftrag):** Turnus (monatlich, alle 2 Monate, vierteljährlich, halbjährlich,
  jährlich; wöchentlich nur, wenn deine Bank es anbietet), Ausführungstag (1. bis 30. oder
  Monatsende), erste Ausführung und optional die letzte. Ohne letzte Ausführung läuft der Auftrag
  unbefristet.
- **Am Datum (Terminüberweisung):** ein Tag in der Zukunft, so weit voraus, wie deine Bank es
  zulässt (bei vielen Sparkassen bis zu 360 Tage). Fällt er auf ein Wochenende oder einen
  Feiertag, nennt MBM den Bankarbeitstag, an dem die Bank voraussichtlich ausführt.
- **Echtzeit** ist eine Überweisung, die in Sekunden ankommt; als Auftrag gibt es sie nicht.

Mit dem Senden folgt die Empfängerüberprüfung, wo deine Bank sie verlangt, und dann **Freigeben** in
der Banking-App.

## Ändern

In den Details eines Auftrags öffnet **Ändern** den Dialog mit allen Angaben des Auftrags. Das
Konto bleibt fest. Turnus, Ausführungstag und Termine stehen wie beim neuen Auftrag im Schritt
**Prüfen**. Ändern kannst du nur, was deine Bank erlaubt; was sie sperrt, steht als Text da
(bei Sparkassen etwa der Wechsel zwischen monatlich und wöchentlich). Vor dem Senden zeigt MBM
jedes geänderte Feld mit dem alten und dem neuen Wert.

Die Bank bekommt den vollständigen Auftrag mit den Änderungen. Sie gelten ab der nächsten
Ausführung.

## Löschen

**Löschen …** zeigt den Auftrag noch einmal und fragt nach. Nach „Bei der Bank löschen“ gibst du
den Auftrag in der Banking-App frei. Steht die nächste Ausführung kurz bevor, weist MBM darauf
hin: Die Bank führt sie womöglich noch aus.

!!! info "Wann es nicht geht"
    „Ändern“ und „Löschen“ fehlen, wenn deine Bank es für das Konto nicht über FinTS anbietet,
    den Auftrag ausdrücklich sperrt, ihm keine Auftragsnummer gegeben hat, oder wenn du für das
    Konto keine eigene Bank-Anmeldung hast. Dann geht es nur im Online-Banking.

## Danach

Nach jedem Auftrag ruft MBM die Aufträge des Kontos neu ab, wenn die Bank dafür keine Freigabe
verlangt, sonst bietet das Ergebnis „Aufträge abrufen“ an. Im Verlauf unter
[Überweisen](ueberweisen.md) steht jeder Auftrag mit seiner Art, etwa „Änderung des
Dauerauftrags“.

!!! warning "Ausgang unbekannt"
    Reißt die Verbindung ab, nachdem der Auftrag an die Bank ging, zeigt MBM **„Ausgang
    unbekannt“** und sendet nichts noch einmal. Der neue Abruf klärt es meist: Steht der neue
    Auftrag in der Liste der Bank (oder fehlt der gelöschte), wird daraus „Ausgeführt“. Kann ein gelöschter
    Auftrag inzwischen schon ausgeführt sein, bleibt der Ausgang unbekannt: Dann zeigen die Umsätze, ob die
    Zahlung noch hinausging. Sonst sieh
    bitte im Online-Banking nach, bevor du ihn noch einmal anlegst.

Hat jemand den Auftrag inzwischen anders geändert, etwa im Online-Banking, sendet MBM nichts und
bittet dich, die Aufträge neu abzurufen.

## Aufträge in der Prognose

Die Aufträge gehen als feste Zahlungen in die [Prognose](uebersicht.md#prognose) ein, die gestrichelte Linie
im Saldoverlauf der Übersicht, und stehen in der Karte „Demnächst“. Ein Auftrag an ein eigenes Konto, etwa die
Sparrate aufs Tagesgeld, senkt den Saldo des einen Kontos und erhöht den des anderen; im Saldo
aller Konten ändert er nichts.
