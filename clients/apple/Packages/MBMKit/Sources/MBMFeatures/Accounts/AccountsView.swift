import Charts
import MBMCore
import MBMDesign
import SwiftUI

/**
 The group tree with balances; a row opens the bookings. Every group is a section of its own, named
 by its path ("Privat › Sparen"), so that the accounts keep the full width at any depth.
 */
public struct AccountsView: View {
    @Environment(AppSession.self) private var session

    public init() {}

    public var body: some View {
        PageList {
            if session.data.accountSections().isEmpty {
                EmptyState("Noch keine Konten", symbol: "building.columns", text: "Bankzugänge und Offline-Konten richtest du im Web-Client ein.")
            }
            ForEach(session.data.accountSections(), id: \.treeKey) { section in
                Section {
                    ForEach(section.accounts, id: \.treeKey) { AccountRow(account: $0) }
                } header: {
                    if let group = section.group {
                        GroupHeader(group: group, path: section.path)
                    } else {
                        Text("Ohne Gruppe").font(.body.weight(.semibold))
                    }
                }
            }
        }
        .compactSections()
        .navigationTitle("Konten")
        .refreshable { await session.data.refresh() }
    }
}

// Groups and accounts share one list and their ids overlap (group 2, account 2): each kind gets a
// row key of its own, so no two rows of the tree ever share an identity.
private extension AccountSection {
    var treeKey: String { group.map { "group-\($0.id)" } ?? "loose" }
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
        NavigationLink(value: Destination.bookings(BookingsTarget(scope: .group(group.id)))) {
            VStack(alignment: .leading, spacing: 2) {
                if path.count > 1 {
                    Text(path.dropLast().joined(separator: " › "))
                        .font(.caption)
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(alignment: .firstTextBaseline) {
                    Label(group.name, systemImage: Symbols.name(group.icon))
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
        NavigationLink(value: Destination.bookings(BookingsTarget(scope: .account(account.id)))) {
            TreeRow(
                icon: account.icon,
                color: account.color,
                name: account.name,
                number: account.iban.map(formatIban),
                balance: account.isClosed ? nil : account.balance,
                unread: session.data.unread[account.id] ?? 0,
                detail: account.stateText,
                currency: account.currency
            )
        }
        .swipeActions(edge: .leading) {
            if account.canFetch {
                Button {
                    Task { error = await session.perform { _ in try await session.data.startSync(.account(account.id)) } }
                } label: {
                    Label("Abrufen", systemImage: "arrow.triangle.2.circlepath")
                }
                .tint(Palette.act)
            }
        }
        .errorAlert($error)
    }
}

extension Account {
    /** Closed, without a bank, or when it was fetched last. */
    var stateText: String? {
        if isClosed, let day = closedOn { return "Aufgelöst am \(Day.short(day))" }
        if isOffline { return "Offline-Konto" }
        if let fetchedAt { return "Abgerufen \(Timestamp.format(fetchedAt))" }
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

    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            SymbolTile(icon: icon, color: color)
            VStack(alignment: .leading, spacing: 2) {
                // The balance beside the name; at the largest text sizes below it
                let line = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 8))
                line {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(name).fontWeight(.medium).fixedSize(horizontal: false, vertical: true)
                        UnreadBadge(count: unread)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if let balance {
                        AmountText(cents: balance, currency: currency, colored: false).fontWeight(.medium).fixedSize()
                    }
                }
                if let number {
                    Text(number).font(.caption.monospaced()).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.7)
                }
                if let detail {
                    Text(detail).font(.caption).foregroundStyle(Palette.muted)
                }
            }
        }
    }
}

/**
 Balance of a scope as bars standing on zero, for the head of a bookings list (web client: BalanceChart,
 style „bar“): one bar per day, or per month the average of its daily balances, a month cut by the
 range paler. From iris on the left to glacier on the right; negative bars hang below zero in the same colours,
 red is kept for real problems.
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

    /** Room the labels of the euros take on the right, beside the plot area; as they grow, so does it. */
    @ScaledMetric(relativeTo: .caption2) private var axisWidth: CGFloat = 48
    /** Room of one date below the bars. */
    @ScaledMetric(relativeTo: .caption2) private var dateWidth: CGFloat = 44

    private var unit: Calendar.Component { grouping == .month ? .month : .day }

    /**
     The width comes from the GeometryReader before the chart is built: Swift Charts takes scrolling, the
     visible bars and the scroll position only as they are when the chart first appears. For the same
     reason a chart of other bars (another period or grouping) or of another number in sight (turned, larger
     text) is a new one, which starts at the newest bar.
     */
    var body: some View {
        let bars = grouping.bars(points)
        GeometryReader { geometry in
            let plot = geometry.size.width - min(axisWidth, geometry.size.width * 0.4)
            let visible = visibleBars(bars.count, plot: plot)
            chart(bars, visible: visible, slot: plot / CGFloat(max(visible, 1)))
                .id("\(grouping)|\(bars.first?.date ?? "")|\(bars.count)|\(visible)")
        }
        .chartHeight(140)
    }

    /** Bars that fit side by side with a width of at least `minBar`. */
    private func visibleBars(_ count: Int, plot: CGFloat) -> Int {
        guard plot > 0 else { return count }
        return min(count, max(1, Int(plot * Self.barRatio / Self.minBar)))
    }

    /** Name every n-th date, so that they do not run into each other. */
    private func every(_ room: CGFloat) -> Int {
        max(1, Int((dateWidth / max(room, 1)).rounded(.up)))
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
                .foregroundStyle(Palette.act.mix(with: Palette.glacier, by: Double(index) / Double(last)))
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
        .chartXAxis { xAxis(bars, slot: slot) }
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
     every month. Where a date needs more room than that, only every second or third one is named.
     */
    @AxisContentBuilder private func xAxis(_ bars: [BalanceBar], slot: CGFloat) -> some AxisContent {
        if grouping == .month {
            let quarters = bars.filter { ["01", "04", "07", "10"].contains($0.date.dropFirst(5).prefix(2)) }
            let named = quarters.isEmpty ? bars : quarters
            let step = every(slot * (quarters.isEmpty ? 1 : 3))
            // Counted from the newest, which is in sight first
            AxisMarks(values: named.enumerated().filter { (named.count - 1 - $0.offset) % step == 0 }.compactMap { Day.date($0.element.date) }) { value in
                AxisValueLabel {
                    if let date = value.as(Date.self) { Text(Day.monthAxis(date)) }
                }
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            }
        } else {
            let days = bars.compactMap { Day.date($0.date) }
            let step = every(slot * 7)
            let named = days.enumerated().filter { index, day in
                // Mondays; one too close to the newest bar would be cut off at the edge
                Calendar.current.component(.weekday, from: day) == 2
                    && ((days.count - 1 - index) / 7) % step == 0
                    && CGFloat(days.count - index) * slot >= dateWidth
            }
            AxisMarks(values: named.map(\.element)) { value in
                AxisValueLabel {
                    if let date = value.as(Date.self) { Text(Day.axis(date)) }
                }
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            }
        }
    }
}

