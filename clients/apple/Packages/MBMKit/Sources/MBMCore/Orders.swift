// Orders the bank holds for an account, standing orders and scheduled transfers, as last fetched, and
// what a change of one touches. The same rules as clients/web/src/lib/orders.ts and transferForm.ts
// (ParityTests); the bank is the source, the server checks every change once more.

import Foundation

public typealias OrderAccount = Operations.ListOrders.Output.Ok.Body.JsonPayload.AccountsPayloadPayload

extension Operations.ListOrders.Output.Ok.Body.JsonPayload.OrdersPayloadPayload.Case1Payload.UnitPayload: OpenEnum {}

public enum OrderKind: String, Codable, Sendable {
    case standing, scheduled

    public var label: String { execution.kind }
    public var execution: ExecutionChoice { self == .standing ? .standing : .date }
}

public struct BankOrder: Identifiable, Equatable, Sendable {
    public let kind: OrderKind
    public let orderId: Int
    public let accountId: Int
    public let payeeName: String
    public let payeeIban: String
    public let payeeBic: String?
    /** Not negative; an order is always a debit of its account. */
    public let amount: Int
    public let remittance: String
    /** The payee is another account in MBM. */
    public let payeeAccountId: Int?
    /** The next run, today included; nil if it has ended. */
    public let nextDate: String?
    public let bankOrderId: String?
    /** nil: the bank does not say. */
    public let canChange: Bool?
    public let canDelete: Bool?
    public let fetchedAt: String
    public let executionDate: String?
    /** nil for a scheduled transfer, and for a rhythm only a newer server knows. */
    public let recurrence: Recurrence?

    /** Standing orders and scheduled transfers have separate ids; this names one of either. */
    public var id: String { "\(kind.rawValue):\(orderId)" }

    /** „monatlich am 1.“ or „einmalig am 05.12.2026“. */
    public var rhythmText: String {
        switch kind {
        case .standing: recurrence.map(OrderDates.label) ?? "regelmäßig"
        case .scheduled: "einmalig am \(executionDate.map(Day.short) ?? "–")"
        }
    }

    /**
     * Whether the user may change or delete it through MBM: an own login whose bank offers it for the
     * account, an order identification, the bank does not forbid it, and the order still runs.
     */
    public func writes(_ account: (some OrderPermissions)?) -> (change: Bool, remove: Bool) {
        guard let account, bankOrderId?.isEmpty == false, nextDate != nil else { return (false, false) }
        let standing = kind == .standing
        return (
            canChange != false && (standing ? account.changeStanding : account.changeScheduled),
            canDelete != false && (standing ? account.deleteStanding : account.deleteScheduled)
        )
    }

    public var ref: OrderRef {
        OrderRef(
            kind: kind, orderId: orderId, accountId: accountId,
            previous: OrderSnapshot(payeeName: payeeName, payeeIban: payeeIban, payeeBic: payeeBic, amount: amount, remittance: remittance, executionDate: executionDate, recurrence: recurrence),
            nextDate: nextDate
        )
    }
}

extension BankOrder {
    init(_ answer: Operations.ListOrders.Output.Ok.Body.JsonPayload.OrdersPayloadPayload) {
        switch answer {
        case let .case1(o):
            self.init(
                kind: .standing, orderId: o.id, accountId: o.accountId, payeeName: o.payeeName, payeeIban: o.payeeIban, payeeBic: o.payeeBic, amount: o.amount, remittance: o.remittance,
                payeeAccountId: o.payeeAccountId, nextDate: o.nextDate, bankOrderId: o.bankOrderId, canChange: o.canChange, canDelete: o.canDelete, fetchedAt: o.fetchedAt, executionDate: nil,
                recurrence: o.unit.known.map { Recurrence(unit: $0 == .month ? .month : .week, every: o.every, executionDay: o.executionDay, firstDate: o.firstDate, lastDate: o.lastDate) }
            )
        case let .case2(o):
            self.init(
                kind: .scheduled, orderId: o.id, accountId: o.accountId, payeeName: o.payeeName, payeeIban: o.payeeIban, payeeBic: o.payeeBic, amount: o.amount, remittance: o.remittance,
                payeeAccountId: o.payeeAccountId, nextDate: o.nextDate, bankOrderId: o.bankOrderId, canChange: o.canChange, canDelete: o.canDelete, fetchedAt: o.fetchedAt,
                executionDate: o.executionDate, recurrence: nil
            )
        }
    }
}

