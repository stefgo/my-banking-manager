// What the app shows of accounts, groups, categories, new bookings and fetch runs: in memory only,
// loaded after sign-in and again for the topics the server reports as changed. Nothing on disk.

import Foundation
import Observation

/** A group with its own accounts, as the list of accounts shows it; without a group, the accounts that have none. */
package struct AccountSection {
    package let group: AccountGroup?
    /** Names from the top group down to this one. */
    package let path: [String]
    package let accounts: [Account]
}

@MainActor
@Observable
public final class BankData {
    package private(set) var accounts: [Account] = []
    package private(set) var groups: [AccountGroup] = []
    package private(set) var categories: [Category] = []
    /** The category "Ohne Kategorie" sits below; nil at the top level. */
    package private(set) var uncategorizedParentId: Int?
    package private(set) var uncategorizedCount = 0
    package private(set) var unread: [Int: Int] = [:]
    public private(set) var unreadTotal = 0
    public private(set) var profile: Profile?
    /** Light or dark, kept when the data go: the lock screens look like the app before. */
    @ObservationIgnored private var themeBefore: Open<Theme>?
    public var theme: Open<Theme>? { profile?.settings.theme ?? themeBefore }
    public private(set) var syncRuns: [SyncRun] = []
    /** The accounts the user can send transfers from. */
    public private(set) var transferAccounts: [TransferAccount] = []
    /** The history of transfers of all users, newest first: as many as `showMoreTransfers` asked for. */
    package private(set) var transfers: [Transfer] = []
    package private(set) var hasMoreTransfers = false
    /** Standing orders and scheduled transfers as last fetched, next run first, ended ones last. */
    public private(set) var orders: [BankOrder] = []
    /** The bank accounts whose orders the user can fetch, and what may be written there. */
    package private(set) var orderAccounts: [OrderAccount] = []
    /** Counts up whenever bookings may have changed; lists of bookings load again then. */
    package private(set) var revision = 0
    package private(set) var loaded = false

    @ObservationIgnored private var transferCount = BankData.firstTransfers
    static let firstTransfers = 20
    static let moreTransfers = 50

    /** Counts up with every `clear`: an answer asked for before it is dropped. */
    @ObservationIgnored private(set) var generation = 0
    /** Between a lock and the next connection nothing is taken in, whoever brings it. */
    @ObservationIgnored private var closed = false
    @ObservationIgnored var service: MBMService? { didSet { if service != nil { closed = false } } }
    @ObservationIgnored var onError: ((Error) -> Void)?

    package init() {}

    // ---------- Loading ----------

    /** Pull to refresh: everything again. */
    package func refresh() async {
        await reloadAll()
    }

    func reloadAll() async {
        let asked = generation
        await reload(Set(Topic.allCases), profile: true, runs: true)
        if asked == generation { loaded = true }
    }

    func reload(_ topics: Set<Topic>, profile reloadProfile: Bool = false, runs: Bool = false) async {
        guard !closed, let service else { return }
        let asked = generation
        do {
            async let accounts = topics.contains(.accounts) ? service.accounts() : nil
            async let groups = topics.contains(.groups) ? service.groups() : nil
            async let categories = topics.contains(.categories) ? service.categories() : nil
            async let unread = topics.contains(.unread) || topics.contains(.transactions) ? service.unread() : nil
            async let profile = reloadProfile ? service.profile() : nil
            async let syncRuns = runs ? service.syncRuns() : nil
            async let sources = topics.isDisjoint(with: [.accounts, .connections]) ? nil : service.transferAccounts()
            async let history = topics.contains(.transfers) ? loadTransfers(service) : nil
            async let orders = topics.isDisjoint(with: [.orders, .accounts, .connections]) ? nil : service.orders()
            if let a = try await accounts, asked == generation { self.accounts = a }
            if let g = try await groups, asked == generation { self.groups = g }
            if let c = try await categories, asked == generation {
                self.categories = c.items
                uncategorizedParentId = c.uncategorizedParentId
                uncategorizedCount = c.uncategorized
            }
            if let u = try await unread, asked == generation {
                self.unread = u.accounts
                unreadTotal = u.total
            }
            if let p = try await profile, asked == generation { self.profile = p }
            if let r = try await syncRuns, asked == generation { self.syncRuns = r }
            if let s = try await sources, asked == generation { transferAccounts = s }
            if let h = try await history, asked == generation { setTransfers(h) }
            if let o = try await orders, asked == generation { (self.orders, orderAccounts) = o }
            if asked == generation, !topics.isDisjoint(with: [.transactions, .unread, .categories, .accounts, .orders]) { revision += 1 }
        } catch {
            // Of a request from before a lock, nobody waits for the error any more
            if asked == generation { onError?(error) }
        }
    }

