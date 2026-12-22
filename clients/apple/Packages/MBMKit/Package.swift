// swift-tools-version: 6.2
// What the apps share, in layers: MBMDesign (colours, symbols, small views) above MBMCore (API client
// generated from contracts/server-api.yaml, sign-in with a device token, events, rules, formatting).

import PackageDescription

let package = Package(
    name: "MBMKit",
    defaultLocalization: "de",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [
        // One product for the apps: they link all layers and import what they need
        .library(name: "MBMKit", targets: ["MBMCore", "MBMDesign"]),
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
            name: "MBMCore",
            dependencies: [
                .product(name: "OpenAPIRuntime", package: "swift-openapi-runtime"),
                .product(name: "OpenAPIURLSession", package: "swift-openapi-urlsession"),
                .product(name: "HTTPTypes", package: "swift-http-types"),
            ],
            plugins: [.plugin(name: "OpenAPIGenerator", package: "swift-openapi-generator")]
        ),
        .target(name: "MBMDesign", dependencies: ["MBMCore"]),
        // Fixtures/parity: what the web client returns for invented inputs (npm run parity, ParityTests)
        .testTarget(name: "MBMCoreTests", dependencies: ["MBMCore"], resources: [.copy("Fixtures")]),
        .testTarget(name: "MBMDesignTests", dependencies: ["MBMDesign"]),
    ]
)
