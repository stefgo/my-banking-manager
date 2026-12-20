import MBMCore
import OpenAPIRuntime
import SwiftUI

/** The overview of the profile, card by card in their order; laid out one below the other. */
struct OverviewView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 14) {
                ForEach(cards) { card in
                    CardView(card: card)
                }
                if cards.isEmpty && session.data.loaded {
                    ContentUnavailableView("Keine Karten", systemImage: "square.grid.2x2", description: Text("Die Übersicht stellst du im Web-Client zusammen."))
                }
            }
            .padding()
        }
        .navigationTitle("Übersicht")
        .refreshable { await session.data.refresh() }
    }

    private var cards: [OverviewCard] {
        (session.data.profile?.cards ?? []).sorted { $0.position < $1.position }
    }
}

/** Reads the free configuration of a card (shared/src/schemas/profile.ts, CARD_CONFIGS). */
extension OverviewCard {
    func value(_ key: String) -> (any Sendable)? { config.additionalProperties[key]?.value }
    func string(_ key: String) -> String? { value(key) as? String }
    func int(_ key: String) -> Int? {
        if let i = value(key) as? Int { return i }
        if let d = value(key) as? Double { return Int(d) }
        return nil
    }
    func bool(_ key: String) -> Bool? { value(key) as? Bool }
    var scope: AccountScope { AccountScope(query: string("scope") ?? "all") }

    var defaultTitle: String {
        switch _type {
        case .balance: "Saldo mit Verlauf"
        case .recent: "Letzte Umsätze"
        case .groups: "Kontogruppen"
        case .cashflow: "Eingänge und Ausgaben"
        case .upcoming: "Demnächst"
        case .category: "Kategorie im Monat"
        case .dates: "Termine"
        }
    }

    /** First and last day of the card's period (web client: periodBounds). */
    var period: (from: String, to: String, label: String) {
        let today = Day.today()
        switch string("period") ?? "month" {
        case "lastMonth":
            let thisMonth = Day.monthStart(today)
            let last = Day.adding(days: -1, to: thisMonth)
            return (Day.monthStart(last), last, "Letzter Monat")
        case "30": return (Day.adding(days: -29, to: today), today, "Letzte 30 Tage")
        case "90": return (Day.adding(days: -89, to: today), today, "Letzte 90 Tage")
        case "365": return (Day.adding(days: -364, to: today), today, "Letzte 12 Monate")
        default: return (Day.monthStart(today), today, "Dieser Monat")
        }
    }
}

private struct CardView: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(card.title ?? card.defaultTitle)
                .font(.headline)
            switch card._type {
            case .balance: BalanceCard(card: card)
            case .recent: RecentCard(card: card)
            case .groups: GroupsCard(card: card)
            case .cashflow: CashflowCard(card: card)
            case .upcoming: UpcomingCard(card: card)
            case .category: CategoryCard(card: card)
            case .dates: DatesCard(card: card)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassEffect(in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}

/** Loads what a card shows, again whenever bookings may have changed. */
private struct CardLoader<Value: Sendable, Content: View>: View {
    @Environment(AppSession.self) private var session
    let key: String
    let load: @Sendable (MBMService) async throws -> Value
    @ViewBuilder let content: (Value) -> Content
    @State private var value: Value?
    @State private var failed = false

    var body: some View {
        Group {
            if let value {
                content(value)
            } else if failed {
                Text("Konnte nicht geladen werden.").font(.footnote).foregroundStyle(.secondary)
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 44)
            }
        }
        .task(id: "\(key)#\(session.data.revision)") {
            let error = await session.perform { service in
                let loaded = try await load(service)
                value = loaded
            }
            failed = error != nil && value == nil
        }
    }
}

