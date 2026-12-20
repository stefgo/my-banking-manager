import Charts
import MBMCore
import SwiftUI

/** The group tree with balances, as the web client's sidebar; a row opens the bookings. */
struct AccountsView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        let data = session.data
        List {
            Section {
                NavigationLink(value: AccountScope.all) {
                    TreeRow(icon: "layers", color: "neutral", name: "Alle Konten", balance: data.balance(of: .all), unread: data.unreadTotal)
                }
            }
            GroupRows(parent: nil, depth: 0)
            let loose = data.accounts(inGroup: nil)
            if !loose.isEmpty {
                Section("Ohne Gruppe") {
                    ForEach(loose, id: \.treeKey) { AccountRow(account: $0) }
                }
            }
        }
        .navigationTitle("Konten")
        .navigationDestination(for: AccountScope.self) { scope in
            TransactionsView(scope: scope)
        }
        .refreshable { await session.data.refresh() }
    }
}

// Groups and accounts share one list and their ids overlap (group 2, account 2): each kind gets a
// row key of its own, so no two rows of the tree ever share an identity.
private extension AccountGroup {
    var treeKey: String { "group-\(id)" }
}

private extension Account {
    var treeKey: String { "account-\(id)" }
}

private struct GroupRows: View {
    @Environment(AppSession.self) private var session
    let parent: Int?
    let depth: Int

    var body: some View {
        let data = session.data
        ForEach(data.childGroups(of: parent), id: \.treeKey) { group in
            if depth == 0 {
                Section {
                    GroupContent(group: group, depth: depth)
                } header: {
                    NavigationLink(value: AccountScope.group(group.id)) {
                        HStack {
                            Label(group.name, systemImage: Symbols.name(group.icon.rawValue))
                            Spacer()
                            AmountText(cents: data.balance(of: .group(group.id)), colored: false)
                        }
                        .font(.subheadline.weight(.semibold))
                    }
                }
            } else {
                SubgroupRow(group: group, depth: depth)
            }
        }
    }
}

/**
 * A group below the top level, always open as in the web client's sidebar: its row opens the whole
 * group, its accounts follow indented.
 */
private struct SubgroupRow: View {
    @Environment(AppSession.self) private var session
    let group: AccountGroup
    let depth: Int

    var body: some View {
        let data = session.data
        NavigationLink(value: AccountScope.group(group.id)) {
            TreeRow(
                icon: group.icon.rawValue,
                color: group.color.rawValue,
                name: group.name,
                balance: data.balance(of: .group(group.id)),
                unread: data.unreadCount(in: .group(group.id)),
                indent: depth - 1
            )
        }
        GroupContent(group: group, depth: depth)
    }
}

private struct GroupContent: View {
    @Environment(AppSession.self) private var session
    let group: AccountGroup
    let depth: Int

    var body: some View {
        GroupRows(parent: group.id, depth: depth + 1)
        ForEach(session.data.accounts(inGroup: group.id), id: \.treeKey) { AccountRow(account: $0, indent: depth) }
    }
}

private struct AccountRow: View {
    @Environment(AppSession.self) private var session
    @State private var error: String?
    let account: Account
    var indent = 0

    var body: some View {
        NavigationLink(value: AccountScope.account(account.id)) {
            TreeRow(
                icon: account.icon.rawValue,
                color: account.color.rawValue,
                name: account.name,
                balance: account.isClosed ? nil : account.balance,
                unread: session.data.unread[account.id] ?? 0,
                detail: detail,
                currency: account.currency,
                indent: indent
            )
        }
        .swipeActions(edge: .leading) {
            if !account.isOffline && !account.isClosed {
                Button {
                    Task { error = await session.perform { _ = try await $0.startSync(.account(account.id)) } }
                } label: {
                    Label("Abrufen", systemImage: "arrow.triangle.2.circlepath")
                }
                .tint(Palette.iris)
            }
        }
        .errorAlert($error)
    }

