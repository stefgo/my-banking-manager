import MBMCore
import MBMDesign
import SwiftUI

/** A strip above the tab bar while a fetch runs or waits for the approval. */
public struct SyncAccessory: View {
    @Environment(AppSession.self) private var session
    private let open: () -> Void

    public init(open: @escaping () -> Void) {
        self.open = open
    }

    public var body: some View {
        Button(action: open) {
            HStack(spacing: 10) {
                if session.data.syncRuns.contains(where: \.needsAttention) {
                    Image(systemName: "iphone.radiowaves.left.and.right").foregroundStyle(Palette.iris)
                        .symbolEffect(.pulse)
                    Text("Bitte in der TAN-App freigeben").lineLimit(1)
                } else {
                    ProgressView()
                    Text("Wird abgerufen …")
                }
                Spacer()
            }
            .padding(.horizontal)
        }
        .tint(.primary)
    }
}

/** Fetch from the banks: all, or what runs now with its state, TAN and errors. */
struct SyncView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var error: String?
    @State private var tans: [String: String] = [:]

    var body: some View {
        NavigationStack {
            PageList {
                Section {
                    MainActionRow(title: session.data.runningSync ? "Wird abgerufen …" : "Alle abrufen", symbol: "arrow.triangle.2.circlepath") {
                        Task { error = await session.perform { _ in try await session.data.startSync(.all) } }
                    }
                    .disabled(session.data.runningSync)
                } footer: {
                    Text("Holt Salden und Umsätze aller Konten, die deine Bank-Anmeldungen erreichen und für „Alle abrufen“ eingestellt sind. Ein einzelnes Konto rufst du in seinen Umsätzen oben rechts ab oder in der Kontenliste mit einem Wisch nach rechts.")
                }
                if !session.data.syncRuns.isEmpty {
                    Section("Abrufe") {
                        ForEach(session.data.syncRuns) { run in
                            RunRow(run: run, tan: binding(run.id)) {
                                Task { error = await session.perform { _ = try await $0.syncTan(runId: run.id, tan: tans[run.id] ?? "") } }
                            } cancel: {
                                Task { error = await session.perform { try await $0.cancelSync(runId: run.id) } }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Abrufen")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Fertig") { dismiss() } }
            }
            .errorAlert($error)
        }
    }

    private func binding(_ id: String) -> Binding<String> {
        Binding(get: { tans[id] ?? "" }, set: { tans[id] = $0 })
    }
}

private struct RunRow: View {
    let run: SyncRun
    @Binding var tan: String
    let submit: () -> Void
    let cancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(run.connectionName).font(.headline)
                Spacer()
                status
            }
            if let challenge = run.challenge, run.status.known == .approval {
                Text(challenge.text).font(.callout)
                if challenge.decoupled {
                    Label("Wartet auf die Freigabe in der App deiner Bank", systemImage: "iphone.radiowaves.left.and.right")
                        .font(.footnote)
                        .foregroundStyle(Palette.muted)
                        .symbolEffect(.pulse)
                } else {
                    HStack {
                        TextField("TAN", text: $tan)
                            .textContentType(.oneTimeCode)
                            .capitalization(.never)
                        Button("Senden", action: submit).disabled(tan.isEmpty)
                    }
                }
            }
            if run.status.known == .done {
                Text(run.ordersOnly ? "Aufträge abgerufen" : run.newTransactions == 1 ? "1 neuer Umsatz" : "\(run.newTransactions) neue Umsätze")
                    .font(.footnote).foregroundStyle(Palette.muted)
            }
            if let message = run.message ?? run.ordersMessage, run.status.known == .error || run.ordersMessage != nil {
                Text(message).font(.footnote).foregroundStyle(run.status.known == .error ? Palette.negative : Palette.muted)
            }
            ForEach(run.notes, id: \.self) { Text($0).font(.footnote).foregroundStyle(Palette.muted) }
            if run.isActive {
                Button("Abbrechen", role: .destructive, action: cancel).font(.footnote)
            }
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder private var status: some View {
        switch run.status.known {
        case .running, nil: ProgressView()
        case .approval: Image(systemName: "hand.raised").foregroundStyle(Palette.iris)
        case .done: Image(systemName: "checkmark.circle.fill").foregroundStyle(Palette.positive)
        case .error: Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Palette.negative)
        }
    }
}

private extension Theme {
    /** As the web client names them (THEME_LABELS). */
    var label: String {
        switch self {
        case .system: "Wie System"
        case .dark: "Dunkel"
        case .light: "Hell"
        }
    }
}

