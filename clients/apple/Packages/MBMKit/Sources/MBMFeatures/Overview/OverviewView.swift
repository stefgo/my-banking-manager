import MBMCore
import MBMDesign
import SwiftUI

/** The overview of the profile, card by card in their order; laid out one below the other, on a wide screen in two columns. */
public struct OverviewView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var typeSize
    /** Wide enough for two cards beside each other (iPad); large text needs the full width. */
    @State private var wide = false

    private var columns: Int { wide && !typeSize.isAccessibilitySize ? 2 : 1 }

    public init() {}

    public var body: some View {
        ScrollView {
            LazyVStack(spacing: 14) {
                if session.serverOlder {
                    Label(AppNotice.serverOlder, systemImage: "exclamationmark.triangle")
                        .font(.footnote)
                        .foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                ForEach(CardRow.rows(cards, columns: columns)) { row in
                    // Side by side where there is room, each column as tall as its cards
                    if row.columns.count > 1 {
                        HStack(alignment: .top, spacing: 14) {
                            ForEach(row.columns.indices, id: \.self) { column in
                                VStack(spacing: 14) {
                                    ForEach(row.columns[column]) { CardView(card: $0) }
                                }
                                .frame(maxWidth: .infinity)
                            }
                        }
                    } else {
                        ForEach(row.columns.flatMap(\.self)) { CardView(card: $0) }
                    }
                }
                if cards.isEmpty && session.data.loaded {
                    EmptyState("Keine Karten", symbol: "square.grid.2x2", text: "Die Übersicht stellst du im Web-Client zusammen.")
                }
            }
            .padding()
        }
        .onGeometryChange(for: Bool.self) { $0.size.width >= 700 } action: { wide = $0 }
        .pageBackground()
        .navigationTitle("Übersicht")
        .refreshable { await session.data.refresh() }
    }

    private var cards: [OverviewCard] {
        session.data.profile?.cards ?? []
    }
}

/** Cards that share a stretch of the page: the balance with its chart alone, those in between in columns. */
private struct CardRow: Identifiable {
    let columns: [[OverviewCard]]
    var id: Int { columns.first?.first?.id ?? 0 }

    static func rows(_ cards: [OverviewCard], columns: Int) -> [CardRow] {
        guard columns > 1 else { return cards.map { CardRow(columns: [[$0]]) } }
        var rows: [CardRow] = []
        var run: [OverviewCard] = []
        func close() {
            guard !run.isEmpty else { return }
            // Each card goes where the least is so far, so that the columns end about level
            var split = [[OverviewCard]](repeating: [], count: columns)
            var filled = [Int](repeating: 0, count: columns)
            for card in run {
                let column = filled.indices.min { filled[$0] < filled[$1] } ?? 0
                split[column].append(card)
                filled[column] += card.expectedRows
            }
            rows.append(CardRow(columns: split.filter { !$0.isEmpty }))
            run = []
        }
        for card in cards {
            if case .balance = card.content {
                close()
                rows.append(CardRow(columns: [[card]]))
            } else {
                run.append(card)
            }
        }
        close()
        return rows
    }
}

private extension OverviewCard {
    /** About how tall the card gets, in rows with its head. */
    var expectedRows: Int {
        switch content {
        case let .recent(count, _), let .upcoming(_, count), let .dates(_, count): count + 1
        case .balance: 6
        case .groups, .category: 5
        case .cashflow: 4
        }
    }
}

/**
 A card leads to the bookings it stands for, with its period and category: a card without rows of its
 own as a whole, the others by their title, while each row leads to its own.
 */
