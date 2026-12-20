import MBMCore
import SwiftUI
import VisionKit

/** First start: pair with the QR code of the web client, type address and token, or sign in. */
struct PairingView: View {
    @Environment(AppSession.self) private var session
    @State private var scanning = false
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 28) {
                    StateView(
                        symbol: "qrcode.viewfinder",
                        title: "iPhone mit MBM koppeln",
                        text: "Im Web-Client unter Einstellungen → Profil → Geräte-Token einen Token erzeugen und den QR-Code hier scannen."
                    ) {
                        Button {
                            scanning = true
                        } label: {
                            Label("QR-Code scannen", systemImage: "camera.viewfinder")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.glassProminent)
                        .controlSize(.large)
                        .disabled(!DataScannerViewController.isSupported || busy)
                        if !DataScannerViewController.isSupported {
                            Text("Auf diesem Gerät gibt es keinen Scanner. Gib Adresse und Token von Hand ein.")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                    }
                    VStack(spacing: 12) {
                        NavigationLink("Adresse und Token eingeben") { ManualPairingView() }
                        NavigationLink("Mit Passwort anmelden") { SignInView() }
                    }
                    .buttonStyle(.glass)
                    if busy { ProgressView("Prüfe den Token …") }
                }
                .frame(maxWidth: .infinity)
                .padding(.bottom, 32)
            }
            .sheet(isPresented: $scanning) {
                QRScannerView { text in
                    scanning = false
                    Task { await pair(text) }
                }
                .ignoresSafeArea()
            }
            .errorAlert($error)
        }
    }

    private func pair(_ text: String) async {
        guard let link = PairingLink(text) else {
            error = "Das ist kein QR-Code zum Koppeln von MBM."
            return
        }
        busy = true
        defer { busy = false }
        do {
            try await session.pair(link)
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct ManualPairingView: View {
    @Environment(AppSession.self) private var session
    @State private var server = ""
    @State private var token = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        Form {
            Section {
                TextField("https://mbm.example.de", text: $server)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            } header: {
                Text("Server-Adresse")
            }
            Section {
                SecureField("Geräte-Token", text: $token)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            } header: {
                Text("Geräte-Token")
            } footer: {
                Text("Den Token zeigt der Web-Client nur einmal, nach dem Erzeugen. Er liegt danach im Schlüsselbund dieses iPhones, geschützt mit Face ID.")
            }
            Section {
                Button {
                    Task { await pair() }
                } label: {
                    if busy { ProgressView() } else { Text("Koppeln") }
                }
                .disabled(busy || server.isEmpty || token.isEmpty)
            }
        }
        .navigationTitle("Von Hand koppeln")
        .errorAlert($error)
    }

    private func pair() async {
        guard let url = PairingLink.origin(server) else {
            error = "Bitte eine Adresse wie https://mbm.example.de eingeben, ohne Pfad."
            return
        }
        busy = true
        defer { busy = false }
        do {
            try await session.pair(PairingLink(server: url, token: token.trimmingCharacters(in: .whitespacesAndNewlines)))
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/** Sign in with name, password and code; the server gives this iPhone a device token of its own. */
struct SignInView: View {
    @Environment(AppSession.self) private var session
    @State private var server = ""
    @State private var name = ""
    @State private var password = ""
    @State private var code = ""
    @State private var needsCode = false
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        Form {
            Section("Server-Adresse") {
                TextField("https://mbm.example.de", text: $server)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            Section("Anmeldung") {
                TextField("Name", text: $name)
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Passwort", text: $password)
                    .textContentType(.password)
                if needsCode {
                    TextField("Code aus der Authenticator-App", text: $code)
                        .keyboardType(.numberPad)
                        .textContentType(.oneTimeCode)
                }
            }
            Section {
                Button {
                    Task { await signIn() }
                } label: {
                    if busy { ProgressView() } else { Text("Anmelden") }
                }
                .disabled(busy || server.isEmpty || name.isEmpty || password.isEmpty || (needsCode && code.count < 6))
            } footer: {
                Text("MBM legt für dieses iPhone ein eigenes Geräte-Token an. Du findest es im Web-Client unter „Meine Geräte“.")
            }
        }
        .navigationTitle("Anmelden")
        .errorAlert($error)
    }

    private func signIn() async {
        guard let url = PairingLink.origin(server) else {
            error = "Bitte eine Adresse wie https://mbm.example.de eingeben, ohne Pfad."
            return
        }
        busy = true
        defer { busy = false }
        do {
            let outcome = try await session.signIn(server: url, name: name.trimmingCharacters(in: .whitespaces), password: password, code: needsCode ? code : nil)
            if outcome == .codeRequired { needsCode = true }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/** The camera, looking for a QR code (VisionKit); the first one ends the scan. */
struct QRScannerView: UIViewControllerRepresentable {
    let found: (String) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let scanner = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            qualityLevel: .balanced,
            isHighlightingEnabled: true
        )
        scanner.delegate = context.coordinator
        try? scanner.startScanning()
        return scanner
    }

    func updateUIViewController(_ controller: DataScannerViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(found: found) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let found: (String) -> Void
        private var done = false

        init(found: @escaping (String) -> Void) {
            self.found = found
        }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            guard !done else { return }
            for item in items {
                if case let .barcode(code) = item, let text = code.payloadStringValue {
                    done = true
                    scanner.stopScanning()
                    found(text)
                    return
                }
            }
        }
    }
}
