// Symbols and colours of accounts, groups and categories (shared/src/symbols.ts): the server keeps
// only the key, the web client draws Lucide icons, the apps SF Symbols. Colour tones as in
// clients/web/src/styles/app.css (--p-*), light and dark, as the design tokens of the apps.

import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

public enum Symbols {
    /** Lucide key → SF Symbols, the first one this system has. */
    static let names: [String: [String]] = [
        "wallet": ["wallet.bifold", "creditcard"],
        "wallet-cards": ["wallet.pass", "creditcard"],
        "credit-card": ["creditcard"],
        "banknote": ["banknote"],
        "coins": ["eurosign.circle"],
        "piggy-bank": ["dollarsign.bank.building", "building.columns"],
        "landmark": ["building.columns"],
        "hand-coins": ["hand.raised", "eurosign.circle"],
        "percent": ["percent"],
        "receipt": ["receipt", "doc.text"],
        "briefcase": ["briefcase"],
        "euro": ["eurosign"],
        "chart-line": ["chart.line.uptrend.xyaxis"],
        "arrow-left-right": ["arrow.left.arrow.right"],
        "undo-2": ["arrow.uturn.backward"],
        "house": ["house"],
        "key-round": ["key"],
        "zap": ["bolt"],
        "flame": ["flame"],
        "droplets": ["drop"],
        "sofa": ["sofa"],
        "lamp": ["lamp.desk"],
        "wrench": ["wrench.and.screwdriver", "wrench"],
        "shield-check": ["checkmark.shield"],
        "wifi": ["wifi"],
        "smartphone": ["iphone"],
        "tv": ["tv"],
        "shopping-cart": ["cart"],
        "shopping-basket": ["basket"],
        "croissant": ["birthday.cake", "fork.knife"],
        "utensils": ["fork.knife"],
        "coffee": ["cup.and.saucer"],
        "pizza": ["takeoutbag.and.cup.and.straw", "fork.knife"],
        "wine": ["wineglass"],
        "apple": ["leaf"],
        "car": ["car"],
        "car-front": ["car.side", "car"],
        "fuel": ["fuelpump"],
        "train-front": ["tram"],
        "bus": ["bus"],
        "bike": ["bicycle"],
        "plane": ["airplane"],
        "square-parking": ["parkingsign"],
        "ticket": ["ticket"],
        "circle-play": ["play.circle"],
        "music": ["music.note"],
        "tree-palm": ["beach.umbrella", "sun.max"],
        "gift": ["gift"],
        "dumbbell": ["dumbbell"],
        "book-open": ["book"],
        "gamepad-2": ["gamecontroller"],
        "camera": ["camera"],
        "party-popper": ["party.popper", "sparkles"],
        "shopping-bag": ["bag"],
        "package": ["shippingbox"],
        "shirt": ["tshirt"],
        "pill-bottle": ["cross.vial", "pills"],
        "scissors": ["scissors"],
        "calendar-clock": ["calendar.badge.clock"],
        "store": ["storefront", "bag"],
        "heart-pulse": ["waveform.path.ecg"],
        "stethoscope": ["stethoscope"],
        "pill": ["pills"],
        "users": ["person.2"],
        "user": ["person"],
        "baby": ["figure.child", "person"],
        "dog": ["dog", "pawprint"],
        "cat": ["cat", "pawprint"],
        "graduation-cap": ["graduationcap"],
        "folder": ["folder"],
        "layers": ["square.stack.3d.up"],
        "tag": ["tag"],
        "star": ["star"],
        "heart": ["heart"],
    ]

    /** The SF Symbol for a key of shared/src/symbols.ts; a circle for an unknown key. */
    public static func name(_ key: String) -> String {
        for candidate in names[key] ?? [] where exists(candidate) { return candidate }
        return "circle"
    }

    private static func exists(_ name: String) -> Bool {
        #if canImport(UIKit)
        UIImage(systemName: name) != nil
        #elseif canImport(AppKit)
        NSImage(systemSymbolName: name, accessibilityDescription: nil) != nil
        #else
        true
        #endif
    }
}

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

    public static func color(_ key: String?) -> Color {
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
    public static let glacier = token("glacier")
    /** Income and expenses (--pos, --neg). */
    public static let positive = token("pos")
    public static let negative = token("neg")
    /** Text (--fg). */
    public static let fg = token("fg")
    /** Quiet text, such as „Heute“ on a chart or the detail of a row (--muted). */
    public static let muted = token("muted")
    /** Axis labels and grid lines of charts, the quietest text (--faint, --line). */
    public static let faint = token("faint")
    public static let line = token("line")
    /** The border of a card (--line-soft). */
    public static let lineSoft = token("line-soft")
    /** Behind everything (--bg). */
    public static let bg = token("bg")
    /** Cards and rows (--surface). */
    public static let surface = token("surface")
    /** Set off a little from a card, such as the date tile (--surface-2). */
    public static let surface2 = token("surface-2")
    /** The glow of iris at the top of the page (--bg-glow). */
    public static let bgGlow = dynamic(light: glowTone.light.rgb, dark: glowTone.dark.rgb, lightAlpha: glowTone.light.alpha, darkAlpha: glowTone.dark.alpha)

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
