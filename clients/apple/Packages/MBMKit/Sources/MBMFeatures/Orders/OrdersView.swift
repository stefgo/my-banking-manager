import MBMCore
import MBMDesign
import SwiftUI

/** Standing orders and scheduled transfers as last fetched, by account; the bank is the source. */
struct OrderSections: View {
    @Environment(AppSession.self) private var session
    @Environment(Router.self) private var router
    @State private var error: String?
    @State private var startedRuns: Set<String> = []

    private var accounts: [OrderAccount] { session.data.orderAccounts }

    var body: some View {
        Section {
            if let form = newOrder {
                MainActionRow(title: "Neuer Auftrag", symbol: "calendar.badge.plus") { router.start(.new(form)) } side: {
                    if !accounts.isEmpty {
                        Button(action: fetch) {
                            if session.data.fetchingOrders {
                                ProgressView().accessibilityLabel("Aufträge werden abgerufen")
                            } else {
                                Label("Aufträge abrufen", systemImage: "arrow.triangle.2.circlepath")
                            }
                        }
                        .sideAction()
                        .disabled(session.data.fetchingOrders)
                    }
                }
            } else if !accounts.isEmpty {
                MainActionRow(title: session.data.fetchingOrders ? "Wird abgerufen …" : "Aufträge abrufen", symbol: "arrow.triangle.2.circlepath", action: fetch)
                    .disabled(session.data.fetchingOrders)
            }
        } footer: {
            VStack(alignment: .leading, spacing: 4) {
                if let state { Text(state) }
                if accounts.contains(where: \.needsApproval) {
                    Text("Deine Bank verlangt für Aufträge jedes Mal eine Freigabe. Sie kommen deshalb nicht mit dem Abruf der Umsätze, sondern nur, wenn du sie hier abrufst.")
                }
            }
        }
        .errorAlert($error)
        .reportsOrderFailures(of: $startedRuns, in: $error)
        if session.data.orders.isEmpty { Section { empty } }
        ForEach(groups, id: \.account) { group in
            Section {
                ForEach(group.orders) { order in
                    NavigationLink(value: Destination.order(order.id)) { OrderRow(order: order) }
                        .navigationLinkIndicatorVisibility(.hidden)
                }
            } header: {
                CardHead(title: session.data.account(group.account)?.name ?? "Konto")
            }
        }
    }

    private func fetch() {
        Task { error = await session.perform { _ in startedRuns.formUnion(try await session.data.fetchOrders().map(\.id)) } }
    }

    /** The orders by account, in the order of the list of accounts; an account hidden there comes last. */
    private var groups: [(account: Int, orders: [BankOrder])] {
        let place = Dictionary(session.data.accountSections().flatMap(\.accounts).enumerated().map { ($1.id, $0) }, uniquingKeysWith: { a, _ in a })
        return Dictionary(grouping: session.data.orders, by: \.accountId)
            .sorted { (place[$0.key] ?? .max, $0.key) < (place[$1.key] ?? .max, $1.key) }
            .map { ($0.key, $0.value) }
    }

    /** The oldest fetch among the accounts, so that it never claims more than is true. */
    private var state: String? {
        guard !accounts.isEmpty else { return nil }
        let fetched = accounts.compactMap(\.fetchedAt)
        guard let oldest = fetched.min() else { return "Noch nicht abgerufen" }
        let never = accounts.count - fetched.count
        return "Stand \(Timestamp.format(oldest))" + (never > 0 ? " · \(never == 1 ? "1 Konto" : "\(never) Konten") offen" : "")
    }

    /** From the first account that takes standing orders, else scheduled transfers; the form offers the others. */
    private var newOrder: TransferForm? {
        let sources = session.data.transferAccounts
        for choice in [ExecutionChoice.standing, .date] {
            guard let source = sources.first(where: { $0.choices.contains(choice) }) else { continue }
            var form = TransferForm()
            form.choose(execution: choice, rules: source.rules)
            form.choose(accountId: source.id, source: source, before: nil)
            return form
        }
        return nil
    }

    @ViewBuilder private var empty: some View {
        if accounts.isEmpty {
            EmptyState("Keine Aufträge", symbol: "calendar", text: "Du brauchst einen eigenen Bankzugang, dessen Bank Daueraufträge und Terminüberweisungen anbietet. Du richtest ihn im Web-Client ein.")
        } else if accounts.allSatisfy({ $0.fetchedAt == nil }) {
            EmptyState("Noch nicht abgerufen", symbol: "calendar", text: "MBM holt deine Dauer- und Terminaufträge bei der Bank ab und zeigt, was wann abgeht.")
        } else {
            EmptyState("Keine Aufträge bei der Bank", symbol: "calendar", text: "Bei der Bank sind weder Daueraufträge noch Terminüberweisungen hinterlegt.")
        }
    }
}

