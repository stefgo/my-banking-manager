import MBMCore
import MBMDesign
import SwiftUI
import VisionKit

/**
 * First start: pair with the QR code of the web client, type address and token, or sign in. A scanned
 * code shows its server address first; the app connects only when it is confirmed.
 */
struct PairingView: View {
    @Environment(AppSession.self) private var session
    @State private var scanning = false
    /** What the scanner brought back; handled once its sheet is gone, so an alert can show. */
    @State private var scan: ScanOutcome?
    /** The scanned link, waiting to be confirmed. */
    @State private var found: PairingLink?
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 28) {
                    if let found {
                        confirm(found)
                    } else {
                        start
                    }
                    if busy { ProgressView("Prüfe den Token …") }
                }
                .frame(maxWidth: .infinity)
                .padding(.bottom, 32)
            }
            .pageBackground()
            .sheet(isPresented: $scanning, onDismiss: scanned) {
                QRScannerView { outcome in
                    scan = outcome
                    scanning = false
                }
                .ignoresSafeArea()
            }
            .errorAlert($error)
        }
    }

    private var start: some View {
        Group {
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
        }
    }

    private func confirm(_ link: PairingLink) -> some View {
        StateView(
            symbol: "server.rack",
            title: "Mit diesem Server koppeln?",
            text: "Der QR-Code nennt diese Adresse. Das iPhone muss sie erreichen können, ohne VPN also nur eine öffentliche."
        ) {
            Text(link.server.absoluteString)
                .font(.body.monospaced())
                .multilineTextAlignment(.center)
                .textSelection(.enabled)
            Button {
                Task { await pair(link) }
            } label: {
                Text("Koppeln").frame(maxWidth: .infinity)
            }
            .buttonStyle(.glassProminent)
            .controlSize(.large)
            .disabled(busy)
            VStack(spacing: 12) {
                NavigationLink("Adresse ändern") {
                    ManualPairingView(server: link.server.absoluteString, token: link.token)
                }
                Button("Abbrechen") { found = nil }
            }
            .buttonStyle(.glass)
            .disabled(busy)
        }
    }

    private func scanned() {
        guard let outcome = scan else { return }
        scan = nil
        switch outcome {
        case let .failed(message):
            error = message
        case let .code(text):
            guard let link = PairingLink(text) else {
                error = "Das ist kein QR-Code zum Koppeln von MBM."
                return
            }
            found = link
        }
    }

    private func pair(_ link: PairingLink) async {
        busy = true
        defer { busy = false }
        do {
            try await session.pair(link)
        } catch APIError.unreachable(let reason) {
            error = "\(link.server.absoluteString) ist von diesem iPhone aus nicht erreichbar. \(reason)\n\nStimmt die Adresse nicht, wähle „Adresse ändern“."
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct ManualPairingView: View {
    @Environment(AppSession.self) private var session
    @State private var server: String
    @State private var token: String
    @State private var error: String?
    @State private var busy = false

    /** Empty, or filled from a scanned QR code whose address is to be changed. */
    init(server: String = "", token: String = "") {
        _server = State(initialValue: server)
        _token = State(initialValue: token)
    }

    var body: some View {
        PageForm {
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
    @State private var remember = false
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        PageForm {
            Section("Server-Adresse") {
                TextField("https://mbm.example.de", text: $server)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            Section {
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
                if session.biometryAvailable {
                    Toggle("Mit Face ID entsperren", isOn: $remember)
                }
            } header: {
                Text("Anmeldung")
            } footer: {
                if remember {
                    Text("Das Passwort bleibt nur auf diesem iPhone, im Schlüsselbund, und nur Face ID gibt es frei. Damit öffnet die App auch eine gesperrte Sitzung und einen gesperrten Server.")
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
            let outcome = try await session.signIn(server: url, name: name.trimmingCharacters(in: .whitespaces), password: password, code: needsCode ? code : nil, remember: remember)
            if outcome == .codeRequired { needsCode = true }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

enum ScanOutcome: Equatable {
    case code(String)
    case failed(String)
}

/**
 * The camera, looking for a QR code (VisionKit); the first one ends the scan. Scanning starts once the
 * scanner is on screen; if it cannot start, the scan ends with the reason.
 */
struct QRScannerView: UIViewControllerRepresentable {
    let done: (ScanOutcome) -> Void

    func makeUIViewController(context: Context) -> ScannerHost {
        ScannerHost(done: done)
    }

    func updateUIViewController(_ controller: ScannerHost, context: Context) {}

    final class ScannerHost: UIViewController, DataScannerViewControllerDelegate {
        private let done: (ScanOutcome) -> Void
        private let scanner = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            qualityLevel: .balanced,
            isHighlightingEnabled: true
        )
        private var finished = false

        init(done: @escaping (ScanOutcome) -> Void) {
            self.done = done
            super.init(nibName: nil, bundle: nil)
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

        override func viewDidLoad() {
            super.viewDidLoad()
            scanner.delegate = self
            addChild(scanner)
            scanner.view.frame = view.bounds
            scanner.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(scanner.view)
            scanner.didMove(toParent: self)
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            guard !finished, !scanner.isScanning else { return }
            guard DataScannerViewController.isAvailable else {
                finish(.failed("MBM hat keinen Zugriff auf die Kamera. Erlaube ihn in den Einstellungen unter Apps → MBM, oder gib Adresse und Token von Hand ein."))
                return
            }
            do {
                try scanner.startScanning()
            } catch {
                finish(.failed("Die Kamera ließ sich nicht starten. Gib Adresse und Token von Hand ein."))
            }
        }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in items {
                if case let .barcode(code) = item, let text = code.payloadStringValue {
                    finish(.code(text))
                    return
                }
            }
        }

        private func finish(_ outcome: ScanOutcome) {
            guard !finished else { return }
            finished = true
            scanner.stopScanning()
            done(outcome)
        }
    }
}
