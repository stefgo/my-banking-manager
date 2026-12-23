import MBMCore
import SwiftUI

extension EnvironmentValues {
    /** Datenschutz-Knopf: every amount as dots. The app sets it for all its views. */
    @Entry public var amountsHidden = false
}

/** An amount; dots while amounts are hidden. Income green, expenses in the normal colour. */
package struct AmountText: View {
    @Environment(\.amountsHidden) private var hidden
    private let cents: Int
    private let currency: String
    private let signed: Bool
    private let colored: Bool

    package init(cents: Int, currency: String = "EUR", signed: Bool = false, colored: Bool = true) {
        self.cents = cents
        self.currency = currency
        self.signed = signed
        self.colored = colored
    }

    package var body: some View {
        Text(hidden ? Money.hiddenText : Money.format(cents, currency: currency, signed: signed))
            .monospacedDigit()
            .foregroundStyle(colored && cents > 0 && !hidden ? Palette.positive : .primary)
            .contentTransition(.numericText())
    }
}
