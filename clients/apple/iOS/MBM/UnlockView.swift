import MBMCore
import SwiftUI

/** Locked session or locked server: the password opens it, as in the web client. */
struct UnlockView: View {
    enum Kind { case session, server }

    @Environment(AppSession.self) private var session
    let kind: Kind
    @State private var password = ""
    @State private var code = ""
    @State private var needsCode = false
    @State private var error: String?
    @State private var busy = false
    @State private var confirmForget = false
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    StateView(
                        symbol: kind == .server ? "lock.shield" : "lock",
                        title: kind == .server ? "Server gesperrt" : "Sitzung gesperrt",
                        text: kind == .server
                            ? "Die Datenbank auf \(session.serverHost ?? "dem Server") ist zu. Dein Passwort öffnet sie."
                            : "Nach einer Weile ohne Eingabe sperrt sich die Sitzung. Dein Passwort öffnet sie wieder."
                    ) {}
                        .frame(maxWidth: .infinity)
                        .listRowBackground(Color.clear)
                }
                Section {
                    LabeledContent("Benutzer", value: session.userName ?? "–")
                    SecureField("Passwort", text: $password)
                        .textContentType(.password)
                        .focused($focused)
                        .onSubmit { Task { await unlock() } }
                    if needsCode {
                        TextField("Code aus der Authenticator-App", text: $code)
                            .keyboardType(.numberPad)
                            .textContentType(.oneTimeCode)
                    }
                }
                Section {
                    Button {
                        Task { await unlock() }
                    } label: {
                        if busy { ProgressView() } else { Text("Entsperren") }
                    }
                    .disabled(busy || password.isEmpty || (needsCode && code.count < 6))
                }
                Section {
                    Button("Gerät entkoppeln", role: .destructive) { confirmForget = true }
                }
            }
            .errorAlert($error)
            .confirmationDialog("Dieses iPhone abmelden und Token löschen?", isPresented: $confirmForget, titleVisibility: .visible) {
                Button("Entkoppeln", role: .destructive) { Task { await session.unpair() } }
            }
            .onAppear { focused = true }
        }
    }

    private func unlock() async {
        guard !password.isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            let outcome = try await session.unlock(password: password, code: needsCode ? code : nil)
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
