import SwiftUI

/** A whole screen for one state: symbol, title, text and what to do next. */
package struct StateView<Actions: View>: View {
    private let symbol: String
    private let title: String
    private let text: String?
    private let actions: Actions

    package init(symbol: String, title: String, text: String? = nil, @ViewBuilder actions: () -> Actions) {
        self.symbol = symbol
        self.title = title
        self.text = text
        self.actions = actions()
    }

    package var body: some View {
        VStack(spacing: 18) {
            Image(systemName: symbol)
                .font(.system(size: 48, weight: .regular))
                .foregroundStyle(Palette.iris)
                .symbolRenderingMode(.hierarchical)
            Text(title).font(.title2.bold()).multilineTextAlignment(.center)
            if let text {
                Text(text).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            actions
        }
        .padding(32)
        .frame(maxWidth: 460)
    }
}
