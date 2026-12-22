// What the apps show, as models of their own: only the fields they use, in the types the views need.
// Answers.swift fills them from the answers of the server; nothing above MBMCore sees the generated types.

import Foundation

public struct Account: Identifiable, Hashable, Sendable {
    public let id: Int
    /** nil: an offline account. */
    public let connectionId: Int?
    public let name: String
    /** Key of shared/src/symbols.ts, also one this app does not know. */
    public let icon: String
    public let color: String
    public let groupId: Int?
    public let position: Int
    public let closedOn: String?
    public let iban: String?
    /** The holder as the bank reports it. */
    public let owner: String?
    public let currency: String
    public let balance: Int
    public let fetchedAt: String?
    public let infoDates: [InfoDate]

    public var isOffline: Bool { connectionId == nil }
    public var isClosed: Bool { closedOn != nil }
    /** Belongs to a bank access and is open: the bank can be asked for it. */
    public var canFetch: Bool { !isOffline && !isClosed }
}

public struct AccountGroup: Identifiable, Hashable, Sendable {
    public let id: Int
    public let parentId: Int?
    public let name: String
    public let icon: String
    public let color: String
    public let position: Int
    public let infoDates: [InfoDate]
}

public struct Category: Identifiable, Hashable, Sendable {
    public let id: Int
    public let parentId: Int?
    public let name: String
    public let icon: String
    /** nil: the colour of the category above. */
    public let color: String?
    public let position: Int
}

public struct CategoryList: Equatable, Sendable {
    public let items: [Category]
    /** Number of bookings without a category. */
    public let uncategorized: Int
    /** The category "Ohne Kategorie" sits below; nil at the top level. */
    public let uncategorizedParentId: Int?
}

public struct Transaction: Identifiable, Hashable, Sendable {
    public enum Status: String, CaseIterable, Sendable { case booked, pending }

    /** Amount and day as the bank gave them, where the user changed them. */
    public struct Original: Hashable, Sendable {
        public let amount: Int
        public let bookingDate: String
    }

    public let id: Int
    public let accountId: Int
    public let bookingDate: String
    public let valueDate: String?
    public let amount: Int
    public let counterpartyName: String
    public let ultimateParty: String
    public let counterpartyIban: String?
    public let counterpartyBic: String
    public let counterpartyAccount: String
    public let remittance: String
    public let bookingText: String
    public let reference: String
    public let customerReference: String
    public let bankReference: String
    public let mandateId: String
    public let creditorId: String
    public let returnReason: String
    public let status: Open<Status>
    public let categoryId: Int?
    public var unread: Bool
    /** The own texts of the user or a rule; nil without one. */
    public let ownParty: String?
    public let ownPurpose: String?
    public let original: Original?

    /**
     * Who the booking is with, as the lists show it (web client: `shownParty`): the own text, else
     * the ultimate party (the shop of a card payment), else the counterparty.
     */
    public var shownParty: String { ownParty ?? (ultimateParty.isEmpty ? counterpartyName : ultimateParty) }

    /** The purpose to show: the own text, else the bank's. */
    public var shownPurpose: String { ownPurpose ?? remittance }

    public var isPending: Bool { status.known == .pending }
}

public struct TransactionPage: Equatable, Sendable {
    public let items: [Transaction]
    /** Sum of all bookings found, also of those not listed. */
    public let total: Int
    public let count: Int
    /** Only the newest are listed. */
    public let truncated: Bool
}

public struct UnreadCounts: Equatable, Sendable {
    /** By account. */
    public let accounts: [Int: Int]
    public let total: Int
}

/** What the bank asks for: an approval in its app, or a TAN to type. */
public struct Challenge: Hashable, Sendable {
    /** Approved in the app of the bank; nothing to type. */
    public let decoupled: Bool
    public let text: String
    public let medium: String
    public let validUntil: String
    public let methodName: String
}

/** A fetch from a bank. */
public struct SyncRun: Identifiable, Hashable, Sendable {
    public enum Status: String, CaseIterable, Sendable { case running, approval, done, error }

