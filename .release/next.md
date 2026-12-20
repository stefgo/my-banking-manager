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

- **Konto nach der Überweisung abrufen:** Hat die Bank eine Überweisung ausgeführt, ruft MBM das Konto
  gleich danach ab, für den neuen Saldo und die Buchung. Das gilt für Bankzugänge, die bei **Alle abrufen**
  mitgenommen werden. Einen Zugang, den du daraus herausgenommen hast, etwa weil er bei jedem Abruf eine
  Freigabe verlangt, ruft MBM nicht von selbst ab.

### Geändert

- **Überweisung: Schritte bleiben stehen:** Passt der Überweisungsdialog nicht ganz auf den Bildschirm,
  scrollt nur noch sein Inhalt. Die Schritte **Erfassen – Prüfen – Freigeben** und der Knopf zum Schließen
  bleiben oben sichtbar.
