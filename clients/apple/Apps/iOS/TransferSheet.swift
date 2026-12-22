import MBMCore
import MBMDesign
import SwiftUI

/**
 * A transfer in three steps, as in the web client: enter, check, approve. Closing it does not stop a
 * transfer that was sent; the tab „Überweisen“ brings it back.
 */
struct TransferSheet: View {
    enum Step: Equatable {
        case edit, review
        /** Instead of entering and checking: the order that shall go. */
        case remove(OrderRef)
        case run(Int)

        var number: Int {
            switch self {
            case .edit: 0
            case .review, .remove: 1
            case .run: 2
            }
        }
    }

    @Environment(AppSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var step: Step
    @State private var form: TransferForm
    /** One per form: it keeps the request ID over all tries. */
    @State private var sender = TransferSender()
    @State private var problems: [TransferField: String] = [:]
    @State private var sending = false
    @State private var askPassword = false
    @State private var confirmDiscard = false
    @State private var error: String?

    init(start: TransferStart) {
        switch start {
        case let .new(form):
            _step = State(initialValue: .edit)
            _form = State(initialValue: form ?? TransferForm())
        case let .run(id):
            _step = State(initialValue: .run(id))
            _form = State(initialValue: TransferForm())
        case let .remove(order):
            _step = State(initialValue: .remove(order))
            var form = TransferForm()
            form.accountId = order.accountId
            _form = State(initialValue: form)
        }
    }

    private var source: TransferAccount? { session.data.transferAccounts.first { $0.id == form.accountId } }

    var body: some View {
        NavigationStack {
            Group {
                switch step {
                case .edit: TransferEditView(form: $form, problems: $problems)
                case .review: TransferReviewView(form: $form, problems: $problems, source: source, sending: sending) { Task { await send() } }
                case let .remove(order): OrderRemoveView(order: order, pin: $form.pin, problem: $problems[.pin], source: source, sending: sending) { Task { await send() } }
                case let .run(id): TransferRunView(id: id, edit: startOver, close: { dismiss() })
                }
            }
            .safeAreaInset(edge: .top) { StepsBar(current: step.number) }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    switch step {
                    case .edit: Button("Abbrechen") { if started { confirmDiscard = true } else { dismiss() } }
                    case .review: Button("Ändern", systemImage: "chevron.backward") { step = .edit }.disabled(sending)
                    case .remove: Button("Abbrechen") { dismiss() }.disabled(sending)
                    case .run: Button("Schließen") { dismiss() }
                    }
                }
                if step == .edit {
                    ToolbarItem(placement: .confirmationAction) { Button("Weiter", action: review) }
                }
            }
            .confirmationDialog("Eingaben verwerfen?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                Button("Verwerfen", role: .destructive) { dismiss() }
            }
        }
        .interactiveDismissDisabled(step == .review || sending || (step == .edit && started))
        .errorAlert($error)
        .sheet(isPresented: $askPassword) { ConfirmPasswordSheet { Task { await send(asked: true) } } }
        .onAppear(perform: chooseFirstAccount)
        #if DEBUG
        .onAppear { if ProcessInfo.processInfo.environment["MBM_TRANSFER"] == "review", step == .edit { review() } }
        #endif
    }

    private var title: String {
        switch step {
        case .edit: form.change != nil ? "Auftrag ändern" : form.isRebooking ? "Umbuchung" : "Überweisung"
        case .review: "Prüfen"
        case .remove: "Auftrag löschen"
        case let .run(id): session.data.transfer(id)?.navigationTitle ?? "Überweisung"
        }
    }

    /** Something was entered that closing would lose. */
    private var started: Bool {
        guard form.change == nil else { return !form.changes.isEmpty }
        return !form.payeeName.isEmpty || !form.payeeIban.isEmpty || !form.amount.isEmpty || form.remittance.contains { !$0.isEmpty }
    }

    private func chooseFirstAccount() {
        guard step == .edit, form.accountId == nil, let first = session.data.transferAccounts.first else { return }
        form.choose(accountId: first.id, source: first, before: nil)
    }

    private func check() -> [TransferField: String] { form.problems(pinRequired: source?.pinRequired ?? false, rules: source?.rules) }

    private func review() {
        form.tidy()
        problems = check().filter { !$0.key.belongsToReview }
        if problems.isEmpty { step = .review }
    }

    /** `asked`: the password has just been entered. */
    private func send(asked: Bool = false) async {
        guard !sending, let service = session.service else { return }
        let submit: () async throws -> TransferSender.Outcome
        let isOrder: Bool
        if case let .remove(order) = step {
            problems = source?.pinRequired == true && form.pin.isEmpty ? [.pin: "Bitte die PIN eingeben."] : [:]
            submit = { try await sender.delete(order, pin: form.pin, with: service) }
            isOrder = true
        } else {
            problems = check()
            if problems.keys.contains(where: { !$0.belongsToReview }) {
                step = .edit
                return
            }
            submit = { try await sender.send(form, with: service) }
            isOrder = form.execution == .date || form.execution == .standing
        }
        guard problems.isEmpty else { return }
        sending = true
        defer { sending = false }
        do {
            var outcome = try await submit()
            if outcome == .passwordRequired, !asked, try await session.confirmWithStoredPassword(reason: isOrder ? "Auftrag bestätigen" : "Überweisung bestätigen") {
                outcome = try await submit()
            }
            switch outcome {
            case let .sent(transfer):
                form.pin = ""
                session.data.update(transfer)
                step = .run(transfer.id)
            case .passwordRequired: askPassword = true
            }
        } catch {
            // An earlier try may have arrived: the history shows it
            await session.data.refreshTransfers()
            self.error = session.message(for: error)
        }
    }

    /** The form of a transfer that did not go through; `review`: straight to the check, if nothing is wrong. */
    private func startOver(_ next: TransferForm, review: Bool) {
        form = next
        sender = TransferSender()
        problems = [:]
        step = .edit
        if review { self.review() }
    }
}

