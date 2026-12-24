import MBMCore
import MBMDesign
import SwiftUI

/** The day in the margin of a list, on its first row only (web client: .tx-day); empty it keeps the column. */
struct DayMargin: View {
    @ScaledMetric(relativeTo: .body) private var width: CGFloat = 28
    let day: String?
    /** Below the head of its month: the weekday instead of the month. */
    var inMonth = false

    var body: some View {
        VStack(spacing: 0) {
            if let day {
                let label = Day.margin(day, inMonth: inMonth)
                Text(label.day).font(.callout.weight(.semibold)).monospacedDigit()
                Text(label.below).font(.caption2).foregroundStyle(Palette.muted)
            }
        }
        .lineLimit(1)
        .frame(width: width)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(day.map { Day.title($0) } ?? "")
        .accessibilityHidden(day == nil)
    }
}

/** Title of a card in a list. */
struct CardHead: View {
    let title: String

    var body: some View {
        Text(title).font(.headline).foregroundStyle(Palette.fg).textCase(nil)
    }
}

/** The main action of a list as a filled button, as wide as the cards; beside it a smaller one as a symbol. */
struct MainActionRow<Side: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let title: String
    let symbol: String
    let action: () -> Void
    @ViewBuilder let side: Side

    var body: some View {
        HStack(spacing: 10) {
            Button(action: action) {
                Group {
                    // At the largest text sizes the words need the room of the symbol
                    if typeSize.isAccessibilitySize { Text(title).multilineTextAlignment(.center) } else { Label(title, systemImage: symbol) }
                }
                .font(.headline)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
            }
            .mainAction()
            side
        }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }
}

extension View {
    /** A short form in the middle of a wide screen instead of across it. */
    func narrowForm() -> some View { modifier(NarrowForm()) }

    /** The smaller action beside the main one: only its symbol, its title is read out. */
    func sideAction() -> some View {
        labelStyle(.iconOnly).font(.headline).buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.large)
    }
}

extension MainActionRow where Side == EmptyView {
    init(title: String, symbol: String, action: @escaping () -> Void) {
        self.init(title: title, symbol: symbol, action: action) { EmptyView() }
    }
}

private struct NarrowForm: ViewModifier {
    @State private var width: CGFloat = 0
    private static let most: CGFloat = 560

    func body(content: Content) -> some View {
        // nil keeps the margins of the system
        content
            .contentMargins(.horizontal, width > Self.most + 80 ? (width - Self.most) / 2 : nil, for: .scrollContent)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    }
}
