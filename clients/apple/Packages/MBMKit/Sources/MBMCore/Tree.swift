// Groups and accounts as the web client reads them (clients/web/src/lib/tree.ts, lib/info.ts): pure
// functions over two protocols, so that the tests need neither a server nor the generated types.

import Foundation

/** A date from the own information of an account or a group (shared/src/schemas/info.ts). */
public struct InfoDate: Hashable, Sendable {
    public let key: String
    public let date: String
    public let amount: Int?
    /** Shows the balance of today instead of an amount. */
    public let balance: Bool

    public init(key: String, date: String, amount: Int? = nil, balance: Bool = false) {
        self.key = key
        self.date = date
        self.amount = amount
        self.balance = balance
    }
}

public protocol TreeGroup {
    var id: Int { get }
    var parentId: Int? { get }
    var position: Int { get }
    var name: String { get }
    var infoDates: [InfoDate] { get }
}

public protocol TreeAccount {
    var id: Int { get }
    var groupId: Int? { get }
    var name: String { get }
    var balance: Int { get }
    var isClosed: Bool { get }
    var infoDates: [InfoDate] { get }
}

extension AccountGroup: TreeGroup {
    public var infoDates: [InfoDate] {
        info.dates.map { InfoDate(key: $0.key, date: $0.date, amount: $0.amount, balance: $0.balance == true) }
    }
}

extension Account: TreeAccount {
    public var infoDates: [InfoDate] {
        info.dates.map { InfoDate(key: $0.key, date: $0.date, amount: $0.amount, balance: $0.balance == true) }
    }
}

/** Whether the card "Kontogruppen" shows a kind of group along with the others, alone, or not at all. */
public enum GroupFilter: String, Sendable {
    case show, only, hide
}

/** What the card "Kontogruppen" shows (shared/src/schemas/profile.ts, CARD_CONFIGS.groups). */
public struct GroupCardConfig: Equatable, Sendable {
    /** Just these groups, whatever the other settings say; nil follows the other settings. */
    public var groupIds: [Int]?
    public var rootGroupId: Int?
    public var depth: Int
    /** Groups without any account, subgroups included. */
    public var empty: GroupFilter
    /** Groups whose accounts, subgroups included, are all closed. */
    public var closed: GroupFilter

    public init(groupIds: [Int]? = nil, rootGroupId: Int? = nil, depth: Int = 3, empty: GroupFilter = .show, closed: GroupFilter = .show) {
        self.groupIds = groupIds
        self.rootGroupId = rootGroupId
        self.depth = depth
        self.empty = empty
        self.closed = closed
    }
}

public struct GroupCardRow<G: TreeGroup, A: TreeAccount> {
    public let group: G
    /** Accounts of the group and its subgroups. */
    public let accounts: [A]
    /** Indent: the number of shown groups above it. */
    public let depth: Int
}

/** A coming date with the account or group it belongs to and what it shows. */
public struct ComingDate: Hashable, Sendable {
    public let key: String
    public let date: String
    public let owner: String
    /** The account or group itself. */
    public let scope: AccountScope
    /** Its amount, or the balance of today; nil shows none. */
    public let value: Int?
}

public enum AccountTree {
    /** Ids of a group and all groups below it, the group first (web client: groupSubtree). */
    public static func subtree(of id: Int, in groups: [some TreeGroup]) -> [Int] {
        var out = [id]
        var seen: Set<Int> = [id]
        var i = 0
        while i < out.count {
            for g in groups where g.parentId == out[i] && !seen.contains(g.id) {
                out.append(g.id)
                seen.insert(g.id)
            }
            i += 1
        }
        return out
    }

    /** Groups a scope stands for: the chosen ones with their subgroups (web client: groupsInScope). */
    public static func groupIds(in scope: AccountScope, groups: [some TreeGroup]) -> Set<Int> {
        Set(scope.parts.flatMap { part -> [Int] in
            if case let .group(id) = part { return subtree(of: id, in: groups) }
            return []
        })
    }

    /** Accounts a scope stands for, in their given order (web client: accountsInScope). */
    public static func accounts<A: TreeAccount>(in scope: AccountScope, groups: [some TreeGroup], accounts: [A]) -> [A] {
        if case .all = scope { return accounts }
        let chosen = Set(scope.parts.compactMap { part -> Int? in
            if case let .account(id) = part { return id }
            return nil
        })
        let ids = groupIds(in: scope, groups: groups)
        return accounts.filter { chosen.contains($0.id) || ($0.groupId.map(ids.contains) ?? false) }
    }

    /**
     Without the closed accounts and the groups whose accounts, subgroups included, are all closed;
     what lies below such a group goes with it. Groups without any account stay.
     */
    public static func withoutClosed<G: TreeGroup, A: TreeAccount>(groups: [G], accounts: [A]) -> (groups: [G], accounts: [A]) {
        let hidden = Set(groups.flatMap { group -> [Int] in
            let accs = self.accounts(in: .group(group.id), groups: groups, accounts: accounts)
            return accs.isEmpty || hasBalance(accs) ? [] : subtree(of: group.id, in: groups)
        })
        return (groups.filter { !hidden.contains($0.id) }, accounts.filter { !$0.isClosed })
    }

