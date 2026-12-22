// The form of a transfer: what is entered, its checks before anything goes to the bank, and how a sent
// transfer becomes a form again. The same rules as clients/web/src/lib/transfer.ts and transferForm.ts
// (ParityTests); the server checks everything once more.

import Foundation

/** The fields an error can belong to; the raw values are the ids of the web client's fields. */
package enum TransferField: String, Sendable, CaseIterable {
    case account = "tr-acc", target = "tr-to", name = "tr-name", iban = "tr-iban", bic = "tr-bic"
    case amount = "tr-amount", remittance = "tr-purpose", pin = "tr-pin"
    case date = "tr-date", rhythm = "tr-rhythm", first = "tr-first", last = "tr-last"

    /** Chosen at the check: when it runs, and the PIN. */
    package var belongsToReview: Bool {
        switch self {
        case .pin, .date, .rhythm, .first, .last: true
        default: false
        }
    }
}

/** The bank's rules for orders from an account; nil where it does not offer them. */
public struct OrderRules: Decodable, Hashable, Sendable {
    package let scheduled: LeadTime?
    package let standing: RhythmRules?
    /** The same for changing an existing order. */
    package let scheduledChange: LeadTime?
    package let standingChange: StandingChangeRules?
}

/** How a transfer is carried out, as the form offers it. */
public enum ExecutionChoice: String, Codable, Sendable, CaseIterable {
    case now, instant, date, standing

    package var label: String {
        switch self {
        case .now: "Sofort"
        case .instant: "Echtzeit"
        case .date: "Am Datum"
        case .standing: "Regelmäßig"
        }
    }

    /** When it runs, in words. */
    package func text(date: String?, recurrence: Recurrence?) -> String {
        switch self {
        case .now: "am nächsten Bankarbeitstag"
        case .instant: "sofort, in Sekunden beim Empfänger"
        case .date: date.map { "am \(OrderDates.dateText($0))" } ?? ""
        case .standing: recurrence.map(OrderDates.text) ?? ""
        }
    }

    /** „Änderung des Dauerauftrags“. */
    var changeKind: String { "Änderung \(ofKind)" }
    var ofKind: String { self == .date ? "der Terminüberweisung" : "des Dauerauftrags" }

    /** What it is called: „Überweisung“, „Dauerauftrag“ … */
    package var kind: String {
        switch self {
        case .now: "Überweisung"
        case .instant: "Echtzeitüberweisung"
        case .date: "Terminüberweisung"
        case .standing: "Dauerauftrag"
        }
    }
}

/** What an account allows (`GET /api/transfers/accounts`). */
public protocol TransferSource {
    var transfer: Bool { get }
    var instant: Bool { get }
    var scheduled: Bool { get }
    var standing: Bool { get }
    var rules: OrderRules? { get }
}

extension TransferSource {
    /** The choices the account offers; a new order needs the bank's rules. */
    package var choices: [ExecutionChoice] {
        var out: [ExecutionChoice] = []
        if transfer { out.append(.now) }
        if instant { out.append(.instant) }
        if scheduled, rules?.scheduled != nil { out.append(.date) }
        if standing, rules?.standing != nil { out.append(.standing) }
        return out
    }
}

public struct TransferForm: Equatable, Sendable {
    package var accountId: Int?
    /** A rebooking: the own account to send to. nil: a transfer to anyone. */
    package var toAccountId: Int?
    package var payeeName = ""
    package var payeeIban = ""
    /** Only sent for SEPA countries outside the EEA. */
    package var payeeBic = ""
    public var amount = ""
    public var remittance = Array(repeating: "", count: Sepa.lines)
    /** The text the lines were made from; it goes to the bank as it is while no line is edited. */
    private var storedRemittance: String?
    package var pin = ""
    package var execution = ExecutionChoice.now
    /** `date`: the day; "" while none is chosen. */
    package var date = ""
    package var recurrence = Recurrence(unit: .month, every: 1, executionDay: 1, firstDate: "", lastDate: nil)
    /** The order this changes; nil: a new transfer or order. */
    package var change: OrderRef?

    public init() {}

    package var isRebooking: Bool { toAccountId != nil }
    package var cents: Int? { Money.parse(amount) }

    /** The remittance information as the bank gets it. */
    package var remittanceText: String { Sepa.text(remittance, stored: storedRemittance) }

    /** Starts the lines with a stored text. */
    mutating func take(remittance text: String) {
        remittance = Sepa.split(text)
        storedRemittance = text
    }

    /** The BIC the transfer carries: only where the form offers it, and only if one is entered. */
    package var bicToSend: String? {
        let bic = payeeBic.trimmed.uppercased()
        return !bic.isEmpty && Iban.needsBic(payeeIban) ? bic : nil
    }

    /** What it is called at the check. */
    package var kindLabel: String { change != nil ? execution.changeKind : isRebooking && execution == .now ? "Umbuchung" : execution.kind }

    /** When it runs, in words. */
    package var executionText: String { execution.text(date: date.isEmpty ? nil : date, recurrence: recurrence) }

    // ---------- Checks ----------

