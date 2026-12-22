import MBMCore
import MBMDesign
import SwiftUI

extension View {
    /**
     Where the links of a tab lead: a target to its bookings, an id to that booking. Declared once, at
     the root of the tab's stack: of several on one stack, SwiftUI uses only the one nearest the root.
     */
    func bookingDestinations() -> some View {
        navigationDestination(for: BookingsTarget.self) { TransactionsView(target: $0) }
            .navigationDestination(for: Int.self) { TransactionDetailView(id: $0) }
    }
}

/** Bookings of a scope, newest first, a head per day with its sum (web client: Umsätze). */
struct TransactionsView: View {
    @Environment(AppSession.self) private var session
    private let scope: AccountScope
    @AppStorage("listPeriod") private var savedPeriod: ListPeriod = .days90
    /** Period of the card that opened the list: for this list alone, the saved one stays as it is. */
    @State private var ownPeriod: ListPeriod?
    @State private var filter: BookingFilter
    @State private var search = ""
    @State private var page: TransactionPage?
    @State private var points: [SeriesPoint] = []
    @State private var error: String?
    @State private var loading = false

    init(target: BookingsTarget) {
        scope = target.scope
        _ownPeriod = State(initialValue: target.period)
        _filter = State(initialValue: target.filter)
    }

    var body: some View {
        PageList {
            if case .all = scope {} else { header }
            if filter.isActive { filterSection }
            if let page {
                if page.items.isEmpty {
                    ContentUnavailableView(search.isEmpty ? "Keine Umsätze" : "Keine Treffer", systemImage: "tray", description: Text(search.isEmpty ? (filter.isActive ? "Im gewählten Zeitraum gibt es keine Buchungen mit diesen Filtern." : "Im gewählten Zeitraum gibt es keine Buchungen.") : "Ändere die Suche oder den Zeitraum."))
                        .listRowBackground(Color.clear)
                }
                ForEach(days(page.items), id: \.day) { group in
                    Section {
                        ForEach(group.items) { tx in
                            NavigationLink(value: tx.id) { TransactionRow(tx: tx, showAccount: showsAccount) }
                                .swipeActions(edge: .leading) {
                                    Button {
                                        Task { await mark(tx, unread: !tx.unread) }
                                    } label: {
                                        Label(tx.unread ? "Gelesen" : "Neu", systemImage: tx.unread ? "envelope.open" : "envelope.badge")
                                    }
                                    .tint(Palette.iris)
                                }
                        }
                    } header: {
                        HStack {
                            Text(Day.title(group.day))
                            Spacer()
                            AmountText(cents: group.sum, colored: false).font(.caption)
                        }
                    }
                }
                if page.truncated {
                    Text("Gezeigt werden die neuesten \(page.items.count) von \(page.count) Umsätzen.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            } else if loading {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .navigationTitle(title)
        // The account number belongs to the name: right below the title, above the search field
        .navigationSubtitle(subtitle)
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Suchen, z. B. betrag:>100")
        .onSubmit(of: .search) { Task { await load() } }
        .onChange(of: search) { _, text in if text.isEmpty { Task { await load() } } }
        .toolbar {
            if case let .account(id) = scope, let account = session.data.account(id), account.canFetch {
                ToolbarItem(placement: .topBarTrailing) { FetchButton(account: account) }
            }
            ToolbarItem(placement: .topBarTrailing) {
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
            VStack(alignment: .leading, spacing: 6) {
                AmountText(cents: session.data.balance(of: scope), colored: false)
                    .font(.largeTitle.bold())
                if points.count > 1 && !session.amountsHidden {
                    BalanceBars(points: points, grouping: period.grouping).frame(height: 140)
                }
            }
            .padding(.vertical, 4)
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
                            .foregroundStyle(.secondary)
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
        error = await session.perform { service in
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
    }

    private func mark(_ tx: Transaction, unread: Bool) async {
        error = await session.perform { try await $0.mark(ids: [tx.id], unread: unread) }
        await load()
    }

    private func markAllRead() async {
        error = await session.perform { try await $0.markAllRead(scope: scope) }
        await load()
    }

    private func days(_ items: [Transaction]) -> [(day: String, sum: Int, items: [Transaction])] {
        var out: [(day: String, sum: Int, items: [Transaction])] = []
        for tx in items {
            if out.last?.day == tx.bookingDate {
                out[out.count - 1].items.append(tx)
                out[out.count - 1].sum += tx.amount
            } else {
                out.append((tx.bookingDate, tx.amount, [tx]))
            }
        }
        return out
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

struct TransactionRow: View {
    @Environment(AppSession.self) private var session
    let tx: Transaction
    var showAccount = true

    var body: some View {
        let category = session.data.category(tx.categoryId)
        HStack(alignment: .top, spacing: 12) {
            SymbolTile(icon: category?.icon.text ?? "tag", color: category == nil ? "neutral" : session.data.colorKey(ofCategory: tx.categoryId), size: 32)
            // Name and purpose get the full width; the amount has its own line at the end
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    if tx.unread {
                        Circle().fill(Palette.iris).frame(width: 7, height: 7).accessibilityLabel("Neu")
                    }
                    Text(tx.shownParty.isEmpty ? tx.bookingText : tx.shownParty)
                        .fontWeight(tx.unread ? .semibold : .regular)
                        .lineLimit(2)
                }
                if !subtitle.isEmpty {
                    Text(subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(3)
                }
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    if !footnote.isEmpty {
                        Text(footnote).font(.caption2).foregroundStyle(.tertiary).lineLimit(1)
                    }
                    Spacer(minLength: 8)
                    AmountText(cents: tx.amount).fixedSize()
                }
            }
        }
        .opacity(tx.isPending ? 0.75 : 1)
    }

    private var subtitle: String {
        var parts: [String] = []
        if let category = session.data.category(tx.categoryId) { parts.append(category.name) }
        if !tx.shownPurpose.isEmpty { parts.append(tx.shownPurpose) }
        return parts.joined(separator: " · ")
    }

    /// Account and pending state, left of the amount in the last line
    private var footnote: String {
        var parts: [String] = []
        if showAccount, let account = session.data.account(tx.accountId) { parts.append(account.name) }
        if tx.isPending { parts.append("vorgemerkt") }
        return parts.joined(separator: " · ")
    }
}
