import MBMCore
import MBMDesign
import SwiftUI

extension TransferStatus {
    var color: Color {
        switch self {
        case .executed: Palette.positive
        case .rejected, .failed: Palette.negative
        case .unknown, .awaitingVopConfirm, .awaitingTan: Palette.warning
        case .submitting, .cancelled: Palette.muted
        }
    }

    var symbol: String {
        switch self {
        case .executed: "checkmark.circle.fill"
        case .rejected, .failed: "xmark.circle.fill"
        case .unknown: "exclamationmark.triangle.fill"
        case .awaitingVopConfirm, .awaitingTan: "hand.raised.fill"
        case .submitting: "arrow.up.circle"
        case .cancelled: "minus.circle"
        }
    }
}

extension Transfer {
    /** The title of its screens: short, the details name the kind. */
    var navigationTitle: String { execution.known == .now ? "Überweisung" : "Auftrag" }
}

/** The state of a transfer as a coloured word with its symbol. */
struct TransferStatusLabel: View {
    let transfer: Transfer

    var body: some View {
        // Text with an inline symbol: a Label would take the taller icon row of the list
        Text("\(Image(systemName: transfer.status.known?.symbol ?? "questionmark.circle").symbolRenderingMode(.monochrome)) \(transfer.statusLabel)")
            .foregroundStyle(transfer.status.known?.color ?? Palette.muted)
    }
}

/** The tab „Überweisen“: what was sent, by day, or the orders the banks hold. */
public struct TransfersView: View {
    @Environment(AppSession.self) private var session
    @Environment(Router.self) private var router
    @State private var loadingMore = false

    public init() {}

    public var body: some View {
        @Bindable var router = router
        PageList {
            Picker("Ansicht", selection: $router.transferList) {
                Text("Überweisungen").tag(Router.TransferList.transfers)
                Text("Aufträge").tag(Router.TransferList.orders)
            }
            .pickerStyle(.segmented)
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
            switch router.transferList {
            case .transfers: history
            case .orders: OrderSections()
            }
        }
        .compactSections()
        .navigationTitle("Überweisen")
        .refreshable { await session.data.refresh() }
    }

    @ViewBuilder private var history: some View {
        if !session.data.transferAccounts.isEmpty {
            Section {
                // One that still waits for its approval comes first
                if let running = session.data.runningTransfer {
                    MainActionRow(title: "Laufende Überweisung", symbol: "hand.raised.fill") { router.start(.run(running.id)) } side: {
                        Button("Neue Überweisung", systemImage: "plus") { router.start(.new(nil)) }.sideAction()
                    }
                } else {
                    MainActionRow(title: "Neue Überweisung", symbol: "paperplane.fill") { router.start(.new(nil)) }
                }
            }
        }
        if session.data.transfers.isEmpty {
            Section { empty }
        }
        ForEach(months, id: \.month) { group in
            Section {
                ForEach(group.rows, id: \.transfer.id) { row in
                    NavigationLink(value: Destination.transfer(row.transfer.id)) { TransferRow(transfer: row.transfer, day: row.day, namesUser: severalUsers) }
                        .navigationLinkIndicatorVisibility(.hidden)
                        // A line between the days, none between the transfers of one
                        .listRowSeparator(row.day == nil ? .hidden : .automatic, edges: .top)
                        .listRowSeparator(row.closesDay ? .automatic : .hidden, edges: .bottom)
                }
            } header: {
                CardHead(title: Day.month(group.month))
            }
        }
        if session.data.hasMoreTransfers {
            Section {
                Button {
                    loadingMore = true
                    Task {
                        await session.data.showMoreTransfers()
                        loadingMore = false
                    }
                } label: {
                    if loadingMore { ProgressView() } else { Text("Mehr laden") }
                }
                .disabled(loadingMore)
            }
        }
    }

    @ViewBuilder private var empty: some View {
        if session.data.transferAccounts.isEmpty {
            EmptyState("Kein Konto für Überweisungen", symbol: "paperplane", text: "Du brauchst einen eigenen Bankzugang, dessen Bank Überweisungen anbietet. Du richtest ihn im Web-Client ein.")
        } else {
            EmptyState("Noch keine Überweisungen", symbol: "paperplane", text: "Hier erscheinen die Überweisungen, die über MBM an die Bank gehen.")
        }
    }

    private struct Row {
        let transfer: Transfer
        /** On the first transfer of a day. */
        let day: String?
        var closesDay = true
    }

    /** By the month of the day they were started on, in the time zone of the device; newest first, as the list comes. */
    private var months: [(month: String, rows: [Row])] {
        var out: [(month: String, rows: [Row])] = []
        var before = ""
        for t in session.data.transfers {
            let day = Timestamp.date(t.createdAt).map(Day.string) ?? String(t.createdAt.prefix(10))
            let row = Row(transfer: t, day: day == before ? nil : day)
            if day.prefix(7) == before.prefix(7) {
                if day == before { out[out.count - 1].rows[out[out.count - 1].rows.count - 1].closesDay = false }
                out[out.count - 1].rows.append(row)
            } else {
                out.append((day, [row]))
            }
            before = day
        }
        return out
    }

