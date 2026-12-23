<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Überweisung abbrechen: letzte Nachfrage bei der Bank, mögliche Ergebnisse, dauert einige Sekunden (Anleitung Überweisen; operations.md, Überweisungen; kein Bild)
- Buchung oder Auftragsliste berichtigt abgebrochene, abgelehnte und nicht gesendete Überweisungen (Anleitung Überweisen; operations.md, Überweisungen; kein Bild)
- Löschung ohne Antwort: Ausgang bleibt unbekannt, wenn der Auftrag schon ausgeführt sein kann (Anleitung Aufträge; kein Bild)
- Benutzer entfernen: abgelehnt, solange eine Überweisung von ihm läuft (Anleitung Benutzer; kein Bild)
- Ausgang unbekannt auch bei Neustart nach bestätigter Namensabweichung und bei widersprüchlicher Antwort der Bank (operations.md, Überweisungen; kein Bild)
- Konfiguration: Start bricht bei unbekannten Schlüsseln, leeren Listen und falschen Ja/Nein-Werten ab; Werte von MBM_TRUST_PROXY; Warnung bei unbekannten Variablen (konfiguration.md; kein Bild)
- Passkeys: Grenze offener Anfragen je Adresse und Sitzung (operations.md, Anmeldung; sicherheit.md; kein Bild)
- Abgelehnte gespeicherte PIN geht nicht erneut an die Bank, bis sie neu eingetragen ist (Anleitung Bankzugänge; kein Bild)
- Updates: Kopie vor dem Update bleibt bis zum Gelingen, Meldungen bei gescheitertem Update und neuerer Datenbank, Rückkehr zu 0.13.0 oder älter (operations.md, Kopie vor dem Update; updates.md; kein Bild)
- Migrationen: Vermerk in derselben Transaktion, Merker user_version, synchronous = FULL, durable.ts (development.md; kein Bild)
- Abruf: Hinweise auf nicht lesbare Umsätze, unvollständige Antworten und Konten in Fremdwährung; „Nur Euro“ gilt für alle Zugänge, Konten in anderer Währung stehen als „Nicht unterstützt“ in der Liste (guide/konten.md, Anleitung Bankzugänge; kein Bild)
- Zeitzone der Images Europe/Berlin, änderbar mit TZ (operations.md; kein Bild)
- Konnektoren: Felder unreadable und incomplete, 500 Seiten bei FinTS, Tage außerhalb des Kalenders (development.md; kein Bild)
- Speicherbedarf: Zwischenspeicher der Datenbank bis 128 MB, wächst mit den gelesenen Daten (operations.md; kein Bild)
- cache_size, Umsatzliste ohne Suchtext zählt und summiert in SQL (development.md; kein Bild)
- Hinweis „Keine Verbindung zum Server“ mit „Erneut versuchen“, Eingaben bleiben stehen (Anleitung Web-Client; kein Bild)
- Verbindungszustand des Web-Clients: serverConnection.ts, socket.ts (development.md; kein Bild)
- Schlüssel im Speicher: was MBM beim Sperren und nach der Anmeldung überschreibt; Grenze: Passwörter, PINs und Wiederherstellungsschlüssel als Text sowie entschlüsselte Datenbankseiten (sicherheit.md; kein Bild)
- Passkeys: Der Zähler wird nicht geprüft, ein kopierter Hardware-Schlüssel fiele nicht auf (sicherheit.md; kein Bild)
- Antworten der Banken höchstens 20 MB, bei FinTS 100 MB je Verbindung; FinTS-Adressen im eigenen Netz nur mit MBM_FINTS_PRIVATE_ADDRESSES=1 (konfiguration.md, operations.md; kein Bild)
- Schwärzung im Log auf fünf Ebenen, logRedact.ts (development.md; kein Bild)
- Wöchentlicher Workflow audit.yml, Wartezeit für Action-Updates (development.md; kein Bild)
- iPhone-App: Sperre von Sitzung und Server leert die Bankdaten, die Darstellung bleibt (guide/ios-app.md, development.md; kein Bild)
