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

    // ---------- Transfers ----------

    struct Transfer_: Decodable {
        struct Iban_: Decodable { let iban: String; let problem: String?; let typed: String; let needsBic: Bool }
        struct Text: Decodable { let text: String; let message: String?; let wrap: [String]; let split: [String] }
        struct Lines: Decodable { let lines: [String]; let joined: String }
        struct Amount: Decodable { let text: String; let cents: Int?; let completed: String }
        struct Input: Decodable { let cents: Int; let text: String }
        struct Banking: Decodable { let day: String; let banking: Bool; let next: String; let text: String }
        struct Runs: Decodable { let today: String; let year: [String]; let next: [String] }
        struct Rhythm: Decodable { let recurrence: Recurrence; let label: String; let text: String; let runs: [Runs] }
        struct Option: Decodable, Equatable { let unit: Recurrence.Unit; let every: Int; let label: String }
        struct DayOption: Decodable, Equatable { let value: Int; let label: String }
        struct Fresh: Decodable { let unit: Recurrence.Unit; let every: Int; let executionDay: Int; let firstDate: String }
        struct Start: Decodable { let today, earliest, latest, first, ultimo, friday: String; let fresh: Fresh }
        struct Rules: Decodable { let rules: RhythmRules; let rhythms: [Option]; let monthDays: [DayOption]; let weekDays: [DayOption]; let starts: [Start] }
        struct Form: Decodable {
            let kind, accountId, toAccountId, payeeName, payeeIban, payeeBic, amount, pin, execution, date, firstDate, lastDate: String
            let instant: Bool
            let remittance: [String]
            let unit: Recurrence.Unit
            let every, executionDay: Int

            var form: TransferForm {
                var f = TransferForm()
                f.accountId = Int(accountId)
                f.toAccountId = kind == "rebook" ? Int(toAccountId) : nil
                f.payeeName = payeeName
                f.payeeIban = payeeIban
                f.payeeBic = payeeBic
                f.amount = amount
                f.remittance = remittance
                f.pin = pin
                f.execution = instant ? .instant : ExecutionChoice(rawValue: execution)!
                f.date = date
                f.recurrence = Recurrence(unit: unit, every: every, executionDay: executionDay, firstDate: firstDate, lastDate: lastDate.isEmpty ? nil : lastDate)
                return f
            }
        }
        struct Checked: Decodable { let form: Form; let pinRequired: Bool; let problems: [String: String] }
        struct Source: Decodable, TransferSource {
            let transfer, instant, scheduled, standing: Bool
            let orderRules: OrderRules?
            var rules: OrderRules? { orderRules }
        }
        struct Choices: Decodable { let account: Source; let choices: [ExecutionChoice] }
        struct Vop: Decodable { let result: String; let title: String?; let second: Bool }
        struct Name: Decodable { let execution: String; let instant: Bool; let action: String; let unconfirmed: Bool; let kind: String; let executed: String; let when: String }
        struct Change: Decodable {
            struct Field: Decodable { let label, before, after: String }
            let kind: OrderKind
            let previous: OrderSnapshot
            let form: Form
            let what: String
            let changeable: ChangeableParts
            let problems: [String: String]
            let changed: [Field]
            let rhythms: [Option]
            let days: [DayOption]
        }
        struct Writes: Decodable {
            struct May: Decodable { let change, remove: Bool }
            struct Account: Decodable, OrderPermissions { let changeScheduled, deleteScheduled, changeStanding, deleteStanding: Bool }
            let kind: OrderKind
            let account: Account?
            let bankOrderId, nextDate: String?
            let canChange, canDelete: Bool?
            let may: May
        }
        struct OrderRhythm: Decodable { let recurrence: Recurrence?; let executionDate: String?; let text: String }
        let changeRules: OrderRules
        let changes: [Change]
        let writes: [Writes]
        let orderRhythms: [OrderRhythm]
        let ibans: [Iban_]
        let texts: [Text]
        let lines: [Lines]
        let amounts: [Amount]
        let inputs: [Input]
        let bankingDays: [Banking]
        let rhythms: [Rhythm]
        let rules: [Rules]
        let today: String
        let formRules: OrderRules
        let forms: [Checked]
        let choices: [Choices]
        let choiceLabels: [String: String]
        let statusLabels: [String: String]
        let vop: [Vop]
        let names: [Name]
    }

    @Test func transferTexts() throws {
        let f = try fixture("transfer", as: Transfer_.self)
        for c in f.ibans {
            #expect(Iban.problem(c.iban) == c.problem, "problem(\(c.iban))")
            #expect(Iban.asTyped(c.iban) == c.typed, "asTyped(\(c.iban))")
            #expect(Iban.needsBic(c.iban) == c.needsBic, "needsBic(\(c.iban))")
        }
        for c in f.texts {
            #expect(Sepa.charsMessage(c.text) == c.message, "charsMessage(\(c.text))")
            #expect(Sepa.wrap(c.text) == c.wrap, "wrap(\(c.text))")
            #expect(Sepa.split(c.text) == c.split, "split(\(c.text))")
        }
        for c in f.lines { #expect(Sepa.join(c.lines) == c.joined, "join(\(c.lines))") }
        for c in f.amounts {
            #expect(Money.parse(c.text) == c.cents, "parse(\(c.text))")
            #expect(Money.completed(c.text) == c.completed, "completed(\(c.text))")
        }
        for c in f.inputs { #expect(Money.input(c.cents) == c.text, "input(\(c.cents))") }
    }

    @Test func orderDates() throws {
        let f = try fixture("transfer", as: Transfer_.self)
        for c in f.bankingDays {
            #expect(OrderDates.isBankingDay(c.day) == c.banking, "isBankingDay(\(c.day))")
            #expect(OrderDates.toBankingDay(c.day) == c.next, "toBankingDay(\(c.day))")
            #expect(OrderDates.dateText(c.day) == c.text, "dateText(\(c.day))")
        }
        for c in f.rhythms {
            #expect(OrderDates.label(c.recurrence) == c.label)
            #expect(OrderDates.text(c.recurrence) == c.text)
            for r in c.runs {
                #expect(OrderDates.runs(c.recurrence, from: r.today, to: OrderDates.adding(366, to: r.today)) == r.year, "runs(\(c.label), \(r.today))")
                #expect(OrderDates.nextRuns(c.recurrence, today: r.today) == r.next, "nextRuns(\(c.label), \(r.today))")
            }
        }
        for c in f.rules {
            #expect(OrderDates.rhythms(c.rules).map { .init(unit: $0.unit, every: $0.every, label: $0.label) } == c.rhythms)
            #expect(OrderDates.days(.month, c.rules).map { .init(value: $0.value, label: $0.label) } == c.monthDays)
            #expect(OrderDates.days(.week, c.rules).map { .init(value: $0.value, label: $0.label) } == c.weekDays)
            for s in c.starts {
                let range = OrderDates.range(c.rules.lead, today: s.today)
                #expect(range.earliest == s.earliest)
                #expect(range.latest == s.latest)
                #expect(OrderDates.earliestFirstRun(c.rules, .month, 15, today: s.today) == s.first)
                #expect(OrderDates.earliestFirstRun(c.rules, .month, 99, today: s.today) == s.ultimo)
                #expect(OrderDates.earliestFirstRun(c.rules, .week, 5, today: s.today) == s.friday)
                let fresh = Recurrence(unit: s.fresh.unit, every: s.fresh.every, executionDay: s.fresh.executionDay, firstDate: s.fresh.firstDate, lastDate: nil)
                #expect(TransferForm.firstRhythm(c.rules, today: s.today) == fresh)
            }
        }
    }

    @Test func transferChecks() throws {
        let f = try fixture("transfer", as: Transfer_.self)
        for c in f.forms {
            let problems = c.form.form.problems(pinRequired: c.pinRequired, rules: f.formRules, today: f.today)
            #expect(Dictionary(uniqueKeysWithValues: problems.map { ($0.key.rawValue, $0.value) }) == c.problems, "\(c.form)")
        }
        for c in f.choices { #expect(c.account.choices == c.choices) }
    }

    /// The change of an order: what the form starts with, the bank's rules for changes, before and after.
    @Test func orderChanges() throws {
        let f = try fixture("transfer", as: Transfer_.self)
        for c in f.changes {
            let ref = OrderRef(kind: c.kind, orderId: 1, accountId: 1, previous: c.previous, nextDate: nil)
            let start = TransferForm(changing: ref)
            var form = c.form.form
            form.change = ref
            if c.changed.isEmpty { #expect(start.payeeIban == form.payeeIban && start.amount == form.amount && start.remittance == form.remittance && start.date == form.date && start.execution == form.execution) }
            if c.changed.isEmpty, c.kind == .standing { #expect(start.recurrence == form.recurrence) }
            #expect(form.kindLabel == c.what)
            #expect(form.changeable(f.changeRules) == c.changeable)
            let problems = form.problems(pinRequired: false, rules: f.changeRules, today: f.today)
            #expect(Dictionary(uniqueKeysWithValues: problems.map { ($0.key.rawValue, $0.value) }) == c.problems, "\(c.form)")
            #expect(form.changes == c.changed.map { OrderChange(label: $0.label, before: $0.before, after: $0.after) })
            let rules = f.changeRules.standingChange?.rhythm
            #expect(OrderDates.rhythms(rules, keep: form.recurrence).map { Transfer_.Option(unit: $0.unit, every: $0.every, label: $0.label) } == c.rhythms)
            #expect(OrderDates.days(form.recurrence.unit, rules, keep: form.recurrence.executionDay).map { Transfer_.DayOption(value: $0.value, label: $0.label) } == c.days)
        }
    }

    @Test func orderTexts() throws {
        let f = try fixture("transfer", as: Transfer_.self)
        for c in f.writes {
            let order = BankOrder.sample(c.kind, nextDate: c.nextDate, bankOrderId: c.bankOrderId, canChange: c.canChange, canDelete: c.canDelete)
            let may = order.writes(c.account)
            #expect(may.change == c.may.change && may.remove == c.may.remove, "\(c)")
        }
        for c in f.orderRhythms {
            #expect(BankOrder.sample(c.recurrence == nil ? .scheduled : .standing, executionDate: c.executionDate, recurrence: c.recurrence).rhythmText == c.text)
        }
    }

    @Test func transferNames() throws {
        let f = try fixture("transfer", as: Transfer_.self)
        #expect(Dictionary(uniqueKeysWithValues: ExecutionChoice.allCases.map { ($0.rawValue, $0.label) }) == f.choiceLabels)
        #expect(Dictionary(uniqueKeysWithValues: TransferStatus.allCases.map { ($0.rawValue, $0.label) }) == f.statusLabels)
        #expect(f.vop.count == VopResult.allCases.count)
        for c in f.vop {
            let result = try #require(VopResult(rawValue: c.result))
            #expect(result.title == c.title)
            #expect(result.needsSecondConfirm == c.second)
        }
        let rhythm = f.rhythms[0].recurrence
        for c in f.names {
            let t = Transfer.sample(execution: c.execution, instant: c.instant, action: c.action, unconfirmed: c.unconfirmed, executionDate: "2026-12-26", recurrence: rhythm)
            #expect(t.kindLabel == c.kind, "\(c)")
            #expect(t.outcomeTitle == c.executed, "\(c)")
            #expect(t.executionText == c.when, "\(c)")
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