    private var severalUsers: Bool { Set(session.data.transfers.map(\.createdByName)).count > 1 }
}

/** A sent transfer: the day in the margin, name and amount, below them how it went and what for. */
private struct TransferRow: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var typeSize
    let transfer: Transfer
    let day: String?
    let namesUser: Bool

    var body: some View {
        Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    if let day { Text(Day.title(day)).font(.subheadline.weight(.semibold)) }
                    name
                    details
                    amount.frame(maxWidth: .infinity, alignment: .trailing)
                }
            } else {
                HStack(alignment: .top, spacing: 10) {
                    DayMargin(day: day, inMonth: true)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            name.frame(maxWidth: .infinity, alignment: .leading)
                            amount
                        }
                        details
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var name: some View { Text(transfer.payeeName).fontWeight(.medium).fixedSize(horizontal: false, vertical: true) }

    private var amount: some View {
        AmountText(cents: -transfer.amount).fontWeight(.medium).foregroundStyle(transfer.action.known == .delete ? .secondary : .primary).fixedSize()
    }

    private var details: some View {
        Parts {
            TransferStatusLabel(transfer: transfer).part()
            if transfer.choice != .now, transfer.choice != .instant { Text(transfer.kindLabel).part() }
            if let account = session.data.account(transfer.accountId) { Text(account.name).part() }
            if namesUser { Text("von \(transfer.createdByName)").part() }
            if !transfer.remittance.isEmpty { Text(transfer.remittance).lineLimit(1).part() }
        }
    }
}

/** A sent transfer with everything the server knows of it. */
struct TransferDetailView: View {
    @Environment(AppSession.self) private var session
    @Environment(Router.self) private var router
    let id: Int

    var body: some View {
        PageList {
            if let t = session.data.transfer(id) {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(t.payeeName).font(.title3.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
                            Parts {
                                Text(t.kindLabel).part()
                                if let account = session.data.account(t.accountId) { Text(account.name).part() }
                            }
                        }
                        .accessibilityElement(children: .combine)
                        BigAmount(cents: -t.amount)
                        TransferStatusLabel(transfer: t).font(.callout)
                    }
                    .padding(.vertical, 4)
                }
                if t.mine, t.isRunning {
                    Section { Button("Weiter zur Überweisung", systemImage: "hand.raised.fill") { router.start(.run(t.id)) } }
                }
                Section {
                    if !t.remittance.isEmpty { LabeledContent("Verwendungszweck", value: t.remittance) }
                    if let account = session.data.account(t.accountId) { LabeledContent("Von Konto", value: account.name) }
                    LabeledContent("IBAN", value: formatIban(t.payeeIban)).textSelection(.enabled)
                    if let bic = t.payeeBic { LabeledContent("BIC", value: bic).textSelection(.enabled) }
                    LabeledContent("Ausführung", value: t.executionText)
                    LabeledContent("Empfängerprüfung", value: verification(t))
                }
                if t.changedOrder != nil { ChangesSection(changes: t.form(accounts: []).changes) }
                Section("Angaben der Bank") {
                    if let message = t.bankMessage { LabeledContent("Meldung", value: message) }
                    if let reference = t.bankReference { LabeledContent("Referenz", value: reference) }
                    if let order = t.bankOrderId { LabeledContent("Auftragsnummer", value: order) }
                    LabeledContent("End-to-End-ID", value: t.endToEndId)
                }
                .textSelection(.enabled)
                Section {
                    LabeledContent("Gestartet", value: "\(Timestamp.format(t.createdAt)) von \(t.createdByName)")
                    if let finished = t.finishedAt { LabeledContent("Abgeschlossen", value: Timestamp.format(finished)) }
                    if let booking = t.transactionId { NavigationLink("Buchung zeigen", value: Destination.booking(booking)) }
                }
                if t.action.known != .delete, !t.isRunning, !session.data.transferAccounts.isEmpty {
                    Section {
                        Button("Erneut überweisen", systemImage: "paperplane") {
                            var form = t.form(accounts: session.data.transferAccounts, asNew: true)
                            let choices = session.data.transferAccounts.first { $0.id == form.accountId }?.choices ?? []
                            if form.execution != .instant, choices.contains(.now) { form.execution = .now }
                            router.start(.new(form))
                        }
                    } footer: {
                        Text("Öffnet eine neue Überweisung mit denselben Angaben.")
                    }
                }
            } else {
                EmptyState("Nicht mehr da", symbol: "paperplane", text: "Dieser Eintrag steht nicht mehr im Verlauf.")
            }
        }
        .contentMargins(.top, 8, for: .scrollContent)
        .navigationTitle(session.data.transfer(id)?.navigationTitle ?? "Überweisung")
        .inlineTitle()
    }

    private func verification(_ t: Transfer) -> String {
        guard let vop = t.vop, vop.result.known != VopResult.none else { return "keine" }
        return vop.title + (vop.payeeName.map { " (Bank kennt „\($0)“)" } ?? "")
    }
}
