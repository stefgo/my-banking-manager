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
                Section {
                    ForEach(loose, id: \.treeKey) { AccountRow(account: $0) }
                } header: {
                    Text("Ohne Gruppe").font(.body.weight(.semibold))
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
                // As large as the names of the accounts below
                .font(.body.weight(.semibold))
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
                number: account.iban.map(formatIban),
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
    /** Account number (IBAN) on its own line right below the name. */
    var number: String? = nil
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
                if let number {
                    Text(number).font(.caption.monospaced()).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
                }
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
 Balance of a scope as bars standing on zero, for the head of a bookings list (web client: BalanceChart,
 style „bar“): one bar per day, or per month the average of its daily balances, a month cut by the
 range paler. From iris on the left to glacier on the right, negative bars in red.
 A bar is at least `minBar` wide: when the bars do not fit, the chart scrolls sideways and starts at
 the newest one, while the axis of the euros stays in place.
 */
struct BalanceBars: View {
    let points: [SeriesPoint]
    var grouping: SeriesGrouping = .day

    /** Narrowest and widest bar, and its share of its day or month: the rest is the gap to the next bar. */
    private static let minBar: CGFloat = 10
    private static let maxBar: CGFloat = 32
    private static let barRatio: CGFloat = 2.0 / 3.0
    private static let day: TimeInterval = 24 * 60 * 60

    /** Room the labels of the euros take on the right, beside the plot area. */
    private static let axisWidth: CGFloat = 48

    private var unit: Calendar.Component { grouping == .month ? .month : .day }

    /**
     The width comes from the GeometryReader before the chart is built: Swift Charts takes scrolling, the
     visible bars and the scroll position only as they are when the chart first appears. For the same
     reason a chart of other bars (another period or grouping) is a new one, which starts at the newest bar.
     */
    var body: some View {
        let bars = grouping.bars(points)
        GeometryReader { geometry in
            let plot = geometry.size.width - Self.axisWidth
            let visible = visibleBars(bars.count, plot: plot)
            chart(bars, visible: visible, slot: plot / CGFloat(max(visible, 1)))
        }
        .id("\(grouping)|\(bars.first?.date ?? "")|\(bars.count)")
    }

    /** Bars that fit side by side with a width of at least `minBar`. */
    private func visibleBars(_ count: Int, plot: CGFloat) -> Int {
        guard plot > 0 else { return count }
        return min(count, max(1, Int(plot * Self.barRatio / Self.minBar)))
    }

    /** `slot` is the room of one bar in the plot area: a few bars do not grow wider than `maxBar`. */
    @ViewBuilder private func chart(_ bars: [BalanceBar], visible: Int, slot: CGFloat) -> some View {
        let last = max(bars.count - 1, 1)
        let scrolls = visible < bars.count
        // The leading edge of the first view: so far back that the newest bar is the last one in sight
        let newest = bars.last.flatMap { Day.date($0.date) } ?? .now
        let start = Day.shifted(newest, by: -(visible - 1), unit)
        // A month is as long as its days; the domain in sight counts the average month
        let length = Double(visible) * Self.day * (grouping == .month ? 365.2425 / 12 : 1)
        let width: MarkDimension = slot * Self.barRatio > Self.maxBar ? .fixed(Self.maxBar) : .ratio(Self.barRatio)
        Chart {
            ForEach(Array(bars.enumerated()), id: \.element.date) { index, bar in
                BarMark(
                    x: .value(grouping == .month ? "Monat" : "Tag", Day.date(bar.date) ?? .now, unit: unit),
                    y: .value("Saldo", Double(bar.balance) / 100),
                    width: width
                )
                .foregroundStyle(bar.balance < 0 ? Palette.negative : Palette.iris.mix(with: Palette.glacier, by: Double(index) / Double(last)))
                .opacity(bar.partial ? 0.5 : 1)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: 2.5, topTrailingRadius: 2.5))
            }
        }
        .chartScrollableAxes(scrolls ? .horizontal : [])
        .chartXVisibleDomain(length: length)
        .chartScrollPosition(initialX: start)
        // Scrolling stops at the start of a day or month, so that no bar is cut off at the edge
        .chartScrollTargetBehavior(.valueAligned(matching: grouping == .month ? DateComponents(day: 1, hour: 0) : DateComponents(hour: 0)))
        // Bars stand on zero: the scale always holds it, over all bars and not only those in sight
        .chartYScale(domain: .automatic(includesZero: true))
        // As BalanceChart: dates below, whole euros on the right, no ticks or axis lines
        .chartXAxis { xAxis(bars) }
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

    /**
     Days are named at the start of each week, months at the start of each quarter (web client: January,
     April, July, October), so that the labels stay put while scrolling; without a quarter in the range,
     every month.
     */
    @AxisContentBuilder private func xAxis(_ bars: [BalanceBar]) -> some AxisContent {
        if grouping == .month {
            let quarters = bars.filter { ["01", "04", "07", "10"].contains($0.date.dropFirst(5).prefix(2)) }
            AxisMarks(values: (quarters.isEmpty ? bars : quarters).compactMap { Day.date($0.date) }) { value in
                AxisValueLabel {
                    if let date = value.as(Date.self) { Text(Day.monthAxis(date)) }
                }
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            }
        } else {
            AxisMarks(values: .stride(by: .weekOfYear)) { value in
                AxisValueLabel {
                    if let date = value.as(Date.self) { Text(Day.axis(date)) }
                }
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            }
        }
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
