import SwiftUI

/**
 The page behind every screen, as in the web client: --bg with the glow of iris at the top
 (`radial-gradient(1100px 520px at 72% -180px, var(--bg-glow), transparent 70%)`).
 */
struct AppBackground: View {
    var body: some View {
        Palette.bg
            .overlay {
                GeometryReader { geo in
                    // Fraction 0.5 is the edge of the frame: the glow fades out at 70 % of it
                    EllipticalGradient(colors: [Palette.bgGlow, .clear], center: .center, endRadiusFraction: 0.35)
                        .frame(width: 2200, height: 1040)
                        .position(x: geo.size.width * 0.72, y: -180)
                }
            }
            .clipped()
            .ignoresSafeArea()
    }
}

extension View {
    /**
     A screen on the page of the web client, with its text colours: .secondary and .tertiary become
     --muted and --faint. Per screen, not for the whole app: tab bar and toolbar keep their own.
     */
    package func pageBackground() -> some View {
        foregroundStyle(Palette.fg, Palette.muted, Palette.faint)
            .background { AppBackground() }
    }
}

/** A list on the page of the web client: the page behind, each row on a card (--surface). */
package struct PageList<Content: View>: View {
    private let content: Content

    package init(@ViewBuilder content: () -> Content) { self.content = content() }

    package var body: some View {
        // A modifier on the content reaches every row, as on a Group; a row's own background wins
        List { content.listRowBackground(Palette.surface) }
            .scrollContentBackground(.hidden)
            .pageBackground()
    }
}

/** A form on the page of the web client, as PageList. */
package struct PageForm<Content: View>: View {
    private let content: Content

    package init(@ViewBuilder content: () -> Content) { self.content = content() }

    package var body: some View {
        Form { content.listRowBackground(Palette.surface) }
            .scrollContentBackground(.hidden)
            .pageBackground()
    }
}
