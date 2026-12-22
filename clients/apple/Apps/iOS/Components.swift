import MBMCore
import SwiftUI
import UIKit

/** Symbol of an account, group or category on its colour, like the web client's tile. */
struct SymbolTile: View {
    let icon: String
    let color: String?
    var size: CGFloat = 34

    var body: some View {
        Image(systemName: Symbols.name(icon))
            .font(.system(size: size * 0.46, weight: .medium))
            .foregroundStyle(Palette.color(color))
            .frame(width: size, height: size)
            .background(Palette.color(color).opacity(0.14), in: RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
    }
}

/** An amount; dots while amounts are hidden. Income green, expenses in the normal colour. */
struct AmountText: View {
    @Environment(AppSession.self) private var session
    let cents: Int
    var currency = "EUR"
    var signed = false
    var colored = true

    var body: some View {
        Text(session.amountsHidden ? Money.hiddenText : Money.format(cents, currency: currency, signed: signed))
            .monospacedDigit()
            .foregroundStyle(colored && cents > 0 && !session.amountsHidden ? Palette.positive : .primary)
            .contentTransition(.numericText())
    }
}

/**
 The page behind every screen, as in the web client: --bg with the glow of iris at the top
 (`radial-gradient(1100px 520px at 72% -180px, var(--bg-glow), transparent 70%)`).
 */
struct AppBackground: View {
    var body: some View {
        Palette.bg
            .overlay {
                GeometryReader { geo in
                    // Fraction 0.5 is the edge of the frame: the glow fades out at 70 % of it
                    EllipticalGradient(colors: [Palette.bgGlow, .clear], center: .center, endRadiusFraction: 0.35)
                        .frame(width: 2200, height: 1040)
                        .position(x: geo.size.width * 0.72, y: -180)
                }
            }
            .clipped()
            .ignoresSafeArea()
    }
}

extension View {
    /**
     A screen on the page of the web client, with its text colours: .secondary and .tertiary become
     --muted and --faint. Per screen, not for the whole app: tab bar and toolbar keep their own.
     */
    func pageBackground() -> some View {
        foregroundStyle(Palette.fg, Palette.muted, Palette.faint)
            .background { AppBackground() }
    }
}

/** A list on the page of the web client: the page behind, each row on a card (--surface). */
struct PageList<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        // A modifier on the content reaches every row, as on a Group; a row's own background wins
        List { content.listRowBackground(Palette.surface) }
            .scrollContentBackground(.hidden)
            .pageBackground()
    }
}

/** A form on the page of the web client, as PageList. */
struct PageForm<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        Form { content.listRowBackground(Palette.surface) }
            .scrollContentBackground(.hidden)
            .pageBackground()
    }
}

/** Day and month of a date to come, large enough to be read at a glance (web client: .datechip). */
struct DateTile: View {
    /** nil: an order that has ended. */
    let date: String?
    /** One size for all tiles, so that the titles beside them line up; grows with the text size. */
    @ScaledMetric(relativeTo: .title3) private var size: CGFloat = 48

    var body: some View {
        VStack(spacing: 0) {
            if let date {
                let chip = Day.chip(date)
                Text(chip.day)
                    .font(.title3.weight(.semibold))
                    .monospacedDigit()
                // Four letters („MÄRZ“, „SEPT“) must fit as well
                Text(chip.month.uppercased())
                    .font(.caption2.weight(.medium))
                    .tracking(0.2)
                    .foregroundStyle(.secondary)
                    .minimumScaleFactor(0.8)
            } else {
                Text("Ende").font(.caption2.weight(.medium)).foregroundStyle(.secondary)
            }
        }
        .lineLimit(1)
        .padding(.horizontal, 4)
        .frame(width: size, height: size)
        // Just set off from the card, as in the web client
        .background(Palette.surface2, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        // Read as „Morgen“ or „Do., 14. Jan.“, not as two numbers
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(date.map { Day.title($0) } ?? "Beendet")
    }
}

/** Unread bookings as a small number in iris. */
struct UnreadBadge: View {
    let count: Int

    var body: some View {
        if count > 0 {
            Text(count > 99 ? "99+" : "\(count)")
                .font(.caption2.bold())
                .monospacedDigit()
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .foregroundStyle(.white)
                .background(Palette.iris, in: Capsule())
                .accessibilityLabel("\(count) neu")
        }
    }
}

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