/** „Erfassen – Prüfen – Freigeben“, always in sight. */
private struct StepsBar: View {
    let current: Int

    var body: some View {
        HStack(spacing: 6) {
            ForEach(Array(["Erfassen", "Prüfen", "Freigeben"].enumerated()), id: \.offset) { index, name in
                VStack(spacing: 5) {
                    Capsule().fill(index <= current ? Palette.iris : Palette.muted.opacity(0.25)).frame(height: 3)
                    Text(name).font(.caption).fontWeight(index == current ? .semibold : .regular)
                        .foregroundStyle(index == current ? Palette.fg : Palette.muted)
                }
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 8)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Schritt \(current + 1) von 3")
    }
}

/** The error of a field, below it. */
struct FieldProblem: View {
    let text: String?

    var body: some View {
        if let text { Text(text).font(.footnote).foregroundStyle(Palette.negative) }
    }
}

// ---------- Enter ----------

/** From which account, to whom, how much and what for. */
private struct TransferEditView: View {
    enum Field: Hashable { case name, iban, bic, amount, line(Int) }

    @Environment(AppSession.self) private var session
    @Binding var form: TransferForm
    @Binding var problems: [TransferField: String]
    @State private var payees: Payees?
    @State private var bank: String?
    @State private var showPayees = false
    @FocusState private var focus: Field?

    private var sources: [TransferAccount] { session.data.transferAccounts }

    /** The own bank accounts a rebooking can go to: open, with an IBAN, not the one it comes from. */
    private var targets: [Account] {
        session.data.accountSections().flatMap(\.accounts).filter { $0.canFetch && $0.iban != nil && $0.id != form.accountId }
    }

    /** The change of an order: only what the bank lets be changed. */
    private var can: ChangeableParts? { form.changeable(sources.first { $0.id == form.accountId }?.rules) }

    @ViewBuilder private var accounts: some View {
        if form.change != nil {
            Section {
                LabeledContent("Auftrag", value: form.execution.kind)
                LabeledContent("Von Konto", value: form.accountId.flatMap(session.data.account)?.name ?? "–")
            }
        } else {
            Section {
                Picker("Von Konto", selection: Binding(get: { form.accountId }, set: pickSource)) {
                    ForEach(sources) { Text(label($0.id, $0.name)).tag(Optional($0.id)) }
                }
                .disabled(sources.count < 2)
                FieldProblem(text: problems[.account])
                if !targets.isEmpty {
                    Picker("An", selection: Binding(get: { form.toAccountId }, set: pickTarget)) {
                        Text("Empfänger deiner Wahl").tag(Int?.none)
                        Section("Umbuchung auf") {
                            ForEach(targets) { Text(label($0.id, $0.name)).tag(Optional($0.id)) }
                        }
                    }
                    FieldProblem(text: problems[.target])
                }
            }
        }
    }

