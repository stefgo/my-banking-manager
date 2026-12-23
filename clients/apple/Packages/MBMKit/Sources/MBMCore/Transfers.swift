// Sent transfers as the app shows them (texts as in clients/web/src/lib/transfer.ts), and sending one
// without ever sending it twice.

import Foundation

/** An account the user can send transfers from, and what its bank allows. */
public struct TransferAccount: Identifiable, Hashable, Sendable, TransferSource {
    public let id: Int
    package let name: String
    /** The bank checks whether the name fits the IBAN. */
    package let payeeVerification: Bool
    /** The PIN is not stored: it has to be typed for every order. */
    package let pinRequired: Bool
    public let transfer: Bool
    public let instant: Bool
    public let scheduled: Bool
    public let standing: Bool
    public let rules: OrderRules?
}

package enum TransferStatus: String, CaseIterable, Sendable {
    case submitting
    case awaitingVopConfirm = "awaiting_vop_confirm"
    case awaitingTan = "awaiting_tan"
    case executed, rejected, failed, cancelled, unknown
}

/** What the bank's check of the name gave. */
package enum VopResult: String, CaseIterable, Sendable {
    case match
    case closeMatch = "close_match"
    case noMatch = "no_match"
    case notApplicable = "not_applicable"
    case pending, none
}

/** A transfer, or an order that was created, changed or deleted, from sending it until it is over. */
public struct Transfer: Identifiable, Hashable, Sendable {
    package enum Execution: String, CaseIterable, Sendable { case now, date, standing }
    package enum Action: String, CaseIterable, Sendable { case create, change, delete }

    /** The check of the payee's name (Verification of Payee). */
    package struct Vop: Hashable, Sendable {
        package let result: Open<VopResult>
        /** The name the bank knows. */
        package let payeeName: String?
        package let reason: String?
        package let explanation: String
        /** The explanation carries markup. */
        package let structured: Bool
    }

    public let id: Int
    package let accountId: Int
    package let createdByName: String
    /** Started by the signed-in user. */
    package let mine: Bool
    package let payeeName: String
    package let payeeIban: String
    package let payeeBic: String?
    package let amount: Int
    package let remittance: String
    package let endToEndId: String
    package let instant: Bool
    package let execution: Open<Execution>
    package let action: Open<Action>
    package let executionDate: String?
    /** nil without one, and for a rhythm only a newer server knows. */
    package let rhythm: Recurrence?
    package let orderId: Int?
    package let bankOrderId: String?
    /** The order as it was before a change. */
    package let previous: OrderSnapshot?
    package let status: Open<TransferStatus>
    package let vop: Vop?
    package let challenge: Challenge?
    package let bankMessage: String?
    package let bankReference: String?
    /** The bank has not confirmed yet that the money arrived. */
    package let unconfirmed: Bool
    package let transactionId: Int?
    package let createdAt: String
    package let finishedAt: String?
}

extension TransferStatus {
    package var label: String {
        switch self {
        case .submitting: "Wird gesendet"
        case .awaitingVopConfirm: "Wartet auf deine Bestätigung"
        case .awaitingTan: "Wartet auf die Freigabe"
        case .executed: "Ausgeführt"
        case .rejected: "Abgelehnt"
        case .failed: "Nicht gesendet"
        case .cancelled: "Abgebrochen"
        case .unknown: "Ausgang unbekannt"
        }
    }

    package var isRunning: Bool { self == .submitting || needsUser }
    /** Waits for something the user does. */
    package var needsUser: Bool { self == .awaitingVopConfirm || self == .awaitingTan }
}

extension VopResult {
    /** nil: the bank did not check the name. */
    package var title: String? {
        switch self {
        case .match: "Name passt"
        case .closeMatch: "Name passt fast"
        case .noMatch: "Name passt nicht"
        case .notApplicable: "Name konnte nicht geprüft werden"
        case .pending: "Ergebnis der Prüfung steht noch aus"
        case .none: nil
        }
    }

    /** The user has to tick a box before going on. */
    package var needsSecondConfirm: Bool { self == .noMatch || self == .notApplicable || self == .pending }
}

extension Transfer.Vop {
    /** What the result means, in a sentence. */
    package var text: String {
        switch result.known {
        case .match: "Die Bank des Empfängers führt das Konto unter diesem Namen."
        case .closeMatch: payeeName.map { "Die Bank des Empfängers kennt das Konto unter „\($0)“." } ?? "Der Name weicht etwas von dem ab, den die Bank des Empfängers kennt."
        case .noMatch: "Der Name passt nicht zu dem, den die Bank des Empfängers für diese IBAN kennt. Das Geld könnte bei jemand anderem landen."
        case .notApplicable: reason ?? "Die Bank des Empfängers konnte den Namen nicht prüfen."
        case .pending: "Die Bank hat das Ergebnis noch nicht geliefert."
        case .some(.none): "Die Bank hat keinen Namensabgleich gemeldet."
        // A result of a newer server: the user decides as after a check that was not possible
        case nil: "Das Ergebnis der Prüfung kennt diese App noch nicht."
        }
    }

    package var title: String { result.known.map { $0.title ?? "Empfängerüberprüfung" } ?? "Empfängerüberprüfung" }