private struct OrderRow: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var typeSize
    let order: BankOrder

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            DateTile(date: order.nextDate)
            VStack(alignment: .leading, spacing: 3) {
                if typeSize.isAccessibilitySize {
                    name
                    details
                    amount.frame(maxWidth: .infinity, alignment: .trailing)
                } else {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        name.frame(maxWidth: .infinity, alignment: .leading)
                        amount
                    }
                    details
                }
            }
        }
        .opacity(order.nextDate == nil ? 0.6 : 1)
        .accessibilityElement(children: .combine)
    }

    private var name: some View { Text(order.payeeName.isEmpty ? "–" : order.payeeName).fontWeight(.medium).fixedSize(horizontal: false, vertical: true) }

    /** An order is a debit of its account. */
    private var amount: some View { AmountText(cents: -order.amount).fontWeight(.medium).fixedSize() }

    private var details: some View {
        Parts {
            Text(order.rhythmText).part()
            if let to = order.payeeAccountId.flatMap(session.data.account) { Text("auf \(to.name)").part() }
            if !order.remittance.isEmpty { Text(order.remittance).lineLimit(1).part() }
        }
    }
}

/** An order with its next runs, and changing or deleting it where the bank allows. */
struct OrderDetailView: View {
    @Environment(AppSession.self) private var session
    @Environment(Router.self) private var router
    let id: String

    var body: some View {
        PageList {
            if let order = session.data.order(id) {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .top, spacing: 12) {
                            DateTile(date: order.nextDate)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(order.payeeName.isEmpty ? "Auftrag" : order.payeeName).font(.title3.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
                                Parts {
                                    Text(order.nextDate == nil ? "\(order.kind.label), beendet" : order.kind.label).part()
                                    Text(order.rhythmText).part()
                                }
                            }
                        }
                        .accessibilityElement(children: .combine)
                        BigAmount(cents: -order.amount)
                    }
                    .padding(.vertical, 4)
                }
                Section {
                    if !order.remittance.isEmpty { LabeledContent("Verwendungszweck", value: order.remittance) }
                    LabeledContent("Von Konto", value: session.data.account(order.accountId)?.name ?? "–")
                    if let to = order.payeeAccountId.flatMap(session.data.account) { LabeledContent("An eigenes Konto", value: to.name) }
                    if !order.payeeIban.isEmpty { LabeledContent("IBAN", value: formatIban(order.payeeIban)).textSelection(.enabled) }
                    if let bic = order.payeeBic { LabeledContent("BIC", value: bic).textSelection(.enabled) }
                }
                Section {
                    LabeledContent("Nächste Ausführung", value: order.nextDate.map(Day.short) ?? "keine mehr")
                    if let r = order.recurrence {
                        LabeledContent("Erste Ausführung", value: Day.short(r.firstDate))
                        LabeledContent("Letzte Ausführung", value: r.lastDate.map(Day.short) ?? "unbefristet")
                        let runs = OrderDates.nextRuns(r, count: 6)
                        if runs.count > 1 {
                            LabeledContent("Nächste Termine") {
                                VStack(alignment: .trailing, spacing: 4) { ForEach(runs, id: \.self) { Text(Day.short($0)).monospacedDigit() } }
                            }
                        }
                    }
                    if let day = order.executionDate, let next = order.nextDate, next != day { LabeledContent("Eingereicht für", value: Day.short(day)) }
                } footer: {
                    Text("Abgerufen am \(Timestamp.format(order.fetchedAt)). Termine berechnet MBM aus dem Turnus; fällt einer auf ein Wochenende oder einen Feiertag, rückt er auf den nächsten Bankarbeitstag. Die Bank kann im Einzelfall abweichen.")
                }
                let may = order.writes(session.data.orderAccount(order.accountId))
                if may.change || may.remove {
                    Section {
                        if may.change { Button("Ändern", systemImage: "pencil") { router.start(.new(TransferForm(changing: order.ref))) } }
                        if may.remove {
                            Button("Löschen …", systemImage: "trash", role: .destructive) { router.start(.remove(order.ref)) }.foregroundStyle(Palette.negative)
                        }
                    }
                }
            } else {
                EmptyState("Nicht mehr da", symbol: "calendar", text: "Dieser Auftrag ist gelöscht, oder die Bank führt ihn nicht mehr.")
            }
        }
        .contentMargins(.top, 8, for: .scrollContent)
        .navigationTitle("Auftrag")
        .inlineTitle()
    }
}
