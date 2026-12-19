<!--
Documentation still to catch up before dev is merged into main (see CLAUDE.md, Dokumentation).

One line per change, starting with "- ": what changed, which page in docs/, which screenshot,
whether fixtures.ts or the diagrams need it. Example:

  * Umsätze: Kopf zeigt den letzten Abruf (guide/umsaetze.md, Bild umsaetze, fixtures.ts)

(written with "- " instead of "* "). The doc pass works through the list and empties it.
.githooks/pre-push refuses a push to main while any line here starts with "- ".
-->
- Handy: Eingabefelder auf Touch-Geräten mit 16 px Schrift (Bild handy-umsaetze, Suchfeld)
- Anmelden mit Passkey: Anmeldeseite mit Knopf „Mit Passkey anmelden“ und Hinweis von außerhalb (guide/einstieg bzw. Anmeldung, Bild anmelden, fixtures.ts status.passkeys)
- Profil → Passkeys: Liste, Hinzufügen (Passwort + Code, zwei Abfragen des Geräts), Umbenennen, Entfernen; zwei Passkeys empfehlen, PRF-Voraussetzung, Hinweis auf synchronisierte Passkeys (guide/einstellungen, Bild einstellungen-profil, fixtures.ts listPasskeys)
- Bestätigen mit Passkey statt Passwort/Code in Dialogen (Überweisung, Geräte-Token, Benutzer anlegen, Passwort zurücksetzen, Wiederherstellungsschlüssel, Protokoll-Aufbewahrung) (guide/einstellungen, guide/ueberweisen)
- System → „Diese Verbindung“ (Adresse, intern/extern) (guide/einstellungen, Bild einstellungen-system)
- Sicherheit: Schlüssel-Einträge je Passkey (PRF → HKDF), rpId = Hostname, HTTPS nötig, Passkeys fallen bei Passwort- oder Authenticator-Reset durch andere und Wiederherstellung weg (sicherheit.md, Diagramm datenbank-schluessel in figures.ts)
- Konfiguration: passwordNetworks, passkeyRpId mit Umgebungsvariablen, Beispiel für Traefik (zwei Router, ein Hostname, trustProxy mit Proxy-Adresse, Split-DNS ohne AAAA; Grenzen: NAT-Loopback, userland-proxy, Tunnel) (konfiguration.md, operations.md)
- Überweisen: „An Konto“ mit „Überweisung“ (vorgewählt) und den eigenen Bankkonten in Reihenfolge der Kontoübersicht, nur mit IBAN; Umbuchung mit vorbelegtem Empfänger; keine Hinweise mehr unter „Ausführung“ (guide/ueberweisen, Bilder ueberweisen*, fixtures.ts: Konten mit owner)
- Konten: Kontoinhaber aus der Bank (accounts.owner, Migration 0056), API-Antwort GET /api/accounts mit owner (fixtures.ts)
- Überweisen: Ausführung (Sofort/Echtzeit/Am Datum/Regelmäßig mit Datum bzw. Rhythmus) und PIN im Schritt „Prüfen“; „Von Konto“ immer als Auswahl, vorgewählt nach Einstieg (guide/ueberweisen, guide/auftraege, Bilder ueberweisen*)
