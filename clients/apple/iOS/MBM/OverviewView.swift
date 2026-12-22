import MBMCore
import OpenAPIRuntime
import SwiftUI

/** The overview of the profile, card by card in their order; laid out one below the other. */
struct OverviewView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 14) {
                if session.serverOlder {
                    Label(AppNotice.serverOlder, systemImage: "exclamationmark.triangle")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                ForEach(cards) { card in
                    CardView(card: card)
                }
                if cards.isEmpty && session.data.loaded {
                    ContentUnavailableView("Keine Karten", systemImage: "square.grid.2x2", description: Text("Die Übersicht stellst du im Web-Client zusammen."))
                }
            }
            .padding()
        }
        .pageBackground()
        .navigationTitle("Übersicht")
        .bookingDestinations()
        .refreshable { await session.data.refresh() }
    }

    private var cards: [OverviewCard] {
        // A kind of card the server added after this app was built is left out.
        (session.data.profile?.cards ?? []).filter { $0._type.known != nil }.sorted { $0.position < $1.position }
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
    /** A list of ids; nil when the value is null or missing. */
    func ints(_ key: String) -> [Int]? {
        guard let list = value(key) as? [(any Sendable)?] else { return nil }
        return list.compactMap { item in (item as? Int) ?? (item as? Double).map { Int($0) } }
    }
    var scope: AccountScope { AccountScope(query: string("scope") ?? "all") }

    /** The own title; an empty one counts as none. */
    var ownTitle: String? { title.flatMap { $0.isEmpty ? nil : $0 } }

    /** Settings of the card "Kontogruppen". */
    var groupConfig: GroupCardConfig {
        GroupCardConfig(
            groupIds: ints("groupIds"),
            rootGroupId: int("rootGroupId"),
            depth: int("depth") ?? 3,
            empty: string("empty").flatMap(GroupFilter.init) ?? .show,
            closed: string("closed").flatMap(GroupFilter.init) ?? .show
        )
    }

    var defaultTitle: String {
        switch _type.known {
        case .balance: "Saldo mit Verlauf"
        case .recent: "Letzte Umsätze"
        case .groups: "Kontogruppen"
        case .cashflow: "Eingänge und Ausgaben"
        case .upcoming: "Demnächst"
        case .category: "Kategorie im Monat"
        case .dates: "Termine"
        case nil: ""
        }
    }

    /** The card's period (web client: periodBounds). */
    var period: ListPeriod { ListPeriod(card: string("period")) }

    /** First and last day of the period for the figures, which end today. */
    var days: (from: String, to: String) {
        let today = Day.today()
        let bounds = period.bounds(today: today)
        return (bounds.from ?? today, bounds.to ?? today)
    }

    /** Filter of the card "Letzte Umsätze". */
    var recentFilter: BookingFilter {
        BookingFilter(category: int("categoryId").map { .id($0) }, pendingOnly: bool("pendingOnly") ?? false)
    }

    /** The bookings the card adds up or shows, for the list it opens (web client: search of `show`). */
    func bookings(in scope: AccountScope) -> BookingsTarget {
        switch _type.known {
        case .recent: BookingsTarget(scope: scope, period: .all, filter: recentFilter)
        case .cashflow: BookingsTarget(scope: scope, period: period, filter: BookingFilter(reportableOnly: true))
        case .category: BookingsTarget(scope: scope, period: period, filter: BookingFilter(category: int("categoryId").map { .id($0) } ?? .uncategorized))
        case .balance, .groups, .upcoming, .dates, nil: BookingsTarget(scope: scope)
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
        switch card._type.known {
        case .balance, .category:
            BookingsLink(target: target) { content(title: CardTitle(text: title, linked: target != nil)) }
        case .recent, .groups, .cashflow, .upcoming, .dates:
            content(title: BookingsLink(target: target) { CardTitle(text: title, linked: target != nil) })
        case nil:
            EmptyView()
        }
    }

    private func content(title: some View) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            title
            switch card._type.known {
            case .balance: BalanceCard(card: card)
            case .recent: RecentCard(card: card)
            case .groups: GroupsCard(card: card)
            case .cashflow: CashflowCard(card: card, target: target)
            case .upcoming: UpcomingCard(card: card)
            case .category: CategoryCard(card: card)
            case .dates: DatesCard(card: card)
            case nil: EmptyView()
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        // A card as in the web client (.panel): --surface with a fine border of --line-soft
        .background(Palette.surface, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Palette.lineSoft) }
    }

    /** What the card stands for; nil without accounts, and for all groups, whose rows lead on. */
    private var target: BookingsTarget? {
        let scope: AccountScope
        if card._type.known == .groups {
            guard let root = groupsRoot(of: card, in: session.data) else { return nil }
            scope = .group(root)
        } else {
            scope = card.scope
        }
        return session.data.accounts(in: scope).isEmpty ? nil : card.bookings(in: scope)
    }

    /** The own title, else what the web client shows in its place. */
    private var title: String {
        if let own = card.ownTitle { return own }
        switch card._type.known {
        case .balance: return session.data.name(of: card.scope)
        case .groups: return groupsRoot(of: card, in: session.data).flatMap { session.data.group($0)?.name } ?? card.defaultTitle
        default: return card.defaultTitle
        }
    }
}

