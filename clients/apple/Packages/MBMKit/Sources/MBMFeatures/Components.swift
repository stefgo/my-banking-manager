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
