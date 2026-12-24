import MBMCore
import MBMDesign
import SwiftUI

/**
 * Locked session or locked server: the password opens it, as in the web client. With a password kept
 * behind Face ID, Face ID opens it.
 */
struct UnlockView: View {
    enum Kind { case session, server }

    @Environment(AppSession.self) private var session
    let kind: Kind
    @State private var password = ""
    @State private var code = ""
    @State private var needsCode = false
    @State private var error: String?
    @State private var busy = false
    @State private var remember = false
    @State private var confirmForget = false
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            PageForm {
                Section {
                    StateView(
                        symbol: kind == .server ? "lock.shield" : "lock",
                        title: kind == .server ? "Server gesperrt" : "Sitzung gesperrt",
                        text: kind == .server
                            ? "Die Datenbank auf \(session.serverHost ?? "dem Server") ist zu. Dein Passwort öffnet sie."
                            : "Nach einer Weile ohne Eingabe sperrt sich die Sitzung. Dein Passwort öffnet sie wieder.",
                        compact: true
                    ) {}
                        .frame(maxWidth: .infinity)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
                if session.passwordUnlock {
                    Section {
                        Button("Mit \(Biometry.name) entsperren", systemImage: Biometry.symbol) {
                            Task { await session.unlockWithStoredPassword() }
                        }
                    }
                }
                Section {
                    LabeledContent("Benutzer", value: session.userName ?? "–")
                    SecureField("Passwort", text: $password)
                        .textContentType(.password)
                        .focused($focused)
                        .submitLabel(.go)
                        .onSubmit { Task { await unlock() } }
                    if needsCode {
                        TextField("Code aus der Authenticator-App", text: $code)
                            .keyboard(.digits)
                            .textContentType(.oneTimeCode)
                    }
                    if !session.passwordUnlock, session.biometryAvailable {
                        Toggle("Mit \(Biometry.name) entsperren", isOn: $remember)
                    }
                } footer: {
                    if let notice = session.unlockNotice {
                        Text(notice).foregroundStyle(Palette.negative)
                    } else if remember {
                        Text("Das Passwort bleibt nur auf diesem \(ThisDevice.name), im Schlüsselbund, und nur \(Biometry.name) gibt es frei.")
                    }
                }
                Section {
                    MainActionRow(title: busy ? "Wird geprüft …" : "Entsperren", symbol: "lock.open") { Task { await unlock() } }
                        .disabled(busy || password.isEmpty || (needsCode && code.count < 6))
                }
                Section {
                    Button("Gerät entkoppeln", role: .destructive) { confirmForget = true }.foregroundStyle(Palette.negative)
                }
            }
            .compactSections()
            .contentMargins(.top, 0, for: .scrollContent)
            .narrowForm()
            .errorAlert($error)
            .confirmationDialog("Dieses \(ThisDevice.name) abmelden und Zugang löschen?", isPresented: $confirmForget, titleVisibility: .visible) {
                Button("Entkoppeln", role: .destructive) { Task { await session.unpair() } }
            }
            .onAppear { focused = !session.passwordUnlock }
            .task { await session.unlockWithStoredPassword(auto: true) }
        }
    }

    private func unlock() async {
        guard !password.isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            let outcome = try await session.unlock(password: password, code: needsCode ? code : nil, remember: remember)
            if outcome == .codeRequired {
                needsCode = true
            } else {
                password = ""
                code = ""
            }
        } catch {
            password = ""
            self.error = error.localizedDescription
        }
    }
}