private struct CardTitle: View {
    let text: String
    let linked: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            // Quieter than the content, so that what the card shows catches the eye
            Text(text)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
            Spacer(minLength: 0)
            if linked {
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.tertiary)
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
            NavigationLink(value: target) {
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
private func groupsRoot(of card: OverviewCard, in data: BankData) -> Int? {
    let config = card.groupConfig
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

/** What the balance card loads: the line, the balance before its first day, the forecast. */
private struct BalanceCardData: Sendable {
    let points: [SeriesPoint]
    let base: Int?
    let forecast: Forecast?
}

private struct BalanceCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let days = card.int("days") == 90 ? 90 : 30
        let accounts = session.data.accounts(in: scope)
        // Closed accounts alone, or none at all, have no balance
        let hasBalance = AccountTree.hasBalance(accounts)
        let withForecast = (card.bool("forecast") ?? true) && hasBalance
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
                    AmountText(cents: total, colored: false)
                        .font(.title.bold())
                    if let base = data.base {
                        HStack(spacing: 4) {
                            AmountText(cents: total - base, signed: true).font(.subheadline)
                            Text("seit \(days) Tagen").font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                } else if session.data.loaded {
                    Text(accounts.isEmpty ? "Keine Konten" : "Aufgelöst").font(.title3).foregroundStyle(.secondary)
                }
                if !accounts.isEmpty && data.points.count > 1 && !session.amountsHidden {
                    BalanceChart(points: data.points, forecast: forecast).frame(height: 150)
                    HStack(spacing: 14) {
                        LegendLine(label: "Verlauf", dashed: false)
                        if let forecast {
                            LegendLine(label: forecast.withoutRest ? "Prognose ohne Alltag" : "Prognose", dashed: true)
                        }
                    }
                }
                if let stale = forecast?.stale {
                    Text("Letzter Abruf am \(Day.short(stale))").font(.footnote).foregroundStyle(.secondary)
                }
            }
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
            .stroke(Palette.iris, style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: dashed ? [4, 3] : []))
            .frame(width: 16, height: 2)
            Text(label)
        }
        .font(.caption)
        .foregroundStyle(.secondary)
    }
}

private struct RecentCard: View {
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let count = card.int("count") ?? 8
        let filter = card.recentFilter
        CardLoader(key: "recent:\(scope.query):\(count):\(filter)", load: {
            try await $0.transactions(scope: scope, filter: filter, limit: count).items
        }) { items in
            if items.isEmpty {
                Text("Keine Umsätze").foregroundStyle(.secondary)
            }
            ForEach(items) { tx in
                NavigationLink(value: tx.id) { TransactionRow(tx: tx) }
                    .buttonStyle(.plain)
            }
        }
    }
}

