<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Kontomenü: „Anzeigename ändern“ statt „Umbenennen“, „Ursprünglichen Namen anzeigen“; kein Umbenennen für alle, Namen dürfen doppelt vorkommen; Name, Symbol und Farbe nur für mich (Seiten zu Konten, Benutzern und Rechten, Regeln, Suche `konto:`; Bilder mit offenem Kontomenü)
- Rechte: „Verwalten“ enthält das Umbenennen nicht mehr (Seite zu Benutzern und Rechten, Bild des Rechtedialogs)
- API: `accountName` in der Antwort von GET /api/accounts, in fixtures.ts schon ergänzt; dort ein Konto mit eigenem Anzeigenamen erwägen
- Regelformular und „Nie auf Kredit“: Hinweis unter der Suche, was `konto:{ausschnitt}` findet; „Zeigen“ fehlt, solange dort ein Name steht (Seiten Regeln und Herkunft von Zahlungen)
- Konto ohne IBAN: Nummer der Bank bleibt nach dem Lösen vom Bankzugang, Regeln finden es weiter (Seiten Konten und Regeln)
- Neue Tabelle account_views: in figures.ts und im Übersichtsbild schon enthalten, Bild noch einmal ansehen
- Regeln: „Gilt für“ kennt nur Konten, Gruppe als Abkürzung, Konten mit Ident daneben; `konto:` mit Ident oder Kennung, ohne Namen und Gruppen, Vorschlag setzt den Ident ein, darunter und in der Liste steht das gemeinte Konto; Beispiele mit `konto:Tagesgeld` u. ä. in kategorien-regeln.md, development.md (Seiten Regeln und Suche, Bilder Regelformular und Regelliste)
- Kopf der Umsatzliste: Konto-ID bei PayPal, Kontonummer statt „Ohne IBAN“ (guide/umsaetze.md, Bild eines PayPal-Kontos; fixtures.ts liefert `bankId`)
- rule_refs ohne group_id: in figures.ts und im Übersichtsbild schon enthalten
- Kontogruppen je Benutzer: Seitenleiste, Gruppenmenü und Infos einer Gruppe für alle, auch Mitglieder; neue Benutzer ohne Gruppen (Seiten Konten, Benutzer und Rechte, Übersicht)
- account_groups mit user_id, account_views mit group_id, accounts ohne group_id: in figures.ts und im Übersichtsbild schon enthalten
- Ident je Konto: Kopf der Umsatzliste (Klick kopiert), Konten am Bankzugang in den Einstellungen, Protokoll mit Name und Ident (Seiten Konten, Umsätze, Protokoll; Bilder mit Kopf eines Kontos, Bankzugänge, einstellungen-protokoll; fixtures.ts schon ergänzt)
