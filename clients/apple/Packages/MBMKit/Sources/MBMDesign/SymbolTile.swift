import SwiftUI

/** Symbol of an account, group or category on its colour, like the web client's tile. */
package struct SymbolTile: View {
    private let icon: String
    private let color: String?
    private let size: CGFloat

    package init(icon: String, color: String?, size: CGFloat = 34) {
        self.icon = icon
        self.color = color
        self.size = size
    }

    package var body: some View {
        Image(systemName: Symbols.name(icon))
            .font(.system(size: size * 0.46, weight: .medium))
            .foregroundStyle(Palette.color(color))
            .frame(width: size, height: size)
            .background(Palette.color(color).opacity(0.14), in: RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
    }
}
