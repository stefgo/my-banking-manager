// swift-tools-version: 6.2
// What the apps share, in layers, each knowing only those after it:
// MBMFeatures  the screens, one folder per area
// MBMDesign    colours, symbols, small views
// MBMCore      models, rules, sign-in with a device token, events, formatting; no SwiftUI
// MBMAPI       the client generated from contracts/server-api.yaml; only MBMCore imports it
// LayerTests checks it. `public` is only what the apps need, `package` what the layers share.

import PackageDescription

let package = Package(
    name: "MBMKit",
    defaultLocalization: "de",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [
        // One product for the apps: they link all layers and import what they need
        .library(name: "MBMKit", targets: ["MBMCore", "MBMDesign", "MBMFeatures"]),
    ],
    dependencies: [
        // Build time: generates the client from the contract
        .package(url: "https://github.com/apple/swift-openapi-generator", from: "1.14.4"),
        // Run time: types and transport, both from Apple, without any further service
        .package(url: "https://github.com/apple/swift-openapi-runtime", from: "1.13.4"),
        .package(url: "https://github.com/apple/swift-openapi-urlsession", from: "1.4.0"),
        .package(url: "https://github.com/apple/swift-http-types", from: "1.9.0"),
    ],
    targets: [
        .target(
            name: "MBMAPI",
            dependencies: [
                .product(name: "OpenAPIRuntime", package: "swift-openapi-runtime"),
                .product(name: "HTTPTypes", package: "swift-http-types"),
            ],
            plugins: [.plugin(name: "OpenAPIGenerator", package: "swift-openapi-generator")]
        ),
        .target(
            name: "MBMCore",
            dependencies: [
                "MBMAPI",
                .product(name: "OpenAPIRuntime", package: "swift-openapi-runtime"),
                .product(name: "OpenAPIURLSession", package: "swift-openapi-urlsession"),
                .product(name: "HTTPTypes", package: "swift-http-types"),
            ]
        ),
        .target(name: "MBMDesign", dependencies: ["MBMCore"]),
        .target(name: "MBMFeatures", dependencies: ["MBMCore", "MBMDesign"]),
        // Fixtures/parity: what the web client returns for invented inputs (npm run parity, ParityTests)
        .testTarget(name: "MBMCoreTests", dependencies: ["MBMCore", "MBMAPI"], resources: [.copy("Fixtures")]),
        .testTarget(name: "MBMDesignTests", dependencies: ["MBMDesign"]),
    ]
)
