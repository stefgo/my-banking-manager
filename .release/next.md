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
