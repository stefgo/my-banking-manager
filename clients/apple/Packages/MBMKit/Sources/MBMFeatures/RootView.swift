import MBMCore
import MBMDesign
import SwiftUI

/** One screen per state of the session (AppSession.Phase), like the web client's own views per state. */
public struct RootView<Main: View>: View {
    @Environment(AppSession.self) private var session
    private let main: Main

    /** `main`: the open app, laid out for its platform. */
    public init(@ViewBuilder main: () -> Main) { self.main = main() }

    public var body: some View {
        Group {
            if case .ready = session.phase {
                main
            } else {
                state
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .pageBackground()
            }
        }
        .animation(.default, value: session.phase)
    }

    /** Every phase but ready: one screen each. */
    @ViewBuilder private var state: some View {
        switch session.phase {
        case .starting:
            LoadingState()
        case .unpaired:
            PairingView()
        case .appLocked:
            AppLockView()
        case .connecting:
            StateView(symbol: "antenna.radiowaves.left.and.right", title: "Verbinde mit dem Server …") { ProgressView().controlSize(.large) }
        case .serverLocked:
            UnlockView(kind: .server)
        case .sessionLocked:
            UnlockView(kind: .session)
        case .signedOut:
            SignedOutView()
        case let .failed(message):
            FailedView(message: message)
        case .appOutdated:
            AppOutdatedView()
        case .ready:
            EmptyView()
        }
    }
}

struct AppLockView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        StateView(symbol: Biometry.symbol, title: "MBM ist gesperrt", text: "Entsperre mit \(Biometry.name) oder dem Gerätecode.") {
            Button { Task { await session.unlockApp() } } label: { Text("Entsperren").frame(maxWidth: .infinity) }
                .mainAction()
                .controlSize(.large)
        }
        .task { await session.unlockApp() }
    }
}

struct SignedOutView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        StateView(symbol: "person.crop.circle.badge.xmark", title: "Gerät abgemeldet", text: "Dieses \(ThisDevice.name) ist beim Server nicht mehr angemeldet. Koppele es neu oder melde dich mit Passwort an.") {
            Button { session.forget() } label: { Text("Neu koppeln").frame(maxWidth: .infinity) }
                .mainAction()
                .controlSize(.large)
        }
    }
}

struct AppOutdatedView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        StateView(symbol: "arrow.down.app", title: "App zu alt", text: "Diese App ist zu alt für den Server. Bitte aktualisiere die App.") {
            Button { Task { await session.retry() } } label: { Text("Erneut versuchen").frame(maxWidth: .infinity) }
                .mainAction()
                .controlSize(.large)
        }
    }
}

struct FailedView: View {
    @Environment(AppSession.self) private var session
    let message: String
    @State private var confirmForget = false

    var body: some View {
        StateView(symbol: "wifi.exclamationmark", title: "Keine Verbindung", text: message) {
            Button { Task { await session.retry() } } label: { Text("Erneut versuchen").frame(maxWidth: .infinity) }
                .mainAction()
                .controlSize(.large)
            Button("Gerät entkoppeln", role: .destructive) { confirmForget = true }
                .buttonStyle(.glass)
                .confirmationDialog("Server-Adresse und Zugang von diesem \(ThisDevice.name) löschen?", isPresented: $confirmForget, titleVisibility: .visible) {
                    Button("Entkoppeln", role: .destructive) { session.forget() }
                }
        }
    }
}
