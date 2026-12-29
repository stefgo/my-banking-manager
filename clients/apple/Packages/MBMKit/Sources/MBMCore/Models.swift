// What the apps show, as models of their own: only the fields they use, in the types the views need.
// Answers.swift fills them from the answers of the server; nothing above MBMCore sees the generated types.

import Foundation

/** What the signed-in user may do with an account (shared/src/access.ts). */
package enum AccessLevel: String, CaseIterable, Sendable { case read, edit, manage }

package struct Account: Identifiable, Hashable, Sendable {
    package let id: Int
    /** nil: an offline account. */
    package let connectionId: Int?
    package let name: String
    /** Key of shared/src/symbols.ts, also one this app does not know. */
    package let icon: String
    package let color: String
    package let groupId: Int?
    package let position: Int
    package let closedOn: String?
    package let iban: String?
    /** The holder as the bank reports it. */
    package let owner: String?
    package let currency: String
    package let balance: Int
    package let fetchedAt: String?
    package let infoDates: [InfoDate]
    package let access: Open<AccessLevel>

    /** Assigning categories and transfers; a level this app does not know allows nothing. */
    package var mayEdit: Bool { access.known == .edit || access.known == .manage }
    package var isOffline: Bool { connectionId == nil }
    package var isClosed: Bool { closedOn != nil }
    /** Belongs to a bank access and is open: the bank can be asked for it. */
    package var canFetch: Bool { !isOffline && !isClosed }
}

package struct AccountGroup: Identifiable, Hashable, Sendable {
    package let id: Int
    package let parentId: Int?
    package let name: String
    package let icon: String
    package let color: String
    package let position: Int
    package let infoDates: [InfoDate]
}

package struct Category: Identifiable, Hashable, Sendable {
    package let id: Int
    package let parentId: Int?
    package let name: String
    package let icon: String
    /** nil: the colour of the category above. */
    package let color: String?
    package let position: Int
}

package struct CategoryList: Equatable, Sendable {
    package let items: [Category]
    /** Number of bookings without a category. */
    package let uncategorized: Int
    /** The category "Ohne Kategorie" sits below; nil at the top level. */
    package let uncategorizedParentId: Int?
}

package struct Transaction: Identifiable, Hashable, Sendable {
    package enum Status: String, CaseIterable, Sendable { case booked, pending }

    /** Amount and day as the bank gave them, where the user changed them. */
    package struct Original: Hashable, Sendable {
        package let amount: Int
        package let bookingDate: String
    }

    package let id: Int
    package let accountId: Int
    package let bookingDate: String
    package let valueDate: String?
    package let amount: Int
    package let counterpartyName: String
    package let ultimateParty: String
    package let counterpartyIban: String?
    package let counterpartyBic: String
    package let counterpartyAccount: String
    package let remittance: String
    package let bookingText: String
    package let reference: String
    package let customerReference: String
    package let bankReference: String
    package let mandateId: String
    package let creditorId: String
    package let returnReason: String
    package let status: Open<Status>
    package let categoryId: Int?
    package var unread: Bool
    /** The own texts of the user or a rule; nil without one. */
    package let ownParty: String?
    package let ownPurpose: String?
    package let original: Original?

    /**
     * Who the booking is with, as the lists show it (web client: `shownParty`): the own text, else
     * the ultimate party (the shop of a card payment), else the counterparty.
     */
    package var shownParty: String { ownParty ?? (ultimateParty.isEmpty ? counterpartyName : ultimateParty) }

    /** The purpose to show: the own text, else the bank's. */
    package var shownPurpose: String { ownPurpose ?? remittance }

    package var isPending: Bool { status.known == .pending }
}

package struct TransactionPage: Equatable, Sendable {
    package let items: [Transaction]
    /** Sum of all bookings found, also of those not listed. */
    package let total: Int
    package let count: Int
    /** Only the newest are listed. */
    package let truncated: Bool
}

package struct UnreadCounts: Equatable, Sendable {
    /** By account. */
    package let accounts: [Int: Int]
    package let total: Int
}

