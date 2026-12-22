// MBMCore against the web client: the same invented inputs, the results the web client gave for them
// (scripts/parity/cases.ts writes Fixtures/parity, npm run parity). A failure names the input; what is
// right then is decided case by case, not by changing the file.

import Foundation
import Testing
@testable import MBMCore

private func fixture<T: Decodable>(_ topic: String, as type: T.Type = T.self) throws -> T {
    let url = try #require(Bundle.module.url(forResource: topic, withExtension: "json", subdirectory: "Fixtures/parity"), "Fixtures/parity/\(topic).json fehlt: npm run parity")
    return try JSONDecoder().decode(T.self, from: Data(contentsOf: url))
}

@Suite("Parität mit dem Web-Client")
struct ParityTests {
    // ---------- Amounts ----------

    struct Money_: Decodable {
        struct Format: Decodable { let cents: Int; let plain: String; let signed: String }
        struct Short: Decodable { let cents: Int; let text: String }
        struct Iban: Decodable { let iban: String; let text: String }
        let format: [Format]
        let short: [Short]
        let iban: [Iban]
    }

    @Test func amounts() throws {
        let f = try fixture("money", as: Money_.self)
        for c in f.format {
            #expect(Money.format(c.cents) == c.plain, "format(\(c.cents))")
            #expect(Money.format(c.cents, signed: true) == c.signed, "format(\(c.cents), signed)")
        }
        for c in f.short {
            #expect(Money.short(c.cents) == c.text, "short(\(c.cents))")
        }
        for c in f.iban {
            #expect(formatIban(c.iban) == c.text, "formatIban(\(c.iban))")
        }
    }

    // ---------- Days ----------

    struct Days_: Decodable {
        struct Day_: Decodable {
            let day: String
            let short: String
            let axis: String
            let monthAxis: String
            let chip: [String]
            let monthStart: String
            let monthEnd: String
        }
        struct Shift: Decodable { let day: String; let by: Int; let result: String }
        let days: [Day_]
        let shifts: [Shift]
    }

    @Test func days() throws {
        let f = try fixture("days", as: Days_.self)
        for c in f.days {
            let date = try #require(Day.date(c.day))
            let chip = Day.chip(c.day)
            #expect(Day.short(c.day) == c.short, "short(\(c.day))")
            #expect(Day.axis(date) == c.axis, "axis(\(c.day))")
            #expect(Day.monthAxis(try #require(Day.date(Day.monthStart(c.day)))) == c.monthAxis, "monthAxis(\(c.day))")
            #expect([chip.day, chip.month] == c.chip, "chip(\(c.day))")
            #expect(Day.monthStart(c.day) == c.monthStart, "monthStart(\(c.day))")
            #expect(Day.monthEnd(c.day) == c.monthEnd, "monthEnd(\(c.day))")
        }
        for c in f.shifts {
            #expect(Day.adding(days: c.by, to: c.day) == c.result, "adding(\(c.by), \(c.day))")
        }
    }

    // ---------- Balance chart by month ----------

    struct Series_: Decodable {
        struct Point: Decodable { let date: String; let balance: Int }
        struct Bar: Decodable { let date: String; let balance: Int; let partial: Bool }
        let name: String
        let points: [Point]
        let months: [Bar]
    }

    @Test func monthBars() throws {
        for c in try fixture("series", as: [Series_].self) {
            let bars = SeriesGrouping.months(c.points.map { ($0.date, $0.balance) })
            let expected = c.months.map { BalanceBar(date: $0.date, balance: $0.balance, partial: $0.partial) }
            #expect(bars == expected, "Reihe \(c.name)")
        }
    }

    // ---------- Periods of the overview cards ----------

    struct Period_: Decodable { let today: String; let period: String; let from: String; let to: String }

    @Test func periods() throws {
        for c in try fixture("periods", as: [Period_].self) {
            let bounds = ListPeriod(card: c.period).bounds(today: c.today)
            #expect(bounds.from == c.from, "\(c.period) am \(c.today): von")
            // An open end is today: the web client writes it out
            #expect((bounds.to ?? c.today) == c.to, "\(c.period) am \(c.today): bis")
        }
    }

    // ---------- Forecast ----------