    var body: some View {
        PageForm {
            accounts
            payee
            Section("Betrag") {
                if can?.amount == false {
                    Text(Money.format(form.cents ?? 0)).foregroundStyle(.secondary)
                } else {
                    HStack {
                        TextField("0,00", text: $form.amount)
                            .keyboardType(.decimalPad)
                            .focused($focus, equals: .amount)
                            .font(.title2.monospacedDigit())
                            .accessibilityLabel("Betrag in Euro")
                        Text("€").font(.title2).foregroundStyle(.secondary)
                    }
                }
                FieldProblem(text: problems[.amount])
            }
            Section {
                if can?.remittance == false {
                    let remittance = Sepa.join(form.remittance)
                    Text(remittance.isEmpty ? "ohne" : remittance).foregroundStyle(.secondary)
                } else {
                    ForEach(0..<shownLines, id: \.self) { i in
                        TextField(i == 0 ? "optional" : "Zeile \(i + 1)", text: Binding(get: { form.remittance[i] }, set: { type($0, at: i) }))
                            .focused($focus, equals: .line(i))
                            .submitLabel(i < Sepa.lines - 1 ? .next : .done)
                            .onSubmit { if i + 1 < shownLines { focus = .line(i + 1) } }
                    }
                }
                FieldProblem(text: problems[.remittance])
            } header: {
                Text("Verwendungszweck")
            } footer: {
                Text("\(Sepa.join(form.remittance).utf16.count) von \(Sepa.remittanceMax) Zeichen")
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            // The number pad has no key to close it
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Fertig") { focus = nil }
            }
        }
        .onChange(of: form) { before, now in clear(before, now) }
        .onChange(of: focus) { before, _ in
            if before == .amount { form.amount = Money.completed(form.amount) }
            if before == .iban { form.payeeIban = Iban.asTyped(form.payeeIban) }
        }
        .task { payees = try? await session.service?.payees() }
        .task(id: Iban.blz(form.payeeIban)) { await findBank() }
        .sheet(isPresented: $showPayees) {
            PayeePicker(payees: payees) { name, iban, bic in
                form.take(payee: name, iban: iban, bic: bic)
                focus = .amount
            }
        }
    }