private struct CardView: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        switch card.content {
        case .balance, .category:
            BookingsLink(target: target) { content(title: CardTitle(text: title, linked: target != nil)) }
        case .recent, .groups, .cashflow, .upcoming, .dates:
            content(title: BookingsLink(target: target) { CardTitle(text: title, linked: target != nil) })
        }
    }

    private func content(title: some View) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            title
            switch card.content {
            case let .balance(days, forecast): BalanceCard(scope: card.scope, days: days, wantsForecast: forecast)
            case let .recent(count, filter): RecentCard(scope: card.scope, count: count, filter: filter)
            case let .groups(config): GroupsCard(config: config)
            case let .cashflow(period): CashflowCard(scope: card.scope, period: period, target: target)
            case let .upcoming(days, count): UpcomingCard(scope: card.scope, days: days, count: count)
            case let .category(period, categoryId): CategoryCard(scope: card.scope, period: period, categoryId: categoryId)
            case let .dates(days, count): DatesCard(scope: card.scope, days: days, count: count)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface()
    }

    /** What the card stands for; nil without accounts, and for all groups, whose rows lead on. */
    private var target: BookingsTarget? {
        let scope: AccountScope
        if case let .groups(config) = card.content {
            guard let root = groupsRoot(of: config, in: session.data) else { return nil }
            scope = .group(root)
        } else {
            scope = card.scope
        }
        return session.data.accounts(in: scope).isEmpty ? nil : card.bookings(in: scope)
    }

    /** The own title, else what the web client shows in its place. */
    private var title: String {
        if let own = card.title { return own }
        switch card.content {
        case .balance: return session.data.name(of: card.scope)
        case let .groups(config): return groupsRoot(of: config, in: session.data).flatMap { session.data.group($0)?.name } ?? card.defaultTitle
        default: return card.defaultTitle
        }
    }
}

private struct CardTitle: View {
    let text: String
    let linked: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(text)
                .font(.headline)
                .foregroundStyle(Palette.fg)
            Spacer(minLength: 0)
            if linked {
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.faint)
                    .accessibilityHidden(true)
            }
        }
    }
}

/** Opens a list of bookings and looks like its content; without a target just the content. */
private struct BookingsLink<Content: View>: View {
    let target: BookingsTarget?
    @ViewBuilder let content: () -> Content

    var body: some View {
        if let target {
            NavigationLink(value: Destination.bookings(target)) {
                // The gaps between texts take the tap as well
                content().contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            content()
        }
    }
}

/** The group the card "Kontogruppen" starts from; none with a list of its own or when it is gone. */
@MainActor
private func groupsRoot(of config: GroupCardConfig, in data: BankData) -> Int? {
    guard config.groupIds == nil, let id = config.rootGroupId, data.group(id) != nil else { return nil }
    return id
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
                // In a card that is a link the button still takes its own tap
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) { failure }
                    VStack(alignment: .leading, spacing: 4) { failure }
                }
                .font(.footnote)
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 44).accessibilityLabel("Wird geladen")
            }
        }
        .task(id: "\(key)#\(session.data.revision)") { await fetch() }
    }

    @ViewBuilder private var failure: some View {
        Label("Nicht geladen", systemImage: "exclamationmark.triangle").foregroundStyle(Palette.muted)
        Button("Erneut versuchen") {
            failed = false
            Task { await fetch() }
        }
        .buttonStyle(.borderless)
        .foregroundStyle(Palette.iris)
    }

    private func fetch() async {
        let error = await session.perform { service in
            let loaded = try await load(service)
            value = loaded
        }
        failed = error != nil && value == nil
    }
}

/** What the balance card loads: the line, the balance before its first day, the forecast. */
private struct BalanceCardData: Sendable {
    let points: [SeriesPoint]
    let base: Int?
    let forecast: Forecast?
}

private struct BalanceCard: View {
    @Environment(AppSession.self) private var session
    let scope: AccountScope
    let days: Int
    let wantsForecast: Bool

