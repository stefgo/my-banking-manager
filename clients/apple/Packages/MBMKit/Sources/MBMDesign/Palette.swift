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

    package static func color(_ key: String?) -> Color {
        let tone = tones[key ?? "neutral"] ?? tones["neutral"]!
        return dynamic(light: tone.light, dark: tone.dark)
    }

    /**
     Light and dark tone of the design tokens the apps use (app.css, --<name>); a test compares them
     with the stylesheet, so that app and web client keep the same colours.
     */
    static let tokens: [String: (light: UInt32, dark: UInt32)] = [
        "bg": (0xF3F3F7, 0x0A0B10),
        "surface": (0xFFFFFF, 0x12141C),
        "surface-2": (0xF6F6FA, 0x181B26),
        "line": (0xE2E2EA, 0x262A37),
        "line-soft": (0xECECF2, 0x1B1E29),
        "fg": (0x14151A, 0xECEDF2),
        "muted": (0x565A69, 0x8B90A3),
        "faint": (0x6A6E80, 0x7D8399),
        "iris": (0x2F55D4, 0x4F7BFF),
        "glacier": (0x3B9AE8, 0x8CC8FF),
        "pos": (0x0C7F50, 0x3DDC97),
        "neg": (0xD22C3D, 0xFF6B7A),
    ]

    /** The glow of iris at the top of the page (--bg-glow): colour and opacity, light and dark. */
    static let glowTone = (light: (rgb: UInt32(0x2F55D4), alpha: 0.08), dark: (rgb: UInt32(0x4F7BFF), alpha: 0.10))

    private static func token(_ name: String) -> Color {
        let tone = tokens[name]!
        return dynamic(light: tone.light, dark: tone.dark)
    }

    /** Iris, the accent of MBM (--iris). */
    public static let iris = token("iris")
    /** Glacier, where the bars of a chart run to from iris (--glacier). */
    package static let glacier = token("glacier")
    /** Income and expenses (--pos, --neg). */
    package static let positive = token("pos")
    package static let negative = token("neg")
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