/** What the bank asks for: an approval in its app, or a TAN to type. */
package struct Challenge: Hashable, Sendable {
    /** Approved in the app of the bank; nothing to type. */
    package let decoupled: Bool
    package let text: String
    package let medium: String
    package let validUntil: String
    package let methodName: String
}

/** A fetch from a bank. */
public struct SyncRun: Identifiable, Hashable, Sendable {
    public enum Status: String, CaseIterable, Sendable { case running, approval, done, error }

    public let id: String
    package let connectionId: Int
    package let connectionName: String
    package let status: Open<Status>
    package let challenge: Challenge?
    package let newTransactions: Int
    package let ordersOnly: Bool
    package let ordersMessage: String?
    /** Bookings left out: not in euro, or not readable. */
    package let foreignCurrency: Int
    package let unreadable: Int
    /** Number of accounts of whose bookings only a part came, and of those not fetched as they are not in euro. */
    package let incompleteAccounts: Int
    package let foreignAccounts: Int
    /** Code of the error; nil without one. */
    package let error: String?
    package let message: String?

    /** Waits for the user: an approval in the TAN app or a TAN to type. */
    public var needsAttention: Bool { status.known == .approval }
    package var isActive: Bool { status.known == .running || status.known == .approval }

    /** Why the run failed, as text; nil while it runs, when it succeeded and when the user cancelled it. */
    package var failure: String? {
        guard status.known == .error, error != "cancelled" else { return nil }
        return message ?? "Der Abruf ist fehlgeschlagen."
    }

    /** What is missing after a run that went through; empty when all came. */
    package var notes: [String] {
        guard status.known == .done else { return [] }
        let bookings = { (n: Int) in n == 1 ? "1 Umsatz" : "\(n) Umsätze" }
        let accounts = { (n: Int) in n == 1 ? "1 Konto" : "\(n) Konten" }
        return [
            foreignCurrency > 0 ? "\(bookings(foreignCurrency)) in einer anderen Währung als Euro nicht übernommen." : nil,
            unreadable > 0 ? "\(bookings(unreadable)) nicht lesbar, \(unreadable == 1 ? "er fehlt" : "sie fehlen") im Konto." : nil,
            incompleteAccounts > 0 ? "Für \(accounts(incompleteAccounts)) kam nur ein Teil der Umsätze an. Der nächste Abruf holt den Zeitraum noch einmal." : nil,
            foreignAccounts > 0 ? "\(accounts(foreignAccounts)) in anderer Währung als Euro nicht abgerufen. Der bisherige Saldo zählt weiter mit." : nil,
        ].compactMap(\.self)
    }

    /** Why the orders did not come: the run failed, or only their part of it. */
    package var ordersFailure: String? { failure ?? (status.known == .done ? ordersMessage : nil) }
}

/** The signed-in user, and the state of this session. */
package struct Me: Equatable, Sendable {
    package let name: String
    package let sessionLocked: Bool
    /** Minutes without input after which the session locks; 0: never. */
    package let sessionIdleMinutes: Int
}

package struct ServerStatus: Equatable, Sendable {
    package enum State: String, CaseIterable, Sendable { case setup, locked, ready }

    /** The levels of the app API the server serves (AppAPI). */
    package struct Level: Equatable, Sendable {
        package let level: Int
        package let min: Int
    }

    package let state: Open<State>
    package let version: String
    /** nil: a server from before the levels. */
    package let appApi: Level?
}

/** Which devices a setting of the profile counts for (shared/src/schemas/profile.ts, ClientKind). */
public enum DeviceClass: Sendable { case ios, macos }

/** Darstellung. */
public enum Theme: String, CaseIterable, Sendable { case system, dark, light }

public struct ProfileSettings: Equatable, Sendable {
    public var theme: Open<Theme>
    package let hideAmountsOnStart: Bool
    package var showClosedAccounts: Bool
}

public struct Profile: Equatable, Sendable {
    public var settings: ProfileSettings
    /** The cards of the overview this app knows, in their order. */
    package let cards: [OverviewCard]
}

