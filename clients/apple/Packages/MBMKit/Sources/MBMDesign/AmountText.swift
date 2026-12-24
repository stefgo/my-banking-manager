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
    private let tone: Color?

    /** `tone`: a fixed colour instead, where the amount belongs to a line in it. */
    package init(cents: Int, currency: String = "EUR", signed: Bool = false, colored: Bool = true, tone: Color? = nil) {
        self.cents = cents
        self.currency = currency
        self.signed = signed
        self.colored = colored
        self.tone = tone
    }

    package var body: some View {
        Text(hidden ? Money.hiddenText : Money.format(cents, currency: currency, signed: signed))
            .monospacedDigit()
            .foregroundStyle(tone.map { AnyShapeStyle($0) } ?? (colored && cents > 0 && !hidden ? AnyShapeStyle(Palette.positive) : AnyShapeStyle(.primary)))
            .contentTransition(.numericText())
    }
}

/**
 The large amount a screen or card is about (web client: BigAmount): medium weight, the cents smaller and
 quieter. It shrinks before it would be cut off, at the largest text sizes too.
 */
package struct BigAmount: View {
    @Environment(\.amountsHidden) private var hidden
    /** Grows with the text size, as .largeTitle does. */
    @ScaledMetric(relativeTo: .largeTitle) private var scaled: CGFloat = 1
    private let cents: Int
    private let currency: String
    private let signed: Bool
    private let size: CGFloat
    private let hideable: Bool

    /** `size` in points at the standard text size; `hideable` false where the amount is what someone confirms. */
    package init(cents: Int, currency: String = "EUR", signed: Bool = false, size: CGFloat = 38, hideable: Bool = true) {
        self.cents = cents
        self.currency = currency
        self.signed = signed
        self.size = size
        self.hideable = hideable
    }

    package var body: some View {
        text
            .monospacedDigit()
            .tracking(-0.5)
            .foregroundStyle(signed && cents > 0 && !masked ? Palette.positive : Palette.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.4)
            .contentTransition(.numericText())
    }

    private var masked: Bool { hidden && hideable }

    private var text: Text {
        let font = Font.system(size: size * scaled, weight: .medium)
        guard !masked else { return Text(Money.hiddenText).font(font) }
        let full = Money.format(cents, currency: currency, signed: signed)
        guard let comma = full.lastIndex(of: ",") else { return Text(full).font(font) }
        let rest = Text(full[comma...]).font(.system(size: size * scaled * 0.55, weight: .medium))
        // Income stays one colour; else the cents step back
        return Text("\(Text(full[..<comma]).font(font))\(signed && cents > 0 ? rest : rest.foregroundStyle(Palette.muted))")
    }
}
