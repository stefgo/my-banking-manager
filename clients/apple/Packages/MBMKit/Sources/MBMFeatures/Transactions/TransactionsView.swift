import MBMCore
import MBMDesign
import SwiftUI

/** Bookings of a scope, newest first: the pending ones, then a card per month with the days in the margin (web client: Umsätze). */
struct TransactionsView: View {
    @Environment(AppSession.self) private var session
    private let scope: AccountScope
    @AppStorage("listPeriod") private var savedPeriod: ListPeriod = .days90
    /** Period of the card that opened the list: for this list alone, the saved one stays as it is. */
    @State private var ownPeriod: ListPeriod?
    @State private var filter: BookingFilter
    @State private var search: String
    @State private var page: TransactionPage?
    @State private var points: [SeriesPoint] = []
    @State private var error: String?
    @State private var loading = false
    /** Why the first load brought nothing; later ones keep the list and tell in an alert. */
    @State private var failure: String?

    init(target: BookingsTarget) {
        scope = target.scope
        _ownPeriod = State(initialValue: target.period)
        _filter = State(initialValue: target.filter)
        _search = State(initialValue: target.search)
    }

    var body: some View {
        PageList {
            if case .all = scope {} else { header }
            if filter.isActive { filterSection }
            if let page {
                if page.items.isEmpty {
                    if search.isEmpty {
                        EmptyState("Keine Umsätze", symbol: "tray", text: filter.isActive ? "Im gewählten Zeitraum gibt es keine Buchungen mit diesen Filtern." : "Im gewählten Zeitraum gibt es keine Buchungen.")
                    } else {
                        EmptyState("Keine Treffer", symbol: "magnifyingglass", text: "Ändere die Suche oder den Zeitraum.")
                    }
                }
                ForEach(BookingBlock.blocks(page.items)) { block in
                    Section {
                        ForEach(block.rows) { row in
                            NavigationLink(value: Destination.booking(row.tx.id)) { DayTransactionRow(row: row, showAccount: showsAccount, inList: true) }
                                .navigationLinkIndicatorVisibility(.hidden)
                                // A line between the days, none between the bookings of one
                                .listRowSeparator(row.day == nil ? .hidden : .automatic, edges: .top)
                                .listRowSeparator(row.closesDay ? .automatic : .hidden, edges: .bottom)
                                .swipeActions(edge: .leading) {
                                    Button {
                                        Task { await mark(row.tx, unread: !row.tx.unread) }
                                    } label: {
                                        Label(row.tx.unread ? "Gelesen" : "Neu", systemImage: row.tx.unread ? "envelope.open" : "envelope.badge")
                                    }
                                    .tint(Palette.act)
                                }
                        }
                    } header: {
                        BlockHead(block: block, period: block.first && !filter.isActive ? period.label : nil)
                    }
                }
                if page.truncated {
                    Text("Gezeigt werden die neuesten \(page.items.count) von \(page.count) Umsätzen.")
                        .font(.footnote)
                        .foregroundStyle(Palette.muted)
                }
            } else if loading {
                LoadingState()
            } else if let failure {
                FailedState(title: "Umsätze nicht geladen", message: failure) { await load() }
            }
        }
        .navigationTitle(title)
        // The account number belongs to the name: right below the title, above the search field
        .navigationSubtitle(subtitle)
        .searchable(text: $search, placement: .alwaysShown, prompt: "Suchen, z. B. betrag:>100")
        .onSubmit(of: .search) { Task { await load() } }
        .onChange(of: search) { _, text in if text.isEmpty { Task { await load() } } }
        .toolbar {
            if case let .account(id) = scope, let account = session.data.account(id), account.canFetch {
                ToolbarItem(placement: .trailingEdge) { FetchButton(account: account) }
            }
            ToolbarItem(placement: .trailingEdge) {
                Menu {
                    Picker("Zeitraum", selection: periodChoice) {
                        ForEach(ListPeriod.allCases) { Text($0.label).tag($0) }
                    }
                    Toggle("Nur vorgemerkte", isOn: $filter.pendingOnly)
                    if unreadHere > 0 {
                        Button("Alle als gelesen markieren", systemImage: "envelope.open") { Task { await markAllRead() } }
                    }
                } label: {
                    Image(systemName: "line.3.horizontal.decrease.circle")
                }
                .accessibilityLabel("Filter")
            }
        }
        .refreshable { await load() }
        .task(id: LoadKey(scope: scope, period: period, filter: filter, revision: session.data.revision)) { await load() }
        .errorAlert($error)
    }

