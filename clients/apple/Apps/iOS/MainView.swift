import MBMCore
import MBMDesign
import SwiftUI

struct MainView: View {
    @Environment(AppSession.self) private var session
    @SceneStorage("tab") private var tab = "overview"
    @State private var showSync = false
    @State private var showDevice = false
    @State private var transfer: TransferStart?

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
            .badge(session.data.unreadTotal)
            Tab("Überweisen", systemImage: "paperplane", value: "transfers") {
                NavigationStack {
                    TransfersView(start: $transfer)
                        .toolbar { MainToolbar(showSync: $showSync, showDevice: $showDevice) }
                }
            }
            // One waits for the confirmation or the approval
            .badge(session.data.transferWaits ? 1 : 0)
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        // A scene saved while the former "transactions" tab was open would select no tab
        .onAppear { if !["overview", "accounts", "transfers"].contains(tab) { tab = "accounts" } }
        #if DEBUG
        // Debug builds only: MBM_TAB (overview, accounts, transfers) picks the tab at launch,
        // for looking at the simulator from the command line
        .onAppear { if let start = ProcessInfo.processInfo.environment["MBM_TAB"] { tab = start } }
        #endif
        // Only while a fetch runs or waits for a TAN; otherwise not even the empty bar
        .tabViewBottomAccessory(isEnabled: session.data.runningSync || session.data.syncRuns.contains(where: \.needsAttention)) {
            SyncAccessory { showSync = true }
        }
        .sheet(isPresented: $showSync) { SyncView() }
        .sheet(isPresented: $showDevice) { DeviceView() }
        .sheet(item: $transfer) { TransferSheet(start: $0) }
        // After the way to the TAN app and back, or a new start: an own transfer still on its way comes back
        .onAppear { if transfer == nil, let running = session.data.runningTransfer { transfer = .run(running.id) } }
    }
}