private struct BalanceCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let days = card.int("days") ?? 30
        CardLoader(key: "balance:\(scope.query):\(days)", load: { try await $0.series(scope: scope, days: days) }) { points in
            VStack(alignment: .leading, spacing: 6) {
                AmountText(cents: session.data.balance(of: scope), colored: false)
                    .font(.title.bold())
                if let first = points.first, let last = points.last {
                    HStack(spacing: 4) {
                        AmountText(cents: last.balance - first.balance, signed: true).font(.subheadline)
                        Text("seit \(days) Tagen").font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                if points.count > 1 && !session.amountsHidden {
                    BalanceChart(points: points).frame(height: 150)
                }
            }
        }
    }
}

private struct RecentCard: View {
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let count = card.int("count") ?? 8
        let categoryId = card.int("categoryId")
        let pendingOnly = card.bool("pendingOnly") ?? false
        CardLoader(key: "recent:\(scope.query):\(count):\(categoryId ?? 0):\(pendingOnly)", load: {
            try await $0.transactions(scope: scope, categoryId: categoryId, pendingOnly: pendingOnly, limit: count).items
        }) { items in
            if items.isEmpty {
                Text("Keine Umsätze").foregroundStyle(.secondary)
            }
            ForEach(items) { tx in
                NavigationLink(value: tx.id) { TransactionRow(tx: tx) }
                    .buttonStyle(.plain)
            }
        }
        .navigationDestination(for: Int.self) { TransactionDetailView(id: $0) }
    }
}

private struct GroupsCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        let root = card.int("rootGroupId")
        let maxDepth = card.int("depth") ?? 3
        let rows = flatten(parent: root, depth: 0, maxDepth: maxDepth)
        VStack(alignment: .leading, spacing: 12) {
            ForEach(rows, id: \.group.id) { row in
                GroupRow(group: row.group, depth: row.depth)
            }
        }
    }

    private func flatten(parent: Int?, depth: Int, maxDepth: Int) -> [(group: AccountGroup, depth: Int)] {
        guard depth < maxDepth else { return [] }
        return session.data.childGroups(of: parent).flatMap { group in
            [(group, depth)] + flatten(parent: group.id, depth: depth + 1, maxDepth: maxDepth)
        }
    }
}

/**
 Two lines, so that name and balance never compete for the width of a phone: the name on its own
 line, below it the number of accounts and the balance. Subgroups are indented a little, at most
 two steps deep (web client: MAX_INDENT), and use a smaller tile.
 */
private struct GroupRow: View {
    @Environment(AppSession.self) private var session
    let group: AccountGroup
    let depth: Int

    private static let maxIndent = 2

    var body: some View {
        let accounts = session.data.accounts(in: .group(group.id))
        HStack(alignment: .top, spacing: 10) {
            SymbolTile(icon: group.icon.rawValue, color: group.color.rawValue, size: depth == 0 ? 32 : 26)
            VStack(alignment: .leading, spacing: 2) {
                Text(group.name)
                    .font(depth == 0 ? .body.weight(.semibold) : .body)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(accounts.count == 1 ? "1 Konto" : "\(accounts.count) Konten")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    AmountText(cents: session.data.balance(of: .group(group.id)), colored: false)
                        .font(depth == 0 ? .body.weight(.semibold) : .subheadline)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .layoutPriority(1)
                }
            }
        }
        .padding(.leading, CGFloat(min(depth, Self.maxIndent)) * 14)
        .accessibilityElement(children: .combine)
    }
}

private struct CashflowCard: View {
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let period = card.period
        CardLoader(key: "cashflow:\(scope.query):\(period.from)", load: { try await $0.cashflow(scope: scope, from: period.from, to: period.to) }) { flow in
            VStack(alignment: .leading, spacing: 8) {
                Text(period.label).font(.subheadline).foregroundStyle(.secondary)
                LabeledContent("Eingänge") { AmountText(cents: flow.income) }
                LabeledContent("Ausgaben") { AmountText(cents: flow.expenses) }
                Divider()
                LabeledContent("Saldo") { AmountText(cents: flow.income + flow.expenses, signed: true) }
                    .fontWeight(.semibold)
            }
        }
    }
}

