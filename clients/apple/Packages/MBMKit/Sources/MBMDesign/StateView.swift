import SwiftUI

/** A whole screen for one state: symbol, title, text and what to do next. `compact` above a form, which needs the room for the keyboard. */
package struct StateView<Actions: View>: View {
    private let symbol: String
    private let title: String
    private let text: String?
    private let actions: Actions
    private let compact: Bool

    package init(symbol: String, title: String, text: String? = nil, compact: Bool = false, @ViewBuilder actions: () -> Actions) {
        self.symbol = symbol
        self.title = title
        self.text = text
        self.compact = compact
        self.actions = actions()
    }

    package var body: some View {
        VStack(spacing: compact ? 10 : 18) {
            Image(systemName: symbol)
                .font(.system(size: compact ? 26 : 34, weight: .medium))
                .foregroundStyle(Palette.iris)
                .symbolRenderingMode(.hierarchical)
                .frame(width: compact ? 56 : 76, height: compact ? 56 : 76)
                .background(Palette.irisSoft, in: .rect(cornerRadius: compact ? 16 : 22, style: .continuous))
                .accessibilityHidden(true)
            Text(title).font(.title2.bold()).multilineTextAlignment(.center)
            if let text {
                Text(text).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
            }
            actions
        }
        .padding(.horizontal, compact ? 16 : 32)
        .padding(.vertical, compact ? 0 : 32)
        .frame(maxWidth: 460)
    }
}
