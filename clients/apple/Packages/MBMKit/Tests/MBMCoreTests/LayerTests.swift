// The layers of the package, by the imports of their files: no user interface in the core, and the
// generated client only there.

import Foundation
import Testing

@Suite("Schichten")
struct LayerTests {
    private static let package = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    private static let apps = package.deletingLastPathComponent().deletingLastPathComponent().appending(path: "Apps")

    /** The modules the Swift files of a folder import, each with the files that do. */
    private static func imports(in folder: URL) throws -> [String: [String]] {
        let files = try #require(FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)).compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" }
        #expect(!files.isEmpty, "\(folder.lastPathComponent) ohne Swift-Dateien")
        var out: [String: [String]] = [:]
        for file in files {
            for match in try String(contentsOf: file, encoding: .utf8).matches(of: /(?m)^\s*(?:(?:@\w+|public|package|internal|private|fileprivate)\s+)*import\s+(?:(?:struct|class|enum|protocol|func|var|let|typealias)\s+)?(\w+)/) {
                out[String(match.1), default: []].append(file.lastPathComponent)
            }
        }
        return out
    }

    private static let interface: Set<String> = ["SwiftUI", "UIKit", "AppKit", "Charts", "VisionKit"]
    private static let generated: Set<String> = ["MBMAPI", "OpenAPIRuntime", "OpenAPIURLSession", "HTTPTypes"]

    @Test(arguments: [
        ("MBMAPI", interface.union(["MBMCore", "MBMDesign", "MBMFeatures"])),
        ("MBMCore", interface.union(["MBMDesign", "MBMFeatures"])),
        ("MBMDesign", generated.union(["MBMFeatures"])),
        // The views ask for the platform in Platform.swift alone
        ("MBMFeatures", generated.union(["UIKit", "AppKit", "VisionKit"])),
    ])
    func layer(_ name: String, mayNotImport forbidden: Set<String>) throws {
        let found = try Self.imports(in: Self.package.appending(path: "Sources/\(name)")).filter { forbidden.contains($0.key) }
        #expect(found.isEmpty, "\(name) importiert \(found)")
    }

    /** The screens ask for the platform in one file, so that they stay the same for all apps. */
    @Test func screensAskForThePlatformInOnePlace() throws {
        let folder = Self.package.appending(path: "Sources/MBMFeatures")
        let files = try #require(FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)).compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" }
        let asking = try files.filter { try String(contentsOf: $0, encoding: .utf8).contains(/#(?:if|elseif)\s+!?(?:os|canImport)\(/) }.map(\.lastPathComponent)
        #expect(asking == ["Platform.swift"])
    }

    @Test func appsKnowNoGeneratedTypes() throws {
        let found = try Self.imports(in: Self.apps).filter { Self.generated.contains($0.key) }
        #expect(found.isEmpty, "Apps importieren \(found)")
    }
}
