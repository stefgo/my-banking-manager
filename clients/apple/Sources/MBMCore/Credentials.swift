// Server address and device token of the app: only in the keychain, on this device only, and
// readable only after Face ID, Touch ID or the device passcode (plans/ios-app.md). No bank data.
// On request also the password, readable only with Face ID, so that it opens a locked session or a
// locked server without typing (plans/ios-face-id-passwort.md).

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

/** What one unlock of the app opened. */
public struct OpenedCredentials: Equatable, Sendable {
    public var credentials: Credentials
    /** The stored password, if asked for and Face ID gave it. */
    public var password: String?
    /** A password was stored but can no longer be read (Face ID changed); it is deleted now. */
    public var passwordInvalid: Bool

    public init(credentials: Credentials, password: String? = nil, passwordInvalid: Bool = false) {
        self.credentials = credentials
        self.password = password
        self.passwordInvalid = passwordInvalid
    }
}

public protocol CredentialStore: Sendable {
    /** Whether credentials are stored; asks for nothing. */
    func exists() -> Bool
    /**
     * Reads the credentials and, with `withPassword`, the stored password as well, with one Face ID
     * prompt (`reason`). nil: none stored. Without Face ID (device passcode instead) the password
     * stays closed.
     */
    func open(reason: String, withPassword: Bool) async throws -> OpenedCredentials?
    func save(_ credentials: Credentials) throws
    func delete() throws

    /** Whether Face ID (or Touch ID) is set up, so that a password can be kept behind it. */
    func biometryAvailable() -> Bool
    /** Whether a password is stored; asks for nothing. */
    func hasPassword() -> Bool
    /** Reads the password; the system asks for Face ID. nil: none, or no longer readable (then deleted). */
    func loadPassword(reason: String) async throws -> String?
    func savePassword(_ password: String) throws
    func deletePassword() throws
}

extension CredentialStore {
    /** Reads only the credentials. */
    public func load(reason: String) async throws -> Credentials? {
        try await open(reason: reason, withPassword: false)?.credentials
    }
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
    private static let deviceAccount = "device"
    private static let passwordAccount = "password"

    public init(service: String = "de.mbm.device") {
        self.service = service
    }

