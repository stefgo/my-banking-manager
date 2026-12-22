import MBMCore
import MBMDesign
import SwiftUI
import UIKit

/** The toolbar buttons of every main screen: fetch, hide amounts, menu. */
struct MainToolbar: ToolbarContent {
    @Environment(AppSession.self) private var session
    @Binding var showSync: Bool
    @Binding var showDevice: Bool

    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button {
                withAnimation { session.amountsHidden.toggle() }
            } label: {
                Image(systemName: session.amountsHidden ? "eye.slash" : "eye")
            }
            .accessibilityLabel(session.amountsHidden ? "Beträge einblenden" : "Beträge ausblenden")
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
            Button {
                showSync = true
            } label: {
                if session.data.runningSync {
                    ProgressView()
                } else {
                    Image(systemName: "arrow.triangle.2.circlepath")
                }
            }
            .accessibilityLabel("Abrufen")
            Button {
                showDevice = true
            } label: {
                Image(systemName: session.connected ? "person.crop.circle" : "person.crop.circle.badge.exclamationmark")
            }
            .accessibilityLabel("Gerät und Verbindung")
        }
    }
}

/**
 * Reports touches anywhere in the window to the session (at most once a minute), as the browser
 * reports input: the server keeps the session open while the user works in the app.
 */
struct ActivityTracker: UIViewRepresentable {
    let onActivity: () -> Void

    func makeUIView(context: Context) -> UIView {
        let view = TrackerView()
        view.onActivity = onActivity
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        (uiView as? TrackerView)?.onActivity = onActivity
    }

    final class TrackerView: UIView, UIGestureRecognizerDelegate {
        var onActivity: () -> Void = {}
        private var recognizer: UIGestureRecognizer?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard let window, recognizer == nil else { return }
            let r = TouchRecognizer { [weak self] in self?.onActivity() }
            r.cancelsTouchesInView = false
            r.delaysTouchesBegan = false
            r.delaysTouchesEnded = false
            r.delegate = self
            window.addGestureRecognizer(r)
            recognizer = r
        }

        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }

    /** Never recognizes: it only notices that a touch began. */
    final class TouchRecognizer: UIGestureRecognizer {
        let touched: () -> Void

        init(touched: @escaping () -> Void) {
            self.touched = touched
            super.init(target: nil, action: nil)
        }

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
            touched()
            state = .failed
        }
    }
}

/**
 * Light, dark or the system's appearance for the whole window. Not `preferredColorScheme`: that
 * leaves a sheet that is already open as it was, and the choice is made in one (DeviceView).
 */
struct WindowAppearance: UIViewRepresentable {
    let style: UIUserInterfaceStyle

    func makeUIView(context: Context) -> StyleView {
        let view = StyleView()
        view.isUserInteractionEnabled = false
        view.style = style
        return view
    }

    func updateUIView(_ uiView: StyleView, context: Context) {
        uiView.style = style
    }

    final class StyleView: UIView {
        var style: UIUserInterfaceStyle = .unspecified {
            didSet { window?.overrideUserInterfaceStyle = style }
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            window?.overrideUserInterfaceStyle = style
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
