import MBMCore
import MBMDesign
import SwiftUI

/** A sent transfer until it is over: the check of the name, the approval, how it went. */
struct TransferRunView: View {
    @Environment(AppSession.self) private var session
    let id: Int
    /** Back to the form; `true`: straight to the check. */
    let edit: (TransferForm, Bool) -> Void
    let close: () -> Void

    @State private var acknowledged = false
    @State private var tan = ""
    @State private var busy = false
    @State private var confirmAgain = false
    @State private var error: String?
    @State private var orderRuns: Set<String> = []

    var body: some View {
        PageForm {
            if let t = session.data.transfer(id) {
                summary(t)
                switch t.status.known {
                case .submitting:
                    state("Wird an die Bank gesendet", text: "Die Bank prüft, ob der Name zur IBAN passt.") { ProgressView().controlSize(.large) }
                case .awaitingVopConfirm: verification(t)
                case .awaitingTan: approval(t)
                default: outcome(t)
                }
            } else {
                LoadingState()
            }
        }
        .errorAlert($error)
        .reportsOrderFailures(of: $orderRuns, in: $error)
        .task(id: id) { await follow() }
    }

    /**
     * Events bring every change; asking as well covers a broken connection, above all right after coming
     * back from the TAN app.
     */
    private func follow() async {
        while !Task.isCancelled {
            if let t = session.data.transfer(id), !t.isRunning { return }
            if let fresh = try? await session.service?.transfer(id: id) { session.data.update(fresh) }
            try? await Task.sleep(for: .seconds(3))
        }
    }

    // ---------- Parts ----------

