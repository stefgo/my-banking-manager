# Platz für das iPad-Layout

Hier liegt noch kein Code. Auf dem iPad zeigt die App bis dahin dasselbe wie auf dem iPhone
(`../iPhone/MainView.swift`), nur die Karten der Übersicht stehen dort in zwei Spalten.

Hierher kommt nur, was das iPad anders macht: Seitenleiste und Spalten statt Tabs, Tastaturkürzel,
mehrere Fenster. Es bleibt ein Ziel und eine App; `MBMApp.swift` wählt das Layout.

- Die Ansichten kommen fertig aus `MBMFeatures`. Fehlt dort etwas, wird es dort ergänzt, nicht kopiert.
- Der `Router` aus `MBMCore` sagt, was offen ist. Das Layout macht daraus Spalten statt eines Stapels.
- Was mehrere Fenster getrennt haben sollen, braucht je Fenster einen eigenen `Router`.

Diese Datei ist im Projekt vom Ziel „MBM“ ausgenommen und kommt nicht in die App. Neue Swift-Dateien in
diesem Ordner gehören von selbst dazu.
