import MBMCore
import MBMFeatures
import SwiftUI

/** The open app on the iPhone, for now on the iPad as well: one tab per area, each with a stack of pages. */
struct MainView: View {
    @Environment(AppSession.self) private var session
    @SceneStorage("tab") private var savedArea = Area.overview.rawValue
    @State private var router = Router()

    var body: some View {
        TabView(selection: $router.area) {
            tab(.overview) { OverviewView() }
            tab(.accounts) { AccountsView() }
                .badge(session.data.unreadTotal)
            tab(.transfers) { TransfersView() }
                // One waits for the confirmation or the approval
                .badge(session.data.transferWaits ? 1 : 0)
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        // Only while a fetch runs or waits for a TAN; otherwise not even the empty bar
        .tabViewBottomAccessory(isEnabled: session.data.runningSync || session.data.syncRuns.contains(where: \.needsAttention)) {
            SyncAccessory { router.sheet = .sync }
        }
        .sheet(item: $router.sheet) { SheetView(sheet: $0) }
        .environment(router)
        .onAppear(perform: arrive)
        .onChange(of: router.area) { savedArea = router.area.rawValue }
    }

    private func tab(_ area: Area, @ViewBuilder root: @escaping () -> some View) -> some TabContent<Area> {
        Tab(area.title, systemImage: area.symbol, value: area) {
            NavigationStack(path: $router[path: area]) {
                root()
                    .toolbar { MainToolbar() }
                    .navigationDestination(for: Destination.self) { DestinationView(destination: $0) }
            }
        }
    }

    private func arrive() {
        // A scene saved while the former "transactions" tab was open names no area
        router.area = Area(rawValue: savedArea) ?? .accounts
        // After the way to the TAN app and back, or a new start: an own transfer still on its way comes back
        if router.sheet == nil, let running = session.data.runningTransfer { router.start(.run(running.id)) }
        #if DEBUG
        LaunchOptions.apply(to: router, data: session.data)
        #endif
    }
}