private struct ChartHeight: ViewModifier {
    @ScaledMetric(relativeTo: .caption2) private var scale: CGFloat = 1
    let height: CGFloat

    func body(content: Content) -> some View { content.frame(height: height * min(scale, 1.7)) }
}

private extension View {
    /** Height of a chart at the standard text size; grows with its labels, up to what leaves room for the rest. */
    func chartHeight(_ height: CGFloat) -> some View { modifier(ChartHeight(height: height)) }
}

/**
 Daily balance of a scope as a line, for the balance card of the overview and the head of a bookings list. With a
 forecast that starts where the line ends, a dashed line continues it over the next 30 days, and a
 line marks today (web client: BalanceChart).
 */
struct BalanceChart: View {
    let points: [SeriesPoint]
    var forecast: Forecast? = nil
    var height: CGFloat = 150
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .caption2) private var todayRoom: CGFloat = 16

    private static let fill = LinearGradient(colors: [Palette.act.opacity(0.25), Palette.act.opacity(0.02)], startPoint: .top, endPoint: .bottom)

    /** The forecast's line: from the last day of the past on, so that both lines meet. */
    private var expected: [Forecast.Point] {
        guard let forecast, let last = points.last, forecast.continues((last.date, last.balance)) else { return [] }
        return [.init(date: last.date, balance: last.balance)] + forecast.points
    }

    /**
     The scale keeps to the balances, as in the web client: zero only where it lies among them. The area
     needs its lower edge said, or Swift Charts lets it start at zero and flattens the line.
     */
    private func scale(_ expected: [Forecast.Point]) -> (domain: ClosedRange<Double>, base: Double) {
        let values = (points.map(\.balance) + expected.map(\.balance)).map { Double($0) / 100 }
        let low = values.min() ?? 0, high = values.max() ?? 0
        let room = high > low ? (high - low) * 0.1 : max(abs(high) * 0.05, 1)
        let from = low >= 0 ? max(0, low - room) : low - room
        let to = high <= 0 ? min(0, high + room) : high + room
        return (from...max(to, from + 1), min(max(0, from), to))
    }

    var body: some View {
        let expected = expected
        let scale = scale(expected)
        Chart {
            ForEach(points, id: \.date) { point in
                AreaMark(x: .value("Tag", Day.date(point.date) ?? .now), yStart: .value("Rand", scale.base), yEnd: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Verlauf"))
                    .foregroundStyle(Self.fill)
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Tag", Day.date(point.date) ?? .now), y: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Verlauf"))
                    .foregroundStyle(Palette.act)
                    .interpolationMethod(.monotone)
            }
            ForEach(expected, id: \.date) { point in
                AreaMark(x: .value("Tag", Day.date(point.date) ?? .now), yStart: .value("Rand", scale.base), yEnd: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Prognose"))
                    .foregroundStyle(Self.fill)
                    .opacity(0.45)
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Tag", Day.date(point.date) ?? .now), y: .value("Saldo", Double(point.balance) / 100), series: .value("Reihe", "Prognose"))
                    .foregroundStyle(Palette.act)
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
        .chartYScale(domain: scale.domain)
        // As the web client: days below, whole euros on the right, no ticks or axis lines.
        // Fixed colours: hierarchical styles like .secondary take on the tint of the marks in a chart.
        .chartXAxis {
            AxisMarks(values: .automatic(desiredCount: typeSize.isAccessibilitySize ? 2 : 4)) { value in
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
        .chartHeight(height)
        // Room above the plot for „Heute“
        .padding(.top, expected.isEmpty ? 0 : todayRoom)
        .accessibilityLabel("Saldoverlauf")
    }
}