/** The balance at the end of a day. */
package struct SeriesPoint: Hashable, Sendable {
    package let date: String
    package let balance: Int
}

package struct Cashflow: Equatable, Sendable {
    package let income: Int
    package let expenses: Int
    /** The part of both from pending bookings dated after today. */
    package var aheadIncome = 0
    package var aheadExpenses = 0
    package var aheadCount = 0

    /**
     What a card shows for its period (web client: periodFlow): "Letzte …" looks back and leaves pending
     bookings after today out. `search` finds the same bookings in the list, only when some are left out.
     */
    package func shown(for period: ListPeriod) -> (income: Int, expenses: Int, search: String) {
        guard period.looksBack, aheadCount > 0 else { return (income, expenses, "") }
        return (income - aheadIncome, expenses - aheadExpenses, "NICHT (ist:vorgemerkt datum>heute)")
    }
}

package struct CategorySum: Hashable, Sendable {
    /** nil: the bookings without a category. */
    package let categoryId: Int?
    package let amount: Int
}

/** A run of a standing order or a scheduled transfer that is to come. */
package struct UpcomingOrder: Hashable, Sendable {
    package let date: String
    package let accountId: Int
    package let payeeName: String
    package let remittance: String
    package let amount: Int
}

package struct Payee: Hashable, Sendable {
    package let name: String
    package let iban: String
    package let bic: String?
}

package struct Payees: Equatable, Sendable {
    /** Saved ones: payees of earlier transfers. */
    package let payees: [Payee]
    /** Counterparties of earlier debits. */
    package let suggestions: [Payee]

    /** Saved ones first, each IBAN once; with a text only those whose name or IBAN contains it. */
    package func matching(_ text: String) -> [Payee] {
        var seen: Set<String> = []
        let unique = (payees + suggestions).filter { seen.insert($0.iban).inserted }
        let search = text.trimmingCharacters(in: .whitespaces)
        guard !search.isEmpty else { return unique }
        let iban = Iban.clean(search)
        return unique.filter { $0.name.localizedStandardContains(search) || (iban.count >= 4 && $0.iban.contains(iban)) }
    }
}

/**
 Accounts, groups or all, as the server writes them in `scope` (shared/src/schemas/profile.ts,
 AccountScope; shared/src/scope.ts): "all", "group:3", "account:7", or several as "group:3,account:7".
 A group stands for everything in it and below it.
 */
public enum AccountScope: Hashable, Sendable {
    case all
    case account(Int)
    case group(Int)
    /** Several accounts and groups, each an `.account` or a `.group`. */
    case several([AccountScope])

    package var query: String {
        switch self {
        case .all: "all"
        case let .account(id): "account:\(id)"
        case let .group(id): "group:\(id)"
        case let .several(parts): parts.map(\.query).joined(separator: ",")
        }
    }

    /** The accounts and groups of the choice; none for all (web client: scopeParts). */
    package var parts: [AccountScope] {
        switch self {
        case .all: []
        case .account, .group: [self]
        case let .several(parts): parts
        }
    }

    /** What the server wrote; anything it would not write is read as all. */
    package init(query: String) {
        var parts: [AccountScope] = []
        for item in query.split(separator: ",") {
            let pair = item.split(separator: ":")
            guard pair.count == 2, let id = Int(pair[1]) else { self = .all; return }
            switch pair[0] {
            case "account": parts.append(.account(id))
            case "group": parts.append(.group(id))
            default: self = .all; return
            }
        }
        switch parts.count {
        case 0: self = .all
        case 1: self = parts[0]
        default: self = .several(parts)
        }
    }
}

/** Topics of the `changed` event (shared/src/events.ts); the app refetches what it shows of them. */
package enum Topic: String, Sendable, CaseIterable {
    case accounts, groups, transactions, categories, rules, imports, importFormats, users, devices
    case passkeys, activity, connections, orders, transfers, payees, bankDirectory, unread, funding
}
