import Foundation
import Testing
@testable import MBMDesign

/** The colours of the apps are those of the web client: compared with its stylesheet. */
@Suite("Palette")
struct PaletteTests {
    /** `--name: light-dark(#RRGGBB, #RRGGBB)` and `light-dark(rgba(…), rgba(…))` of app.css, by name. */
    private static func stylesheet() throws -> [String: (light: String, dark: String)] {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("../../../web/src/styles/app.css").standardized
        let css = try String(contentsOf: url, encoding: .utf8)
        let pattern = try Regex(#"--([a-z0-9-]+):\s*light-dark\(\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))\s*,\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))\s*\)"#)
        var found: [String: (light: String, dark: String)] = [:]
        for match in css.matches(of: pattern) {
            guard let name = match[1].substring, let light = match[2].substring, let dark = match[3].substring else { continue }
            found[String(name)] = (String(light).uppercased(), String(dark).uppercased())
        }
        return found
    }

    private static func hex(_ value: UInt32) -> String { String(format: "#%06X", value) }

    private static func rgba(_ value: UInt32, _ alpha: Double) -> String {
        let a = String(format: "%.2f", alpha)
        return "RGBA(\((value >> 16) & 0xFF), \((value >> 8) & 0xFF), \(value & 0xFF), \(a))"
    }

    @Test func tokensAsInTheWebClient() throws {
        let css = try Self.stylesheet()
        for (name, tone) in Palette.tokens {
            let web = try #require(css[name], "--\(name) fehlt in app.css")
            #expect(web.light == Self.hex(tone.light), "--\(name) hell")
            #expect(web.dark == Self.hex(tone.dark), "--\(name) dunkel")
        }
        let glow = try #require(css["bg-glow"])
        #expect(glow.light == Self.rgba(Palette.glowTone.light.rgb, Palette.glowTone.light.alpha))
        #expect(glow.dark == Self.rgba(Palette.glowTone.dark.rgb, Palette.glowTone.dark.alpha))
        let soft = try #require(css["iris-soft"])
        #expect(soft.light == Self.rgba(Palette.softTone.light.rgb, Palette.softTone.light.alpha))
        #expect(soft.dark == Self.rgba(Palette.softTone.dark.rgb, Palette.softTone.dark.alpha))
    }

    @Test func symbolColoursAsInTheWebClient() throws {
        let css = try Self.stylesheet()
        for (key, tone) in Palette.tones {
            let web = try #require(css["p-\(key)"], "--p-\(key) fehlt in app.css")
            #expect(web.light == Self.hex(tone.light), "--p-\(key) hell")
            #expect(web.dark == Self.hex(tone.dark), "--p-\(key) dunkel")
        }
        // And no colour of the web client is missing in the apps
        #expect(Set(css.keys.filter { $0.hasPrefix("p-") }) == Set(Palette.tones.keys.map { "p-\($0)" }))
    }
}