    var body: some View {
        let accounts = session.data.accounts(in: scope)
        // Closed accounts alone, or none at all, have no balance
        let hasBalance = AccountTree.hasBalance(accounts)
        let withForecast = wantsForecast && hasBalance
        // The change counts from the balance at the end of the day before the chart's first day
        let baseDay = Day.adding(days: -days, to: Day.today())
        CardLoader(key: "balance:\(scope.query):\(days):\(withForecast):\(baseDay)", load: { service in
            async let points = service.series(scope: scope, days: days)
            async let base = service.series(scope: scope, from: baseDay, to: baseDay)
            async let forecast = Self.forecast(service, scope: scope, wanted: withForecast)
            return BalanceCardData(points: try await points, base: try await base.first { $0.date == baseDay }?.balance, forecast: await forecast)
        }) { data in
            let total = AccountTree.sumBalance(accounts)
            // Only a forecast with days ahead says anything
            let forecast = data.forecast.flatMap { $0.points.isEmpty ? nil : $0 }
            VStack(alignment: .leading, spacing: 6) {
                if hasBalance {
                    BigAmount(cents: total)
                    if let base = data.base {
                        // Below each other where large text leaves no room beside
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 8) { change(total - base) }
                            VStack(alignment: .leading, spacing: 4) { change(total - base) }
                        }
                    }
                } else if session.data.loaded {
                    Text(accounts.isEmpty ? "Keine Konten" : "Aufgelöst").font(.title3).foregroundStyle(Palette.muted)
                }
                if !accounts.isEmpty && data.points.count > 1 && !session.amountsHidden {
                    BalanceChart(points: data.points, forecast: forecast)
                    // Below each other where large text leaves no room beside
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 14) { legend(forecast) }
                        VStack(alignment: .leading, spacing: 4) { legend(forecast) }
                    }
                }
                if let stale = forecast?.stale {
                    Text("Letzter Abruf am \(Day.short(stale))").font(.footnote).foregroundStyle(Palette.muted)
                }
            }
        }
    }

    @ViewBuilder private func change(_ cents: Int) -> some View {
        HStack(spacing: 4) {
            Image(systemName: cents >= 0 ? "arrow.up.right" : "arrow.down.right").font(.caption.weight(.bold)).accessibilityHidden(true)
            AmountText(cents: cents, signed: true, tone: cents >= 0 ? Palette.positive : Palette.muted).fontWeight(.semibold)
        }
        .font(.footnote)
        .fixedSize()
        .foregroundStyle(cents >= 0 ? Palette.positive : Palette.muted)
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(cents >= 0 ? Palette.positive.opacity(0.12) : Palette.surface2, in: Capsule())
        Text("seit \(days) Tagen").font(.subheadline).foregroundStyle(Palette.muted)
    }

    @ViewBuilder private func legend(_ forecast: Forecast?) -> some View {
        LegendLine(label: "Verlauf", dashed: false)
        if let forecast {
            LegendLine(label: forecast.withoutRest ? "Prognose ohne Alltag" : "Prognose", dashed: true)
        }
    }

    /** The forecast, if the card shows one; without it when it fails, as the web client. */
    private static func forecast(_ service: MBMService, scope: AccountScope, wanted: Bool) async -> Forecast? {
        guard wanted else { return nil }
        return try? await service.forecast(scope: scope)
    }
}

/** A line of the chart's legend: solid for the past, dashed for the forecast. */
private struct LegendLine: View {
    let label: String
    let dashed: Bool

    var body: some View {
        HStack(spacing: 6) {
            Path { path in
                path.move(to: CGPoint(x: 0, y: 1))
                path.addLine(to: CGPoint(x: 16, y: 1))
            }
            .stroke(Palette.act, style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: dashed ? [4, 3] : []))
            .frame(width: 16, height: 2)
            Text(label)
        }
        .font(.caption)
        .foregroundStyle(Palette.muted)
    }
}

private struct RecentCard: View {
    let scope: AccountScope
    let count: Int
    let filter: BookingFilter

    var body: some View {
        CardLoader(key: "recent:\(scope.query):\(count):\(filter)", load: {
            try await $0.transactions(scope: scope, filter: filter, limit: count).items
        }) { items in
            if items.isEmpty {
                Text("Keine Umsätze").foregroundStyle(Palette.muted)
            }
            ForEach(DayRow.rows(items)) { row in
                if row.opensBooked { Divider() }
                NavigationLink(value: Destination.booking(row.tx.id)) { DayTransactionRow(row: row).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
            }
        }
    }
}

private struct GroupsCard: View {
    @Environment(AppSession.self) private var session
    let config: GroupCardConfig

    var body: some View {
        var config = config
        let root = groupsRoot(of: config, in: session.data)
        config.rootGroupId = root
        // As in the list of accounts; a card for closed groups alone, or for chosen groups, keeps them
        if config.closed == .show && !session.data.showClosedAccounts { config.closed = .hide }
        let rows = AccountTree.groupRows(groups: session.data.groups, accounts: session.data.accounts, config: config)
        return VStack(alignment: .leading, spacing: 12) {
            // Not before the accounts are there: until then every group would count as empty
            if rows.isEmpty && session.data.loaded {
                Text(AccountTree.noGroupsText(groups: session.data.groups, config: config, root: root)).foregroundStyle(Palette.muted)
            }
            ForEach(rows, id: \.group.id) { row in
                BookingsLink(target: BookingsTarget(scope: .group(row.group.id))) {
                    GroupRow(group: row.group, accounts: row.accounts, depth: row.depth)
                }
            }
        }
    }
}

/**
 Name and balance on one line, the name wraps; at the largest text sizes the balance goes below. Under
 the name the symbols of the accounts, for a group with subgroups their number (web client: GroupsCard).
 Subgroups are indented a little, at most two steps deep (web client: MAX_INDENT).
 */
private struct GroupRow: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var typeSize
    let group: AccountGroup
    /** Accounts of the group and its subgroups. */
    let accounts: [Account]
    let depth: Int

