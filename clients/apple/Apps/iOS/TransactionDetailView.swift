import MBMCore
import MBMDesign
import SwiftUI

/** One booking with everything the bank gave; opening it marks it as read, as in the web client. */
struct TransactionDetailView: View {
    @Environment(AppSession.self) private var session
    let id: Int
    @State private var tx: Transaction?
    @State private var error: String?
    @State private var pickCategory = false
    /** Only the first opening marks as read; „Als neu markieren“ must stay. */
    @State private var markedOnOpen = false

    var body: some View {
        PageList {
            if let tx {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        AmountText(cents: tx.amount, signed: true)
                            .font(.largeTitle.bold())
                        Text(tx.shownParty.isEmpty ? tx.bookingText : tx.shownParty).font(.title3)
                        if tx.isPending {
                            Label("Vorgemerkt", systemImage: "clock").font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                }
                Section {
                    Button {
                        pickCategory = true
                    } label: {
                        // A plain row: LabeledContent with a Label inside a button grows the row far beyond its content
                        HStack(spacing: 8) {
                            Text("Kategorie")
                            Spacer(minLength: 8)
                            if let category = session.data.category(tx.categoryId) {
                                Image(systemName: Symbols.name(category.icon.text))
                                    .foregroundStyle(Palette.color(session.data.colorKey(ofCategory: category.id)))
                                Text(category.name)
                                    .foregroundStyle(Palette.color(session.data.colorKey(ofCategory: category.id)))
                            } else {
                                Text("Ohne Kategorie").foregroundStyle(.secondary)
                            }
                        }
                    }
                    .tint(.primary)
                    if let account = session.data.account(tx.accountId) {
                        LabeledContent("Konto", value: account.name)
                    }
                    LabeledContent("Buchungstag", value: Day.short(tx.bookingDate))
                    if let value = tx.valueDate, value != tx.bookingDate {
                        LabeledContent("Wertstellung", value: Day.short(value))
                    }
                    if let original = tx.original {
                        LabeledContent("Laut Bank") {
                            Text("\(Money.format(original.amount)) am \(Day.short(original.bookingDate))")
                        }
                    }
                }
                if !tx.shownPurpose.isEmpty {
                    Section("Verwendungszweck") {
                        Text(tx.shownPurpose).textSelection(.enabled)
                    }
                }
                Section("Gegenseite") {
                    if !tx.counterpartyName.isEmpty { LabeledContent("Name", value: tx.counterpartyName) }
                    if !tx.ultimateParty.isEmpty && tx.ultimateParty != tx.counterpartyName {
                        LabeledContent("Endbegünstigt", value: tx.ultimateParty)
                    }
                    if let iban = tx.counterpartyIban { LabeledContent("IBAN", value: formatIban(iban)).textSelection(.enabled) }
                    if !tx.counterpartyBic.isEmpty { LabeledContent("BIC", value: tx.counterpartyBic) }
                    if !tx.counterpartyAccount.isEmpty { LabeledContent("Konto", value: tx.counterpartyAccount) }
                }
                let refs = references(tx)
                if !refs.isEmpty {
                    Section("Angaben der Bank") {
                        ForEach(refs, id: \.0) { LabeledContent($0.0, value: $0.1).textSelection(.enabled) }
                    }
                }
                Section {
                    Button(tx.unread ? "Als gelesen markieren" : "Als neu markieren") {
                        Task { await mark(unread: !tx.unread) }
                    }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        // The grouped list leaves a tall gap above the first section; pull the amount card up
        .contentMargins(.top, 8, for: .scrollContent)
        .navigationTitle("Umsatz")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $pickCategory) {
            CategoryPicker(selected: tx?.categoryId) { categoryId in
                Task { await assign(categoryId) }
            }
        }
        .task(id: session.data.revision) { await load() }
        .errorAlert($error)
    }

    private func references(_ tx: Transaction) -> [(String, String)] {
        [
            ("Buchungstext", tx.bookingText),
            ("End-to-End-Referenz", tx.reference),
            ("Kundenreferenz", tx.customerReference),
            ("Bankreferenz", tx.bankReference),
            ("Mandatsreferenz", tx.mandateId),
            ("Gläubiger-ID", tx.creditorId),
            ("Rückgabegrund", tx.returnReason),
        ].filter { !$0.1.isEmpty }
    }

    private func load() async {
        error = await session.perform { service in
            let loaded = try await service.transaction(id: id)
            tx = loaded
            if loaded.unread && !markedOnOpen {
                markedOnOpen = true
                try? await service.mark(ids: [id])
                tx?.unread = false
            }
            markedOnOpen = true
        }
    }

    private func mark(unread: Bool) async {
        error = await session.perform { try await $0.mark(ids: [id], unread: unread) }
        tx?.unread = unread
    }

    private func assign(_ categoryId: Int?) async {
        error = await session.perform { try await $0.assignCategory(ids: [id], categoryId: categoryId) }
        await load()
    }
}

/** The category tree to pick from, with a search; „Ohne Kategorie“ takes it away. */
struct CategoryPicker: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    let selected: Int?
    let pick: (Int?) -> Void
    @State private var search = ""

    var body: some View {
        NavigationStack {
            PageList {
                if search.isEmpty {
                    row(nil, name: "Ohne Kategorie", icon: "tag", color: "neutral", depth: 0)
                }
                ForEach(entries, id: \.category.id) { entry in
                    row(entry.category.id, name: entry.category.name, icon: entry.category.icon.text, color: session.data.colorKey(ofCategory: entry.category.id), depth: search.isEmpty ? entry.depth : 0)
                }
            }
            .searchable(text: $search, prompt: "Kategorie suchen")
            .navigationTitle("Kategorie")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
            }
        }
    }

    private var entries: [(category: Category, depth: Int)] {
        let tree = session.data.categoryTree()
        guard !search.isEmpty else { return tree }
        return tree.filter { $0.category.name.localizedStandardContains(search) }
    }

    private func row(_ id: Int?, name: String, icon: String, color: String?, depth: Int) -> some View {
        Button {
            pick(id)
            dismiss()
        } label: {
            HStack(spacing: 10) {
                SymbolTile(icon: icon, color: color, size: 28)
                Text(name)
                Spacer()
                if id == selected { Image(systemName: "checkmark").foregroundStyle(Palette.iris) }
            }
            .padding(.leading, CGFloat(depth) * 18)
        }
        .tint(.primary)
    }
}