    public let id: String
    public let connectionId: Int
    public let connectionName: String
    public let status: Open<Status>
    public let challenge: Challenge?
    public let newTransactions: Int
    public let ordersOnly: Bool
    public let ordersMessage: String?
    /** Code of the error; nil without one. */
    public let error: String?
    public let message: String?

    /** Waits for the user: an approval in the TAN app or a TAN to type. */
    public var needsAttention: Bool { status.known == .approval }
    public var isActive: Bool { status.known == .running || status.known == .approval }

    /** Why the run failed, as text; nil while it runs, when it succeeded and when the user cancelled it. */
    public var failure: String? {
        guard status.known == .error, error != "cancelled" else { return nil }
        return message ?? "Der Abruf ist fehlgeschlagen."
    }
}

/** The signed-in user, and the state of this session. */
public struct Me: Equatable, Sendable {
    public let name: String
    public let sessionLocked: Bool
    /** Minutes without input after which the session locks; 0: never. */
    public let sessionIdleMinutes: Int
}

public struct ServerStatus: Equatable, Sendable {
    public enum State: String, CaseIterable, Sendable { case setup, locked, ready }

    /** The levels of the app API the server serves (AppAPI). */
    public struct Level: Equatable, Sendable {
        public let level: Int
        public let min: Int
    }

    public let state: Open<State>
    public let version: String
    /** nil: a server from before the levels. */
    public let appApi: Level?
}

/** Which devices a setting of the profile counts for (shared/src/schemas/profile.ts, ClientKind). */
public enum DeviceClass: Sendable { case ios, macos }

/** Darstellung. */
public enum Theme: String, CaseIterable, Sendable { case system, dark, light }

public struct ProfileSettings: Equatable, Sendable {
    public var theme: Open<Theme>
    public let hideAmountsOnStart: Bool
    public var showClosedAccounts: Bool
}

public struct Profile: Equatable, Sendable {
    public var settings: ProfileSettings
    /** The cards of the overview this app knows, in their order. */
    public let cards: [OverviewCard]
}

/** The balance at the end of a day. */
public struct SeriesPoint: Hashable, Sendable {
    public let date: String
    public let balance: Int
}

public struct Cashflow: Equatable, Sendable {
    public let income: Int
    public let expenses: Int
}

public struct CategorySum: Hashable, Sendable {
    /** nil: the bookings without a category. */
    public let categoryId: Int?
    public let amount: Int
}

/** A run of a standing order or a scheduled transfer that is to come. */
public struct UpcomingOrder: Hashable, Sendable {
    public let date: String
    public let accountId: Int
    public let payeeName: String
    public let remittance: String
    public let amount: Int
}

public struct Payee: Hashable, Sendable {
    public let name: String
    public let iban: String
    public let bic: String?
}

public struct Payees: Equatable, Sendable {
    /** Saved ones: payees of earlier transfers. */
    public let payees: [Payee]
    /** Counterparties of earlier debits. */
    public let suggestions: [Payee]

    /** Saved ones first, each IBAN once; with a text only those whose name or IBAN contains it. */
    public func matching(_ text: String) -> [Payee] {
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

    public var query: String {
        switch self {
        case .all: "all"
        case let .account(id): "account:\(id)"
        case let .group(id): "group:\(id)"
        case let .several(parts): parts.map(\.query).joined(separator: ",")
        }
    }

    /** The accounts and groups of the choice; none for all (web client: scopeParts). */
    public var parts: [AccountScope] {
        switch self {
        case .all: []
        case .account, .group: [self]
        case let .several(parts): parts
        }
    }

    /** What the server wrote; anything it would not write is read as all. */
    public init(query: String) {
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
public enum Topic: String, Sendable, CaseIterable {
    case accounts, groups, transactions, categories, rules, imports, importFormats, users, devices
    case passkeys, activity, connections, orders, transfers, payees, bankDirectory, unread, funding
}
