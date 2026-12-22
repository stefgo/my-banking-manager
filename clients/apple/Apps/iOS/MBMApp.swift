import MBMCore
import MBMDesign
import SwiftUI

// SwiftUI has a Transaction and another framework a Category: within the app both mean MBM's.
typealias Transaction = MBMCore.Transaction
typealias Category = MBMCore.Category

@main
struct MBMApp: App {
    @State private var session = AppSession(store: KeychainStore(), deviceName: UIDevice.current.name, deviceClass: .ios)
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(session)
                .environment(\.amountsHidden, session.amountsHidden)
                .tint(Palette.iris)
                .background(WindowAppearance(style: interfaceStyle))
                // In the app switcher and while the system asks for Face ID: a cover, never the content
                .overlay { if scenePhase != .active { PrivacyCover() } }
                .background(ActivityTracker { session.userActive() })
                .task {
                    session.start()
                    #if DEBUG
                    await pairFromEnvironment()
                    #endif
                }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background: session.enteredBackground()
            case .active: Task { await session.becameActive() }
            default: break
            }
        }
    }

    #if DEBUG
    /**
     * Debug builds only: MBM_PAIR holds a pairing link (`npm run dev:apple-server` prints one), so
     * the simulator, which has no camera, can be paired from the command line:
     * `SIMCTL_CHILD_MBM_PAIR='mbm://pair?…' xcrun simctl launch booted local.mbm.ios`.
     */
    private func pairFromEnvironment() async {
        guard let text = ProcessInfo.processInfo.environment["MBM_PAIR"], let link = PairingLink(text) else { return }
        try? await session.pair(link)
    }
    #endif

    /** Darstellung from the profile (device class iOS); the system's until signed in. */
    private var interfaceStyle: UIUserInterfaceStyle {
        switch session.data.profile?.settings.theme.known {
        case .dark: .dark
        case .light: .light
        default: .unspecified
        }
    }
}

private struct PrivacyCover: View {
    var body: some View {
        ZStack {
            Rectangle().fill(Palette.bg)
            Image(systemName: "lock.fill")
                .font(.system(size: 44))
                .foregroundStyle(Palette.iris)
        }
        .ignoresSafeArea()
    }
}
