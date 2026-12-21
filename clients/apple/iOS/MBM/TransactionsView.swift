import MBMCore
import SwiftUI

/**
 Periods of the list; the server's search syntax does the rest (field `datum:` and more). The raw values
 are ranges of the server (TxRange), so that the balance chart asks for the same days.
 */
enum ListPeriod: String, CaseIterable, Identifiable {
    case days30 = "30", days90 = "90", year = "365", all

    var id: String { rawValue }
    var label: String {
        switch self {
        case .days30: "Letzte 30 Tage"
        case .days90: "Letzte 90 Tage"
        case .year: "Letzte 12 Monate"
        case .all: "Alle"
        }
    }

    /** Over twelve months and more, the balance chart shows months instead of days. */
    var grouping: SeriesGrouping {
        switch self {
        case .days30, .days90: .day
        case .year, .all: .month
        }
    }

    var from: String? {
        switch self {
        case .days30: Day.adding(days: -29, to: Day.today())
        case .days90: Day.adding(days: -89, to: Day.today())
        case .year: Day.adding(days: -364, to: Day.today())
        case .all: nil
        }
    }
}

/** Bookings of a scope, newest first, a head per day with its sum (web client: Umsätze). */
struct TransactionsView: View {
    @Environment(AppSession.self) private var session
    let scope: AccountScope
    @AppStorage("listPeriod") private var period: ListPeriod = .days90
    @State private var search = ""
    @State private var pendingOnly = false
    @State private var page: TransactionPage?
    @State private var points: [SeriesPoint] = []
    @State private var error: String?
    @State private var loading = false

    var body: some View {
        List {
            if case .all = scope {} else { header }
            if let page {
                if page.items.isEmpty {
                    ContentUnavailableView(search.isEmpty ? "Keine Umsätze" : "Keine Treffer", systemImage: "tray", description: Text(search.isEmpty ? "Im gewählten Zeitraum gibt es keine Buchungen." : "Ändere die Suche oder den Zeitraum."))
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
        .navigationDestination(for: Int.self) { TransactionDetailView(id: $0) }
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Suchen, z. B. betrag:>100")
        .onSubmit(of: .search) { Task { await load() } }
        .onChange(of: search) { _, text in if text.isEmpty { Task { await load() } } }
        .toolbar {
            if case let .account(id) = scope, let account = session.data.account(id), account.canFetch {
                ToolbarItem(placement: .topBarTrailing) { FetchButton(account: account) }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Picker("Zeitraum", selection: $period) {
                        ForEach(ListPeriod.allCases) { Text($0.label).tag($0) }
                    }
                    Toggle("Nur vorgemerkte", isOn: $pendingOnly)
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
        .task(id: LoadKey(scope: scope, period: period, pendingOnly: pendingOnly, revision: session.data.revision)) { await load() }
        .errorAlert($error)
    }

    private struct LoadKey: Equatable {
        let scope: AccountScope
        let period: ListPeriod
        let pendingOnly: Bool
        let revision: Int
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

    private func load() async {
        loading = true
        defer { loading = false }
        error = await session.perform { service in
            async let list = service.transactions(scope: scope, search: search, from: period.from, pendingOnly: pendingOnly)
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
            SymbolTile(icon: category?.icon.rawValue ?? "tag", color: category == nil ? "neutral" : session.data.colorKey(ofCategory: tx.categoryId), size: 32)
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
