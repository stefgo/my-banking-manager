import SwiftUI

extension View {
    /**
     The surface every card lies on (web client: .panel): --surface with a fine border, lifted off the page
     by a soft shadow in light and a lit upper edge in dark.
     */
    package func cardSurface() -> some View { modifier(CardSurface()) }

    /**
     The main action of a screen: a filled button in the system's glass, its text in the colour made for the
     fill (--on-act). The system would choose black or white by itself, black on iris in light.
     */
    package func mainAction(tint: Color = Palette.act) -> some View { modifier(MainAction(tint: tint)) }
}

private struct CardSurface: ViewModifier {
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)
        let edge = scheme == .dark ? Color.white.opacity(0.10) : Palette.lineSoft
        content
            .background {
                shape.fill(Palette.surface)
                    .shadow(color: scheme == .dark ? .clear : .black.opacity(0.07), radius: 12, y: 6)
            }
            .overlay { shape.strokeBorder(LinearGradient(colors: [edge, Palette.lineSoft], startPoint: .top, endPoint: .center)) }
    }
}

private struct MainAction: ViewModifier {
    @Environment(\.isEnabled) private var enabled
    let tint: Color

    func body(content: Content) -> some View {
        content
            .buttonStyle(.glassProminent)
            .tint(tint)
            // Disabled, the system greys fill and text together
            .foregroundStyle(enabled ? AnyShapeStyle(Palette.onAct) : AnyShapeStyle(.secondary))
    }
}