    private func base(_ account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecUseDataProtectionKeychain as String: true,
        ]
    }

    public func exists() -> Bool {
        present(Self.deviceAccount)
    }

    public func hasPassword() -> Bool {
        present(Self.passwordAccount)
    }

    private func present(_ account: String) -> Bool {
        let context = LAContext()
        context.interactionNotAllowed = true
        var query = base(account)
        query[kSecUseAuthenticationContext as String] = context
        query[kSecReturnAttributes as String] = true
        let status = SecItemCopyMatching(query as CFDictionary, nil)
        // Protected by Face ID: without asking, the keychain answers that it would have to ask
        return status == errSecSuccess || status == errSecInteractionNotAllowed
    }

    public func biometryAvailable() -> Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    }

    public func open(reason: String, withPassword: Bool) async throws -> OpenedCredentials? {
        let device = base(Self.deviceAccount)
        let password = base(Self.passwordAccount)
        // SecItemCopyMatching waits for Face ID: not on the main thread
        let opened = try await Task.detached { () throws -> (Data?, PasswordRead) in
            guard withPassword else { return (try Self.read(device, context: Self.context(reason)), .none) }
            // Face ID once, for both items: the password opens only with Face ID, the token also with
            // the device passcode. Without Face ID (fallback, lockout) the token alone, as before.
            let context = Self.context(reason)
            do {
                _ = try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)
            } catch let error as LAError where [.userCancel, .appCancel, .systemCancel].contains(error.code) {
                throw CredentialError.cancelled
            } catch {
                return (try Self.read(device, context: Self.context(reason)), .none)
            }
            let data = try Self.read(device, context: context)
            return (data, Self.readPassword(password, context: context))
        }.value
        guard let data = opened.0 else { return nil }
        let credentials = try JSONDecoder().decode(Credentials.self, from: data)
        switch opened.1 {
        case .none: return OpenedCredentials(credentials: credentials)
        case let .password(value): return OpenedCredentials(credentials: credentials, password: value)
        case .invalid:
            try? deletePassword()
            return OpenedCredentials(credentials: credentials, passwordInvalid: true)
        }
    }

    public func loadPassword(reason: String) async throws -> String? {
        let password = base(Self.passwordAccount)
        let read = try await Task.detached { () throws -> PasswordRead in
            let context = Self.context(reason)
            var query = password
            query[kSecUseAuthenticationContext as String] = context
            query[kSecReturnData as String] = true
            var result: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            switch status {
            case errSecSuccess:
                guard let data = result as? Data, let value = String(data: data, encoding: .utf8) else { return .invalid }
                return .password(value)
            case errSecItemNotFound: return .invalid
            case errSecUserCanceled, errSecAuthFailed: throw CredentialError.cancelled
            default: throw CredentialError.keychain(status)
            }
        }.value
        switch read {
        case let .password(value): return value
        case .none, .invalid:
            try? deletePassword()
            return nil
        }
    }

    public func save(_ credentials: Credentials) throws {
        try? delete()
        try add(Self.deviceAccount, JSONEncoder().encode(credentials), protection: kSecAttrAccessibleWhenUnlockedThisDeviceOnly, flags: .userPresence)
    }

    public func savePassword(_ password: String) throws {
        try? deletePassword()
        // Only Face ID, not the device passcode; a changed Face ID makes it unreadable
        try add(Self.passwordAccount, Data(password.utf8), protection: kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, flags: .biometryCurrentSet)
    }

    public func delete() throws {
        try remove(Self.deviceAccount)
    }

    public func deletePassword() throws {
        try remove(Self.passwordAccount)
    }

    private func add(_ account: String, _ data: Data, protection: CFString, flags: SecAccessControlCreateFlags) throws {
        var error: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(nil, protection, flags, &error) else {
            throw CredentialError.keychain(errSecParam)
        }
        var query = base(account)
        query[kSecValueData as String] = data
        query[kSecAttrAccessControl as String] = access
        query[kSecAttrSynchronizable as String] = false
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else { throw CredentialError.keychain(status) }
    }

    private func remove(_ account: String) throws {
        let status = SecItemDelete(base(account) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw CredentialError.keychain(status) }
    }

    private enum PasswordRead: Sendable {
        case none
        case password(String)
        case invalid
    }

    private static func context(_ reason: String) -> LAContext {
        let context = LAContext()
        context.localizedReason = reason
        return context
    }

    /** The token item; asks for Face ID or the device passcode unless `context` already did. */
    private static func read(_ query: [String: Any], context: LAContext) throws -> Data? {
        var q = query
        q[kSecUseAuthenticationContext as String] = context
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &result)
        switch status {
        case errSecSuccess: return result as? Data
        case errSecItemNotFound: return nil
        case errSecUserCanceled, errSecAuthFailed: throw CredentialError.cancelled
        default: throw CredentialError.keychain(status)
        }
    }

    /** The password item with a context that already passed Face ID; never asks again. */
    private static func readPassword(_ query: [String: Any], context: LAContext) -> PasswordRead {
        context.interactionNotAllowed = true
        var q = query
        q[kSecUseAuthenticationContext as String] = context
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        switch SecItemCopyMatching(q as CFDictionary, &result) {
        case errSecSuccess:
            guard let data = result as? Data, let value = String(data: data, encoding: .utf8) else { return .invalid }
            return .password(value)
        // Gone, or no longer opened by the current Face ID
        case errSecItemNotFound, errSecAuthFailed: return .invalid
        // Would have to ask once more: leave it closed, the lock screen offers Face ID
        default: return .none
        }
    }
}

/** For tests and previews: keeps the credentials and the password in memory only. */
public final class MemoryStore: CredentialStore, @unchecked Sendable {
    private let lock = NSLock()
    private var stored: Credentials?
    private var password: String?

    public init(_ credentials: Credentials? = nil, password: String? = nil) {
        stored = credentials
        self.password = password
    }

    public func exists() -> Bool { lock.withLock { stored != nil } }
    public func open(reason: String, withPassword: Bool) async throws -> OpenedCredentials? {
        lock.withLock { stored.map { OpenedCredentials(credentials: $0, password: withPassword ? password : nil) } }
    }
    public func save(_ credentials: Credentials) throws { lock.withLock { stored = credentials } }
    public func delete() throws { lock.withLock { stored = nil } }

    public func biometryAvailable() -> Bool { true }
    public func hasPassword() -> Bool { lock.withLock { password != nil } }
    public func loadPassword(reason: String) async throws -> String? { lock.withLock { password } }
    public func savePassword(_ password: String) throws { lock.withLock { self.password = password } }
    public func deletePassword() throws { lock.withLock { password = nil } }
}