    /** One entry more than shown says whether older ones follow; the server gives at most 500 at once. */
    private func loadTransfers(_ service: MBMService) async throws -> [Transfer] {
        let wanted = transferCount + 1
        var out: [Transfer] = []
        while out.count < wanted {
            let size = min(500, wanted - out.count)
            let page = try await service.transfers(limit: size, offset: out.count)
            out += page
            if page.count < size { break }
        }
        return out
    }

    private func setTransfers(_ loaded: [Transfer]) {
        // An entry that moved to the next page while loading shows once
        var seen: Set<Int> = []
        let all = loaded.filter { seen.insert($0.id).inserted }
        hasMoreTransfers = loaded.count > transferCount
        transfers = Array(all.prefix(transferCount))
    }

    package func refreshTransfers() async {
        await reload([.transfers])
    }

    package func showMoreTransfers() async {
        transferCount += Self.moreTransfers
        await reload([.transfers])
    }

    /** Takes over the state of one transfer, as an answer of the server brought it. */
    package func update(_ transfer: Transfer) {
        guard !closed else { return }
        if let at = transfers.firstIndex(where: { $0.id == transfer.id }) {
            transfers[at] = transfer
        } else {
            transfers.insert(transfer, at: transfers.firstIndex { $0.id < transfer.id } ?? transfers.count)
        }
    }

    /** Shows the appearance at once and keeps it in the profile; back to the former one if the server refuses. */
    package func setTheme(_ theme: Theme) async throws {
        guard let service, let before = profile?.settings.theme, before.known != theme else { return }
        profile?.settings.theme = Open(theme)
        do {
            try await service.setTheme(theme)
        } catch {
            profile?.settings.theme = before
            throw error
        }
    }

    /** Lists closed accounts or hides them, at once and in the profile; back if the server refuses. */
    package func setShowClosedAccounts(_ show: Bool) async throws {
        guard let service, let before = profile?.settings.showClosedAccounts, before != show else { return }
        profile?.settings.showClosedAccounts = show
        do {
            try await service.setShowClosedAccounts(show)
        } catch {
            profile?.settings.showClosedAccounts = before
            throw error
        }
    }

    /** Starts a fetch and shows it at once: the server's first `sync` event comes only later. */
    @discardableResult
    package func startSync(_ target: SyncTarget) async throws -> [SyncRun] {
        guard let service else { return [] }
        let started = try await service.startSync(target)
        addRuns(started)
        return started
    }

    /**
     * Fetches the orders of all accounts shown. They are named one by one: „alle“ would leave out the bank
     * accesses that take no part in „Alle abrufen“.
     */
    @discardableResult
    package func fetchOrders(accountIds: [Int]? = nil) async throws -> [SyncRun] {
        guard let service else { return [] }
        let started = try await service.fetchOrders(accountIds: accountIds ?? orderAccounts.map(\.accountId))
        addRuns(started)
        return started
    }

    /** Adds runs not known yet; of a known one, an event may already have brought a newer state. */
    func addRuns(_ runs: [SyncRun]) {
        guard !closed else { return }
        syncRuns = runs.filter { run in !syncRuns.contains { $0.id == run.id } } + syncRuns
    }

    func setRuns(_ runs: [SyncRun]) {
        guard !closed else { return }
        syncRuns = runs
    }

    /** Drops everything of the bank and the user but the appearance; the next connection loads it again. */
    func clear() {
        themeBefore = theme
        generation += 1
        closed = true
        accounts = []
        groups = []
        categories = []
        uncategorizedParentId = nil
        uncategorizedCount = 0
        unread = [:]
        unreadTotal = 0
        profile = nil
        syncRuns = []
        transferAccounts = []
        transfers = []
        orders = []
        orderAccounts = []
        hasMoreTransfers = false
        transferCount = Self.firstTransfers
        loaded = false
    }

    /** Another user may come next: not even the appearance stays. */
    func forget() {
        clear()
        themeBefore = nil
    }

    // ---------- Reading ----------

    package func account(_ id: Int) -> Account? { accounts.first { $0.id == id } }
    package func group(_ id: Int) -> AccountGroup? { groups.first { $0.id == id } }
    package func category(_ id: Int?) -> Category? { id.flatMap { id in categories.first { $0.id == id } } }

    /** Setting of the profile: closed accounts, and groups with nothing but closed accounts, are listed. */
    package var showClosedAccounts: Bool { profile?.settings.showClosedAccounts ?? false }

