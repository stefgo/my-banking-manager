import MBMCore
import MBMDesign
import SwiftUI

/** The toolbar buttons of every main screen: fetch, hide amounts, menu. */
public struct MainToolbar: ToolbarContent {
    @Environment(AppSession.self) private var session
    @Environment(Router.self) private var router

    public init() {}

    public var body: some ToolbarContent {
        ToolbarItem(placement: .leadingEdge) {
            Button {
                withAnimation { session.amountsHidden.toggle() }
            } label: {
                Image(systemName: session.amountsHidden ? "eye.slash" : "eye")
            }
            .accessibilityLabel(session.amountsHidden ? "Beträge einblenden" : "Beträge ausblenden")
        }
        ToolbarItemGroup(placement: .trailingEdge) {
            Button {
                router.sheet = .sync
            } label: {
                if session.data.runningSync {
                    ProgressView()
                } else {
                    Image(systemName: "arrow.triangle.2.circlepath")
                }
            }
            .accessibilityLabel("Abrufen")
            Button {
                router.sheet = .device
            } label: {
                Image(systemName: session.connected ? "person.crop.circle" : "person.crop.circle.badge.exclamationmark")
            }
            .accessibilityLabel("Gerät und Verbindung")
        }
    }
}

extension View {
    /** Shows an error of the server in an alert; locks lead to their screens (AppSession.handle). */
    func errorAlert(_ error: Binding<String?>) -> some View {
        alert("Fehler", isPresented: Binding(get: { error.wrappedValue != nil }, set: { if !$0 { error.wrappedValue = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(error.wrappedValue ?? "")
        }
    }

    /** Shows why a started fetch of orders failed: the bank answers long after the call that started it. */
    func reportsOrderFailures(of runs: Binding<Set<String>>, in error: Binding<String?>) -> some View {
        modifier(OrderFailures(runs: runs, error: error))
    }
}

/**
 * Runs what connects to a server at once, or, if the connection would not be encrypted (HTTP), only after the
 * user agreed to that.
 */
struct UnencryptedGuard {
    /** What waits for the user's answer. */
    fileprivate var waiting: (() -> Void)?

    mutating func connect(to server: URL, _ action: @escaping () -> Void) {
        if PairingLink.isUnencrypted(server) { waiting = action } else { action() }
    }
}

extension View {
    /** Asks before an unencrypted connection; see UnencryptedGuard. */
    func asksBeforeUnencrypted(_ guarded: Binding<UnencryptedGuard>) -> some View {
        alert("Verbindung nicht verschlüsselt", isPresented: Binding(get: { guarded.wrappedValue.waiting != nil }, set: { if !$0 { guarded.wrappedValue.waiting = nil } }), presenting: guarded.wrappedValue.waiting) { action in
            Button("Trotzdem verbinden", role: .destructive, action: action)
            Button("Abbrechen", role: .cancel) {}
        } message: { _ in
            Text("Die Adresse beginnt mit http://. Wer im selben Netz mitliest, sieht dein Passwort, den Zugang dieses Geräts und deine Bankdaten. Besser ist eine Adresse mit https://.")
        }
    }
}

private struct OrderFailures: ViewModifier {
    @Environment(AppSession.self) private var session
    @Binding var runs: Set<String>
    @Binding var error: String?

    private var failed: [SyncRun] { session.data.syncRuns.filter { runs.contains($0.id) && $0.ordersFailure != nil } }

    func body(content: Content) -> some View {
        content.onChange(of: failed.map(\.id)) {
            let new = failed
            guard !new.isEmpty else { return }
            runs.subtract(new.map(\.id))
            // Several bank accesses may fail one after the other: a later one joins the open alert
            error = ([error] + new.map { "\($0.connectionName): \($0.ordersFailure ?? "")" }).compactMap(\.self).joined(separator: "\n")
        }
    }
}

extension AppSession {
    /** Runs a call of a view; a lock goes to its screen, any other error comes back as text. */
    func perform(_ call: (MBMService) async throws -> Void) async -> String? {
        guard let service else { return nil }
        do {
            try await call(service)
            return nil
        } catch {
            return message(for: error)
        }
    }

    /** The text to show for an error; nil for a lock, which goes to its screen. */
    func message(for error: Error) -> String? {
        handle(error)
        switch error {
        case APIError.sessionLocked, APIError.serverLocked, APIError.signedOut: return nil
        default: return error.localizedDescription
        }
    }
}

/** Texts and values several screens show. */
enum AppNotice {
    /** The server is older than the app (AppAPI.Fit.serverOlder). */
    static let serverOlder = "Der Server ist älter als die App. Manches geht erst nach einem Update des Servers."

    /** Version of this build of the app: that of the repository, betas included (build phase "Version aus package.json"). */
    static var appVersion: String {
        let info = Bundle.main.infoDictionary ?? [:]
        return info["MBMVersion"] as? String ?? info["CFBundleShortVersionString"] as? String ?? "–"
    }
}