/** This device: user, server, connection; appearance; closed accounts; Face ID for the password; lock the app or unpair it. */
struct DeviceView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var confirmUnpair = false
    @State private var askPassword = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            PageList {
                Section {
                    LabeledContent("Benutzer", value: session.userName ?? "–")
                    LabeledContent("Server", value: session.serverHost ?? "–")
                    LabeledContent("Version", value: "App \(AppNotice.appVersion) · Server \(session.serverVersion ?? "–")")
                    LabeledContent("Verbindung") {
                        // Text with an inline symbol, not Label: a Label gets the taller icon row of the list.
                        Text("\(Image(systemName: session.connected ? "dot.radiowaves.left.and.right" : "wifi.slash")) \(session.connected ? "Live" : "Unterbrochen")")
                            .foregroundStyle(session.connected ? Palette.positive : Palette.muted)
                    }
                    if let minutes = session.me?.sessionIdleMinutes, minutes > 0 {
                        LabeledContent("Sperre nach", value: "\(minutes) Minuten ohne Eingabe")
                    }
                } footer: {
                    if session.serverOlder { Text(AppNotice.serverOlder) }
                }
                if let theme = session.data.profile?.settings.theme {
                    Section {
                        // A Darstellung this app does not know yet selects nothing.
                        Picker("Darstellung", selection: Binding<Theme?>(
                            get: { theme.known },
                            set: { new in
                                guard let new else { return }
                                Task { error = await session.perform { _ in try await session.data.setTheme(new) } }
                            }
                        )) {
                            ForEach(Theme.allCases, id: \.self) { Text($0.label).tag(Optional($0)) }
                        }
                        .pickerStyle(.segmented)
                    } header: {
                        Text("Darstellung")
                    } footer: {
                        Text("Gilt für alle iPhones und iPads, auf denen du angemeldet bist.")
                    }
                }
                if let showClosed = session.data.profile?.settings.showClosedAccounts {
                    Section {
                        Toggle("Aufgelöste Konten zeigen", isOn: Binding(
                            get: { showClosed },
                            set: { new in Task { error = await session.perform { _ in try await session.data.setShowClosedAccounts(new) } } }
                        ))
                    } header: {
                        Text("Konten")
                    } footer: {
                        Text("Zeigt auch Kontogruppen, in denen alle Konten aufgelöst sind. Gilt für alle iPhones und iPads, auf denen du angemeldet bist.")
                    }
                }
                if session.biometryAvailable || session.passwordUnlock {
                    Section {
                        Toggle("Mit \(Biometry.name) entsperren", isOn: Binding(
                            get: { session.passwordUnlock },
                            set: { on in
                                if on { askPassword = true } else { session.disablePasswordUnlock() }
                            }
                        ))
                    } footer: {
                        Text("\(Biometry.name) öffnet dann auch eine gesperrte Sitzung und einen gesperrten Server. Das Passwort bleibt nur auf diesem \(ThisDevice.name), im Schlüsselbund, und nur \(Biometry.name) gibt es frei.")
                    }
                }
                Section {
                    Button("App sperren", systemImage: "lock") {
                        dismiss()
                        session.lockApp()
                    }
                } footer: {
                    Text("Einrichtung, Bankzugänge, Regeln und weitere Einstellungen findest du im Web-Client.")
                }
                Section {
                    Button("Gerät entkoppeln", systemImage: "iphone.slash", role: .destructive) { confirmUnpair = true }.foregroundStyle(Palette.negative)
                } footer: {
                    Text("Meldet dieses \(ThisDevice.name) beim Server ab und löscht Adresse und Zugang aus dem Schlüsselbund.")
                }
            }
            .navigationTitle("Gerät")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Fertig") { dismiss() } }
            }
            .errorAlert($error)
            .sheet(isPresented: $askPassword) { PasswordUnlockSheet() }
            .confirmationDialog("Dieses \(ThisDevice.name) abmelden?", isPresented: $confirmUnpair, titleVisibility: .visible) {
                Button("Entkoppeln", role: .destructive) {
                    dismiss()
                    Task { await session.unpair() }
                }
            }
        }
    }
}

/** Asks once for the password, checks it with the server and keeps it behind Face ID. */
private struct PasswordUnlockSheet: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            PageForm {
                Section {
                    LabeledContent("Benutzer", value: session.userName ?? "–")
                    SecureField("Passwort", text: $password)
                        .textContentType(.password)
                        .focused($focused)
                        .onSubmit { Task { await enable() } }
                } footer: {
                    Text("MBM prüft das Passwort beim Server und legt es dann im Schlüsselbund dieses \(ThisDevice.name)s ab, nur mit \(Biometry.name) lesbar.")
                }
            }
            .navigationTitle("Mit \(Biometry.name) entsperren")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy {
                        ProgressView()
                    } else {
                        Button("Einschalten") { Task { await enable() } }
                            .disabled(password.isEmpty)
                    }
                }
            }
            .errorAlert($error)
            .onAppear { focused = true }
        }
        .presentationDetents([.medium])
    }

    private func enable() async {
        guard !password.isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            try await session.enablePasswordUnlock(password: password)
            dismiss()
        } catch {
            password = ""
            self.error = error.localizedDescription
        }
    }
}
