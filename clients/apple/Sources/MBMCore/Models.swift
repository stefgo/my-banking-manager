// Short names for the types generated from contracts/server-api.yaml, and what the apps derive
// from them. The shapes themselves come from the Zod schemas in shared (one source for all clients).

import Foundation

public typealias Account = Components.Schemas.Account
public typealias AccountGroup = Components.Schemas.AccountGroup
public typealias Transaction = Components.Schemas.Transaction
public typealias Category = Components.Schemas.Category
public typealias SyncRun = Components.Schemas.SyncRun
public typealias Me = Components.Schemas.Me

public typealias ServerStatus = Operations.Status.Output.Ok.Body.JsonPayload
public typealias Profile = Operations.Profile.Output.Ok.Body.JsonPayload
public typealias ProfileSettings = Operations.Profile.Output.Ok.Body.JsonPayload.SettingsPayload
public typealias OverviewCard = Operations.Profile.Output.Ok.Body.JsonPayload.CardsPayloadPayload
public typealias TransactionPage = Operations.ListTransactions.Output.Ok.Body.JsonPayload
public typealias CategoryList = Operations.ListCategories.Output.Ok.Body.JsonPayload
public typealias UnreadCounts = Operations.UnreadCounts.Output.Ok.Body.JsonPayload
public typealias SeriesPoint = Operations.Series.Output.Ok.Body.JsonPayload.PointsPayloadPayload
public typealias Cashflow = Operations.Cashflow.Output.Ok.Body.JsonPayload
public typealias CategorySum = Operations.CategorySums.Output.Ok.Body.JsonPayload.SumsPayloadPayload
public typealias UpcomingOrder = Operations.UpcomingOrders.Output.Ok.Body.JsonPayload.ItemsPayloadPayload

extension Account: Identifiable {}
extension AccountGroup: Identifiable {}
extension Transaction: Identifiable {}
extension Category: Identifiable {}
extension SyncRun: Identifiable {}
extension OverviewCard: Identifiable {}

extension Transaction {
    /**
     * Who the booking is with, as the lists show it (web client: `shownParty`): the own text, else
     * the ultimate party (the shop of a card payment), else the counterparty.
     */
    public var shownParty: String {
        if let edit = edits.counterparty, let value = edit.value { return value }
        return ultimateParty.isEmpty ? counterpartyName : ultimateParty
    }

    /** The purpose to show: the own text, else the bank's. */
    public var shownPurpose: String {
        if let edit = edits.remittance, let value = edit.value { return value }
        return remittance
    }

    public var isPending: Bool { status == .pending }
}

extension SyncRun {
    /** Waits for the user: an approval in the TAN app or a TAN to type. */
    public var needsAttention: Bool { status == .approval }
    public var isActive: Bool { status == .running || status == .approval }
}

extension Account {
    public var isOffline: Bool { connectionId == nil }
    public var isClosed: Bool { closedOn != nil }
}

/** Accounts, groups or all, as the server writes them in `scope` (shared/src/schemas/profile.ts, AccountScope). */
public enum AccountScope: Hashable, Sendable {
    case all
    case account(Int)
    case group(Int)

    public var query: String {
        switch self {
        case .all: "all"
        case let .account(id): "account:\(id)"
        case let .group(id): "group:\(id)"
        }
    }

    /** A single account or group; a list of several is read as all, which the app does not offer. */
    public init(query: String) {
        let parts = query.split(separator: ":")
        if parts.count == 2, let id = Int(parts[1]) {
            if parts[0] == "account" { self = .account(id); return }
            if parts[0] == "group" { self = .group(id); return }
        }
        self = .all
    }
}

/** Topics of the `changed` event (shared/src/events.ts); the app refetches what it shows of them. */
public enum Topic: String, Sendable, CaseIterable {
    case accounts, groups, transactions, categories, rules, imports, importFormats, users, devices
    case passkeys, activity, connections, orders, transfers, payees, bankDirectory, unread, funding
}
