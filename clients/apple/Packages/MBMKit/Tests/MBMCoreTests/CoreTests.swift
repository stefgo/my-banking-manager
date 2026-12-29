import Foundation
import MBMAPI
import Testing
@testable import MBMCore

@Suite("Formatting")
struct FormattingTests {
    @Test func amounts() {
        #expect(Money.format(-123_456) == "−1.234,56\u{00A0}€")
        #expect(Money.format(5) == "0,05\u{00A0}€")
        #expect(Money.format(250, signed: true) == "+2,50\u{00A0}€")
        #expect(Money.format(0, signed: true) == "0,00\u{00A0}€")
        #expect(Money.format(100, currency: "USD") == "1,00\u{00A0}USD")
        #expect(Money.short(-123_456) == "−1.235\u{00A0}€")
        #expect(Money.short(-40) == "0\u{00A0}€")
        #expect(Money.short(250_000_00) == "250.000\u{00A0}€")
    }

    @Test func daysToCome() throws {
        let now = try #require(Day.date("2026-10-20"))
        #expect(["2026-10-20", "2026-10-21", "2026-10-26", "2026-11-03"].map { Day.due($0, now: now) } == ["heute", "morgen", "in 6 Tagen", "in 14 Tagen"])
        #expect(Day.due("2026-11-04", now: now) == nil)
        #expect(Day.due("2026-10-19", now: now) == nil)
        #expect(Day.margin("2026-10-07", now: now) == ("7", "Mi"))
        #expect(Day.margin("2026-09-28", now: now) == ("28", "Sep"))
        #expect(Day.margin("2026-09-28", inMonth: true, now: now) == ("28", "Mo"))
        #expect(Day.month("2026-03-14") == "März 2026")
    }

    @Test func days() throws {
        let now = try #require(Day.date("2026-12-20"))
        #expect(Day.title("2026-12-20", now: now) == "Heute")
        #expect(Day.title("2026-12-19", now: now) == "Gestern")
        #expect(Day.title("2026-12-14", now: now) == "Mo., 14. Dez.")
        #expect(Day.title("2025-03-01", now: now) == "Sa., 1. März 2025")
        #expect(Day.adding(days: 1, to: "2026-12-31") == "2027-01-01")
        #expect(Day.monthStart("2026-12-20") == "2026-12-01")
        #expect(Day.short("2026-12-20") == "20.12.2026")
        #expect(Day.chip("2026-12-01") == ("01", "Dez"))
        #expect(Day.chip("2027-03-14") == ("14", "Mär"))
        #expect(Day.axis(try #require(Day.date("2026-10-25"))) == "25. Okt.")
        #expect(Day.monthAxis(try #require(Day.date("2026-10-01"))) == "Okt. 26")
        #expect(Day.monthEnd("2026-02-10") == "2026-02-28")
        #expect(Day.monthEnd("2028-02-01") == "2028-02-29")
        #expect(Day.monthEnd("2026-12-31") == "2026-12-31")
    }

    @Test func monthsAverageTheirDays() {
        // A cut January, a whole February, a cut March
        var points: [(date: String, balance: Int)] = [("2026-01-30", 100), ("2026-01-31", 201)]
        var day = "2026-02-01"
        while day < "2026-03-01" {
            points.append((day, day < "2026-02-15" ? 1_000 : -1_000))
            day = Day.adding(days: 1, to: day)
        }
        points.append(("2026-03-01", 5))
        #expect(SeriesGrouping.months(points) == [
            BalanceBar(date: "2026-01-01", balance: 151, partial: true),
            BalanceBar(date: "2026-02-01", balance: 0, partial: false),
            BalanceBar(date: "2026-03-01", balance: 5, partial: true),
        ])
        #expect(SeriesGrouping.months([]).isEmpty)
    }

    @Test func iban() {
        #expect(formatIban("de89370400440532013000") == "DE89 3704 0044 0532 0130 00")
    }
}

@Suite("Pairing link")
struct PairingTests {
    @Test func readsServerAndCode() throws {
        // As shared/src/pairing.ts writes it
        let link = try #require(PairingLink("mbm://pair?server=https%3A%2F%2Fmbm.example.invalid&code=a%2Bb%2Fc%3D"))
        #expect(link.server.absoluteString == "https://mbm.example.invalid")
        #expect(link.secret == .code("a+b/c="))
    }

