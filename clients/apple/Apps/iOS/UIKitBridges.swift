import SwiftUI
import UIKit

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

/**
 * Covers the whole scene while it is not active. In a window of its own above all others: an overlay
 * in SwiftUI lies below every open sheet, and the picture for the app switcher would show a transfer.
 */
struct PrivacyShield<Cover: View>: UIViewRepresentable {
    @ViewBuilder let cover: () -> Cover

    func makeUIView(context: Context) -> ShieldView {
        let view = ShieldView()
        view.isUserInteractionEnabled = false
        view.makeCover = { UIHostingController(rootView: cover()) }
        return view
    }

    func updateUIView(_ uiView: ShieldView, context: Context) {}

    static func dismantleUIView(_ uiView: ShieldView, coordinator: ()) { uiView.uncover() }

    final class ShieldView: UIView {
        var makeCover: () -> UIViewController = { UIViewController() }
        private var shield: UIWindow?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            let center = NotificationCenter.default
            center.removeObserver(self)
            guard let scene = window?.windowScene else { return uncover() }
            // The scene's own notifications come before the system takes its picture
            center.addObserver(self, selector: #selector(cover), name: UIScene.willDeactivateNotification, object: scene)
            center.addObserver(self, selector: #selector(cover), name: UIScene.didEnterBackgroundNotification, object: scene)
            center.addObserver(self, selector: #selector(uncover), name: UIScene.didActivateNotification, object: scene)
            if scene.activationState == .foregroundActive { uncover() } else { cover() }
        }

        @objc private func cover() {
            guard shield == nil, let window, let scene = window.windowScene else { return }
            let new = UIWindow(windowScene: scene)
            new.windowLevel = .alert + 1
            new.overrideUserInterfaceStyle = window.overrideUserInterfaceStyle
            new.rootViewController = makeCover()
            // Shown, but never the key window: the field being typed in keeps the focus
            new.isHidden = false
            new.layoutIfNeeded()
            shield = new
        }

        @objc func uncover() {
            shield?.isHidden = true
            shield = nil
        }
    }
}
