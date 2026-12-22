import MBMCore
import SwiftUI

/** One screen per state of the session (AppSession.Phase), like the web client's own views per state. */
struct RootView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        Group {
            if case .ready = session.phase {
                MainView()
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
            ProgressView()
        case .unpaired:
            PairingView()
        case .appLocked:
            AppLockView()
        case .connecting:
            StateView(symbol: "antenna.radiowaves.left.and.right", title: "Verbinde mit dem Server …") { ProgressView() }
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

/** A whole screen for one state: symbol, title, text and what to do next. */
struct StateView<Actions: View>: View {
    let symbol: String
    let title: String
    var text: String? = nil
    @ViewBuilder var actions: Actions

    var body: some View {
        VStack(spacing: 18) {
            Image(systemName: symbol)
                .font(.system(size: 48, weight: .regular))
                .foregroundStyle(Palette.iris)
                .symbolRenderingMode(.hierarchical)
            Text(title).font(.title2.bold()).multilineTextAlignment(.center)
            if let text {
                Text(text).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            actions
        }
        .padding(32)
        .frame(maxWidth: 460)
    }
}

struct AppLockView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        StateView(symbol: "faceid", title: "MBM ist gesperrt", text: "Entsperre mit Face ID oder dem Gerätecode.") {
            Button("Entsperren") { Task { await session.unlockApp() } }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
        }
        .task { await session.unlockApp() }
    }
}

struct SignedOutView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        StateView(symbol: "person.crop.circle.badge.xmark", title: "Gerät abgemeldet", text: "Dieses iPhone ist beim Server nicht mehr angemeldet. Koppele es neu oder melde dich mit Passwort an.") {
            Button("Neu koppeln") { session.forget() }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
        }
    }
}

struct AppOutdatedView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        StateView(symbol: "arrow.down.app", title: "App zu alt", text: "Diese App ist zu alt für den Server. Bitte aktualisiere die App.") {
            Button("Erneut versuchen") { Task { await session.retry() } }
                .buttonStyle(.glassProminent)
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
            Button("Erneut versuchen") { Task { await session.retry() } }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
            Button("Gerät entkoppeln", role: .destructive) { confirmForget = true }
                .confirmationDialog("Server-Adresse und Token von diesem iPhone löschen?", isPresented: $confirmForget, titleVisibility: .visible) {
                    Button("Entkoppeln", role: .destructive) { session.forget() }
                }
        }
    }
}
