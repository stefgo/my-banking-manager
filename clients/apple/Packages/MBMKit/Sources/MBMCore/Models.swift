// Short names for the types generated from contracts/server-api.yaml, and what the apps derive
// from them. The shapes themselves come from the Zod schemas in shared (one source for all clients).

import Foundation

public typealias Account = Components.Schemas.Account
public typealias AccountGroup = Components.Schemas.AccountGroup
public typealias Transaction = Components.Schemas.Transaction
public typealias Category = Components.Schemas.Category
public typealias SyncRun = Components.Schemas.SyncRun
public typealias Me = Components.Schemas.Me
public typealias Transfer = Components.Schemas.Transfer
public typealias TransferAccount = Components.Schemas.TransferAccount
public typealias Payees = Operations.ListPayees.Output.Ok.Body.JsonPayload

public typealias ServerStatus = Operations.Status.Output.Ok.Body.JsonPayload
public typealias Profile = Operations.Profile.Output.Ok.Body.JsonPayload
public typealias ProfileSettings = Operations.Profile.Output.Ok.Body.JsonPayload.SettingsPayload
/** Darstellung as this app knows it; `ProfileSettings.theme` is open (OpenEnum). */
public typealias Theme = ProfileSettings.ThemePayload.Value1Payload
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
extension Transfer: Identifiable {}
extension TransferAccount: Identifiable {}
extension OverviewCard: Identifiable {}

// The open enums the apps read (OpenEnum.swift).
extension ServerStatus.StatePayload: OpenEnum {}
extension ProfileSettings.ThemePayload: OpenEnum {}
extension OverviewCard._TypePayload: OpenEnum {}
extension Account.IconPayload: OpenEnum {}
extension Account.ColorPayload: OpenEnum {}
extension AccountGroup.IconPayload: OpenEnum {}
extension AccountGroup.ColorPayload: OpenEnum {}
extension Category.IconPayload: OpenEnum {}
extension Category.ColorPayload: OpenEnum {}
extension Transaction.StatusPayload: OpenEnum {}
extension SyncRun.StatusPayload: OpenEnum {}
extension Transfer.StatusPayload: OpenEnum {}
extension Transfer.ExecutionPayload: OpenEnum {}
extension Transfer.ActionPayload: OpenEnum {}
extension Transfer.RecurrencePayload.UnitPayload: OpenEnum {}
extension Transfer.VopPayload.ResultPayload: OpenEnum {}
extension Transfer.PreviousPayload.RecurrencePayload.UnitPayload: OpenEnum {}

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

    public var isPending: Bool { status.known == .pending }
}

extension SyncRun {
    /** Waits for the user: an approval in the TAN app or a TAN to type. */
    public var needsAttention: Bool { status.known == .approval }
    public var isActive: Bool { status.known == .running || status.known == .approval }

    /** Why the run failed, as text; nil while it runs, when it succeeded and when the user cancelled it. */
    public var failure: String? {
        guard status.known == .error, error != "cancelled" else { return nil }
        return message ?? "Der Abruf ist fehlgeschlagen."
    }
}

extension Account {
    public var isOffline: Bool { connectionId == nil }
    public var isClosed: Bool { closedOn != nil }
    /** Belongs to a bank access and is open: the bank can be asked for it. */
    public var canFetch: Bool { !isOffline && !isClosed }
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
