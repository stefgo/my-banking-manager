// Orders the bank holds for an account, standing orders and scheduled transfers, as last fetched, and
// what a change of one touches. The same rules as clients/web/src/lib/orders.ts and transferForm.ts
// (ParityTests); the bank is the source, the server checks every change once more.

import Foundation

/** A bank account whose orders the user can fetch, and what may be written there. */
package struct OrderAccount: Hashable, Sendable, OrderPermissions {
    package let accountId: Int
    /** The bank wants an approval for every fetch of the orders. */
    package let needsApproval: Bool
    package let fetchedAt: String?
    package let changeScheduled: Bool
    package let deleteScheduled: Bool
    package let changeStanding: Bool
    package let deleteStanding: Bool
}

public enum OrderKind: String, Codable, Sendable {
    case standing, scheduled

    package var label: String { execution.kind }
    package var execution: ExecutionChoice { self == .standing ? .standing : .date }
}

public struct BankOrder: Identifiable, Equatable, Sendable {
    package let kind: OrderKind
    package let orderId: Int
    package let accountId: Int
    package let payeeName: String
    package let payeeIban: String
    package let payeeBic: String?
    /** Not negative; an order is always a debit of its account. */
    package let amount: Int
    package let remittance: String
    /** The payee is another account in MBM. */
    package let payeeAccountId: Int?
    /** The next run, today included; nil if it has ended. */
    package let nextDate: String?
    package let bankOrderId: String?
    /** nil: the bank does not say. */
    package let canChange: Bool?
    package let canDelete: Bool?
    package let fetchedAt: String
    package let executionDate: String?
    /** nil for a scheduled transfer, and for a rhythm only a newer server knows. */
    package let recurrence: Recurrence?

    /** Standing orders and scheduled transfers have separate ids; this names one of either. */
    public var id: String { "\(kind.rawValue):\(orderId)" }

    /** „monatlich am 1.“ or „einmalig am 05.12.2026“. */
    package var rhythmText: String {
        switch kind {
        case .standing: recurrence.map(OrderDates.label) ?? "regelmäßig"
        case .scheduled: "einmalig am \(executionDate.map(Day.short) ?? "–")"
        }
    }

    /**
     * Whether the user may change or delete it through MBM: an own login whose bank offers it for the
     * account, an order identification, the bank does not forbid it, and the order still runs.
     */
    package func writes(_ account: (some OrderPermissions)?) -> (change: Bool, remove: Bool) {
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

/** What the user's login may write at the bank for an account. */
package protocol OrderPermissions {
    var changeScheduled: Bool { get }
    var deleteScheduled: Bool { get }
    var changeStanding: Bool { get }
    var deleteStanding: Bool { get }
}

/** An order as it was before a change or deletion. */
public struct OrderSnapshot: Codable, Hashable, Sendable {
    package let payeeName: String
    package let payeeIban: String
    package let payeeBic: String?
    package let amount: Int
    package let remittance: String
    package let executionDate: String?
    package let recurrence: Recurrence?
}

/** The order a change or deletion is about. */
public struct OrderRef: Hashable, Sendable {
    package let kind: OrderKind
    package let orderId: Int
    package let accountId: Int
    package let previous: OrderSnapshot
    /** Its next run; nil if not known. */
    package let nextDate: String?

    /** The next run is so close that the bank may still carry it out after a deletion. */
    package func runsSoon(today: String = Day.today()) -> Bool {
        nextDate.map { $0 <= OrderDates.adding(3, to: today) } ?? false
    }
}

/** Which parts of a standing order a change may touch. */
package struct ChangeableParts: Codable, Hashable, Sendable {
    package let payeeAccount, payeeName, amount, remittance, firstDate, unit, every, executionDay, lastDate: Bool

    /** Where the bank does not say: all but the unit, months or weeks. */
    static let all = ChangeableParts(payeeAccount: true, payeeName: true, amount: true, remittance: true, firstDate: true, unit: false, every: true, executionDay: true, lastDate: true)
}

/** The bank's rules for the change of a standing order. */
package struct StandingChangeRules: Decodable, Hashable, Sendable {
    package let rhythm: RhythmRules
    package let changeable: ChangeableParts

    init(rhythm: RhythmRules, changeable: ChangeableParts) {
        self.rhythm = rhythm
        self.changeable = changeable
    }

    private enum CodingKeys: CodingKey { case changeable }

    /** The server writes both side by side in one object. */
    package init(from decoder: Decoder) throws {
        rhythm = try RhythmRules(from: decoder)
        changeable = try decoder.container(keyedBy: CodingKeys.self).decode(ChangeableParts.self, forKey: .changeable)
    }
}

/** A field a change touches, before and after. */
package struct OrderChange: Hashable, Sendable {
    package let label: String
    package let before: String
    package let after: String
    /** The two texts are amounts, which „Beträge ausblenden“ covers. */
    package var isAmount: Bool { label == Self.amountLabel }

    static let amountLabel = "Betrag"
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
        take(remittance: p.remittance)
        execution = order.kind.execution
        date = p.executionDate ?? ""
        if let r = p.recurrence { recurrence = r }
    }

    /** What the change may touch; nil for a new transfer: everything. */
    package func changeable(_ rules: OrderRules?) -> ChangeableParts? {
        guard let change else { return nil }
        return change.kind == .standing ? rules?.standingChange?.changeable ?? .all : .all
    }

    /** What differs from the order as it was. */
    package var changes: [OrderChange] {
        guard let p = change?.previous else { return [] }
        var out: [OrderChange] = []
        func add(_ label: String, _ before: String, _ after: String) {
            if before != after { out.append(OrderChange(label: label, before: before, after: after)) }
        }
        add("Empfänger", p.payeeName, payeeName.trimmed)
        add("IBAN", formatIban(p.payeeIban), formatIban(Iban.clean(payeeIban)))
        add(OrderChange.amountLabel, Money.format(p.amount), Money.format(cents ?? 0))
        add("Verwendungszweck", p.remittance, remittanceText)
        if let day = p.executionDate { add("Ausführung", Day.short(day), date.isEmpty ? "" : Day.short(date)) }
        if let r = p.recurrence { add("Turnus", OrderDates.text(r), OrderDates.text(recurrence)) }
        return out
    }
}