    private var detail: String? {
        if account.isClosed, let day = account.closedOn { return "Aufgelöst am \(Day.short(day))" }
        if account.isOffline { return "Offline-Konto" }
        if let fetched = account.fetchedAt { return "Abgerufen \(Timestamp.format(fetched))" }
        return nil
    }
}

struct TreeRow: View {
    let icon: String
    let color: String?
    let name: String
    let balance: Int?
    var unread = 0
    var detail: String? = nil
    var currency = "EUR"
    var indent = 0

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            SymbolTile(icon: icon, color: color)
            // The name gets the full width; balance and unread count have their own line at the end
            VStack(alignment: .leading, spacing: 2) {
                Text(name).lineLimit(2)
                if let detail {
                    Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
                if balance != nil || unread > 0 {
                    HStack(spacing: 8) {
                        Spacer(minLength: 8)
                        UnreadBadge(count: unread)
                        if let balance {
                            AmountText(cents: balance, currency: currency, colored: false).fixedSize()
                        }
                    }
                }
            }
        }
        .padding(.leading, CGFloat(max(indent, 0)) * 20)
    }
}

/**
 Daily balance of a scope as a line, for the head of a bookings list and the balance card. With a
 forecast that starts where the line ends, a dashed line continues it over the next 30 days, and a
 line marks today (web client: BalanceChart).
 */
struct BalanceChart: View {
    let points: [SeriesPoint]
    var forecast: Forecast? = nil

    private static let fill = LinearGradient(colors: [Palette.iris.opacity(0.25), Palette.iris.opacity(0.02)], startPoint: .top, endPoint: .bottom)

    /** The forecast's line: from the last day of the past on, so that both lines meet. */
    private var expected: [Forecast.Point] {
        guard let forecast, let last = points.last, forecast.continues((last.date, last.balance)) else { return [] }
        return [.init(date: last.date, balance: last.balance)] + forecast.points
    }

    var body: some View {
        let expected = expected
        Chart {
            ForEach(points, id: \.date) { point in
                AreaMark(x: .value("Tag", Day.date(point.date) ?? .now), y: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Verlauf"), stacking: .unstacked)
                    .foregroundStyle(Self.fill)
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Tag", Day.date(point.date) ?? .now), y: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Verlauf"))
                    .foregroundStyle(Palette.iris)
                    .interpolationMethod(.monotone)
            }
            ForEach(expected, id: \.date) { point in
                AreaMark(x: .value("Tag", Day.date(point.date) ?? .now), y: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Prognose"), stacking: .unstacked)
                    .foregroundStyle(Self.fill)
                    .opacity(0.45)
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Tag", Day.date(point.date) ?? .now), y: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Prognose"))
                    .foregroundStyle(Palette.iris)
                    .lineStyle(StrokeStyle(lineWidth: 2, dash: [6, 5]))
                    .interpolationMethod(.monotone)
            }
            if let today = expected.first {
                RuleMark(x: .value("Tag", Day.date(today.date) ?? .now))
                    .foregroundStyle(Palette.faint.opacity(0.6))
                    .lineStyle(StrokeStyle(lineWidth: 1))
                    .annotation(position: .top, spacing: 2, overflowResolution: .init(x: .fit(to: .chart), y: .disabled)) {
                        Text("Heute").font(.caption2.weight(.medium)).foregroundStyle(Palette.muted)
                    }
            }
        }
        .chartYScale(domain: .automatic(includesZero: false))
        // As the web client: days below, whole euros on the right, no ticks or axis lines.
        // Fixed colours: hierarchical styles like .secondary take on the tint of the marks in a chart.
        .chartXAxis {
            AxisMarks(values: .automatic(desiredCount: 4)) { value in
                AxisValueLabel {
                    if let date = value.as(Date.self) { Text(Day.axis(date)) }
                }
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { value in
                AxisGridLine().foregroundStyle(Palette.line)
                AxisValueLabel {
                    if let euros = value.as(Double.self) { Text(Money.short(Int((euros * 100).rounded()))) }
                }
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            }
        }
        // Room above the plot for „Heute“
        .padding(.top, expected.isEmpty ? 0 : 16)
        .accessibilityLabel("Saldoverlauf")
    }
}
