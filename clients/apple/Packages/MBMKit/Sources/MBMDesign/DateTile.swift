import MBMCore
import SwiftUI

/** Day and month of a date to come, large enough to be read at a glance (web client: .datechip). */
package struct DateTile: View {
    private let date: String?
    /** One size for all tiles, so that the titles beside them line up; grows with the text size. */
    @ScaledMetric(relativeTo: .title3) private var size: CGFloat = 48

    /** `date` nil: an order that has ended. */
    package init(date: String?) { self.date = date }

    package var body: some View {
        VStack(spacing: 0) {
            if let date {
                let chip = Day.chip(date)
                Text(chip.day)
                    .font(.title3.weight(.semibold))
                    .monospacedDigit()
                // Four letters („MÄRZ“, „SEPT“) must fit as well
                Text(chip.month.uppercased())
                    .font(.caption2.weight(.medium))
                    .tracking(0.2)
                    .foregroundStyle(.secondary)
                    .minimumScaleFactor(0.8)
            } else {
                Text("Ende").font(.caption2.weight(.medium)).foregroundStyle(.secondary)
            }
        }
        .lineLimit(1)
        .padding(.horizontal, 4)
        .frame(width: size, height: size)
        // Just set off from the card, as in the web client
        .background(Palette.surface2, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        // Read as „Morgen“ or „Do., 14. Jan.“, not as two numbers
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(date.map { Day.title($0) } ?? "Beendet")
    }
}
