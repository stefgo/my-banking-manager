import Charts
import MBMCore
import SwiftUI

/**
 The group tree with balances; a row opens the bookings. Every group is a section of its own, named
 by its path ("Privat › Sparen"), so that the accounts keep the full width at any depth.
 */
struct AccountsView: View {
    @Environment(AppSession.self) private var session
    #if DEBUG
    @State private var launchScope: AccountScope?
    @State private var launched = false
    #endif

    var body: some View {
        let data = session.data
        List {
            ForEach(Self.sections(data), id: \.group.treeKey) { section in
                Section {
                    ForEach(data.accounts(inGroup: section.group.id), id: \.treeKey) { AccountRow(account: $0) }
                } header: {
                    GroupHeader(group: section.group, path: section.path)
                }
            }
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
        #if DEBUG
        // Debug builds only: MBM_ACCOUNT (an account id) opens that account's bookings once at
        // launch, for the screenshots in the docs
        .navigationDestination(item: $launchScope) { TransactionsView(scope: $0) }
        .onAppear {
            guard !launched else { return }
            launched = true
            if let id = ProcessInfo.processInfo.environment["MBM_ACCOUNT"].flatMap({ Int($0) }) { launchScope = .account(id) }
        }
        #endif
        .refreshable { await session.data.refresh() }
    }

    /** All groups in tree order, each with the names from the top group down to it. */
    private static func sections(_ data: BankData) -> [(group: AccountGroup, path: [String])] {
        var out: [(group: AccountGroup, path: [String])] = []
        func walk(_ parent: Int?, _ path: [String]) {
            for group in data.childGroups(of: parent) {
                out.append((group, path + [group.name]))
                walk(group.id, path + [group.name])
            }
        }
        walk(nil, [])
        return out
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

/**
 Head of a group's section; it opens the bookings of the whole group. The groups above it come small
 on a line of their own, the group's name and balance below: both wrap and are never cut off.
 */
private struct GroupHeader: View {
    @Environment(AppSession.self) private var session
    let group: AccountGroup
    let path: [String]

    var body: some View {
        NavigationLink(value: AccountScope.group(group.id)) {
            VStack(alignment: .leading, spacing: 2) {
                if path.count > 1 {
                    Text(path.dropLast().joined(separator: " › "))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(alignment: .firstTextBaseline) {
                    Label(group.name, systemImage: Symbols.name(group.icon.rawValue))
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 8)
                    AmountText(cents: session.data.balance(of: .group(group.id)), colored: false)
                        .fixedSize()
                }
                .font(.subheadline.weight(.semibold))
            }
        }
    }
}

private struct AccountRow: View {
    @Environment(AppSession.self) private var session
    @State private var error: String?
    let account: Account

    var body: some View {
        NavigationLink(value: AccountScope.account(account.id)) {
            TreeRow(
                icon: account.icon.rawValue,
                color: account.color.rawValue,
                name: account.name,
                balance: account.isClosed ? nil : account.balance,
                unread: session.data.unread[account.id] ?? 0,
                detail: detail,
                currency: account.currency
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
    }
}

/**
 Daily balance of a scope as bars standing on zero, for the head of a bookings list (web client:
 BalanceChart, style „bar“): from iris on the left to glacier on the right, negative days in red.
 */
struct BalanceBars: View {
    let points: [SeriesPoint]

    var body: some View {
        let last = max(points.count - 1, 1)
        Chart {
            ForEach(Array(points.enumerated()), id: \.element.date) { index, point in
                BarMark(x: .value("Tag", Day.date(point.date) ?? .now, unit: .day), y: .value("Saldo", Double(point.balance) / 100))
                    .foregroundStyle(point.balance < 0 ? Palette.negative : Palette.iris.mix(with: Palette.glacier, by: Double(index) / Double(last)))
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 1.5, topTrailingRadius: 1.5))
            }
        }
        // Bars stand on zero: the scale always holds it
        .chartYScale(domain: .automatic(includesZero: true))
        // As BalanceChart: days below, whole euros on the right, no ticks or axis lines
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
        .accessibilityLabel("Saldoverlauf")
    }
}

/**
 Daily balance of a scope as a line, for the balance card of the overview. With a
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
