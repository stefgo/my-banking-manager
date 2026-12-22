import MBMCore
import MBMDesign
import MBMFeatures
import SwiftUI

@main
struct MBMApp: App {
    @State private var session = AppSession(store: KeychainStore(), deviceName: UIDevice.current.name, deviceClass: .ios)
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView { MainView() }
                .environment(session)
                .environment(\.qrScanner, .camera)
                .environment(\.amountsHidden, session.amountsHidden)
                .tint(Palette.iris)
                .background(WindowAppearance(style: interfaceStyle))
                // In the app switcher and while the system asks for Face ID: a cover, never the content
                .overlay { if scenePhase != .active { PrivacyCover() } }
                .background(ActivityTracker { session.userActive() })
                .task {
                    session.start()
                    #if DEBUG
                    await LaunchOptions.pair(session)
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
