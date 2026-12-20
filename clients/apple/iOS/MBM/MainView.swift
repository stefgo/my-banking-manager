import MBMCore
import SwiftUI

struct MainView: View {
    @Environment(AppSession.self) private var session
    @SceneStorage("tab") private var tab = "overview"
    @State private var showSync = false
    @State private var showDevice = false

    var body: some View {
        TabView(selection: $tab) {
            Tab("Übersicht", systemImage: "square.grid.2x2", value: "overview") {
                NavigationStack {
                    OverviewView()
                        .toolbar { MainToolbar(showSync: $showSync, showDevice: $showDevice) }
                }
            }
            Tab("Konten", systemImage: "building.columns", value: "accounts") {
                NavigationStack {
                    AccountsView()
                        .toolbar { MainToolbar(showSync: $showSync, showDevice: $showDevice) }
                }
            }
            Tab("Umsätze", systemImage: "list.bullet.rectangle", value: "transactions") {
                NavigationStack {
                    TransactionsView(scope: .all)
                        .toolbar { MainToolbar(showSync: $showSync, showDevice: $showDevice) }
                }
            }
            .badge(session.data.unreadTotal)
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        #if DEBUG
        // Debug builds only: MBM_TAB (overview, accounts, transactions) picks the tab at launch,
        // for looking at the simulator from the command line
        .onAppear { if let start = ProcessInfo.processInfo.environment["MBM_TAB"] { tab = start } }
        #endif
        // Only while a fetch runs or waits for a TAN; otherwise not even the empty bar
        .tabViewBottomAccessory(isEnabled: session.data.runningSync || session.data.syncRuns.contains(where: \.needsAttention)) {
            SyncAccessory { showSync = true }
        }
        .sheet(isPresented: $showSync) { SyncView() }
        .sheet(isPresented: $showDevice) { DeviceView() }
    }
}
