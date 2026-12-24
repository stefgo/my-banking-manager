import MBMCore
import SwiftUI

/** Leaf of a calendar for a date to come: the month on iris, the day below (web client: .datechip). */
package struct DateTile: View {
    private let date: String?
    /** One size for all tiles, so that the titles beside them line up; grows with the text size. */
    @ScaledMetric(relativeTo: .title3) private var size: CGFloat = 48

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 12, style: .continuous) }

    /** `date` nil: an order that has ended. */
    package init(date: String?) { self.date = date }

    package var body: some View {
        VStack(spacing: 0) {
            if let date {
                let chip = Day.chip(date)
                // Four letters („März“, „Sept“) must fit as well
                Text(chip.month)
                    .font(.caption2.weight(.semibold))
                    .minimumScaleFactor(0.7)
                    .foregroundStyle(Palette.onAct)
                    .padding(.vertical, 1)
                    .padding(.horizontal, 3)
                    .frame(maxWidth: .infinity)
                    .background(Palette.act)
                Text(chip.day)
                    .font(.title3.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(Palette.fg)
                    .minimumScaleFactor(0.6)
                    .frame(maxHeight: .infinity)
            } else {
                Text("Ende").font(.caption2.weight(.medium)).foregroundStyle(Palette.muted)
            }
        }
        .lineLimit(1)
        .frame(width: size, height: size)
        .background(Palette.surface2)
        .clipShape(shape)
        .overlay { shape.strokeBorder(Palette.line) }
        // Read as „Morgen“ or „Do., 14. Jan.“, not as two numbers
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(date.map { Day.title($0) } ?? "Beendet")
    }
}