    @ViewBuilder private var payee: some View {
        Section {
            HStack {
                TextField("Name", text: $form.payeeName)
                    .textContentType(.name)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .focused($focus, equals: .name)
                    .submitLabel(.next)
                    .onSubmit { focus = form.payeeIban.isEmpty ? .iban : .amount }
                    .onChange(of: form.payeeName) { _, new in
                        let plain = Sepa.plain(new)
                        if plain != new { form.payeeName = plain }
                    }
                    .disabled(can?.payeeName == false)
                if !form.isRebooking, can?.payeeName != false, can?.payeeAccount != false {
                    Button("Empfänger wählen", systemImage: "person.crop.circle.badge.plus") { showPayees = true }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderless)
                }
            }
            FieldProblem(text: problems[.name])
            ForEach(suggestions, id: \.iban) { p in
                Button {
                    form.take(payee: p.name, iban: p.iban, bic: p.bic)
                    focus = .amount
                } label: {
                    PayeeRow(name: p.name, iban: p.iban)
                }
                .tint(.primary)
            }
            if form.isRebooking || can?.payeeAccount == false {
                LabeledContent("IBAN", value: form.payeeIban)
            } else {
                TextField("IBAN", text: $form.payeeIban)
                    .keyboardType(.asciiCapable)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .monospacedDigit()
                    .focused($focus, equals: .iban)
                    .onChange(of: form.payeeIban, group)
                FieldProblem(text: problems[.iban] ?? Iban.earlyProblem(form.payeeIban))
                if Iban.needsBic(form.payeeIban) {
                    TextField("BIC (optional)", text: $form.payeeBic)
                        .keyboardType(.asciiCapable)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .bic)
                    FieldProblem(text: problems[.bic])
                }
            }
        } header: {
            Text("Empfänger")
        } footer: {
            if let bank { Text(bank) }
        }
    }

    // ---------- What typing does ----------

    private var shownLines: Int {
        let used = form.remittance.lastIndex { !$0.isEmpty } ?? -1
        return min(used + 2, Sepa.lines)
    }

    private func type(_ text: String, at index: Int) {
        let typed = Sepa.typed(Sepa.plain(text), in: form.remittance, at: index)
        form.remittance = typed.lines
        if typed.focus != index { focus = .line(typed.focus) }
    }

    /**
     * Groups of four while the end of the IBAN is typed. In its middle the text stays as it is until the
     * field is left: rewriting it would move the caret to the end.
     */
    private func group(_ before: String, _ now: String) {
        let old = Iban.clean(before), new = Iban.clean(now), grouped = Iban.asTyped(now)
        if grouped != now, new.hasPrefix(old) || old.hasPrefix(new) { form.payeeIban = grouped }
    }

    /** An error goes as soon as its field changes. */
    private func clear(_ before: TransferForm, _ now: TransferForm) {
        guard !problems.isEmpty else { return }
        if before.accountId != now.accountId { problems[.account] = nil }
        if before.toAccountId != now.toAccountId { problems[.target] = nil }
        if before.payeeName != now.payeeName { problems[.name] = nil }
        if before.payeeIban != now.payeeIban { problems[.iban] = nil }
        if before.payeeBic != now.payeeBic { problems[.bic] = nil }
        if before.amount != now.amount { problems[.amount] = nil }
        if before.remittance != now.remittance { problems[.remittance] = nil }
    }

    // ---------- Accounts, payees, bank ----------

    private func label(_ id: Int, _ name: String) -> String {
        guard let account = session.data.account(id), !session.amountsHidden else { return name }
        return "\(name) · \(Money.format(account.balance))"
    }

    private func pickSource(_ id: Int?) {
        guard let source = sources.first(where: { $0.id == id }) else { return }
        form.choose(accountId: source.id, source: source, before: sources.first { $0.id == form.accountId }?.rules)
    }

    private func pickTarget(_ id: Int?) {
        guard let account = targets.first(where: { $0.id == id }), let iban = account.iban else { return form.sendToAnyone() }
        form.rebook(to: account.id, iban: iban, owner: account.owner, payees: (payees?.payees ?? []).map { ($0.name, $0.iban) })
        focus = .amount
    }

    /** While the name is typed and no IBAN is there: up to three payees that fit. */
    private var suggestions: [PayeeEntry] {
        guard focus == .name, !form.isRebooking, form.payeeIban.isEmpty, let payees else { return [] }
        return Array(PayeeEntry.all(payees, matching: form.payeeName).prefix(3))
    }

    private func findBank() async {
        bank = nil
        guard Iban.problem(form.payeeIban) == nil else { return }
        guard let blz = Iban.blz(form.payeeIban) else {
            bank = "Bank im Ausland"
            return
        }
        bank = (try? await session.service?.bankName(blz: blz)) ?? "Bank unbekannt"
    }
}

/** A saved payee, or a counterparty of an earlier debit. */
struct PayeeEntry {
    let name: String
    let iban: String
    let bic: String?

    static func all(_ payees: Payees, matching text: String) -> [PayeeEntry] {
        let all = payees.payees.map { PayeeEntry(name: $0.name, iban: $0.iban, bic: $0.bic) } + payees.suggestions.map { PayeeEntry(name: $0.name, iban: $0.iban, bic: $0.bic) }
        var seen: Set<String> = []
        let unique = all.filter { seen.insert($0.iban).inserted }
        let search = text.trimmingCharacters(in: .whitespaces)
        guard !search.isEmpty else { return unique }
        let iban = Iban.clean(search)
        return unique.filter { $0.name.localizedStandardContains(search) || (iban.count >= 4 && $0.iban.contains(iban)) }
    }
}

private struct PayeeRow: View {
    let name: String
    let iban: String

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name)
            Text(formatIban(iban)).font(.footnote).foregroundStyle(.secondary)
        }
    }
}

private struct PayeePicker: View {
    @Environment(\.dismiss) private var dismiss
    let payees: Payees?
    let pick: (String, String, String?) -> Void
    @State private var search = ""

