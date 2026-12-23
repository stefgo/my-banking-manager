import MBMCore
import MBMDesign
import SwiftUI

/**
 * First start: pair with the QR code of the web client, type address and code, or sign in. A scanned
 * code shows its server address first; the app connects only when it is confirmed.
 */
struct PairingView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.qrScanner) private var scanner
    @State private var scanning = false
    /** What the scanner brought back; handled once its sheet is gone, so an alert can show. */
    @State private var scan: ScanOutcome?
    /** The scanned link, waiting to be confirmed. */
    @State private var found: PairingLink?
    @State private var error: String?
    @State private var busy = false
    @State private var unencrypted = UnencryptedGuard()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 28) {
                    if let found {
                        confirm(found)
                    } else {
                        start
                    }
                    if busy { ProgressView("Kopple …") }
                }
                .frame(maxWidth: .infinity)
                .padding(.bottom, 32)
            }
            .pageBackground()
            .sheet(isPresented: $scanning, onDismiss: scanned) {
                scanner?.view { outcome in
                    scan = outcome
                    scanning = false
                }
                .ignoresSafeArea()
            }
            .errorAlert($error)
            .asksBeforeUnencrypted($unencrypted)
        }
    }

    private var canScan: Bool { scanner?.isSupported ?? false }

    private var start: some View {
        Group {
            StateView(
                symbol: "qrcode.viewfinder",
                title: "iPhone mit MBM koppeln",
                text: "Im Web-Client unter Einstellungen → Profil → App koppeln einen QR-Code erzeugen und hier scannen."
            ) {
                Button {
                    scanning = true
                } label: {
                    Label("QR-Code scannen", systemImage: "camera.viewfinder")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
                .disabled(!canScan || busy)
                if !canScan {
                    Text("Auf diesem Gerät gibt es keinen Scanner. Gib Adresse und Code von Hand ein.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            VStack(spacing: 12) {
                NavigationLink("Adresse und Code eingeben") { ManualPairingView() }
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
                unencrypted.connect(to: link.server) { Task { await pair(link) } }
            } label: {
                Text("Koppeln").frame(maxWidth: .infinity)
            }
            .buttonStyle(.glassProminent)
            .controlSize(.large)
            .disabled(busy)
            VStack(spacing: 12) {
                NavigationLink("Adresse ändern") {
                    ManualPairingView(link)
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
    @State private var code: String
    /** What the QR code brought, unless another code is typed. */
    private let scanned: PairingLink.Secret?
    @State private var error: String?
    @State private var busy = false
    @State private var unencrypted = UnencryptedGuard()

    /** Empty, or filled from a scanned QR code whose address is to be changed. */
    init(_ link: PairingLink? = nil) {
        scanned = link?.secret
        _server = State(initialValue: link?.server.absoluteString ?? "")
        _code = State(initialValue: link?.secret.text ?? "")
    }

    var body: some View {
        PageForm {
            Section {
                TextField("https://mbm.example.de", text: $server)
                    .keyboard(.url)
                    .textContentType(.URL)
                    .capitalization(.never)
                    .autocorrectionDisabled()
            } header: {
                Text("Server-Adresse")
            }
            Section {
                SecureField("Kopplungscode", text: $code)
                    .capitalization(.never)
                    .autocorrectionDisabled()
            } header: {
                Text("Kopplungscode")
            } footer: {
                Text("Der Code steht im Web-Client unter dem QR-Code. Er gilt fünf Minuten und für ein Gerät. Den Zugang, den die App dafür bekommt, bewahrt sie im Schlüsselbund dieses iPhones auf, geschützt mit Face ID.")
            }
            Section {
                Button {
                    start()
                } label: {
                    if busy { ProgressView() } else { Text("Koppeln") }
                }
                .disabled(busy || server.isEmpty || code.isEmpty)
            }
        }
        .navigationTitle("Von Hand koppeln")
        .errorAlert($error)
        .asksBeforeUnencrypted($unencrypted)
    }

    private func start() {
        guard let url = PairingLink.origin(server) else {
            error = "Bitte eine Adresse wie https://mbm.example.de eingeben, ohne Pfad."
            return
        }
        unencrypted.connect(to: url) { Task { await pair(url) } }
    }

    private func pair(_ url: URL) async {
        busy = true
        defer { busy = false }
        let text = code.trimmingCharacters(in: .whitespacesAndNewlines)
        let secret = scanned.flatMap { $0.text == text ? $0 : nil } ?? .code(text)
        do {
            try await session.pair(PairingLink(server: url, secret: secret))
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
    /** The address the user chose to connect to, asked about if it is unencrypted. */
    @State private var agreed: URL?
    @State private var remember = false
    @State private var error: String?
    @State private var busy = false
    @State private var unencrypted = UnencryptedGuard()

    var body: some View {
        PageForm {
            Section("Server-Adresse") {
                TextField("https://mbm.example.de", text: $server)
                    .keyboard(.url)
                    .textContentType(.URL)
                    .capitalization(.never)
                    .autocorrectionDisabled()
            }
            Section {
                TextField("Name", text: $name)
                    .textContentType(.username)
                    .capitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Passwort", text: $password)
                    .textContentType(.password)
                if needsCode {
                    TextField("Code aus der Authenticator-App", text: $code)
                        .keyboard(.digits)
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
                    start()
                } label: {
                    if busy { ProgressView() } else { Text("Anmelden") }
                }
                .disabled(busy || server.isEmpty || name.isEmpty || password.isEmpty || (needsCode && code.count < 6))
            } footer: {
                Text("Danach steht dieses iPhone im Web-Client unter „Meine Geräte“. Dort kannst du es abmelden.")
            }
        }
        .navigationTitle("Anmelden")
        .errorAlert($error)
        .asksBeforeUnencrypted($unencrypted)
    }

    private func start() {
        guard let url = PairingLink.origin(server) else {
            error = "Bitte eine Adresse wie https://mbm.example.de eingeben, ohne Pfad."
            return
        }
        // Agreed to for the password already: not again for the code or after a typing error
        if url == agreed { Task { await signIn(url) } } else {
            unencrypted.connect(to: url) {
                agreed = url
                Task { await signIn(url) }
            }
        }
    }

    private func signIn(_ url: URL) async {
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
