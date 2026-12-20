// Server address and device token of the app: only in the keychain, on this device only, and
// readable only after Face ID, Touch ID or the device passcode (plans/ios-app.md). No bank data.

import Foundation
import LocalAuthentication
import Security

public struct Credentials: Codable, Equatable, Sendable {
    public var server: URL
    public var token: String
    /** The signed-in user's name, so that unlocking needs only the password. */
    public var userName: String?

    public init(server: URL, token: String, userName: String? = nil) {
        self.server = server
        self.token = token
        self.userName = userName
    }
}

public protocol CredentialStore: Sendable {
    /** Whether credentials are stored; asks for nothing. */
    func exists() -> Bool
    /** Reads them; the system asks for Face ID with `reason`. nil: none stored. */
    func load(reason: String) async throws -> Credentials?
    func save(_ credentials: Credentials) throws
    func delete() throws
}

public enum CredentialError: Error, LocalizedError, Equatable {
    case cancelled
    case keychain(OSStatus)

    public var errorDescription: String? {
        switch self {
        case .cancelled: "Entsperren abgebrochen."
        case let .keychain(status): "Der Schlüsselbund meldet einen Fehler (\(status)). Ist auf dem Gerät ein Code gesetzt?"
        }
    }
}

public final class KeychainStore: CredentialStore {
    private let service: String
    private let account = "device"

    public init(service: String = "de.mbm.device") {
        self.service = service
    }

    private var base: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecUseDataProtectionKeychain as String: true,
        ]
    }

    public func exists() -> Bool {
        let context = LAContext()
        context.interactionNotAllowed = true
        var query = base
        query[kSecUseAuthenticationContext as String] = context
        query[kSecReturnAttributes as String] = true
        let status = SecItemCopyMatching(query as CFDictionary, nil)
        // Protected by Face ID: without asking, the keychain answers that it would have to ask
        return status == errSecSuccess || status == errSecInteractionNotAllowed
    }

    public func load(reason: String) async throws -> Credentials? {
        let query = base
        // SecItemCopyMatching waits for Face ID: not on the main thread
        return try await Task.detached {
            let context = LAContext()
            context.localizedReason = reason
            var q = query
            q[kSecUseAuthenticationContext as String] = context
            q[kSecReturnData as String] = true
            var result: CFTypeRef?
            let status = SecItemCopyMatching(q as CFDictionary, &result)
            switch status {
            case errSecSuccess:
                guard let data = result as? Data else { return nil }
                return try JSONDecoder().decode(Credentials.self, from: data)
            case errSecItemNotFound: return nil
            case errSecUserCanceled, errSecAuthFailed: throw CredentialError.cancelled
            default: throw CredentialError.keychain(status)
            }
        }.value
    }

    public func save(_ credentials: Credentials) throws {
        try? delete()
        var error: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .userPresence, &error) else {
            throw CredentialError.keychain(errSecParam)
        }
        var query = base
        query[kSecValueData as String] = try JSONEncoder().encode(credentials)
        query[kSecAttrAccessControl as String] = access
        query[kSecAttrSynchronizable as String] = false
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else { throw CredentialError.keychain(status) }
    }

    public func delete() throws {
        let status = SecItemDelete(base as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw CredentialError.keychain(status) }
    }
}

/** For tests and previews: keeps the credentials in memory only. */
public final class MemoryStore: CredentialStore, @unchecked Sendable {
    private let lock = NSLock()
    private var stored: Credentials?

    public init(_ credentials: Credentials? = nil) {
        stored = credentials
    }

    public func exists() -> Bool { lock.withLock { stored != nil } }
    public func load(reason: String) async throws -> Credentials? { lock.withLock { stored } }
    public func save(_ credentials: Credentials) throws { lock.withLock { stored = credentials } }
    public func delete() throws { lock.withLock { stored = nil } }
}
