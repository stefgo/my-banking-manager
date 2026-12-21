// Symbols and colours of accounts, groups and categories (shared/src/symbols.ts): the server keeps
// only the key, the web client draws Lucide icons, the apps SF Symbols. Colour tones as in
// clients/web/src/styles/app.css (--p-*), light and dark.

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

    /** Iris, the accent of MBM (--iris). */
    public static let iris = dynamic(light: 0x2F55D4, dark: 0x4F7BFF)
    /** Glacier, where the bars of a chart run to from iris (--glacier). */
    public static let glacier = dynamic(light: 0x3B9AE8, dark: 0x8CC8FF)
    /** Income and expenses (--pos, --neg). */
    public static let positive = dynamic(light: 0x0C7F50, dark: 0x3DDC97)
    public static let negative = dynamic(light: 0xD22C3D, dark: 0xFF6B7A)
    /** Quiet text, such as „Heute“ on a chart (--muted). */
    public static let muted = dynamic(light: 0x565A69, dark: 0x8B90A3)
    /** Axis labels and grid lines of charts (--faint, --line). */
    public static let faint = dynamic(light: 0x6A6E80, dark: 0x7D8399)
    public static let line = dynamic(light: 0xE2E2EA, dark: 0x262A37)

    static func dynamic(light: UInt32, dark: UInt32) -> Color {
        #if canImport(UIKit)
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
        #elseif canImport(AppKit)
        Color(NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(hex: dark) : NSColor(hex: light) })
        #else
        Color.gray
        #endif
    }
}

#if canImport(UIKit)
extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
#elseif canImport(AppKit)
extension NSColor {
    convenience init(hex: UInt32) {
        self.init(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
#endif
