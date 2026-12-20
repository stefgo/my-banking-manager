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
}

@Suite("Server API", .enabled(if: TestServer.available), .serialized)
struct ServerTests {
    let service = MBMService(server: TestServer.url!, token: TestServer.token!)

    @Test func statusAndMe() async throws {
        #expect(try await service.status().state == .ready)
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
        let forecast = try await service.forecast(scope: .all)
        #expect(forecast.start.date == today)
        #expect(forecast.continues((points.last!.date, points.last!.balance)))
        let flow = try await service.cashflow(scope: .all, from: from, to: today)
        #expect(flow.expenses == -(1_250 + 4_200))
        #expect(flow.income == 2_000)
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
}
