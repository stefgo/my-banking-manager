// Symbols and colours of accounts, groups and categories (shared/src/symbols.ts): the server keeps
// only the key, the web client draws Lucide icons, the apps SF Symbols. The colours
// are in Palette.swift.

import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

package enum Symbols {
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
    package static func name(_ key: String) -> String {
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
