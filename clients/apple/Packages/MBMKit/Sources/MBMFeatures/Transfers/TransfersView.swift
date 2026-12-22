import MBMCore
import MBMDesign
import SwiftUI

extension TransferStatus {
    var color: Color {
        switch self {
        case .executed: Palette.positive
        case .rejected, .failed: Palette.negative
        case .unknown, .awaitingVopConfirm, .awaitingTan: Palette.iris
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
        .navigationTitle("Überweisen")
        .refreshable { await session.data.refresh() }
    }

    @ViewBuilder private var history: some View {
        if !session.data.transferAccounts.isEmpty {
            Section {
                if let running = session.data.runningTransfer {
                    Button { router.start(.run(running.id)) } label: {
                        Label("Laufende Überweisung", systemImage: "hand.raised.fill")
                    }
                }
                Button { router.start(.new(nil)) } label: {
                    Label("Neue Überweisung", systemImage: "paperplane")
                }
            }
        }
        if session.data.transfers.isEmpty {
            Section { empty }
        }
        ForEach(days, id: \.day) { group in
            Section(Day.title(group.day)) {
                ForEach(group.items) { t in
                    NavigationLink(value: Destination.transfer(t.id)) { row(t) }
                }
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
            ContentUnavailableView(
                "Kein Konto für Überweisungen",
                systemImage: "paperplane",
                description: Text("Du brauchst einen eigenen Bankzugang, dessen Bank Überweisungen anbietet. Du richtest ihn im Web-Client ein.")
            )
        } else {
            ContentUnavailableView("Noch keine Überweisungen", systemImage: "paperplane", description: Text("Hier erscheinen die Überweisungen, die über MBM an die Bank gehen."))
        }
    }

    /** By the day they were started on, in the time zone of the device; newest first, as the list comes. */
    private var days: [(day: String, items: [Transfer])] {
        var out: [(day: String, items: [Transfer])] = []
        for t in session.data.transfers {
            let day = Timestamp.date(t.createdAt).map(Day.string) ?? String(t.createdAt.prefix(10))
            if out.last?.day == day { out[out.count - 1].items.append(t) } else { out.append((day, [t])) }
        }
        return out
    }

    private func row(_ t: Transfer) -> some View {
        let several = Set(session.data.transfers.map(\.createdByName)).count > 1
        let detail = [
            t.choice == .now || t.choice == .instant ? nil : t.kindLabel,
            session.data.account(t.accountId)?.name,
            several ? "von \(t.createdByName)" : nil,
            t.remittance.isEmpty ? nil : t.remittance,
        ].compactMap(\.self).joined(separator: " · ")
        return HStack(alignment: .firstTextBaseline, spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(t.payeeName).lineLimit(1)
                TransferStatusLabel(transfer: t).font(.footnote)
                Text(detail).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            AmountText(cents: -t.amount)
                .foregroundStyle(t.action.known == .delete ? .secondary : .primary)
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
                        Text(t.kindLabel).font(.footnote).foregroundStyle(.secondary)
                        AmountText(cents: -t.amount).font(.largeTitle.bold())
                        Text(t.payeeName).font(.title3)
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
                            var form = t.form(accounts: session.data.transferAccounts)
                            // From a change, too: a new transfer
                            form.change = nil
                            let choices = session.data.transferAccounts.first { $0.id == form.accountId }?.choices ?? []
                            if form.execution != .instant, choices.contains(.now) { form.execution = .now }
                            router.start(.new(form))
                        }
                    } footer: {
                        Text("Öffnet eine neue Überweisung mit denselben Angaben.")
                    }
                }
            } else {
                ContentUnavailableView("Nicht mehr da", systemImage: "paperplane", description: Text("Dieser Eintrag steht nicht mehr im Verlauf."))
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
