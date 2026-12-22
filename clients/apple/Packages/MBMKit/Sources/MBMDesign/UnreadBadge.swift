import SwiftUI

/** Unread bookings as a small number in iris. */
public struct UnreadBadge: View {
    private let count: Int

    public init(count: Int) { self.count = count }

    public var body: some View {
        if count > 0 {
            Text(count > 99 ? "99+" : "\(count)")
                .font(.caption2.bold())
                .monospacedDigit()
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .foregroundStyle(.white)
                .background(Palette.iris, in: Capsule())
                .accessibilityLabel("\(count) neu")
        }
    }
}