    /**
     The list of accounts: all groups in tree order, each with its path and its own accounts, then the
     accounts without a group. Closed ones only if the profile says so.
     */
    package func accountSections() -> [AccountSection] {
        let (groups, accounts) = showClosedAccounts ? (groups, accounts) : AccountTree.withoutClosed(groups: groups, accounts: accounts)
        func own(_ group: Int?) -> [Account] {
            accounts.filter { $0.groupId == group }.sorted { $0.position < $1.position }
        }
        var out: [AccountSection] = []
        func walk(_ parent: Int?, _ path: [String]) {
            for group in groups.filter({ $0.parentId == parent }).sorted(by: { $0.position < $1.position }) {
                let path = path + [group.name]
                out.append(AccountSection(group: group, path: path, accounts: own(group.id)))
                walk(group.id, path)
            }
        }
        walk(nil, [])
        let loose = own(nil)
        if !loose.isEmpty { out.append(AccountSection(group: nil, path: [], accounts: loose)) }
        return out
    }

    /** The accounts of a scope, those of subgroups included (web client: accountsInScope). */
    package func accounts(in scope: AccountScope) -> [Account] {
        AccountTree.accounts(in: scope, groups: groups, accounts: accounts)
    }

    /** Name of a scope: "Alle Konten", one or two names, or the first and how many more. */
    package func name(of scope: AccountScope) -> String {
        AccountTree.name(of: scope, groups: groups, accounts: accounts)
    }

    /** Sum of the balances; a closed account counts 0 (web client: sumBalance). */
    package func balance(of scope: AccountScope) -> Int {
        AccountTree.sumBalance(accounts(in: scope))
    }

    package func unreadCount(in scope: AccountScope) -> Int {
        accounts(in: scope).reduce(0) { $0 + (unread[$1.id] ?? 0) }
    }

    /** Categories in tree order, each with its depth, for a picker. */
    package func categoryTree() -> [(category: Category, depth: Int)] {
        var out: [(Category, Int)] = []
        func add(_ parent: Int?, _ depth: Int) {
            for c in categories.filter({ $0.parentId == parent }).sorted(by: { $0.position < $1.position }) {
                out.append((c, depth))
                add(c.id, depth + 1)
            }
        }
        add(nil, 0)
        return out
    }

    /** Sum of a category with its subcategories; nil stands for the bookings without a category. */
    package func total(ofCategory id: Int?, in sums: [CategorySum]) -> Int {
        let parents = Dictionary(uniqueKeysWithValues: categories.map { ($0.id, $0.parentId) })
        return Self.total(ofCategory: id, sums: sums.map { ($0.categoryId, $0.amount) }, parents: parents, uncategorizedParentId: uncategorizedParentId)
    }

    /** "Ohne Kategorie" below the category counts like a subcategory (web client: subtreeHasNone). */
    nonisolated static func total(ofCategory id: Int?, sums: [(categoryId: Int?, amount: Int)], parents: [Int: Int?], uncategorizedParentId: Int?) -> Int {
        guard let id else { return sums.filter { $0.categoryId == nil }.reduce(0) { $0 + $1.amount } }
        func isBelow(_ category: Int?) -> Bool {
            var current = category
            var seen: Set<Int> = []
            while let c = current, seen.insert(c).inserted {
                if c == id { return true }
                current = parents[c] ?? nil
            }
            return false
        }
        return sums.filter { isBelow($0.categoryId ?? uncategorizedParentId) }.reduce(0) { $0 + $1.amount }
    }

    /** The colour of a category: its own, else the nearest ancestor's (subcategories have none). */
    package func colorKey(ofCategory id: Int?) -> String? {
        var current = category(id)
        while let c = current {
            if let color = c.color { return color }
            current = category(c.parentId)
        }
        return nil
    }

    package func transfer(_ id: Int) -> Transfer? { transfers.first { $0.id == id } }

    /** An own transfer that is still on its way; after an interruption the app shows it again. */
    public var runningTransfer: Transfer? { transfers.first { $0.mine && $0.isRunning } }

    /** An own transfer waits for the confirmation or the approval. */
    public var transferWaits: Bool { transfers.contains { $0.mine && $0.needsUser } }

    package func order(_ id: String) -> BankOrder? { orders.first { $0.id == id } }
    package func orderAccount(_ accountId: Int) -> OrderAccount? { orderAccounts.first { $0.accountId == accountId } }
    package var fetchingOrders: Bool { syncRuns.contains { $0.isActive && $0.ordersOnly } }

    public var runningSync: Bool { syncRuns.contains(where: \.isActive) }

    /**
     A fetch at the bank of this account runs or waits for the approval. Any account of that access
     counts: the server runs one fetch per login and would not start another for this one.
     */
    package func isFetching(_ account: Account) -> Bool {
        syncRuns.contains { $0.isActive && $0.connectionId == account.connectionId }
    }
}