private struct GroupsCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        var config = card.groupConfig
        let root = groupsRoot(of: card, in: session.data)
        config.rootGroupId = root
        // As in the list of accounts; a card for closed groups alone, or for chosen groups, keeps them
        if config.closed == .show && !session.data.showClosedAccounts { config.closed = .hide }
        let rows = AccountTree.groupRows(groups: session.data.groups, accounts: session.data.accounts, config: config)
        return VStack(alignment: .leading, spacing: 12) {
            // Not before the accounts are there: until then every group would count as empty
            if rows.isEmpty && session.data.loaded {
                Text(AccountTree.noGroupsText(groups: session.data.groups, config: config, root: root)).foregroundStyle(.secondary)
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
 Two lines, so that name and balance never compete for the width of a phone: the name on its own
 line, below it the number of accounts and the balance. Subgroups are indented a little, at most
 two steps deep (web client: MAX_INDENT), and use a smaller tile.
 */
private struct GroupRow: View {
    @Environment(AppSession.self) private var session
    let group: AccountGroup
    /** Accounts of the group and its subgroups. */
    let accounts: [Account]
    let depth: Int

    private static let maxIndent = 2

    /** Without hidden closed accounts; a group with nothing but closed ones counts them all. */
    private var count: Int {
        if session.data.showClosedAccounts || !AccountTree.hasBalance(accounts) { return accounts.count }
        return accounts.count { !$0.isClosed }
    }

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            SymbolTile(icon: group.icon.text, color: group.color.text, size: depth == 0 ? 32 : 26)
            VStack(alignment: .leading, spacing: 2) {
                Text(group.name)
                    .font(depth == 0 ? .body.weight(.semibold) : .body)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(count == 1 ? "1 Konto" : "\(count) Konten")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    AmountText(cents: AccountTree.sumBalance(accounts), colored: false)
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
    /** The bookings of the whole card; the lines "Eingänge" and "Ausgaben" lead to theirs. */
    let target: BookingsTarget?

    var body: some View {
        let scope = card.scope
        let days = card.days
        CardLoader(key: "cashflow:\(scope.query):\(days.from):\(days.to)", load: { try await $0.cashflow(scope: scope, from: days.from, to: days.to) }) { flow in
            VStack(alignment: .leading, spacing: 8) {
                BookingsLink(target: target) {
                    Text(card.period.label).font(.subheadline).foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                BookingsLink(target: narrowed(to: .income)) {
                    LabeledContent("Eingänge") { AmountText(cents: flow.income) }
                }
                BookingsLink(target: narrowed(to: .expenses)) {
                    LabeledContent("Ausgaben") { AmountText(cents: flow.expenses) }
                }
                Divider()
                BookingsLink(target: target) {
                    LabeledContent("Saldo") { AmountText(cents: flow.income + flow.expenses, signed: true) }
                        .fontWeight(.semibold)
                }
            }
        }
    }

    private func narrowed(to direction: BookingFilter.Direction) -> BookingsTarget? {
        target.map { target in
            var filter = target.filter
            filter.direction = direction
            return BookingsTarget(scope: target.scope, period: target.period, filter: filter)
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
            // The account only when the orders come from more than one (web client: UpcomingCard)
            let several = Set(items.map(\.accountId)).count > 1
            VStack(alignment: .leading, spacing: 10) {
                if items.isEmpty {
                    Text("In den nächsten \(days) Tagen steht nichts an.").foregroundStyle(.secondary)
                }
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    let account = session.data.account(item.accountId)
                    let detail = [item.remittance, several ? account?.name ?? "" : ""].filter { !$0.isEmpty }.joined(separator: " · ")
                    BookingsLink(target: account.map { BookingsTarget(scope: .account($0.id)) }) {
                        CardEntryRow(date: item.date, title: item.payeeName.isEmpty ? "—" : item.payeeName, detail: detail) {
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
    let card: OverviewCard

    var body: some View {
        let scope = card.scope
        let days = card.days
        let categoryId = card.int("categoryId")
        let category = session.data.category(categoryId)
        CardLoader(key: "category:\(scope.query):\(days.from):\(days.to)", load: { try await $0.categorySums(scope: scope, from: days.from, to: days.to) }) { sums in
            HStack(spacing: 12) {
                SymbolTile(icon: category?.icon.text ?? "tag", color: session.data.colorKey(ofCategory: categoryId))
                VStack(alignment: .leading) {
                    Text(category?.name ?? "Ohne Kategorie")
                    Text(card.period.label).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                AmountText(cents: session.data.total(ofCategory: categoryId, in: sums)).font(.title3.bold())
            }
        }
    }
}

/** Dates from the own information of accounts and groups, the next ones first (web client: comingDates). */
private struct DatesCard: View {
    @Environment(AppSession.self) private var session
    let card: OverviewCard

    var body: some View {
        let days = card.int("days") ?? 90
        let entries = AccountTree.comingDates(
            scope: card.scope,
            groups: session.data.groups,
            accounts: session.data.accounts,
            from: Day.today(),
            days: days,
            count: card.int("count") ?? 5
        )
        VStack(alignment: .leading, spacing: 10) {
            if entries.isEmpty {
                Text("Keine Termine in den nächsten \(days) Tagen.").foregroundStyle(.secondary)
            }
            ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
                BookingsLink(target: BookingsTarget(scope: entry.scope)) {
                    CardEntryRow(date: entry.date, title: entry.key, detail: entry.owner) {
                        if let value = entry.value { AmountText(cents: value, colored: false) }
                    }
                }
            }
        }
    }
}

/**
 An entry of the cards "Demnächst" and "Termine": the date as a tile in front, which is what these cards
 are about (web client: OrderRow). Beside it the title on its own line, below it the detail and the
 amount. The title wraps and is never cut off; the detail, often a long remittance, takes two lines.
 */
private struct CardEntryRow<Trailing: View>: View {
    let date: String
    let title: String
    let detail: String
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            DateTile(date: date)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                    Spacer(minLength: 8)
                    trailing()
                        .lineLimit(1)
                        .fixedSize()
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/** Day and month of a date to come, large enough to be read at a glance (web client: .datechip). */
private struct DateTile: View {
    let date: String
    /** One size for all tiles, so that the titles beside them line up; grows with the text size. */
    @ScaledMetric(relativeTo: .title3) private var size: CGFloat = 48

    var body: some View {
        let chip = Day.chip(date)
        VStack(spacing: 0) {
            Text(chip.day)
                .font(.title3.weight(.semibold))
                .monospacedDigit()
            // Four letters („MÄRZ“, „SEPT“) must fit as well
            Text(chip.month.uppercased())
                .font(.caption2.weight(.medium))
                .tracking(0.2)
                .foregroundStyle(.secondary)
                .minimumScaleFactor(0.8)
        }
        .lineLimit(1)
        .padding(.horizontal, 4)
        .frame(width: size, height: size)
        // Just set off from the card, as in the web client
        .background(Palette.surface2, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        // Read as „Morgen“ or „Do., 14. Jan.“, not as two numbers
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Day.title(date))
    }
}