    private struct LoadKey: Equatable {
        let scope: AccountScope
        let period: ListPeriod
        let filter: BookingFilter
        let revision: Int
    }

    private var period: ListPeriod { ownPeriod ?? savedPeriod }

    private var periodChoice: Binding<ListPeriod> {
        Binding { period } set: { if ownPeriod == nil { savedPeriod = $0 } else { ownPeriod = $0 } }
    }

    private var title: String {
        switch scope {
        case .all: "Umsätze"
        case let .account(id): session.data.account(id)?.name ?? "Konto"
        case let .group(id): session.data.group(id)?.name ?? "Gruppe"
        case .several: session.data.name(of: scope)
        }
    }

    /** IBAN of a single account, or „Offline-Konto“ for one without; nothing for groups and selections. */
    private var subtitle: String {
        guard case let .account(id) = scope, let account = session.data.account(id) else { return "" }
        return account.iban.map(formatIban) ?? (account.isOffline ? "Offline-Konto" : "")
    }

    private var showsAccount: Bool {
        if case .account = scope { return false }
        return true
    }

    private var unreadHere: Int { session.data.unreadCount(in: scope) }

    @ViewBuilder private var header: some View {
        Section {
            VStack(alignment: .trailing, spacing: 8) {
                // The last fetch left of the balance, below it where both do not fit
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        fetched
                        Spacer(minLength: 0)
                        balance.fixedSize()
                    }
                    VStack(alignment: .trailing, spacing: 2) {
                        balance
                        fetched
                    }
                    .frame(maxWidth: .infinity, alignment: .trailing)
                }
                if points.count > 1 && !session.amountsHidden {
                    // Balances of days are a line; months are averages, as bars
                    if period.grouping == .month {
                        BalanceBars(points: points, grouping: .month)
                    } else {
                        BalanceChart(points: points, height: 120)
                    }
                }
            }
            .padding(.vertical, 4)
        }
    }

    private var balance: some View { BigAmount(cents: session.data.balance(of: scope), size: 34) }

    /** When a single account was fetched last, or that it is an offline one or closed. */
    @ViewBuilder private var fetched: some View {
        if case let .account(id) = scope, let account = session.data.account(id), let text = account.stateText, !account.isOffline || account.isClosed {
            Text(text).font(.caption).foregroundStyle(Palette.muted)
        }
    }

    /** The filters in force, each with a tap to take it away, and the sum of what they leave. */
    private var filterSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 10) {
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        if let category = filter.category {
                            FilterChip(label: name(of: category)) { filter.category = nil }
                        }
                        if let direction = filter.direction {
                            FilterChip(label: direction == .income ? "Eingänge" : "Ausgaben") { filter.direction = nil }
                        }
                        if filter.reportableOnly {
                            FilterChip(label: "Auswertbar") { filter.reportableOnly = false }
                        }
                        if filter.pendingOnly {
                            FilterChip(label: "Nur vorgemerkte") { filter.pendingOnly = false }
                        }
                    }
                }
                .scrollIndicators(.hidden)
                if let page {
                    HStack(alignment: .firstTextBaseline) {
                        Text("\(page.count == 1 ? "1 Umsatz" : "\(page.count) Umsätze") · \(period.label)")
                            .foregroundStyle(Palette.muted)
                        Spacer(minLength: 8)
                        AmountText(cents: page.total).fontWeight(.semibold).fixedSize()
                    }
                    .font(.subheadline)
                }
            }
            .padding(.vertical, 2)
        }
    }

    private func name(of category: BookingFilter.Category) -> String {
        switch category {
        case let .id(id): session.data.category(id)?.name ?? "Kategorie"
        case .uncategorized: "Ohne Kategorie"
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        let bounds = period.bounds()
        let message = await session.perform { service in
            async let list = service.transactions(scope: scope, search: search, from: bounds.from, to: bounds.to, filter: filter)
            if case .all = scope {
                page = try await list
            } else {
                // The chart spans the same days as the list: the values of ListPeriod are ranges of the server
                async let series = service.series(scope: scope, range: period.rawValue)
                page = try await list
                points = try await series
            }
        }
        if page == nil { failure = message } else { error = message }
    }

    private func mark(_ tx: Transaction, unread: Bool) async {
        error = await session.perform { try await $0.mark(ids: [tx.id], unread: unread) }
        await load()
    }

    private func markAllRead() async {
        error = await session.perform { try await $0.markAllRead(scope: scope) }
        await load()
    }
}