    /** Also for a result this app does not know: never go on without a deliberate step. */
    package var needsSecondConfirm: Bool { result.known?.needsSecondConfirm ?? true }

    /** The bank's explanation without the markup it may carry (<p>, <br>, <b>, <ul>, …). */
    package var plainExplanation: String {
        guard structured else { return explanation.trimmed }
        return explanation
            .replacing(/<li[^>]*>/.ignoresCase(), with: "\n• ")
            .replacing(/<(br|\/p|\/h[1-6]|\/ul|\/ol)[^>]*>/.ignoresCase(), with: "\n")
            .replacing(/<[^>]*>/, with: "")
            .replacing("&nbsp;", with: " ").replacing("&lt;", with: "<").replacing("&gt;", with: ">")
            .replacing("&quot;", with: "\"").replacing("&#39;", with: "'").replacing("&amp;", with: "&")
            .replacing(/\n\s*\n+/, with: "\n")
            .trimmed
    }
}

extension Transfer {
    package var isRunning: Bool { status.known?.isRunning ?? false }
    package var needsUser: Bool { status.known?.needsUser ?? false }
    package var statusLabel: String { status.known?.label ?? "Unbekannter Stand" }

    package var choice: ExecutionChoice {
        switch execution.known {
        case .date: .date
        case .standing: .standing
        default: instant ? .instant : .now
        }
    }

    package var executionText: String { choice.text(date: executionDate, recurrence: rhythm) }

    /** „Überweisung“, „Dauerauftrag“, „Änderung des Dauerauftrags“, … */
    package var kindLabel: String {
        guard execution.known != .now else { return choice.kind }
        return switch action.known {
        case .change: choice.changeKind
        case .delete: "Löschung \(choice.ofKind)"
        default: choice.kind
        }
    }

    /** The heading once it is over. */
    package var outcomeTitle: String {
        switch status.known {
        case .executed:
            guard execution.known != .now else {
                return instant ? (unconfirmed ? "Echtzeitüberweisung eingereicht" : "Echtzeitüberweisung ausgeführt") : "Überweisung ausgeführt"
            }
            return switch action.known {
            case .change: "\(choice.kind) geändert"
            case .delete: "\(choice.kind) gelöscht"
            default: "\(choice.kind) angelegt"
            }
        case .rejected: return "Von der Bank abgelehnt"
        default: return statusLabel
        }
    }

    /** What the challenge says about its end: „14:35“; nil without one. */
    package var validUntil: String? {
        guard let until = challenge?.validUntil, until.count >= 16 else { return nil }
        return String(until.dropFirst(11).prefix(5))
    }

    /** The order it changed, as it was; nil unless it is a change of an order that is still there. */
    package var changedOrder: OrderRef? {
        guard action.known == .change, let orderId, let previous else { return nil }
        return OrderRef(
            kind: execution.known == .standing ? .standing : .scheduled, orderId: orderId, accountId: accountId,
            previous: previous,
            nextDate: nil
        )
    }

    /**
     * As a form again, for „Ändern und neu senden“; a change stays a change of the same order. The accounts decide what it may do; a transfer from an
     * account that sends no more starts with the first one. `asNew`: from a change, too, a new transfer.
     */
    package func form(accounts: [TransferAccount], name: String? = nil, asNew: Bool = false, today: String = Day.today()) -> TransferForm {
        var form = TransferForm()
        form.take(payee: name ?? payeeName, iban: payeeIban, bic: payeeBic)
        form.amount = Money.input(amount)
        form.take(remittance: remittance)
        if let changedOrder, !asNew {
            form.change = changedOrder
            form.accountId = accountId
            form.execution = choice
        } else if let account = accounts.first(where: { $0.id == accountId }) ?? accounts.first {
            form.execution = choice
            form.choose(accountId: account.id, source: account, before: nil, today: today)
        }
        if form.execution == .date { form.date = executionDate ?? "" }
        if form.execution == .standing, let rhythm { form.recurrence = rhythm }
        return form
    }
}

/**
 * Sends one form. It keeps one request ID for all its tries: a double tap, or a retry after a lost
 * answer, gives the same transfer. Only when the server says that an earlier try arrived with other data
 * does the next one count as a new transfer.
 */
@MainActor
package final class TransferSender {
    package enum Outcome: Equatable, Sendable {
        case sent(Transfer)
        /** The server wants the password again; then `send` once more. */
        case passwordRequired
    }

    package private(set) var requestId = TransferSender.newId()

    package init() {}

    private static func newId() -> String { UUID().uuidString.lowercased() }

    /** A new transfer or order, or the change of one. */
    package func send(_ form: TransferForm, with service: MBMService) async throws -> Outcome {
        try await submit { try await form.change == nil ? service.createTransfer(form, requestId: $0) : service.changeOrder(form, requestId: $0) }
    }

    package func delete(_ order: OrderRef, pin: String, with service: MBMService) async throws -> Outcome {
        try await submit { try await service.deleteOrder(order, pin: pin, requestId: $0) }
    }

    private func submit(_ call: (String) async throws -> Transfer) async throws -> Outcome {
        do {
            return .sent(try await call(requestId))
        } catch let error as APIError where error.code == "confirm_required" {
            return .passwordRequired
        } catch let error as APIError where error.code == "request_id_conflict" {
            requestId = Self.newId()
            throw error
        }
    }
}
