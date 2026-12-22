// The pairing link the web client shows as a QR code (shared/src/pairing.ts):
// mbm://pair?server=<origin>&token=<device token>

import Foundation

public struct PairingLink: Equatable, Sendable {
    package static let prefix = "mbm://pair"

    package let server: URL
    package let token: String

    public init?(_ text: String) {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.hasPrefix(Self.prefix + "?"), let parts = URLComponents(string: text) else { return nil }
        let items = parts.queryItems ?? []
        guard let serverText = items.first(where: { $0.name == "server" })?.value,
              let token = items.first(where: { $0.name == "token" })?.value, !token.isEmpty,
              let server = Self.origin(serverText)
        else { return nil }
        self.server = server
        self.token = token
    }

    package init(server: URL, token: String) {
        self.server = server
        self.token = token
    }

    /**
     * Whether everything sent to this address, password and bank data included, can be read on the way:
     * HTTP to anything but the own machine (test server, simulator).
     */
    package static func isUnencrypted(_ server: URL) -> Bool {
        guard server.scheme?.lowercased() != "https" else { return false }
        let host = server.host()?.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        return !["localhost", "127.0.0.1", "::1"].contains(host)
    }

    /**
     * The server address as typed or scanned: `https://host[:port]` without a path. Without a scheme
     * HTTPS is meant; HTTP only where it is written out (a test server on the own machine).
     */
    package static func origin(_ text: String) -> URL? {
        var text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !text.contains("://") { text = "https://" + text }
        while text.hasSuffix("/") { text.removeLast() }
        guard let url = URL(string: text), let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = url.host, !host.isEmpty, url.path.isEmpty, url.query == nil
        else { return nil }
        return url
    }
}