/** One card of the list: the pending bookings, or those of a month. */
private struct BookingBlock: Identifiable {
    let id: String
    let title: String
    /** Sum of several pending bookings; one alone says it itself. */
    var sum: Int?
    let first: Bool
    var rows: [DayRow]

    static func blocks(_ items: [Transaction]) -> [BookingBlock] {
        var out: [BookingBlock] = []
        for row in DayRow.rows(items) {
            let id = row.tx.isPending ? "pending" : String(row.tx.bookingDate.prefix(7))
            if out.last?.id == id {
                out[out.count - 1].rows.append(row)
            } else {
                out.append(BookingBlock(id: id, title: row.tx.isPending ? "Vorgemerkt" : Day.month(row.tx.bookingDate), first: out.isEmpty, rows: [row]))
            }
        }
        if let pending = out.first, pending.id == "pending", pending.rows.count > 1 {
            out[0].sum = pending.rows.reduce(0) { $0 + $1.tx.amount }
        }
        return out
    }
}

/** Title of a card; the first one names the period of the list. */
private struct BlockHead: View {
    let block: BookingBlock
    let period: String?

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                title.lineLimit(1).fixedSize()
                Spacer(minLength: 8)
                note.fixedSize()
            }
            VStack(alignment: .leading, spacing: 2) {
                title
                note
            }
        }
        .textCase(nil)
    }

    private var title: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(block.title).font(.headline).foregroundStyle(Palette.fg)
            if let sum = block.sum { AmountText(cents: sum, signed: true, tone: Palette.muted).font(.subheadline).fixedSize() }
        }
    }

    @ViewBuilder private var note: some View {
        if let period { Text(period).font(.subheadline).foregroundStyle(Palette.muted) }
    }
}

/** A filter in force; a tap takes it away. */
private struct FilterChip: View {
    let label: String
    let remove: () -> Void

    var body: some View {
        Button(action: remove) {
            HStack(spacing: 5) {
                Text(label).lineLimit(1)
                Image(systemName: "xmark").font(.caption2.weight(.bold))
            }
            .font(.subheadline)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .tint(Palette.iris)
        .accessibilityLabel("Filter \(label) entfernen")
    }
}

/**
 Fetches one account from its bank. The strip above the tab bar shows the progress and leads to a TAN;
 a fetch started here that fails says why. The new bookings come by the server's `changed` event.
 */
private struct FetchButton: View {
    @Environment(AppSession.self) private var session
    let account: Account
    @State private var starting = false
    @State private var startedRun: String?
    @State private var error: String?

    var body: some View {
        Button {
            Task { await fetch() }
        } label: {
            if busy {
                ProgressView()
            } else {
                Image(systemName: "arrow.triangle.2.circlepath")
            }
        }
        .disabled(busy)
        .accessibilityLabel(busy ? "Konto wird abgerufen" : "Konto abrufen")
        .onChange(of: failure) { _, failure in
            guard let failure else { return }
            startedRun = nil
            error = failure
        }
        .errorAlert($error)
    }

    private var busy: Bool { starting || session.data.isFetching(account) }

    private var failure: String? { session.data.syncRuns.first { $0.id == startedRun }?.failure }

