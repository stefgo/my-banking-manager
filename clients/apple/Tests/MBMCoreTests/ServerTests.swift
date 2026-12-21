// Against a real MBM server with its own temporary data directory, never a real installation or a
// real bank: `npm run test:apple` starts one (scripts/apple-test-server.ts) and passes its address,
// a device token and the password. Without them these tests are skipped.

import Foundation
import Testing
@testable import MBMCore

enum TestServer {
    static let env = ProcessInfo.processInfo.environment
    static var url: URL? { env["MBM_TEST_SERVER"].flatMap(URL.init(string:)) }
    static var token: String? { env["MBM_TEST_TOKEN"] }
    static var password: String? { env["MBM_TEST_PASSWORD"] }
    static var available: Bool { url != nil && token != nil }

    /** A route the app's client leaves out (locking), with the test token. */
    static func post(_ path: String) async throws {
        var request = URLRequest(url: url!.appending(path: path))
        request.httpMethod = "POST"
        request.setValue("Bearer \(token!)", forHTTPHeaderField: "Authorization")
        let (_, response) = try await URLSession.shared.data(for: request)
        #expect((response as? HTTPURLResponse)?.statusCode == 200)
    }
}

@Suite("Server API", .enabled(if: TestServer.available), .serialized)
struct ServerTests {
    let service = MBMService(server: TestServer.url!, token: TestServer.token!)

    @Test func statusAndMe() async throws {
        let status = try await service.status()
        #expect(status.state.known == .ready)
        #expect(status.appApi?.level == AppAPI.level)
        let me = try await service.me()
        #expect(me.name == "Anna")
        #expect(!me.sessionLocked)
    }

    @Test func accountsGroupsAndCategories() async throws {
        let accounts = try await service.accounts()
        let cash = try #require(accounts.first { $0.name == "Bargeld" })
        #expect(cash.isOffline)
        #expect(cash.balance == 10_000 - 1_250 - 4_200 + 2_000)
        #expect(!(try await service.groups()).isEmpty)
        let categories = try await service.categories()
        #expect(!categories.items.isEmpty)
        let profile = try await service.profile()
        #expect(!profile.cards.isEmpty)
    }