    private static let maxIndent = 2

    /** Without hidden closed accounts; a group with nothing but closed ones shows them all. */
    private var counted: [Account] {
        if session.data.showClosedAccounts || !AccountTree.hasBalance(accounts) { return accounts }
        return accounts.filter { !$0.isClosed }
    }

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(alignment: .center, spacing: 8))
        HStack(alignment: typeSize.isAccessibilitySize ? .top : .center, spacing: 12) {
            // Without a colour of its own a group wears iris, not grey
            SymbolTile(icon: group.icon, color: group.color == "neutral" ? "iris" : group.color, size: 36)
            layout {
                VStack(alignment: .leading, spacing: 4) {
                    Text(group.name)
                        .fontWeight(.medium)
                        .fixedSize(horizontal: false, vertical: true)
                    if counted.isEmpty || session.data.groups.contains(where: { $0.parentId == group.id }) {
                        Text(countText).font(.caption).foregroundStyle(Palette.muted)
                    } else {
                        symbols.accessibilityElement(children: .ignore).accessibilityLabel(countText)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                AmountText(cents: AccountTree.sumBalance(accounts), colored: false)
                    .fontWeight(depth == 0 ? .semibold : .medium)
                    .fixedSize()
            }
        }
        .padding(.leading, CGFloat(min(depth, Self.maxIndent)) * 14)
        .accessibilityElement(children: .combine)
    }

    private var countText: String { counted.count == 1 ? "1 Konto" : "\(counted.count) Konten" }

    /** As many symbols as fit, then „+3“. */
    private var symbols: some View {
        ViewThatFits(in: .horizontal) {
            ForEach(Array(stride(from: min(counted.count, 12), through: 1, by: -1)), id: \.self) { shown in
                HStack(spacing: 4) {
                    ForEach(counted.prefix(shown)) { SymbolTile(icon: $0.icon, color: $0.color, size: 20) }
                    if shown < counted.count { Text("+\(counted.count - shown)").font(.caption).foregroundStyle(Palette.muted) }
                }
            }
        }
    }
}

private struct CashflowCard: View {
    let scope: AccountScope
    let period: ListPeriod
    /** The bookings of the whole card; the lines "Eingänge" and "Ausgaben" lead to theirs. */
    let target: BookingsTarget?

    var body: some View {
        let days = period.figureDays()
        CardLoader(key: "cashflow:\(scope.query):\(days.from):\(days.to)", load: { try await $0.cashflow(scope: scope, from: days.from, to: days.to) }) { all in
            let flow = all.shown(for: period)
            let target = narrowed(search: flow.search)
            VStack(alignment: .leading, spacing: 8) {
                BookingsLink(target: target) {
                    Text(period.label).font(.subheadline).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                // Side by side while both amounts fit
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 16) { figures(flow.income, flow.expenses, target) }
                    VStack(alignment: .leading, spacing: 10) { figures(flow.income, flow.expenses, target) }
                }
                Divider()
                BookingsLink(target: target) {
                    LabeledContent("Saldo") { AmountText(cents: flow.income + flow.expenses, signed: true) }
                        .fontWeight(.semibold)
                }
            }
        }
    }

    @ViewBuilder private func figures(_ income: Int, _ expenses: Int, _ target: BookingsTarget?) -> some View {
        BookingsLink(target: narrowed(target, to: .income)) { figure("Eingänge", AmountText(cents: income, signed: true)) }
        BookingsLink(target: narrowed(target, to: .expenses)) { figure("Ausgaben", AmountText(cents: expenses)) }
    }

    private func figure(_ label: String, _ amount: AmountText) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.footnote).foregroundStyle(Palette.muted)
            amount.font(.title3.weight(.medium)).fixedSize()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func narrowed(_ target: BookingsTarget?, to direction: BookingFilter.Direction) -> BookingsTarget? {
        target.map { target in
            var filter = target.filter
            filter.direction = direction
            return BookingsTarget(scope: target.scope, period: target.period, filter: filter, search: target.search)
        }
    }

    private func narrowed(search: String) -> BookingsTarget? {
        target.map { BookingsTarget(scope: $0.scope, period: $0.period, filter: $0.filter, search: search) }
    }
}