    private func fetch() async {
        starting = true
        defer { starting = false }
        error = await session.perform { _ in startedRun = try await session.data.startSync(.account(account.id)).first?.id }
    }
}

/**
 A booking of a list whose days stand in the margin (web client: buildDayRows): the day on the first
 booking of it, its sum on the last of several. Pending ones come first, set apart by `opensBooked`.
 */
struct DayRow: Identifiable {
    let tx: Transaction
    var day: String?
    var daySum: Int?
    /** First booked one below pending ones. */
    var opensBooked = false
    /** Last booking of its day. */
    var closesDay = true
    var id: Int { tx.id }

    static func rows(_ items: [Transaction]) -> [DayRow] {
        let pending = items.filter(\.isPending), booked = items.filter { !$0.isPending }
        return [pending, booked].enumerated().flatMap { block, txs in
            txs.indices.map { i in
                let day = txs[i].bookingDate
                let opens = i == 0 || txs[i - 1].bookingDate != day
                let closes = i == txs.count - 1 || txs[i + 1].bookingDate != day
                let sum = block == 1 && closes && !opens ? txs.filter { $0.bookingDate == day }.reduce(0) { $0 + $1.amount } : nil
                return DayRow(tx: txs[i], day: opens ? day : nil, daySum: sum, opensBooked: block == 1 && i == 0 && !pending.isEmpty, closesDay: closes)
            }
        }
    }
}

/** A booking with its day in the margin; at the largest text sizes day and amount get lines of their own. */
struct DayTransactionRow: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var typeSize
    let row: DayRow
    var showAccount = true
    /** In the list of bookings, below a head that names the month or „Vorgemerkt“. */
    var inList = false

    private var tx: Transaction { row.tx }

    var body: some View {
        let category = session.data.category(tx.categoryId)
        let tile = SymbolTile(icon: category?.icon ?? "tag", color: category == nil ? "neutral" : session.data.colorKey(ofCategory: tx.categoryId), size: 32)
        Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    if let day = row.day { Text(Day.title(day)).font(.subheadline.weight(.semibold)) }
                    name
                    details
                    HStack {
                        Spacer(minLength: 0)
                        VStack(alignment: .trailing, spacing: 2) {
                            amount
                            daySum
                        }
                    }
                }
            } else {
                HStack(alignment: .top, spacing: 10) {
                    DayMargin(day: row.day, inMonth: inList && !tx.isPending)
                    tile
                    // The details run on below the amount, unless the sum of the day stands there
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            name.frame(maxWidth: .infinity, alignment: .leading)
                            amount
                        }
                        HStack(alignment: .lastTextBaseline, spacing: 8) {
                            details.frame(maxWidth: .infinity, alignment: .leading)
                            daySum
                        }
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var name: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            if tx.unread {
                Circle().fill(Palette.iris).frame(width: 7, height: 7).alignmentGuide(.firstTextBaseline) { $0.height + 2 }.accessibilityLabel("Neu")
            }
            Text(tx.shownParty.isEmpty ? tx.bookingText : tx.shownParty)
                .fontWeight(tx.unread ? .semibold : .medium)
                .foregroundStyle(tx.isPending ? Palette.muted : Palette.fg)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var details: some View {
        Parts {
            if tx.isPending && !inList { Text("Vorgemerkt").part() }
            if showAccount, let account = session.data.account(tx.accountId) {
                HStack(spacing: 4) {
                    SymbolTile(icon: account.icon, color: account.color, size: 18)
                    Text(account.name)
                }
                .part()
            }
            if let category = session.data.category(tx.categoryId) {
                Text(category.name).part()
            } else {
                Text("Ohne Kategorie").foregroundStyle(Palette.warning).part()
            }
            if !tx.shownPurpose.isEmpty { Text(tx.shownPurpose).lineLimit(1).part() }
        }
    }

    private var amount: some View { AmountText(cents: tx.amount).fontWeight(.medium).fixedSize() }

    @ViewBuilder private var daySum: some View {
        if let sum = row.daySum {
            HStack(spacing: 4) {
                Text("Tag")
                AmountText(cents: sum, signed: true, tone: Palette.muted)
            }
            .font(.caption)
            .foregroundStyle(Palette.muted)
            .fixedSize()
        }
    }
}