    struct Forecast_: Decodable { let start: String; let asOf: String?; let stale: String? }

    @Test func forecastStale() throws {
        for c in try fixture("forecast", as: [Forecast_].self) {
            let f = Forecast(start: .init(date: c.start, balance: 0), points: [], asOf: c.asOf, withoutRest: false)
            #expect(f.stale == c.stale, "stale(\(c.start), \(c.asOf ?? "nil"))")
        }
    }

    // ---------- Groups and accounts ----------

    struct Date_: Decodable { let key: String; let date: String; let amount: Int?; let balance: Bool }

    struct Group: Decodable, TreeGroup {
        let id: Int
        let parentId: Int?
        let position: Int
        let name: String
        let dates: [Date_]
        var infoDates: [InfoDate] { dates.map { InfoDate(key: $0.key, date: $0.date, amount: $0.amount, balance: $0.balance) } }
    }

    struct Acc: Decodable, TreeAccount {
        let id: Int
        let groupId: Int?
        let name: String
        let balance: Int
        let closed: Bool
        let dates: [Date_]
        var isClosed: Bool { closed }
        var infoDates: [InfoDate] { dates.map { InfoDate(key: $0.key, date: $0.date, amount: $0.amount, balance: $0.balance) } }
    }

    struct Tree_: Decodable {
        struct Subtree: Decodable { let id: Int; let ids: [Int] }
        struct Scope: Decodable { let scope: String; let accountIds: [Int]; let sum: Int; let hasBalance: Bool; let name: String }
        struct Config: Decodable { let groupIds: [Int]?; let rootGroupId: Int?; let depth: Int; let empty: String; let closed: String }
        struct Row: Decodable, Equatable { let groupId: Int; let accountIds: [Int]; let depth: Int }
        struct Rows: Decodable { let config: Config; let rows: [Row] }
        struct Coming: Decodable, Equatable { let key: String; let date: String; let owner: String; let scope: String; let value: Int? }
        struct Comings: Decodable { let scope: String; let from: String; let days: Int; let count: Int; let dates: [Coming] }
        let groups: [Group]
        let accounts: [Acc]
        let subtrees: [Subtree]
        let scopes: [Scope]
        let groupRows: [Rows]
        let coming: [Comings]
    }

    @Test func tree() throws {
        let f = try fixture("tree", as: Tree_.self)
        for c in f.subtrees {
            #expect(AccountTree.subtree(of: c.id, in: f.groups) == c.ids, "subtree(\(c.id))")
        }
        for c in f.scopes {
            let scope = AccountScope(query: c.scope)
            let accs = AccountTree.accounts(in: scope, groups: f.groups, accounts: f.accounts)
            #expect(accs.map(\.id) == c.accountIds, "accounts(\(c.scope))")
            #expect(AccountTree.sumBalance(accs) == c.sum, "sumBalance(\(c.scope))")
            #expect(AccountTree.hasBalance(accs) == c.hasBalance, "hasBalance(\(c.scope))")
            #expect(AccountTree.name(of: scope, groups: f.groups, accounts: f.accounts) == c.name, "name(\(c.scope))")
        }
        for c in f.groupRows {
            let config = GroupCardConfig(
                groupIds: c.config.groupIds,
                rootGroupId: c.config.rootGroupId,
                depth: c.config.depth,
                empty: try #require(GroupFilter(rawValue: c.config.empty)),
                closed: try #require(GroupFilter(rawValue: c.config.closed))
            )
            let rows = AccountTree.groupRows(groups: f.groups, accounts: f.accounts, config: config)
                .map { Tree_.Row(groupId: $0.group.id, accountIds: $0.accounts.map(\.id), depth: $0.depth) }
            #expect(rows == c.rows, "groupRows(\(c.config))")
        }
        for c in f.coming {
            let dates = AccountTree.comingDates(scope: AccountScope(query: c.scope), groups: f.groups, accounts: f.accounts, from: c.from, days: c.days, count: c.count)
                .map { Tree_.Coming(key: $0.key, date: $0.date, owner: $0.owner, scope: $0.scope.query, value: $0.value) }
            #expect(dates == c.dates, "comingDates(\(c.scope), \(c.from), \(c.days), \(c.count))")
        }
    }
}
