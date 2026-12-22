// swift-tools-version: 6.2
// MBMCore: what the iOS app and the macOS client (M6) share — API client generated from
// contracts/server-api.yaml, sign-in with a device token, events, formatting (plans/ios-app.md).

import PackageDescription

let package = Package(
    name: "MBM",
    defaultLocalization: "de",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [
        .library(name: "MBMCore", targets: ["MBMCore"]),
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
        // Fixtures/parity: what the web client returns for invented inputs (npm run parity, ParityTests)
        .testTarget(name: "MBMCoreTests", dependencies: ["MBMCore"], resources: [.copy("Fixtures")]),
    ]
)