    @Test func readsTheTokenOfTheEarlierForm() throws {
        let link = try #require(PairingLink("mbm://pair?server=https%3A%2F%2Fmbm.example.invalid&token=a%2Bb%2Fc%3D"))
        #expect(link.secret == .token("a+b/c="))
    }

    @Test func refusesOthers() {
        #expect(PairingLink("otpauth://totp/x") == nil)
        #expect(PairingLink("mbm://pair?server=https%3A%2F%2Fa.invalid") == nil)
        #expect(PairingLink("mbm://pair?server=https%3A%2F%2Fa.invalid&code=") == nil)
        #expect(PairingLink("mbm://pair?server=https%3A%2F%2Fa.invalid%2Fx&code=t") == nil)
        #expect(PairingLink("mbm://pair?server=ftp%3A%2F%2Fa.invalid&code=t") == nil)
    }

    @Test func knowsUnencryptedAddresses() throws {
        for text in ["http://mbm.local:3040", "http://192.168.178.20:3040", "HTTP://mbm", "http://127.0.0.1.example.invalid"] {
            #expect(PairingLink.isUnencrypted(try #require(PairingLink.origin(text))), "\(text)")
        }
        for text in ["https://mbm.example.invalid", "192.168.178.20", "http://127.0.0.1:3041", "http://localhost:3041", "http://[::1]:3041"] {
            #expect(!PairingLink.isUnencrypted(try #require(PairingLink.origin(text))), "\(text)")
        }
    }

    @Test func typedAddress() {
        #expect(PairingLink.origin("mbm.example.invalid/")?.absoluteString == "https://mbm.example.invalid")
        #expect(PairingLink.origin("http://127.0.0.1:3040")?.absoluteString == "http://127.0.0.1:3040")
        #expect(PairingLink.origin("https://mbm.example.invalid/api") == nil)
    }
}