    var body: some View {
        NavigationStack {
            PageList {
                if let payees {
                    let entries = PayeeEntry.all(payees, matching: search)
                    ForEach(entries, id: \.iban) { p in
                        Button {
                            pick(p.name, p.iban, p.bic)
                            dismiss()
                        } label: {
                            PayeeRow(name: p.name, iban: p.iban)
                        }
                        .tint(.primary)
                    }
                    if entries.isEmpty {
                        ContentUnavailableView("Kein Empfänger", systemImage: "person.crop.circle", description: Text("Hier stehen Empfänger früherer Überweisungen und Abbuchungen."))
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Name oder IBAN")
            .navigationTitle("Empfänger")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } } }
        }
    }
}

// ---------- Check ----------

/**
 * What goes to the bank, when it runs, and the PIN where it is not stored. Amounts show here and in the
 * approval even while amounts are hidden: they have to be compared.
 */
private struct TransferReviewView: View {
    @Environment(AppSession.self) private var session
    @Binding var form: TransferForm
    @Binding var problems: [TransferField: String]
    let source: TransferAccount?
    let sending: Bool
    let send: () -> Void
    @State private var bank: String?

    var body: some View {
        PageForm {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(form.kindLabel) an").font(.footnote).foregroundStyle(.secondary)
                    Text(form.payeeName).font(.title3.weight(.semibold))
                    Text(Money.format(form.cents ?? 0)).font(.largeTitle.bold()).monospacedDigit()
                }
                .padding(.vertical, 4)
            }
            if form.change != nil { ChangesSection(changes: form.changes) }
            Section {
                LabeledContent("IBAN", value: form.payeeIban)
                if let bic = form.bicToSend { LabeledContent("BIC", value: bic) }
                if let bank { LabeledContent("Bank", value: bank) }
                if let to = form.toAccountId.flatMap(session.data.account) { LabeledContent("Auf Konto", value: to.name) }
                LabeledContent("Von Konto", value: source?.name ?? "–")
                let remittance = Sepa.join(form.remittance)
                LabeledContent("Verwendungszweck", value: remittance.isEmpty ? "ohne" : remittance)
            }
            execution
            if source?.pinRequired == true { PinSection(pin: $form.pin, problem: $problems[.pin]) }
            Section {
                SendButton(title: "An die Bank senden", symbol: "paperplane.fill", sending: sending, action: send)
                    .disabled(form.change != nil && form.changes.isEmpty)
            } footer: {
                Text(form.change != nil && form.changes.isEmpty ? "Es ist noch nichts geändert." : source?.payeeVerification == true
                    ? "Die Bank prüft zuerst, ob der Name zur IBAN passt. Danach gibst du den Auftrag in der App deiner Bank frei."
                    : "Danach gibst du den Auftrag in der App deiner Bank frei. Diese Bank meldet keine Empfängerüberprüfung.")
            }
        }
        .disabled(sending)
        .task {
            if let blz = Iban.blz(form.payeeIban) { bank = (try? await session.service?.bankName(blz: blz)) ?? "unbekannt" } else { bank = "Bank im Ausland" }
        }
    }

    @ViewBuilder private var execution: some View {
        let choices = form.change == nil ? source?.choices ?? [.now] : [form.execution]
        Section {
            if choices.count > 1 {
                Picker("Ausführung", selection: Binding(get: { form.execution }, set: choose)) {
                    ForEach(choices, id: \.self) { Text($0.label).tag($0) }
                }
            } else if form.change == nil || (form.scheduledRules(source?.rules) == nil && form.standingRules(source?.rules) == nil) {
                LabeledContent("Ausführung", value: form.executionText)
            }
            if form.execution == .date, let rules = form.scheduledRules(source?.rules) {
                DayPicker(title: "Ausführen am", day: $form.date, range: OrderDates.range(rules))
                FieldProblem(text: problems[.date])
            }
            if form.execution == .standing, let rules = form.standingRules(source?.rules) {
                RhythmFields(form: $form, problems: problems, rules: rules, can: form.changeable(source?.rules))
            }
        } footer: {
            if form.execution == .standing {
                let runs = OrderDates.nextRuns(form.recurrence)
                VStack(alignment: .leading, spacing: 4) {
                    if !runs.isEmpty { Text("Nächste Termine: \(runs.map(Day.short).joined(separator: ", "))") }
                    if form.change != nil { Text(Self.changeNote) }
                }
            } else if form.change != nil {
                Text(Self.changeNote)
            } else if choices.count > 1 {
                Text(form.executionText)
            }
        }
        .onChange(of: form.date) { problems[.date] = nil }
        .onChange(of: form.recurrence) {
            for field in [TransferField.rhythm, .first, .last] { problems[field] = nil }
        }
    }

    private static let changeNote = "Die Bank bekommt den vollständigen Auftrag mit den Änderungen. Sie gelten ab der nächsten Ausführung."

    private func choose(_ choice: ExecutionChoice) { form.choose(execution: choice, rules: source?.rules) }
}

