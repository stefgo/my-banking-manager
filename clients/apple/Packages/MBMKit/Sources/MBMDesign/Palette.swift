// Colours of the web client (clients/web/src/styles/app.css), light and dark: the tones of accounts,
// groups and categories (--p-*) and the design tokens of the apps. PaletteTests compares them.

import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

public enum Palette {
    /** Light and dark tone per colour key (app.css, --p-*). */
    static let tones: [String: (light: UInt32, dark: UInt32)] = [
        "violet": (0x5B47F0, 0xA497FF),
        "indigo": (0x4459D6, 0x8C9EFF),
        "blue": (0x2F6FD6, 0x7CB7FF),
        "sky": (0x0B85AE, 0x67D4F5),
        "teal": (0x0E8C8B, 0x5EEAD4),
        "green": (0x0F9D63, 0x3DDC97),
        "lime": (0x5E8F12, 0xA3E05C),
        "amber": (0xB7791F, 0xF5B54A),
        "orange": (0xC2551A, 0xFF9A5C),
        "red": (0xD23B3B, 0xFF7A7A),
        "pink": (0xC2417B, 0xF38BB8),
        "magenta": (0xA23BB8, 0xE08AF0),
        "neutral": (0x7A7F90, 0xA0A5B8),
    ]

    /** Colour of a symbol; „iris“ stands for a group without a colour of its own. */
    package static func color(_ key: String?) -> Color {
        if key == "iris" { return iris }
        let tone = tones[key ?? "neutral"] ?? tones["neutral"]!
        return dynamic(light: tone.light, dark: tone.dark)
    }

    /**
     Light and dark tone of the design tokens the apps use (app.css, --<name>); a test compares them
     with the stylesheet, so that app and web client keep the same colours.
     */
    static let tokens: [String: (light: UInt32, dark: UInt32)] = [
        "bg": (0xECEEF5, 0x07080D),
        "surface": (0xFFFFFF, 0x171B28),
        "surface-2": (0xF3F5FA, 0x222738),
        "line": (0xD8DCE8, 0x2F354A),
        "line-soft": (0xE4E7F0, 0x252A3B),
        "fg": (0x14151A, 0xF0F1F6),
        "muted": (0x4E5264, 0xA4A9BE),
        "faint": (0x5C6074, 0x969CB3),
        "iris": (0x2F55D4, 0x7D9DFF),
        "act": (0x2F55D4, 0x4F7BFF),
        "on-act": (0xFFFFFF, 0x050B1F),
        "glacier": (0x3B9AE8, 0x8CC8FF),
        "pos": (0x0A7448, 0x3DDC97),
        "warn": (0x865510, 0xF5B54A),
        "neg": (0xC32234, 0xFF6B7A),
    ]

    /** The glow of iris at the top of the page (--bg-glow): colour and opacity, light and dark. */
    static let glowTone = (light: (rgb: UInt32(0x2F55D4), alpha: 0.08), dark: (rgb: UInt32(0x4F7BFF), alpha: 0.10))
    static let softTone = (light: (rgb: UInt32(0x2F55D4), alpha: 0.08), dark: (rgb: UInt32(0x4F7BFF), alpha: 0.12))

    private static func token(_ name: String) -> Color {
        let tone = tokens[name]!
        return dynamic(light: tone.light, dark: tone.dark)
    }

    /** Iris, the accent of MBM, for text and symbols (--iris). */
    public static let iris = token("iris")
    /** Iris as a filled area and as the line of a chart, and the text on it (--act, --on-act). */
    package static let act = token("act")
    package static let onAct = token("on-act")
    /** Glacier, where the bars of a chart run to from iris (--glacier). */
    package static let glacier = token("glacier")
    /** Income and expenses (--pos, --neg). */
    package static let positive = token("pos")
    package static let negative = token("neg")
    /** Something to look at, such as a booking without a category (--warn). */
    package static let warning = token("warn")
    /** Text (--fg). */
    package static let fg = token("fg")
    /** Quiet text, such as „Heute“ on a chart or the detail of a row (--muted). */
    package static let muted = token("muted")
    /** Axis labels and grid lines of charts, the quietest text (--faint, --line). */
    package static let faint = token("faint")
    package static let line = token("line")
    /** The border of a card (--line-soft). */
    package static let lineSoft = token("line-soft")
    /** Behind everything (--bg). */
    public static let bg = token("bg")
    /** Cards and rows (--surface). */
    package static let surface = token("surface")
    /** Set off a little from a card, such as the date tile (--surface-2). */
    package static let surface2 = token("surface-2")
    /** The glow of iris at the top of the page (--bg-glow). */
    package static let bgGlow = dynamic(light: glowTone.light.rgb, dark: glowTone.dark.rgb, lightAlpha: glowTone.light.alpha, darkAlpha: glowTone.dark.alpha)
    /** A quiet area in iris, such as behind the symbol of a state (--iris-soft). */
    package static let irisSoft = dynamic(light: softTone.light.rgb, dark: softTone.dark.rgb, lightAlpha: softTone.light.alpha, darkAlpha: softTone.dark.alpha)

    static func dynamic(light: UInt32, dark: UInt32, lightAlpha: Double = 1, darkAlpha: Double = 1) -> Color {
        #if canImport(UIKit)
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark, alpha: darkAlpha) : UIColor(hex: light, alpha: lightAlpha) })
        #elseif canImport(AppKit)
        Color(NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(hex: dark, alpha: darkAlpha) : NSColor(hex: light, alpha: lightAlpha) })
        #else
        Color.gray
        #endif
    }
}

#if canImport(UIKit)
extension UIColor {
    convenience init(hex: UInt32, alpha: Double = 1) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }
}
#elseif canImport(AppKit)
extension NSColor {
    convenience init(hex: UInt32, alpha: Double = 1) {
        self.init(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }
}
#endif