@Suite("Errors and events")
struct ProtocolTests {
    @Test func requiredNullsAreSent() throws {
        let filled = ServerMiddleware.fillNulls(Data(#"{"ids":[1]}"#.utf8), keys: ["categoryId"])
        let object = try #require(try JSONSerialization.jsonObject(with: filled) as? [String: Any])
        #expect(object["categoryId"] is NSNull)
        let kept = ServerMiddleware.fillNulls(Data(#"{"ids":[1],"categoryId":4}"#.utf8), keys: ["categoryId"])
        #expect((try JSONSerialization.jsonObject(with: kept) as? [String: Any])?["categoryId"] as? Int == 4)
    }

    @Test func errorAnswers() {
        let body = { (code: String) in Data(#"{"error":"\#(code)","message":"Text"}"#.utf8) }
        #expect(APIError.from(status: 200, body: nil) == nil)
        #expect(APIError.from(status: 401, body: body("signed_out")) == .signedOut)
        #expect(APIError.from(status: 423, body: body("session_locked")) == .sessionLocked)
        #expect(APIError.from(status: 423, body: body("locked")) == .serverLocked)
        #expect(APIError.from(status: 409, body: body("transfer_running")) == .server(status: 409, code: "transfer_running", message: "Text"))
        #expect(APIError.from(status: 502, body: Data("<html>".utf8))?.code == "http_502")
    }

    @Test func eventMessages() throws {
        let decode = { (json: String) in try JSONDecoder().decode(EventMessage.self, from: Data(json.utf8)).event }
        #expect(try decode(#"{"type":"changed","topics":["accounts","unread","unknownTopic"]}"#) == .changed([.accounts, .unread]))
        #expect(try decode(#"{"type":"session_locked"}"#) == .sessionLocked)
        #expect(try decode(#"{"type":"locked"}"#) == .locked)
        #expect(try decode(#"{"type":"signed_out"}"#) == .signedOut)
        #expect(try decode(#"{"type":"profile"}"#) == .profile)
        #expect(try decode(#"{"type":"sync","runs":[]}"#) == .sync([]))
        #expect(try decode(#"{"type":"later"}"#) == nil)
    }

    @Test func appAndServerFit() {
        #expect(AppAPI.fit(app: 3, server: (level: 3, min: 2)) == .fits)
        #expect(AppAPI.fit(app: 2, server: (level: 3, min: 2)) == .fits)
        #expect(AppAPI.fit(app: 1, server: (level: 3, min: 2)) == .appOutdated)
        #expect(AppAPI.fit(app: 4, server: (level: 3, min: 2)) == .serverOlder)
        // A server from before the levels
        #expect(AppAPI.fit(app: 1, server: nil) == .serverOlder)
    }

    /** AppAPI.level is the level of the contract the app is built from. */
    @Test func levelOfTheContract() throws {
        let contract = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appending(path: "Sources/MBMAPI/openapi.yaml")
        let text = try String(contentsOf: contract, encoding: .utf8)
        let match = try #require(text.firstMatch(of: /\n  x-mbm-app-api:\n    level: (\d+)\n/))
        #expect(Int(match.1) == AppAPI.level)
    }

    /** A newer server may add fields and enum values: the answer still reads. */
    @Test func laterAnswers() throws {
        let json = """
        {"id":"a","connectionId":1,"connectionName":"Musterbank","status":"paused","challenge":null,"accountIds":[7],
        "newTransactions":0,"newAccounts":[],"missingAccounts":[],"consentEndedAccounts":[],"ordersOnly":false,"ordersMessage":null,
        "foreignCurrency":0,"unreadable":0,"incompleteAccounts":[],"foreignAccounts":[],"noBalanceAccounts":[],"error":null,"message":null,
        "startedAt":"2026-12-20T10:00:00.000Z","finishedAt":null,"addedLater":{"nested":[1,2]}}
        """
        let run = try SyncRun(JSONDecoder().decode(Components.Schemas.SyncRun.self, from: Data(json.utf8)))
        #expect(run.status.known == nil)
        #expect(run.status.text == "paused")
        #expect(!run.isActive && run.failure == nil)

        let known = try SyncRun(JSONDecoder().decode(Components.Schemas.SyncRun.self, from: Data(json.replacingOccurrences(of: "paused", with: "approval").utf8)))
        #expect(known.status.known == .approval)
        #expect(known.status == Open(.approval))
        #expect(known.needsAttention)

        // A nullable enum reads null and a missing key as none
        let category = { (color: String) in
            try Category(JSONDecoder().decode(Components.Schemas.Category.self, from: Data("""
            {"id":3,"parentId":null,"name":"Kino","icon":"film-new",\(color)"flow":null,"position":0,"effectiveFlow":"sign",
            "count":0,"info":{"attributes":[],"notes":""}}
            """.utf8)))
        }
        #expect(try category(#""color":null,"#).color == nil)
        #expect(try category("").color == nil)
        #expect(try category(#""color":"ultraviolet","#).color == "ultraviolet")
        #expect(try category("").icon == "film-new")
    }

    @Test @MainActor func syncRuns() throws {
        let run = { (id: String, status: String, error: String?) in
            let json = """
            {"id":"\(id)","connectionId":1,"connectionName":"Musterbank","status":"\(status)","challenge":null,"accountIds":[7],
            "newTransactions":0,"newAccounts":[],"missingAccounts":[],"consentEndedAccounts":[],"ordersOnly":false,"ordersMessage":null,
            "foreignCurrency":0,"unreadable":0,"incompleteAccounts":[],"foreignAccounts":[],"noBalanceAccounts":[],"error":\(error.map { "\"\($0)\"" } ?? "null"),"message":\(error == nil ? "null" : "\"Text\""),
            "startedAt":"2026-12-20T10:00:00.000Z","finishedAt":null}
            """
            return try SyncRun(JSONDecoder().decode(Components.Schemas.SyncRun.self, from: Data(json.utf8)))
        }
        #expect(try run("a", "running", nil).failure == nil)
        #expect(try run("a", "done", nil).failure == nil)
        #expect(try run("a", "done", nil).notes.isEmpty)
        let losses = { (status: String) in
            let json = """
            {"id":"a","connectionId":1,"connectionName":"Musterbank","status":"\(status)","challenge":null,"accountIds":[7],
            "newTransactions":0,"newAccounts":[],"missingAccounts":[],"consentEndedAccounts":[],"ordersOnly":false,"ordersMessage":null,
            "foreignCurrency":0,"unreadable":2,"incompleteAccounts":[7],"foreignAccounts":[],"noBalanceAccounts":[],"error":null,"message":null,
            "startedAt":"2026-12-20T10:00:00.000Z","finishedAt":null}
            """
            return try SyncRun(JSONDecoder().decode(Components.Schemas.SyncRun.self, from: Data(json.utf8)))
        }
        #expect(try losses("done").notes == [
            "2 Umsätze nicht lesbar, sie fehlen im Konto.",
            "Für 1 Konto kam nur ein Teil der Umsätze an. Der nächste Abruf holt den Zeitraum noch einmal.",
        ])
        #expect(try losses("running").notes.isEmpty)
        #expect(try run("a", "error", "bank_error").failure == "Text")
        #expect(try run("a", "error", "cancelled").failure == nil)

        // The answer to the start must not bring back a run whose end an event already told
        let data = BankData()
        data.setRuns([try run("a", "done", nil)])
        data.addRuns([try run("a", "running", nil)])
        #expect(data.syncRuns.map(\.status.known) == [.done])
        #expect(!data.runningSync)
        data.addRuns([try run("b", "running", nil)])
        #expect(data.syncRuns.map(\.id) == ["b", "a"])
        #expect(data.runningSync)
    }

    @Test func scopes() {
        #expect(AccountScope.group(4).query == "group:4")
        #expect(AccountScope(query: "account:12") == .account(12))
        #expect(AccountScope(query: "all") == .all)
        #expect(AccountScope(query: "group:1,account:2") == .several([.group(1), .account(2)]))
        #expect(AccountScope(query: "group:1,account:2").query == "group:1,account:2")
        #expect(AccountScope(query: "group:1,konto:2") == .all)
        #expect(AccountScope.all.parts.isEmpty)
    }
}

/** Groups and accounts as in the web client's tests of lib/tree.ts; made up, no real data. */
struct G: TreeGroup {
    let id: Int
    var parentId: Int? = nil
    var position = 0
    var name = ""
    var infoDates: [InfoDate] = []
}

struct A: TreeAccount {
    let id: Int
    var groupId: Int? = nil
    var name = ""
    var balance = 0
    var isClosed = false
    var infoDates: [InfoDate] = []
}

@Suite("Account tree")
struct TreeTests {
    // Haushalt (1) with Konten (2) and Alt (3, only closed accounts), Leer (4) without accounts, Sparen (5)
    let groups = [
        G(id: 1, position: 0, name: "Haushalt"),
        G(id: 2, parentId: 1, position: 0, name: "Konten"),
        G(id: 3, parentId: 1, position: 1, name: "Alt"),
        G(id: 4, position: 2, name: "Leer"),
        G(id: 5, position: 1, name: "Sparen"),
    ]
    let accounts = [
        A(id: 10, groupId: 2, name: "Giro", balance: 100_00),
        A(id: 11, groupId: 3, name: "Altes Giro", balance: 5_00, isClosed: true),
        A(id: 12, groupId: 5, name: "Tagesgeld", balance: 1000_00),
        A(id: 13, name: "Bargeld", balance: 20_00),
    ]

    @Test func accountsOfAScope() {
        let ids = { (scope: AccountScope) in AccountTree.accounts(in: scope, groups: groups, accounts: accounts).map(\.id) }
        #expect(ids(.all) == [10, 11, 12, 13])
        #expect(ids(.group(1)) == [10, 11])
        #expect(ids(.several([.group(2), .account(13)])) == [10, 13])
        #expect(ids(.several([.group(5), .group(3)])) == [11, 12])
        #expect(AccountTree.sumBalance(AccountTree.accounts(in: .group(1), groups: groups, accounts: accounts)) == 100_00)
        #expect(!AccountTree.hasBalance(AccountTree.accounts(in: .group(3), groups: groups, accounts: accounts)))
    }

    @Test func withoutClosedAccounts() {
        let ids = { (groups: [G], accounts: [A]) in
            let shown = AccountTree.withoutClosed(groups: groups, accounts: accounts)
            return [shown.groups.map(\.id), shown.accounts.map(\.id)]
        }
        // Alt (3) goes with its closed account, Leer (4) without accounts stays
        #expect(ids(groups, accounts) == [[1, 2, 4, 5], [10, 12, 13]])
        // An empty group below a hidden one goes with it
        #expect(ids(groups + [G(id: 6, parentId: 3, position: 0, name: "Alt leer")], accounts) == [[1, 2, 4, 5], [10, 12, 13]])
        // An open account further down keeps the groups above it
        let below = [G(id: 6, parentId: 3, position: 0, name: "Neu")]
        #expect(ids(groups + below, accounts + [A(id: 14, groupId: 6)]) == [[1, 2, 3, 4, 5, 6], [10, 12, 13, 14]])
    }

    @Test func names() {
        let name = { (scope: AccountScope) in AccountTree.name(of: scope, groups: groups, accounts: accounts) }
        #expect(name(.all) == "Alle Konten")
        #expect(name(.group(5)) == "Sparen")
        #expect(name(.several([.group(5), .account(13)])) == "Sparen, Bargeld")
        #expect(name(.several([.group(1), .group(5), .account(13)])) == "Haushalt und 2 weitere")
        #expect(name(.account(99)) == "Unbekannt")
    }

    @Test func groupRows() {
        let rows = { (config: GroupCardConfig) in
            AccountTree.groupRows(groups: groups, accounts: accounts, config: config).map { "\($0.group.id)@\($0.depth)" }
        }
        #expect(rows(GroupCardConfig()) == ["1@0", "2@1", "3@1", "5@0", "4@0"])
        #expect(rows(GroupCardConfig(depth: 1)) == ["1@0", "5@0", "4@0"])
        #expect(rows(GroupCardConfig(rootGroupId: 1)) == ["2@0", "3@0"])
        #expect(rows(GroupCardConfig(empty: .hide, closed: .hide)) == ["1@0", "2@1", "5@0"])
        #expect(rows(GroupCardConfig(empty: .only)) == ["4@0"])
        // A hidden group passes its depth on to the shown ones below it
        #expect(rows(GroupCardConfig(closed: .only)) == ["3@0"])
        #expect(rows(GroupCardConfig(groupIds: [5, 2], depth: 1)) == ["2@0", "5@0"])
        #expect(AccountTree.noGroupsText(groups: groups, config: GroupCardConfig(groupIds: []), root: nil) == "Keine Kontogruppen ausgewählt.")
        #expect(AccountTree.noGroupsText(groups: groups, config: GroupCardConfig(), root: 2) == "Keine Untergruppen.")
        #expect(AccountTree.noGroupsText(groups: groups, config: GroupCardConfig(), root: 1) == "Keine passenden Kontogruppen.")
        #expect(AccountTree.noGroupsText(groups: [G](), config: GroupCardConfig(), root: nil) == "Noch keine Kontogruppen.")
    }

    @Test func comingDates() {
        var groups = groups
        groups[0] = G(id: 1, position: 0, name: "Haushalt", infoDates: [InfoDate(key: "Prüfung", date: "2027-01-10", balance: true)])
        groups[1] = G(id: 2, parentId: 1, position: 0, name: "Konten", infoDates: [InfoDate(key: "Termin", date: "2027-01-05", amount: 7_00)])
        var accounts = accounts
        accounts[0].infoDates = [InfoDate(key: "Zins", date: "2027-01-05", amount: 3_00), InfoDate(key: "Später", date: "2027-06-01")]
        accounts[1].infoDates = [InfoDate(key: "Aufgelöst", date: "2027-01-02")]
        accounts[3].infoDates = [InfoDate(key: "Bargeld zählen", date: "2027-01-03", balance: true)]
        let coming = { (scope: AccountScope, count: Int) in
            AccountTree.comingDates(scope: scope, groups: groups, accounts: accounts, from: "2027-01-01", days: 30, count: count).map { "\($0.key)=\($0.value.map(String.init) ?? "-")" }
        }
        #expect(coming(.all, 10) == ["Bargeld zählen=2000", "Termin=700", "Zins=300", "Prüfung=10000"])
        #expect(coming(.group(2), 10) == ["Termin=700", "Zins=300"])
        #expect(coming(.several([.group(2), .account(13)]), 2) == ["Bargeld zählen=2000", "Termin=700"])
        // Each date leads to its own account or group, not to the scope of the card
        let scopes = AccountTree.comingDates(scope: .all, groups: groups, accounts: accounts, from: "2027-01-01", days: 30, count: 10).map(\.scope)
        #expect(scopes == [.account(accounts[3].id), .group(2), .account(accounts[0].id), .group(1)])
    }
}

@Suite("Periods of the list")
struct ListPeriodTests {
    @Test func bounds() {
        let bounds = { (period: ListPeriod, today: String) in
            let b = period.bounds(today: today)
            return "\(b.from ?? "-") \(b.to ?? "-")"
        }
        #expect(bounds(.month, "2027-01-15") == "2027-01-01 -")
        #expect(bounds(.lastMonth, "2027-01-15") == "2026-12-01 2026-12-31")
        #expect(bounds(.lastMonth, "2027-03-31") == "2027-02-01 2027-02-28")
        #expect(bounds(.days30, "2027-01-30") == "2027-01-01 -")
        #expect(bounds(.all, "2027-01-15") == "- -")
    }

    @Test func periodOfACard() {
        #expect(["month", "lastMonth", "30", "90", "365"].map { ListPeriod(card: $0) } == [.month, .lastMonth, .days30, .days90, .year])
        #expect(ListPeriod(card: nil) == .month)
    }

    @Test func pendingAheadOnlyThisMonth() {
        let flow = Cashflow(income: 5_000, expenses: -3_000, aheadIncome: 1_000, aheadExpenses: -500, aheadCount: 2)
        #expect(flow.shown(for: .month) == (5_000, -3_000, ""))
        #expect(flow.shown(for: .days30) == (4_000, -2_500, "NICHT (ist:vorgemerkt datum>heute)"))
        #expect(Cashflow(income: 5_000, expenses: -3_000).shown(for: .year) == (5_000, -3_000, ""))
    }
}

@Suite("Sum of a category")
struct CategoryTotalTests {
    /// 1 › 2 › 3, and 4 beside them
    let parents: [Int: Int?] = [1: nil, 2: 1, 3: 2, 4: nil]
    let sums: [(categoryId: Int?, amount: Int)] = [(1, 1), (2, 10), (3, 100), (4, 1_000), (nil, 10_000)]

    func total(_ id: Int?, uncategorizedBelow parent: Int?) -> Int {
        BankData.total(ofCategory: id, sums: sums, parents: parents, uncategorizedParentId: parent)
    }

    @Test func countsSubcategories() {
        #expect(total(1, uncategorizedBelow: nil) == 111)
        #expect(total(3, uncategorizedBelow: nil) == 100)
        #expect(total(nil, uncategorizedBelow: nil) == 10_000)
    }

    @Test func countsUncategorizedWhereItSits() {
        #expect(total(1, uncategorizedBelow: 2) == 10_111)
        #expect(total(3, uncategorizedBelow: 2) == 100)
        #expect(total(4, uncategorizedBelow: 2) == 1_000)
        #expect(total(nil, uncategorizedBelow: 2) == 10_000)
    }
}

@Suite("Forecast")
struct ForecastTests {
    let start = Forecast.Point(date: "2026-12-20", balance: 500_00)

    @Test func staleAndContinued() {
        let forecast = { (asOf: String?) in Forecast(start: start, points: [.init(date: "2026-12-21", balance: 1)], asOf: asOf, withoutRest: false) }
        #expect(forecast("2026-12-17").stale == nil)
        #expect(forecast("2026-12-16").stale == "2026-12-16")
        #expect(forecast(nil).stale == nil)
        #expect(forecast(nil).continues(("2026-12-20", 500_00)))
        #expect(!forecast(nil).continues(("2026-12-20", 499_00)))
        #expect(!forecast(nil).continues(("2026-12-19", 500_00)))
        #expect(!forecast(nil).continues(nil))
    }
}

@Suite("Password behind Face ID")
struct PasswordUnlockTests {
    static let credentials = Credentials(server: URL(string: "https://mbm.example.de")!, token: "t", userName: "Anna")

    @MainActor @Test func forgettingTheDeviceDeletesThePassword() {
        let store = MemoryStore(Self.credentials, password: "geheim")
        let session = AppSession(store: store, deviceName: "Test")
        session.start()
        #expect(session.passwordUnlock)
        session.forget()
        #expect(!store.hasPassword())
        #expect(!session.passwordUnlock)
        #expect(session.phase == .unpaired)
    }

    @Test func passwordOnlyWhenAskedFor() async throws {
        let store = MemoryStore(Self.credentials, password: "geheim")
        #expect(try await store.open(reason: "", withPassword: false)?.password == nil)
        #expect(try await store.open(reason: "", withPassword: true)?.password == "geheim")
        #expect(try await store.load(reason: "") == Self.credentials)
    }
}