/** A day as the server writes it, picked in a calendar. */
struct DayPicker: View {
    let title: String
    @Binding var day: String
    let range: (earliest: String, latest: String)

    var body: some View {
        // An order that is changed may start outside of what the bank takes today: show its real day, the check says why
        let current = Day.date(day)
        let earliest = Day.date(range.earliest) ?? .distantPast
        let from = min(earliest, current ?? earliest)
        let to = max(Day.date(range.latest) ?? .distantFuture, current ?? from, from)
        DatePicker(title, selection: Binding(get: { Day.date(day) ?? from }, set: { day = Day.string($0) }), in: from...to, displayedComponents: .date)
            .environment(\.locale, Locale(identifier: "de_DE"))
    }
}

/** The rhythm of a standing order: only what the bank allows. */
private struct RhythmFields: View {
    @Binding var form: TransferForm
    let problems: [TransferField: String]
    let rules: RhythmRules
    /** A change: only what the bank lets be changed; the order's own rhythm and day stay on offer. */
    let can: ChangeableParts?

    var body: some View {
        let r = form.recurrence
        let rhythms = OrderDates.rhythms(rules, keep: can == nil ? nil : r).filter { can?.unit != false || $0.unit == r.unit }
        let lead = OrderDates.range(rules.lead)
        Picker("Turnus", selection: Binding(
            get: { rhythms.first { $0.unit == r.unit && $0.every == r.every } },
            set: { if let new = $0 { form.choose(unit: new.unit, every: new.every, executionDay: r.executionDay, rules: rules) } }
        )) {
            ForEach(rhythms, id: \.self) { Text($0.label).tag(Optional($0)) }
        }
        .disabled(can?.every == false)
        Picker("Ausführungstag", selection: Binding(get: { r.executionDay }, set: { form.choose(unit: r.unit, every: r.every, executionDay: $0, rules: rules) })) {
            ForEach(OrderDates.days(r.unit, rules, keep: can == nil ? nil : r.executionDay), id: \.self) { Text($0.label).tag($0.value) }
        }
        .disabled(can?.executionDay == false)
        FieldProblem(text: problems[.rhythm])
        DayPicker(title: "Erste Ausführung", day: $form.recurrence.firstDate, range: lead)
            .disabled(can?.firstDate == false)
        FieldProblem(text: problems[.first])
        Toggle("Unbefristet", isOn: Binding(get: { r.lastDate == nil }, set: { form.recurrence.lastDate = $0 ? nil : OrderDates.nextRuns(r, count: 12).last ?? r.firstDate }))
            .disabled(can?.lastDate == false)
        if let last = r.lastDate {
            DayPicker(title: "Letzte Ausführung", day: Binding(get: { last }, set: { form.recurrence.lastDate = $0 }), range: (r.firstDate, "2099-12-31"))
                .disabled(can?.lastDate == false)
            FieldProblem(text: problems[.last])
        }
    }
}

/** What a change touches: before and after. */
struct ChangesSection: View {
    let changes: [OrderChange]

    var body: some View {
        if !changes.isEmpty {
            Section("Änderungen") {
                ForEach(changes, id: \.label) { c in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(c.label).font(.footnote).foregroundStyle(.secondary)
                        Text(c.before.isEmpty ? "–" : c.before).strikethrough().foregroundStyle(.secondary)
                        Text(c.after.isEmpty ? "–" : c.after).fontWeight(.semibold)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(c.label): vorher \(c.before.isEmpty ? "leer" : c.before), jetzt \(c.after.isEmpty ? "leer" : c.after)")
                }
            }
        }
    }
}

private struct PinSection: View {
    @Binding var pin: String
    @Binding var problem: String?

