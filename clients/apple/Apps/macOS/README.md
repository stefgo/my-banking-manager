# Platz für die Mac-App

Hier liegt noch kein Code, und das Projekt hat kein Ziel dafür.

Hierher kommt nur die Hülle der Mac-App: Einstieg, Fenster, Menüs mit Tastaturkürzeln und die Brücken zu
AppKit. Modelle, Regeln, Farben und Ansichten kommen aus `Packages/MBMKit`. Das Paket baut für macOS schon
heute mit, weil `swift test` auf dem Mac läuft.

- Der `Router` aus `MBMCore` sagt, was offen ist; die Hülle macht daraus Spalten und Fenster.
- `AppSession` bekommt die Geräteklasse `.macos`. Der Server kennt sie schon.
- Unterschiede in einzelnen Ansichten stehen nur in `MBMFeatures/Platform.swift`.

Vorher zu klären:

- **Signatur:** Ad hoc signiert verweigert macOS den Schlüsselbund, den `KeychainStore` nutzt (Fehler
  `-34018`). Die App braucht wohl eine Signatur mit Team; ob eine kostenlose Apple-ID genügt, ist offen.
- **Texte:** Einige nennen „iPhone“ und „Face ID“. Auf dem Mac heißt es Mac und Touch ID.
- **Koppeln:** Ohne QR-Scanner bleiben Adresse mit Token oder die Anmeldung mit Passwort.