private struct UpcomingCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let days = card.int("days") ?? 30
        let count = card.int("count") ?? 5
        CardLoader(key: "upcoming:\(scope.query):\(days):\(count)", load: { try await $0.upcoming(scope: scope, days: days, count: count) }) { items in
            if items.isEmpty {
                Text("In den nächsten \(days) Tagen steht nichts an.").foregroundStyle(.secondary)
            }
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.payeeName).lineLimit(1)
                        Text("\(Day.title(item.date)) · \(session.data.account(item.accountId)?.name ?? "")")
                            .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                    Spacer()
                    AmountText(cents: -item.amount)
                }
            }
        }
    }
}

private struct CategoryCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let period = card.period
        let categoryId = card.int("categoryId")
        let category = session.data.category(categoryId)
        CardLoader(key: "category:\(scope.query):\(period.from)", load: { try await $0.categorySums(scope: scope, from: period.from, to: period.to) }) { sums in
            HStack(spacing: 12) {
                SymbolTile(icon: category?.icon.rawValue ?? "tag", color: session.data.colorKey(ofCategory: categoryId))
                VStack(alignment: .leading) {
                    Text(category?.name ?? "Ohne Kategorie")
                    Text(period.label).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                AmountText(cents: total(sums, categoryId: categoryId)).font(.title3.bold())
            }
        }
    }

    /** The category with its subcategories, as the web client counts it. */
    private func total(_ sums: [CategorySum], categoryId: Int?) -> Int {
        guard let categoryId else { return sums.filter { $0.categoryId == nil }.reduce(0) { $0 + $1.amount } }
        var ids: Set<Int> = [categoryId]
        var changed = true
        while changed {
            changed = false
            for c in session.data.categories where c.parentId.map(ids.contains) == true && !ids.contains(c.id) {
                ids.insert(c.id)
                changed = true
            }
        }
        return sums.filter { $0.categoryId.map(ids.contains) == true }.reduce(0) { $0 + $1.amount }
    }
}

/** Dates from the own information of accounts and groups, the next ones first. */
private struct DatesCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    private struct Entry: Identifiable {
        let id = UUID()
        let label: String
        let owner: String
        let date: String
        let amount: Int?
    }

    var body: some View {
        let entries = collect()
        VStack(alignment: .leading, spacing: 10) {
            if entries.isEmpty {
                Text("Keine Termine in den nächsten \(card.int("days") ?? 90) Tagen.").foregroundStyle(.secondary)
            }
            ForEach(entries) { entry in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(entry.label).lineLimit(1)
                        Text("\(Day.short(entry.date)) · \(entry.owner)").font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                    Spacer()
                    if let amount = entry.amount { AmountText(cents: amount, colored: false) }
                }
            }
        }
    }

    private func collect() -> [Entry] {
        let today = Day.today()
        let until = Day.adding(days: card.int("days") ?? 90, to: today)
        let scope = card.scope
        let accounts = session.data.accounts(in: scope)
        let accountIds = Set(accounts.map(\.id))
        var out: [Entry] = []
        for account in session.data.accounts where accountIds.contains(account.id) {
            for d in account.info.dates where d.date >= today && d.date <= until {
                out.append(Entry(label: d.key, owner: account.name, date: d.date, amount: d.balance == true ? account.balance : d.amount))
            }
        }
        for group in session.data.groups where scope == .all || scope == .group(group.id) {
            for d in group.info.dates where d.date >= today && d.date <= until {
                out.append(Entry(label: d.key, owner: group.name, date: d.date, amount: d.balance == true ? session.data.balance(of: .group(group.id)) : d.amount))
            }
        }
        return Array(out.sorted { $0.date < $1.date }.prefix(card.int("count") ?? 5))
    }
}