    var body: some View {
        Section {
            SecureField("PIN", text: $pin).onChange(of: pin) { problem = nil }
            FieldProblem(text: problem)
        } footer: {
            Text("Die PIN ist nicht gespeichert und gilt nur für diesen Auftrag.")
        }
    }
}

/** The button that hands it to the bank, as wide as the cards. */
private struct SendButton: View {
    let title: String
    let symbol: String
    let sending: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Spacer()
                if sending { ProgressView() } else { Label(title, systemImage: symbol) }
                Spacer()
            }
            .font(.headline)
            .padding(.vertical, 6)
        }
        .buttonStyle(.glassProminent)
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
        .disabled(sending)
    }
}

// ---------- Delete an order ----------

/** What goes, and the confirmation; the bank then asks for the approval. */
private struct OrderRemoveView: View {
    @Environment(AppSession.self) private var session
    let order: OrderRef
    @Binding var pin: String
    @Binding var problem: String?
    let source: TransferAccount?
    let sending: Bool
    let send: () -> Void

    var body: some View {
        let p = order.previous
        PageForm {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(order.kind.label) löschen").font(.footnote).foregroundStyle(.secondary)
                    Text(p.payeeName).font(.title3.weight(.semibold))
                    Text(Money.format(p.amount)).font(.largeTitle.bold()).monospacedDigit()
                }
                .padding(.vertical, 4)
            }
            Section {
                LabeledContent("IBAN", value: formatIban(p.payeeIban))
                LabeledContent("Von Konto", value: session.data.account(order.accountId)?.name ?? "–")
                LabeledContent("Verwendungszweck", value: p.remittance.isEmpty ? "ohne" : p.remittance)
                LabeledContent("Ausführung", value: order.kind.execution.text(date: p.executionDate, recurrence: p.recurrence))
            }
            if order.runsSoon(), let next = order.nextDate {
                Section {
                    Label("Die nächste Ausführung am \(Day.short(next)) steht kurz bevor. Die Bank führt sie womöglich noch aus.", systemImage: "exclamationmark.triangle.fill")
                        .font(.callout)
                }
            }
            if source?.pinRequired == true { PinSection(pin: $pin, problem: $problem) }
            Section {
                SendButton(title: "Bei der Bank löschen", symbol: "trash.fill", sending: sending, action: send).tint(Palette.negative)
            } footer: {
                Text("Die Bank führt den Auftrag danach nicht mehr aus. Rückgängig machen lässt sich das nicht; neu anlegen geht jederzeit.")
            }
        }
        .disabled(sending)
    }
}

// ---------- Password ----------

/** The server wants the password again before a transfer, and none is kept behind Face ID. */
private struct ConfirmPasswordSheet: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    let done: () -> Void
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            PageForm {
                Section {
                    SecureField("Passwort", text: $password)
                        .textContentType(.password)
                        .focused($focused)
                        .onSubmit { Task { await confirm() } }
                    FieldProblem(text: error)
                } footer: {
                    Text(session.unlockNotice ?? "Deine letzte Passworteingabe ist eine Weile her. Bitte bestätige, dass du es bist.")
                }
            }
            .navigationTitle("Passwort bestätigen")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button("Bestätigen") { Task { await confirm() } }.disabled(password.isEmpty) }
                }
            }
            .onAppear { focused = true }
        }
        .presentationDetents([.medium])
    }

    private func confirm() async {
        guard !password.isEmpty, !busy, let service = session.service else { return }
        busy = true
        defer { busy = false }
        do {
            try await service.confirmPassword(password)
            dismiss()
            done()
        } catch {
            password = ""
            self.error = session.message(for: error)
        }
    }
}

#if DEBUG
extension TransferForm {
    /** For looking at the check in the simulator (MBM_TRANSFER=review): the invented payee of the test server. */
    static func debugSample(_ accounts: [TransferAccount]) -> TransferForm {
        var form = TransferForm()
        if let first = accounts.first { form.choose(accountId: first.id, source: first, before: nil) }
        form.take(payee: "Erika Mustermann", iban: "DE89370400440532013000", bic: nil)
        form.amount = "42,50"
        form.remittance[0] = "Rechnung 4711"
        if let choice = ProcessInfo.processInfo.environment["MBM_EXECUTION"].flatMap(ExecutionChoice.init) { form.choose(execution: choice, rules: accounts.first?.rules) }
        return form
    }
}
#endif