private struct UpcomingCard: View {
    @Environment(AppSession.self) private var session
    let scope: AccountScope
    let days: Int
    let count: Int

    var body: some View {
        CardLoader(key: "upcoming:\(scope.query):\(days):\(count)", load: { try await $0.upcoming(scope: scope, days: days, count: count) }) { items in
            // The account only when the orders come from more than one (web client: UpcomingCard)
            let several = Set(items.map(\.accountId)).count > 1
            VStack(alignment: .leading, spacing: 10) {
                if items.isEmpty {
                    Text("In den nächsten \(days) Tagen steht nichts an.").foregroundStyle(Palette.muted)
                }
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    let account = session.data.account(item.accountId)
                    let details = [item.remittance, several ? account?.name ?? "" : ""].filter { !$0.isEmpty }
                    BookingsLink(target: account.map { BookingsTarget(scope: .account($0.id)) }) {
                        CardEntryRow(date: item.date, title: item.payeeName.isEmpty ? "—" : item.payeeName, details: details) {
                            AmountText(cents: -item.amount)
                        }
                    }
                }
            }
        }
    }
}

private struct CategoryCard: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var typeSize
    let scope: AccountScope
    let period: ListPeriod
    let categoryId: Int?

    var body: some View {
        let days = period.figureDays()
        let category = session.data.category(categoryId)
        CardLoader(key: "category:\(scope.query):\(days.from):\(days.to)", load: { try await $0.categorySums(scope: scope, from: days.from, to: days.to) }) { sums in
            let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 8))
            HStack(alignment: typeSize.isAccessibilitySize ? .top : .center, spacing: 12) {
                SymbolTile(icon: category?.icon ?? "tag", color: session.data.colorKey(ofCategory: categoryId), size: 36)
                layout {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(category?.name ?? "Ohne Kategorie").fontWeight(.medium).fixedSize(horizontal: false, vertical: true)
                        Text(period.label).font(.caption).foregroundStyle(Palette.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    AmountText(cents: session.data.total(ofCategory: categoryId, in: sums)).font(.title3.weight(.medium)).fixedSize()
                }
            }
        }
    }
}

/** Dates from the own information of accounts and groups, the next ones first (web client: comingDates). */
private struct DatesCard: View {
    @Environment(AppSession.self) private var session
    let scope: AccountScope
    let days: Int
    let count: Int

    var body: some View {
        let entries = AccountTree.comingDates(
            scope: scope,
            groups: session.data.groups,
            accounts: session.data.accounts,
            from: Day.today(),
            days: days,
            count: count
        )
        VStack(alignment: .leading, spacing: 10) {
            if entries.isEmpty {
                Text("Keine Termine in den nächsten \(days) Tagen.").foregroundStyle(Palette.muted)
            }
            ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
                BookingsLink(target: BookingsTarget(scope: entry.scope)) {
                    CardEntryRow(date: entry.date, title: entry.key, details: [entry.owner]) {
                        if let value = entry.value { AmountText(cents: value, colored: false) }
                    }
                }
            }
        }
    }
}

/**
 An entry of the cards "Demnächst" and "Termine": the date as a leaf of a calendar in front, which is what these
 cards are about (web client: OrderRow). The title wraps and is never cut off; below it the details, each on a line
 of its own where they do not fit, last how long until then. At the largest text sizes the amount goes below.
 */
private struct CardEntryRow<Trailing: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let date: String
    let title: String
    let details: [String]
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(alignment: .center, spacing: 8))
        HStack(alignment: typeSize.isAccessibilitySize ? .top : .center, spacing: 12) {
            DateTile(date: date)
            layout {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .fontWeight(.medium)
                        .fixedSize(horizontal: false, vertical: true)
                    Parts {
                        // A long remittance takes two lines at most
                        ForEach(Array(details.enumerated()), id: \.offset) { Text($1).lineLimit(2).part() }
                        if let due = Day.due(date) { Text(due).part() }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                trailing()
                    .lineLimit(1)
                    .fixedSize()
            }
        }
        .accessibilityElement(children: .combine)
    }
}
