// Against a real MBM server with its own temporary data directory, never a real installation or a
// real bank: `npm run test:apple` starts one (scripts/apple-test-server.ts) and passes its address,
// device tokens, a pairing code and the password. Without them these tests are skipped.

import Foundation
import Testing
@testable import MBMCore

enum TestServer {
    static let env = ProcessInfo.processInfo.environment
    static var url: URL? { env["MBM_TEST_SERVER"].flatMap(URL.init(string:)) }
    static var token: String? { env["MBM_TEST_TOKEN"] }
    /** A device whose session never entered the password. */
    static var freshToken: String? { env["MBM_TEST_FRESH_TOKEN"] }
    /** A pairing code, not used yet. */
    static var pairingCode: String? { env["MBM_TEST_PAIRING_CODE"] }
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

    /// The code gives this device a token of its own, once; the app keeps the token, not the code.
    @MainActor @Test func pairsWithACodeOnce() async throws {
        let link = try #require(PairingLink("mbm://pair?server=\(TestServer.url!.absoluteString)&code=\(TestServer.pairingCode!)"))
        let store = MemoryStore()
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        try await session.pair(link)
        #expect(session.phase == .ready)
        #expect(session.userName == "Anna")

        let late = AppSession(store: MemoryStore(), deviceName: "Test")
        late.start()
        await #expect { try await late.pair(link) } throws: { error in
            guard case let APIError.server(status, code, _) = error else { return false }
            return status == 401 && code == "pairing_used"
        }
        #expect(late.phase == .unpaired)
        // The first one goes on
        session.lockApp()
        await session.unlockApp()
        #expect(session.phase == .ready)
    }

    @Test func accountsGroupsAndCategories() async throws {
        let accounts = try await service.accounts()
        let cash = try #require(accounts.first { $0.name == "Bargeld" })
        #expect(cash.isOffline)
        #expect(cash.access.known == .manage)
        #expect(cash.mayEdit)
        #expect(cash.balance == 10_000 - 1_250 - 4_200 + 2_000)
        #expect(!(try await service.groups()).isEmpty)
        let categories = try await service.categories()
        #expect(!categories.items.isEmpty)
        let profile = try await service.profile()
        #expect(!profile.cards.isEmpty)
    }

    /// Names and groups are each user's own: the app shows those of its user, and nothing of the other one's.
    @Test func ownNamesAndGroups() async throws {
        let accounts = try await service.accounts()
        let groups = try await service.groups()
        let savings = try #require(accounts.first { $0.name == "Notgroschen" })
        #expect(savings.color == "red")
        #expect(groups.first { $0.id == savings.groupId }?.name == "Annas Gruppe")
        #expect(!groups.contains { $0.name == "Bens Gruppe" })
        #expect(!accounts.contains { ["Tagesgeld", "Bens Sparkonto"].contains($0.name) })
    }

    /// The appearance is kept in the profile for the device class iOS and shown at once.
    @MainActor @Test func themeIsKeptInTheProfile() async throws {
        let session = AppSession(store: MemoryStore(), deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.token!)))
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
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.token!)))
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
        // Runs of the invented bank, after a transfer of another test
        _ = try await service.syncRuns()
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
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.token!)))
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

    /// Every lock takes the bank data out of the memory, late answers do not bring them back, and the
    /// appearance stays for the lock screen.
    @MainActor @Test func locksClearTheData() async throws {
        let session = AppSession(store: MemoryStore(), deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.token!)))
        let theme = try #require(session.data.theme)
        for lock in [ServerEvent.sessionLocked, .locked, .signedOut] {
            #expect(!session.data.accounts.isEmpty)
            // Asked for before the lock, answered after it
            let late = Task { await session.data.reloadAll() }
            await Task.yield()
            await session.receive(lock)
            await late.value
            #expect(session.phase != .ready)
            #expect(session.data.accounts.isEmpty)
            #expect(session.data.transferAccounts.isEmpty)
            #expect(session.data.profile == nil)
            #expect(!session.data.loaded)
            await session.data.reloadAll()
            #expect(session.data.accounts.isEmpty)
            #expect(session.data.theme == theme)
            await session.retry()
            #expect(session.phase == .ready)
        }
        session.forget()
        #expect(session.data.theme == nil)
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

    // ---------- Transfers, to an invented bank (scripts/apple-fake-bank.ts) ----------

    /** The invented payee of the IBAN standard's example; the name decides how the transfer goes. */
    private func form(_ payee: String, _ change: @Sendable (inout TransferForm) -> Void = { _ in }) async throws -> TransferForm {
        let source = try #require(try await service.transferAccounts().first)
        var form = TransferForm()
        form.choose(accountId: source.id, source: source, before: nil)
        form.take(payee: payee, iban: "DE89370400440532013000", bic: nil)
        form.amount = "12,34"
        form.remittance[0] = "Test"
        change(&form)
        #expect(form.problems(pinRequired: source.pinRequired, rules: source.rules).isEmpty)
        return form
    }

    /** Sends the form with a session that has just entered the password. */
    @MainActor private func send(_ form: TransferForm) async throws -> Transfer {
        try await service.confirmPassword(TestServer.password!)
        guard case let .sent(transfer) = try await TransferSender().send(form, with: service) else {
            throw APIError.server(status: 0, code: "test", message: "nicht gesendet")
        }
        return transfer
    }

    private func wait(_ id: Int, for status: TransferStatus) async throws -> Transfer {
        for _ in 0..<200 {
            let transfer = try await service.transfer(id: id)
            if transfer.status.known == status { return transfer }
            if !transfer.isRunning { break }
            try await Task.sleep(for: .milliseconds(25))
        }
        let last = try await service.transfer(id: id)
        #expect(last.status.known == status, "\(last.status.text): \(last.bankMessage ?? "")")
        return last
    }

    @Test func transferIsApprovedInTheApp() async throws {
        let sources = try await service.transferAccounts()
        #expect(sources.map(\.name) == ["Girokonto"])
        #expect(sources.first?.choices == [.now, .instant, .date, .standing])
        // Approved late enough to be seen waiting, on a slow CI runner too
        let sent = try await send(try await form("Dauert"))
        #expect(sent.mine)
        #expect(sent.isRunning)
        let waiting = try await wait(sent.id, for: .awaitingTan)
        #expect(waiting.challenge?.decoupled == true)
        #expect(waiting.vop?.result.known == .match)
        let done = try await wait(sent.id, for: .executed)
        #expect(done.amount == 1_234)
        #expect(done.outcomeTitle == "Überweisung ausgeführt")
        #expect(try await service.payees().payees.contains { $0.name == "Dauert" })
        // As a form again, it is the same transfer
        let again = done.form(accounts: sources)
        #expect(again.cents == 1_234)
        #expect(Sepa.join(again.remittance) == "Test")
        #expect(again.accountId == sent.accountId)
    }

    @Test func transferWithDifferingName() async throws {
        let close = try await wait(try await send(try await form("Passt fast")).id, for: .awaitingVopConfirm)
        #expect(close.vop?.payeeName == "Passt genau")
        #expect(close.vop?.needsSecondConfirm == false)
        #expect(close.vop?.plainExplanation == "Der Name weicht vom Namen des Kontoinhabers leicht ab.")
        _ = try await service.confirmTransfer(id: close.id)
        _ = try await wait(close.id, for: .executed)

        let wrong = try await wait(try await send(try await form("Passt nicht")).id, for: .awaitingVopConfirm)
        #expect(wrong.vop?.needsSecondConfirm == true)
        _ = try await service.cancelTransfer(id: wrong.id)
        _ = try await wait(wrong.id, for: .cancelled)
    }

    @Test func transferWithTan() async throws {
        let right = try await wait(try await send(try await form("TAN")).id, for: .awaitingTan)
        #expect(right.challenge?.decoupled == false)
        _ = try await service.transferTan(id: right.id, tan: "123456")
        _ = try await wait(right.id, for: .executed)
        let wrong = try await wait(try await send(try await form("TAN")).id, for: .awaitingTan)
        _ = try? await service.transferTan(id: wrong.id, tan: "000000")
        #expect(try await wait(wrong.id, for: .rejected).bankMessage?.contains("TAN ungültig") == true)
    }

    @Test func transferRefusedLostOrCancelled() async throws {
        #expect(try await wait(try await send(try await form("Abgelehnt")).id, for: .rejected).bankMessage?.contains("Limit") == true)
        #expect(try await wait(try await send(try await form("Unbekannt")).id, for: .unknown).outcomeTitle == "Ausgang unbekannt")
        let waiting = try await wait(try await send(try await form("Wartet")).id, for: .awaitingTan)
        _ = try await service.cancelTransfer(id: waiting.id)
        _ = try await wait(waiting.id, for: .cancelled)
    }

    @Test func ordersForLater() async throws {
        let day = OrderDates.adding(30, to: Day.today())
        let date = try await wait(try await send(try await form("Erika Mustermann") { $0.execution = .date; $0.date = day }).id, for: .executed)
        #expect(date.executionDate == day)
        #expect(date.outcomeTitle == "Terminüberweisung angelegt")
        // Without an end: the server requires the key, as null
        let standing = try await wait(try await send(try await form("Erika Mustermann") { $0.execution = .standing }).id, for: .executed)
        #expect(standing.rhythm?.lastDate == nil)
        #expect(standing.outcomeTitle == "Dauerauftrag angelegt")
        let instant = try await wait(try await send(try await form("Erika Mustermann") { $0.execution = .instant }).id, for: .executed)
        #expect(instant.instant)
    }

    /** The orders once `done` holds: the server fetches them again after each one that was written. */
    private func orders(until done: @Sendable ([BankOrder]) -> Bool) async throws -> [BankOrder] {
        for _ in 0..<200 {
            let orders = try await service.orders().orders
            if done(orders) { return orders }
            try await Task.sleep(for: .milliseconds(25))
        }
        Issue.record("Aufträge nicht wie erwartet")
        return []
    }

    /** Deletes an order and waits until it is gone. */
    @MainActor private func remove(_ order: BankOrder) async throws {
        try await service.confirmPassword(TestServer.password!)
        guard case let .sent(sent) = try await TransferSender().delete(order.ref, pin: "", with: service) else { Issue.record("nicht gesendet"); return }
        let gone = try await wait(sent.id, for: .executed)
        #expect(gone.kindLabel.hasPrefix("Löschung"))
        #expect(gone.vop == nil || gone.vop?.result.known == VopResult.none)
        _ = try await orders { !$0.contains { $0.id == order.id } }
    }

    @MainActor @Test func standingOrderChangedAndDeleted() async throws {
        let created = try await wait(try await send(try await form("Dauer Muster") { $0.execution = .standing }).id, for: .executed)
        let order = try #require(try await orders { $0.contains { $0.payeeName == "Dauer Muster" } }.first { $0.payeeName == "Dauer Muster" })
        #expect(order.kind == .standing)
        #expect(order.recurrence == created.rhythm)
        #expect(order.amount == 1_234)
        let accounts = try await service.orders().accounts
        #expect(accounts.count == 2)
        let may = order.writes(accounts.first { $0.accountId == order.accountId })
        #expect(may.change && may.remove)

        // Refused by the user first; as a form again it stays a change of the same order
        let source = try #require(try await service.transferAccounts().first)
        var form = TransferForm(changing: order.ref)
        #expect(form.changes.isEmpty)
        form.payeeName = "Passt nicht"
        form.amount = "50,00"
        #expect(form.problems(pinRequired: false, rules: source.rules).isEmpty)
        let asked = try await wait(try await send(form).id, for: .awaitingVopConfirm)
        _ = try await service.cancelTransfer(id: asked.id)
        var again = try await wait(asked.id, for: .cancelled).form(accounts: [source])
        #expect(again.change?.orderId == order.orderId)
        #expect(again.changes == form.changes)

        again.payeeName = "Dauer Muster"
        again.recurrence.lastDate = OrderDates.adding(400, to: Day.today())
        let changed = try await wait(try await send(again).id, for: .executed)
        #expect(changed.outcomeTitle == "Dauerauftrag geändert")
        #expect(changed.kindLabel == "Änderung des Dauerauftrags")
        let now = try #require(try await orders { $0.contains { $0.id == order.id && $0.amount == 5_000 } }.first { $0.id == order.id })
        #expect(now.recurrence == again.recurrence)
        try await remove(now)
    }

    @MainActor @Test func scheduledTransferChangedAndDeleted() async throws {
        let day = OrderDates.adding(40, to: Day.today())
        _ = try await wait(try await send(try await form("Termin Muster") { $0.execution = .date; $0.date = day }).id, for: .executed)
        let order = try #require(try await orders { $0.contains { $0.payeeName == "Termin Muster" } }.first { $0.payeeName == "Termin Muster" })
        #expect(order.kind == .scheduled)
        #expect(order.executionDate == day)
        var form = TransferForm(changing: order.ref)
        form.date = OrderDates.adding(1, to: day)
        #expect(form.changes.map(\.label) == ["Ausführung"])
        let moved = form.date
        _ = try await wait(try await send(form).id, for: .executed)
        try await remove(try #require(try await orders { $0.contains { $0.id == order.id && $0.executionDate == moved } }.first { $0.id == order.id }))
    }

    /// „Aufträge abrufen“ shows its run at once and counts as a fetch of orders only.
    @MainActor @Test func ordersAreFetched() async throws {
        let session = AppSession(store: MemoryStore(), deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.token!)))
        #expect(session.data.orderAccounts.count == 2)
        try await session.data.fetchOrders()
        #expect(session.data.syncRuns.contains { $0.ordersOnly })
        session.lockApp()
        #expect(session.data.orderAccounts.isEmpty)
        #expect(session.data.orders.isEmpty)
    }

    /// A retry after a lost answer must never send twice; other data under the same ID is refused once.
    @MainActor @Test func sameFormIsSentOnce() async throws {
        try await service.confirmPassword(TestServer.password!)
        let sender = TransferSender()
        var form = try await form("Erika Mustermann")
        guard case let .sent(first) = try await sender.send(form, with: service) else { Issue.record("nicht gesendet"); return }
        guard case let .sent(second) = try await sender.send(form, with: service) else { Issue.record("nicht gesendet"); return }
        #expect(first.id == second.id)
        let before = sender.requestId
        form.amount = "99,00"
        await #expect(throws: APIError.self) { try await sender.send(form, with: service) }
        #expect(sender.requestId != before)
        #expect(try await service.transfers(limit: 1).first?.id == first.id)
        _ = try await wait(first.id, for: .executed)
    }

    /// Before a transfer the server wants a fresh password; the one behind Face ID gives it.
    @MainActor @Test func storedPasswordConfirmsATransfer() async throws {
        let fresh = MBMService(server: TestServer.url!, token: TestServer.freshToken!)
        let form = try await form("Wartet")
        let sender = TransferSender()
        #expect(try await sender.send(form, with: fresh) == .passwordRequired)

        let store = MemoryStore()
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.freshToken!)))
        // Nothing stored: the user types it
        #expect(try await session.confirmWithStoredPassword(reason: "") == false)
        // One that no longer fits goes at once
        try store.savePassword("nicht-mehr-richtig")
        session.lockApp()
        await session.unlockApp()
        #expect(session.phase == .ready)
        #expect(try await session.confirmWithStoredPassword(reason: "") == false)
        #expect(!store.hasPassword())
        #expect(try await sender.send(form, with: fresh) == .passwordRequired)

        try store.savePassword(TestServer.password!)
        session.lockApp()
        await session.unlockApp()
        #expect(try await session.confirmWithStoredPassword(reason: ""))
        guard case let .sent(transfer) = try await sender.send(form, with: fresh) else { Issue.record("nicht gesendet"); return }

        // After an interruption the app finds it again
        _ = try await wait(transfer.id, for: .awaitingTan)
        session.lockApp()
        #expect(session.data.transfers.isEmpty)
        await session.unlockApp()
        #expect(session.data.runningTransfer?.id == transfer.id)
        #expect(session.data.transferWaits)
        _ = try await service.cancelTransfer(id: transfer.id)
        _ = try await wait(transfer.id, for: .cancelled)
        await session.data.refresh()
        #expect(session.data.runningTransfer == nil)
    }

    @MainActor @Test func historyGrowsOnDemand() async throws {
        let session = AppSession(store: MemoryStore(), deviceName: "Test")
        session.start()
        try await session.pair(PairingLink(server: TestServer.url!, secret: .token(TestServer.token!)))
        #expect(session.data.transferAccounts.count == 1)
        let all = try await service.transfers(limit: 500)
        #expect(session.data.transfers.map(\.id) == all.prefix(20).map(\.id))
        #expect(session.data.hasMoreTransfers == (all.count > 20))
        await session.data.showMoreTransfers()
        #expect(session.data.transfers.count == min(all.count, 70))
    }
}