    /** The errors by field; empty when it can be sent. */
    package func problems(pinRequired: Bool, rules: OrderRules?, today: String = Day.today()) -> [TransferField: String] {
        var out: [TransferField: String] = [:]
        if accountId == nil { out[.account] = "Bitte ein Konto wählen." }

        let iban = Iban.clean(payeeIban)
        // A rebooking takes the IBAN of the account chosen: a problem with it shows there
        out[isRebooking ? .target : .iban] = iban.isEmpty ? "Bitte die IBAN eingeben." : Iban.problem(iban)

        let name = payeeName.trimmed
        out[.name] = name.isEmpty ? "Bitte den Empfänger eingeben." : name.length > Sepa.nameMax ? "Höchstens \(Sepa.nameMax) Zeichen." : Sepa.charsMessage(name)

        if let bic = bicToSend, !Iban.isBic(bic) { out[.bic] = "Die BIC hat 8 oder 11 Zeichen, die ersten 6 sind Buchstaben." }

        if let cents, cents > 0 {
            if cents > Sepa.maxCents { out[.amount] = "Der Betrag ist zu groß." }
        } else {
            out[.amount] = "Bitte einen Betrag größer als 0 eingeben."
        }

        out[.remittance] = Sepa.problem(remittance, stored: storedRemittance)
        if pinRequired, pin.isEmpty { out[.pin] = "Bitte die PIN eingeben." }

        switch execution {
        case .now, .instant: break
        case .date:
            if date.isEmpty {
                out[.date] = "Bitte das Datum wählen."
            } else if let r = scheduledRules(rules) {
                out[.date] = OrderDates.scheduledProblem(r, date, today: today)
            }
        case .standing:
            if recurrence.firstDate.isEmpty {
                out[.first] = "Bitte die erste Ausführung wählen."
            } else if let r = standingRules(rules), let problem = OrderDates.standingProblem(r, recurrence, today: today, firstDateFixed: recurrence.firstDate == change?.previous.recurrence?.firstDate) {
                out[problem.field] = problem.text
            }
        }
        return out
    }

    /** The bank's rules that count here: those for changes, or those for new orders. */
    package func scheduledRules(_ rules: OrderRules?) -> LeadTime? { change != nil ? rules?.scheduledChange : rules?.scheduled }
    package func standingRules(_ rules: OrderRules?) -> RhythmRules? { change != nil ? rules?.standingChange?.rhythm : rules?.standing }

    /** Texts as they go to the check: trimmed, the IBAN in groups. */
    package mutating func tidy() {
        payeeName = payeeName.trimmed
        payeeIban = formatIban(Iban.clean(payeeIban))
        payeeBic = payeeBic.trimmed.uppercased()
        remittance = remittance.map(\.trimmed)
        amount = Money.completed(amount)
    }

    // ---------- Accounts and payees ----------

    /** Takes an account to send from: what it does not allow falls back to its first choice. */
    public mutating func choose(accountId: Int, source: some TransferSource, before: OrderRules?, today: String = Day.today()) {
        if self.accountId != accountId { pin = "" }
        self.accountId = accountId
        if !source.choices.contains(execution) { execution = source.choices.first ?? .now }
        // Another bank may allow other rhythms: start from its first one
        if source.rules?.standing != before?.standing || recurrence.firstDate.isEmpty { recurrence = Self.firstRhythm(source.rules?.standing, today: today) }
        // A rebooking cannot go to the account it comes from
        if toAccountId == accountId { sendToAnyone() }
    }

    /** The first standing order the rules allow: monthly if offered, on the 1st. */
    static func firstRhythm(_ rules: RhythmRules?, today: String) -> Recurrence {
        let first = OrderDates.rhythms(rules).first
        let unit = first?.unit ?? .month
        let day = OrderDates.days(unit, rules).first?.value ?? 1
        return Recurrence(unit: unit, every: first?.every ?? 1, executionDay: day, firstDate: rules.map { OrderDates.earliestFirstRun($0, unit, day, today: today) } ?? "", lastDate: nil)
    }

    /** Another way to run it. The calendar always shows a day: a date starts with the first the bank takes. */
    public mutating func choose(execution choice: ExecutionChoice, rules: OrderRules?, today: String = Day.today()) {
        execution = choice
        if choice == .date, date.isEmpty, let rules = rules?.scheduled { date = OrderDates.toBankingDay(OrderDates.range(rules, today: today).earliest) }
    }

    /** Another rhythm or day. The first run of a new order follows; a change keeps its own unless asked to. */
    package mutating func choose(unit: Recurrence.Unit, every: Int, executionDay: Int, rules: RhythmRules?, today: String = Day.today()) {
        let days = OrderDates.days(unit, rules, keep: change != nil && unit == recurrence.unit ? executionDay : nil)
        let keep = unit == recurrence.unit && days.contains { $0.value == executionDay }
        recurrence.unit = unit
        recurrence.every = every
        recurrence.executionDay = keep ? executionDay : days.first?.value ?? 1
        if change == nil, let rules { recurrence.firstDate = OrderDates.earliestFirstRun(rules, unit, recurrence.executionDay, today: today) }
    }

    public mutating func take(payee name: String, iban: String, bic: String?) {
        payeeName = String(name.prefix(Sepa.nameMax))
        payeeIban = formatIban(iban)
        payeeBic = bic ?? ""
    }

    /**
     * A rebooking to an own account: its IBAN, its holder as the bank reports it, else the name last used
     * for that IBAN, else none, to be entered.
     */
    package mutating func rebook(to id: Int, iban: String, owner: String?, payees: [(name: String, iban: String)]) {
        toAccountId = id
        let clean = Iban.clean(iban)
        take(payee: owner ?? payees.first { Iban.clean($0.iban) == clean }?.name ?? "", iban: clean, bic: nil)
    }

    /** Back to a transfer to anyone: a payee taken from an own account goes. */
    package mutating func sendToAnyone() {
        guard isRebooking else { return }
        toAccountId = nil
        take(payee: "", iban: "", bic: nil)
    }
}