    /** Sum of the balances; closed accounts do not count. */
    public static func sumBalance(_ accounts: [some TreeAccount]) -> Int {
        accounts.reduce(0) { $0 + ($1.isClosed ? 0 : $1.balance) }
    }

    /** Whether the accounts have a balance to show: with closed accounts alone, or none at all, there is none. */
    public static func hasBalance(_ accounts: [some TreeAccount]) -> Bool {
        accounts.contains { !$0.isClosed }
    }

    /** Name of a scope; of several, up to two names or the first and how many more (web client: scopeName). */
    public static func name(of scope: AccountScope, groups: [some TreeGroup], accounts: [some TreeAccount]) -> String {
        if case .all = scope { return "Alle Konten" }
        let names = scope.parts.compactMap { part -> String? in
            switch part {
            case let .group(id): groups.first { $0.id == id }?.name
            case let .account(id): accounts.first { $0.id == id }?.name
            default: nil
            }
        }
        if names.isEmpty { return "Unbekannt" }
        return names.count <= 2 ? names.joined(separator: ", ") : "\(names[0]) und \(names.count - 1) weitere"
    }

    /** The groups the card "Kontogruppen" shows, top to bottom (web client: groupRows). */
    public static func groupRows<G: TreeGroup, A: TreeAccount>(groups: [G], accounts: [A], config: GroupCardConfig) -> [GroupCardRow<G, A>] {
        let picked = config.groupIds.map(Set.init)
        let maxDepth = picked == nil ? config.depth : Int.max
        let wanted: GroupFilter = config.empty == .only || config.closed == .only ? .only : .show
        func shows(_ accs: [A]) -> Bool {
            let filter = accs.isEmpty ? config.empty : hasBalance(accs) ? .show : config.closed
            return filter == wanted
        }
        var rows: [GroupCardRow<G, A>] = []
        var visited: Set<Int> = []
        func walk(_ parent: Int?, _ depth: Int) {
            for g in children(of: parent, in: groups) where !visited.contains(g.id) {
                visited.insert(g.id)
                let accs = self.accounts(in: .group(g.id), groups: groups, accounts: accounts)
                let shown = picked.map { $0.contains(g.id) } ?? shows(accs)
                if shown { rows.append(GroupCardRow(group: g, accounts: accs, depth: depth)) }
                let next = shown ? depth + 1 : depth
                if next < maxDepth { walk(g.id, next) }
            }
        }
        walk(picked == nil ? config.rootGroupId : nil, 0)
        return rows
    }

    /** What the card "Kontogruppen" says when it shows no group (web client: GroupsCard, none). */
    public static func noGroupsText(groups: [some TreeGroup], config: GroupCardConfig, root: Int?) -> String {
        if config.groupIds != nil && !groups.isEmpty { return "Keine Kontogruppen ausgewählt." }
        if groups.contains(where: { $0.parentId == root }) { return "Keine passenden Kontogruppen." }
        return root == nil ? "Noch keine Kontogruppen." : "Keine Untergruppen."
    }

    /**
     Dates from `from` on, within `days` days, of the accounts and groups in `scope`: all of them;
     each chosen group with its subgroups and their accounts; each chosen account. Closed accounts do
     not count. Sorted by date, groups before accounts on the same day; at most `count` (web client:
     comingDates).
     */
    public static func comingDates(scope: AccountScope, groups: [some TreeGroup], accounts: [some TreeAccount], from: String, days: Int, count: Int) -> [ComingDate] {
        let to = Day.adding(days: days, to: from)
        let groupIds: Set<Int>? = if case .all = scope { nil } else { self.groupIds(in: scope, groups: groups) }
        var owners: [(name: String, scope: AccountScope, dates: [InfoDate], balance: () -> Int?)] = []
        for g in groups where groupIds?.contains(g.id) ?? true {
            owners.append((g.name, .group(g.id), g.infoDates, {
                let accs = self.accounts(in: .group(g.id), groups: groups, accounts: accounts)
                return hasBalance(accs) ? sumBalance(accs) : nil
            }))
        }
        for a in self.accounts(in: scope, groups: groups, accounts: accounts) where !a.isClosed {
            owners.append((a.name, .account(a.id), a.infoDates, { a.balance }))
        }
        var out: [ComingDate] = []
        for owner in owners {
            let coming = owner.dates.filter { $0.date >= from && $0.date <= to }
            if coming.isEmpty { continue }
            let balance = coming.contains { $0.balance } ? owner.balance() : nil
            for d in coming {
                out.append(ComingDate(key: d.key, date: d.date, owner: owner.name, scope: owner.scope, value: d.balance ? balance : d.amount))
            }
        }
        // Stable: groups stay before accounts on the same day
        let sorted = out.enumerated().sorted { $0.element.date != $1.element.date ? $0.element.date < $1.element.date : $0.offset < $1.offset }
        return sorted.prefix(max(count, 0)).map(\.element)
    }

    private static func children<G: TreeGroup>(of parent: Int?, in groups: [G]) -> [G] {
        groups.enumerated()
            .filter { $0.element.parentId == parent }
            .sorted { $0.element.position != $1.element.position ? $0.element.position < $1.element.position : $0.offset < $1.offset }
            .map(\.element)
    }
}