/** What the user's login may write at the bank for an account. */
public protocol OrderPermissions {
    var changeScheduled: Bool { get }
    var deleteScheduled: Bool { get }
    var changeStanding: Bool { get }
    var deleteStanding: Bool { get }
}

extension OrderAccount: OrderPermissions {}

/** An order as it was before a change or deletion. */
public struct OrderSnapshot: Codable, Hashable, Sendable {
    public let payeeName: String
    public let payeeIban: String
    public let payeeBic: String?
    public let amount: Int
    public let remittance: String
    public let executionDate: String?
    public let recurrence: Recurrence?
}

/** The order a change or deletion is about. */
public struct OrderRef: Hashable, Sendable {
    public let kind: OrderKind
    public let orderId: Int
    public let accountId: Int
    public let previous: OrderSnapshot
    /** Its next run; nil if not known. */
    public let nextDate: String?

    /** The next run is so close that the bank may still carry it out after a deletion. */
    public func runsSoon(today: String = Day.today()) -> Bool {
        nextDate.map { $0 <= OrderDates.adding(3, to: today) } ?? false
    }
}

/** Which parts of a standing order a change may touch. */
public struct ChangeableParts: Codable, Hashable, Sendable {
    public let payeeAccount, payeeName, amount, remittance, firstDate, unit, every, executionDay, lastDate: Bool

    /** Where the bank does not say: all but the unit, months or weeks. */
    static let all = ChangeableParts(payeeAccount: true, payeeName: true, amount: true, remittance: true, firstDate: true, unit: false, every: true, executionDay: true, lastDate: true)
}

/** The bank's rules for the change of a standing order. */
public struct StandingChangeRules: Decodable, Hashable, Sendable {
    public let rhythm: RhythmRules
    public let changeable: ChangeableParts

    init(rhythm: RhythmRules, changeable: ChangeableParts) {
        self.rhythm = rhythm
        self.changeable = changeable
    }

    private enum CodingKeys: CodingKey { case changeable }

    /** The server writes both side by side in one object. */
    public init(from decoder: Decoder) throws {
        rhythm = try RhythmRules(from: decoder)
        changeable = try decoder.container(keyedBy: CodingKeys.self).decode(ChangeableParts.self, forKey: .changeable)
    }
}

/** A field a change touches, before and after. */
public struct OrderChange: Hashable, Sendable {
    public let label: String
    public let before: String
    public let after: String
}

extension TransferForm {
    /** The change of an order: starts with the order as it is. */
    public init(changing order: OrderRef) {
        self.init()
        let p = order.previous
        change = order
        accountId = order.accountId
        take(payee: p.payeeName, iban: p.payeeIban, bic: p.payeeBic)
        amount = Money.input(p.amount)
        remittance = Sepa.split(p.remittance)
        execution = order.kind.execution
        date = p.executionDate ?? ""
        if let r = p.recurrence { recurrence = r }
    }

    /** What the change may touch; nil for a new transfer: everything. */
    public func changeable(_ rules: OrderRules?) -> ChangeableParts? {
        guard let change else { return nil }
        return change.kind == .standing ? rules?.standingChange?.changeable ?? .all : .all
    }

    /** What differs from the order as it was. */
    public var changes: [OrderChange] {
        guard let p = change?.previous else { return [] }
        var out: [OrderChange] = []
        func add(_ label: String, _ before: String, _ after: String) {
            if before != after { out.append(OrderChange(label: label, before: before, after: after)) }
        }
        add("Empfänger", p.payeeName, payeeName.trimmed)
        add("IBAN", formatIban(p.payeeIban), formatIban(Iban.clean(payeeIban)))
        add("Betrag", Money.format(p.amount), Money.format(cents ?? 0))
        add("Verwendungszweck", p.remittance, Sepa.join(remittance))
        if let day = p.executionDate { add("Ausführung", Day.short(day), date.isEmpty ? "" : Day.short(date)) }
        if let r = p.recurrence { add("Turnus", OrderDates.text(r), OrderDates.text(recurrence)) }
        return out
    }
}