    /// The appearance is kept in the profile for the device class iOS and shown at once.
    @MainActor @Test func themeIsKeptInTheProfile() async throws {
        let session = AppSession(store: MemoryStore(), deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, token: TestServer.token!))
        let before = try #require(session.data.profile?.settings.theme.known)
        for theme in [Theme.light, .system, .dark, before] {
            try await session.data.setTheme(theme)
            #expect(session.data.profile?.settings.theme.known == theme)
            #expect(try await service.profile().settings.theme.known == theme)
        }
    }

    /// Closed accounts are hidden until the profile says otherwise, for the device class iOS.
    @MainActor @Test func closedAccountsAreHiddenByDefault() async throws {
        let session = AppSession(store: MemoryStore(), deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, token: TestServer.token!))
        #expect(!session.data.showClosedAccounts)
        for show in [true, false] {
            try await session.data.setShowClosedAccounts(show)
            #expect(session.data.showClosedAccounts == show)
            #expect(try await service.profile().settings.showClosedAccounts == show)
        }
    }

    @Test func bookingsSearchAndCategory() async throws {
        let all = try await service.transactions()
        #expect(all.count == 3)
        #expect(all.items.first?.bookingDate ?? "" >= all.items.last?.bookingDate ?? "")
        let found = try await service.transactions(search: "bäckerei")
        #expect(found.items.map(\.shownParty) == ["Bäckerei Beispiel"])

        let booking = try #require(found.items.first)
        let category = try #require(try await service.categories().items.first)
        try await service.assignCategory(ids: [booking.id], categoryId: category.id)
        #expect(try await service.transaction(id: booking.id).categoryId == category.id)
        #expect(try await service.transactions(filter: .init(category: .id(category.id))).items.map(\.id) == [booking.id])
        #expect(try await service.transactions(filter: .init(category: .uncategorized)).count == 2)
        // null takes it away again: the generated client must send the key
        try await service.assignCategory(ids: [booking.id], categoryId: nil)
        #expect(try await service.transaction(id: booking.id).categoryId == nil)
    }

    @Test func readAndUnread() async throws {
        let booking = try #require(try await service.transactions().items.first)
        try await service.mark(ids: [booking.id], unread: true)
        #expect(try await service.transaction(id: booking.id).unread)
        #expect(try await service.unread().total >= 1)
        try await service.markAllRead(scope: .account(booking.accountId))
        #expect(!(try await service.transaction(id: booking.id).unread))
    }

    @Test func figures() async throws {
        let today = Day.today()
        let from = Day.adding(days: -60, to: today)
        let points = try await service.series(scope: .all, days: 30)
        #expect(!points.isEmpty)
        let base = Day.adding(days: -30, to: today)
        #expect(try await service.series(scope: .all, from: base, to: base).map(\.date) == [base])
        let ninety = try await service.series(scope: .all, range: "90")
        #expect(ninety.first?.date == Day.adding(days: -89, to: today))
        #expect(try await service.series(scope: .all, range: "all").count >= 1)
        let forecast = try await service.forecast(scope: .all)
        #expect(forecast.start.date == today)
        #expect(forecast.continues((points.last!.date, points.last!.balance)))
        let flow = try await service.cashflow(scope: .all, from: from, to: today)
        #expect(flow.expenses == -(1_250 + 4_200))
        #expect(flow.income == 2_000)
        // The list a card opens adds up to the card's own figures
        let income = try await service.transactions(from: from, filter: .init(direction: .income, reportableOnly: true))
        #expect(income.total == flow.income)
        let expenses = try await service.transactions(from: from, filter: .init(direction: .expenses, reportableOnly: true))
        #expect(expenses.total == flow.expenses)
        #expect(try await service.transactions(filter: .init(pendingOnly: true)).count == 0)
        #expect(!(try await service.categorySums(scope: .all, from: from, to: today)).isEmpty)
        #expect(try await service.upcoming(scope: .all, days: 30, count: 5).isEmpty)
        #expect(try await service.syncRuns().isEmpty)
    }

    @Test func errors() async throws {
        let wrong = MBMService(server: TestServer.url!, token: "falsch")
        await #expect(throws: APIError.signedOut) { try await wrong.me() }
        await #expect(throws: APIError.self) { try await service.transaction(id: 999_999) }
    }

    @Test func eventsConnect() async throws {
        let connection = EventConnection(server: TestServer.url!, token: TestServer.token!)
        var iterator = connection.events().makeAsyncIterator()
        #expect(await iterator.next() == .connected)
        await connection.stop()
    }

    @MainActor @Test func sessionPairsAndLoads() async throws {
        let store = MemoryStore()
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        #expect(session.phase == .unpaired)
        try await session.pair(PairingLink(server: TestServer.url!, token: TestServer.token!))
        #expect(session.phase == .ready)
        #expect(session.userName == "Anna")
        #expect(session.serverVersion?.isEmpty == false)
        #expect(!session.serverOlder)
        #expect(session.data.accounts.contains { $0.name == "Bargeld" })
        #expect(try await store.load(reason: "")?.userName == "Anna")
        session.lockApp()
        #expect(session.phase == .appLocked)
        #expect(session.data.accounts.isEmpty)
        await session.unlockApp()
        #expect(session.phase == .ready)
    }

    /// The lock screen unlocks from its `.task`, and the phase change takes that view away: the
    /// cancelled view task must not cancel the connection with it.
    @MainActor @Test func unlockOutlivesTheViewTask() async throws {
        let credentials = Credentials(server: TestServer.url!, token: TestServer.token!, userName: "Anna")
        let session = AppSession(store: MemoryStore(credentials), deviceName: "Test")
        session.start()
        #expect(session.phase == .appLocked)
        let viewTask = Task { await session.unlockApp() }
        viewTask.cancel()
        await viewTask.value
        #expect(session.phase == .ready)
    }

    @MainActor @Test func signInWithPasswordGivesAToken() async throws {
        let store = MemoryStore()
        let session = AppSession(store: store, deviceName: "iPhone Test")
        // Without a code a new session needs the second factor
        #expect(try await session.signIn(server: TestServer.url!, name: "Anna", password: TestServer.password!, code: nil) == .codeRequired)
    }

    /// The password behind Face ID opens the locked database with the unlock of the app, no typing.
    @MainActor @Test func storedPasswordOpensLockedServer() async throws {
        try await TestServer.post("/api/lock")
        let credentials = Credentials(server: TestServer.url!, token: TestServer.token!, userName: "Anna")
        let store = MemoryStore(credentials, password: TestServer.password!)
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        #expect(session.passwordUnlock)
        await session.unlockApp()
        #expect(session.phase == .ready)
        #expect(store.hasPassword())
    }

    /// A stored password that no longer fits is sent once and deleted; the lock screen stays.
    @MainActor @Test func wrongStoredPasswordIsDeleted() async throws {
        try await TestServer.post("/api/auth/session/lock")
        let credentials = Credentials(server: TestServer.url!, token: TestServer.token!, userName: "Anna")
        let store = MemoryStore(credentials, password: "nicht-mehr-richtig")
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        await session.unlockApp()
        #expect(session.phase == .sessionLocked)
        #expect(!store.hasPassword())
        #expect(!session.passwordUnlock)
        #expect(session.unlockNotice != nil)
        // The lock screen's Face ID has nothing left to try
        await session.unlockWithStoredPassword(auto: true)
        #expect(session.phase == .sessionLocked)
        // Typed once more, with the switch on: open, and kept again
        #expect(try await session.unlock(password: TestServer.password!, remember: true) == .done)
        #expect(session.phase == .ready)
        #expect(session.unlockNotice == nil)
        #expect(store.hasPassword())
    }

    /// Switching it on checks the password with the server first.
    @MainActor @Test func enableChecksThePassword() async throws {
        let credentials = Credentials(server: TestServer.url!, token: TestServer.token!, userName: "Anna")
        let store = MemoryStore(credentials)
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        await session.unlockApp()
        #expect(session.phase == .ready)
        await #expect(throws: APIError.self) { try await session.enablePasswordUnlock(password: "falsch") }
        #expect(!store.hasPassword())
        try await session.enablePasswordUnlock(password: TestServer.password!)
        #expect(store.hasPassword())
        #expect(session.passwordUnlock)
        session.disablePasswordUnlock()
        #expect(!store.hasPassword())
    }
}