    /** What is on its way, so that the approval on the phone can be compared with it; never hidden. */
    private func summary(_ t: Transfer) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text("\(t.kindLabel) an").font(.footnote).foregroundStyle(Palette.muted)
                Text(t.payeeName).font(.title3.weight(.semibold))
                BigAmount(cents: t.amount, hideable: false)
                Text(formatIban(t.payeeIban)).font(.footnote).foregroundStyle(Palette.muted)
                if !t.remittance.isEmpty { Text(t.remittance).font(.footnote).foregroundStyle(Palette.muted) }
                if t.choice == .date || t.choice == .standing { Text(t.executionText).font(.footnote).foregroundStyle(Palette.muted) }
                if let account = session.data.account(t.accountId) { Text("von \(account.name)").font(.footnote).foregroundStyle(Palette.muted) }
            }
            // Wraps, never cut off: name and IBAN are what gets compared
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 4)
        }
    }

    private func state(_ title: String, text: String?, @ViewBuilder symbol: () -> some View) -> some View {
        VStack(spacing: 14) {
            symbol()
            Text(title).font(.title3.bold()).multilineTextAlignment(.center)
            if let text { Text(text).font(.callout).foregroundStyle(Palette.muted).multilineTextAlignment(.center) }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 14)
    }

    private func result(_ vop: Transfer.Vop) -> some View {
        let (symbol, color): (String, Color) = switch vop.result.known {
        case .match: ("checkmark.shield.fill", Palette.positive)
        case .noMatch: ("xmark.shield.fill", Palette.negative)
        default: ("exclamationmark.shield.fill", Palette.warning)
        }
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: symbol).foregroundStyle(color)
                Text(vop.title).font(.headline)
            }
            Text(vop.text).font(.callout)
            if !vop.plainExplanation.isEmpty { Text(vop.plainExplanation).font(.footnote).foregroundStyle(Palette.muted) }
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder private func verification(_ t: Transfer) -> some View {
        if let vop = t.vop {
            let second = vop.needsSecondConfirm
            Section {
                result(vop)
                if t.mine, second {
                    Toggle("Ich habe den Hinweis gelesen und will trotzdem an „\(t.payeeName)“ überweisen. Das Geld kann bei einem falschen Empfänger landen.", isOn: $acknowledged)
                        .font(.callout)
                }
            }
            if t.mine {
                Section {
                    if vop.result.known == .closeMatch, let name = vop.payeeName {
                        Button("Mit diesem Namen neu einreichen", systemImage: "pencil") {
                            run {
                                session.data.update(try await $0.cancelTransfer(id: t.id))
                                edit(t.form(accounts: session.data.transferAccounts, name: name), true)
                            }
                        }
                    }
                    Button("Trotzdem überweisen", role: second ? .destructive : nil) {
                        run { session.data.update(try await $0.confirmTransfer(id: t.id)) }
                    }
                    .foregroundStyle(!second ? Palette.fg : acknowledged ? Palette.negative : Palette.faint)
                    .disabled(second && !acknowledged)
                    cancelButton(t)
                }
                .disabled(busy)
            } else {
                foreign(t)
            }
        }
    }

    @ViewBuilder private func approval(_ t: Transfer) -> some View {
        // A deviation was confirmed in the step before: only a match stays beside the approval
        if let vop = t.vop, vop.result.known == .match { Section { result(vop) } }
        let decoupled = t.challenge?.decoupled ?? true
        Section {
            state(
                !t.mine ? "Wartet auf die Freigabe durch \(t.createdByName)" : decoupled ? "Bitte in der App deiner Bank freigeben" : "TAN eingeben",
                text: t.mine ? t.challenge?.text : nil
            ) {
                Image(systemName: decoupled ? "iphone.radiowaves.left.and.right" : "number.square")
                    .font(.system(size: 44)).foregroundStyle(Palette.iris).symbolEffect(.pulse)
            }
            if t.mine, !decoupled {
                HStack {
                    TextField("TAN", text: $tan)
                        .textContentType(.oneTimeCode)
                        .keyboard(.plain)
                        .capitalization(.never)
                        .autocorrectionDisabled()
                    Button("Freigeben") {
                        let entered = tan.trimmingCharacters(in: .whitespaces)
                        tan = ""
                        run { session.data.update(try await $0.transferTan(id: t.id, tan: entered)) }
                    }
                    .disabled(tan.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        } footer: {
            let device = [t.challenge?.methodName, t.challenge.flatMap { $0.medium.isEmpty ? nil : "Gerät: \($0.medium)" }, t.validUntil.map { "gültig bis \($0) Uhr" }]
            if t.mine { Text(device.compactMap(\.self).filter { !$0.isEmpty }.joined(separator: " · ")) }
        }
        .disabled(busy)
        if t.mine { Section { cancelButton(t) }.disabled(busy) }
    }

    @ViewBuilder private func outcome(_ t: Transfer) -> some View {
        Section {
            state(t.outcomeTitle, text: t.bankMessage) {
                Image(systemName: t.status.known?.symbol ?? "questionmark.circle")
                    .symbolRenderingMode(.monochrome).font(.system(size: 52)).foregroundStyle(t.status.known?.color ?? Palette.muted)
            }
        } footer: {
            Text(after(t))
        }
        Section {
            if t.execution.known != .now, orderStateMatters(t), session.data.orderAccount(t.accountId)?.needsApproval == true {
                Button("Aufträge abrufen", systemImage: "arrow.triangle.2.circlepath") {
                    run { _ in orderRuns.formUnion(try await session.data.fetchOrders(accountIds: [t.accountId]).map(\.id)) }
                }
                .disabled(session.data.fetchingOrders)
            }
            if t.mine, t.action.known != .delete, let status = t.status.known {
                switch status {
                case .rejected, .failed, .cancelled:
                    Button("Ändern und neu senden", systemImage: "pencil") { edit(t.form(accounts: session.data.transferAccounts), false) }
                case .unknown:
                    Button("Neu erfassen …", systemImage: "pencil") { confirmAgain = true }
                        .confirmationDialog("Neu erfassen?", isPresented: $confirmAgain, titleVisibility: .visible) {
                            Button("Trotzdem neu erfassen", role: .destructive) { edit(t.form(accounts: session.data.transferAccounts), false) }
                        } message: {
                            Text(t.execution.known == .now
                                ? "Ob die erste Überweisung ausgeführt wurde, ist unbekannt. Bitte erst nach dem nächsten Abruf in den Umsätzen prüfen, sonst überweist du womöglich doppelt."
                                : "Ob der Auftrag bei der Bank angekommen ist, ist unbekannt. Bitte erst in den Aufträgen oder im Online-Banking nachsehen, sonst legst du ihn womöglich doppelt an.")
                        }
                default: EmptyView()
                }
            }
        }
        Section { MainActionRow(title: "Fertig", symbol: "checkmark", action: close) }
    }

    private func after(_ t: Transfer) -> String {
        if t.execution.known != .now {
            guard orderStateMatters(t) else { return "" }
            return session.data.orderAccount(t.accountId)?.needsApproval == true
                ? "Deine Bank verlangt für den Abruf der Aufträge eine Freigabe. Ruf sie ab, um den neuen Stand zu sehen."
                : "MBM ruft die Aufträge des Kontos neu ab und zeigt dort den Stand der Bank."
        }
        guard t.status.known == .executed else { return "" }
        if t.unconfirmed { return "Die Bank hat den Eingang beim Empfänger noch nicht bestätigt. Bitte beim nächsten Abruf in den Umsätzen prüfen." }
        return t.transactionId == nil ? "Die Buchung erscheint beim nächsten Abruf." : ""
    }

    /** The bank's list of orders shows what became of it. */
    private func orderStateMatters(_ t: Transfer) -> Bool { [.executed, .unknown, .failed].contains(t.status.known) }

    private func foreign(_ t: Transfer) -> some View {
        Section { Text("Gestartet von \(t.createdByName). Nur \(t.createdByName) kann bestätigen oder abbrechen.").font(.callout) }
    }

    private func cancelButton(_ t: Transfer) -> some View {
        Button("Abbrechen", role: .destructive) { run { session.data.update(try await $0.cancelTransfer(id: t.id)) } }
            .foregroundStyle(Palette.negative)
    }

    private func run(_ call: @escaping (MBMService) async throws -> Void) {
        busy = true
        Task {
            error = await session.perform(call)
            busy = false
        }
    }
}
