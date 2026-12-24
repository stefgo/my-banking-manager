import SwiftUI

/**
 Parts of a line with a dot between them (web client: .parts): one that does not fit moves to the next line,
 without the dot. The dot stands in the room before its part, and before the first part of a line that
 room is cut away. Children are marked with `part()`.
 */
package struct Parts<Content: View>: View {
    @ScaledMetric(relativeTo: .caption) private var gap: CGFloat = 12
    private let content: Content

    package init(@ViewBuilder content: () -> Content) { self.content = content() }

    package var body: some View {
        FlowLayout { content }
            .clipShape(Leading(inset: gap))
            .padding(.leading, -gap)
            .font(.caption)
            .foregroundStyle(Palette.muted)
    }

    /** Everything but a strip at the leading edge. */
    private struct Leading: Shape {
        let inset: CGFloat
        func path(in rect: CGRect) -> Path { Path(CGRect(x: rect.minX + inset, y: rect.minY, width: max(0, rect.width - inset), height: rect.height)) }
    }
}

extension View {
    /** One part of `Parts`, the dot before it. */
    package func part() -> some View { modifier(Part()) }
}

private struct Part: ViewModifier {
    @ScaledMetric(relativeTo: .caption) private var gap: CGFloat = 12

    func body(content: Content) -> some View {
        content
            .padding(.leading, gap)
            .overlay(alignment: .topLeading) { Text("·").frame(width: gap).accessibilityHidden(true) }
    }
}

/** Views side by side, on the next line where one no longer fits. */
private struct FlowLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let lines = lines(proposal.width ?? .infinity, subviews)
        return CGSize(width: lines.map(\.width).max() ?? 0, height: lines.reduce(0) { $0 + $1.height } + 2 * CGFloat(max(0, lines.count - 1)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for line in lines(bounds.width, subviews) {
            var x = bounds.minX
            for (index, size) in line.items {
                subviews[index].place(at: CGPoint(x: x, y: y + (line.height - size.height) / 2), proposal: ProposedViewSize(size))
                x += size.width
            }
            y += line.height + 2
        }
    }

    private struct Line {
        var items: [(Int, CGSize)] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func lines(_ width: CGFloat, _ subviews: Subviews) -> [Line] {
        var lines = [Line()]
        for index in subviews.indices {
            var size = subviews[index].sizeThatFits(.unspecified)
            // Wider than a line: it wraps within its own
            if size.width > width { size = subviews[index].sizeThatFits(ProposedViewSize(width: width, height: nil)) }
            // A hair of room, or rounding would move a part that just fits
            if !lines[lines.count - 1].items.isEmpty, lines[lines.count - 1].width + size.width > width + 0.5 { lines.append(Line()) }
            lines[lines.count - 1].items.append((index, size))
            lines[lines.count - 1].width += size.width
            lines[lines.count - 1].height = max(lines[lines.count - 1].height, size.height)
        }
        return lines
    }
}
