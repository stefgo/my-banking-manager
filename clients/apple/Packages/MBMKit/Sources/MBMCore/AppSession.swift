// Sign-in, locks and connection of the app (plans/ios-app.md): pairing with a device token, the
// app lock with Face ID, the session and server locks of the server, the event connection. On request
// a password behind Face ID opens those locks without typing.

import Foundation
import Observation

@MainActor
@Observable
public final class AppSession {
    package enum Phase: Equatable, Sendable {
        /** Looks whether credentials are stored. */
        case starting
        /** No device token yet: pair with the web client or sign in with the password. */
        case unpaired
        /** Credentials stored; Face ID opens them. */
        case appLocked
        case connecting
        /** The server's database is closed: the password opens it. */
        case serverLocked
        /** The session locked after inactivity: the password opens it. */
        case sessionLocked
        /** The device was signed out: sign in again or pair anew. */
        case signedOut
        case ready
        /** The server could not be reached or answered with an error. */
        case failed(String)
        /** The server no longer serves this app (AppAPI): it has to be updated. */
        case appOutdated
    }

    package enum UnlockOutcome: Equatable, Sendable {
        case done
        case codeRequired
    }

    /** After this time in the background the app locks again (Face ID); shorter, it goes on. */
    package static let backgroundGrace: TimeInterval = 60

    package private(set) var phase: Phase = .starting
    package private(set) var me: Me?
    package private(set) var connected = false
    /** Version of the server, from its status. */
    package private(set) var serverVersion: String?
    /** The server is older than this app (AppAPI): it works, but not everything may. */
    package private(set) var serverOlder = false
    public let data = BankData()
    /** Datenschutz-Knopf: all amounts as dots. */
    public var amountsHidden = false

    /** A password is stored behind Face ID and opens a locked session or a locked server. */
    package private(set) var passwordUnlock = false
    /** For the lock screen: why the stored password did not open it (changed, Face ID changed). */
    package private(set) var unlockNotice: String?

    package var userName: String? { me?.name ?? credentials?.userName }
    /** Whether Face ID is set up, so that the password can be kept behind it. */
    package var biometryAvailable: Bool { store.biometryAvailable() }
    package var serverHost: String? { credentials?.server.host() }
    package var service: MBMService? { serviceRef }

    @ObservationIgnored private let store: CredentialStore
    @ObservationIgnored private let deviceName: String
    @ObservationIgnored private let deviceClass: DeviceClass
    @ObservationIgnored private var credentials: Credentials?
    @ObservationIgnored private var serviceRef: MBMService?
    @ObservationIgnored private var events: EventConnection?
    @ObservationIgnored private var eventTask: Task<Void, Never>?
    @ObservationIgnored private var backgroundSince: Date?
    @ObservationIgnored private var appliedStartSettings = false
    @ObservationIgnored private var lastActivity = Date.distantPast
    /** The password Face ID gave with the token: used once while connecting, then forgotten. */
    @ObservationIgnored private var pendingPassword: String?
    /** Face ID was just asked for the password: the lock screen does not ask again right away. */
    @ObservationIgnored private var passwordTried = false

    /** The app gives what depends on the platform: its keychain, the name of the device and its class. */
    public init(store: CredentialStore, deviceName: String, deviceClass: DeviceClass = .ios) {
        self.store = store
        self.deviceName = deviceName
        self.deviceClass = deviceClass
        data.onError = { [weak self] error in self?.handle(error) }
    }

    // ---------- Start and app lock ----------

    public func start() {
        passwordUnlock = store.hasPassword()
        phase = store.exists() ? .appLocked : .unpaired
    }

    /**
     * Face ID (or the device passcode) opens the stored credentials, and with one prompt the stored
     * password as well; then the app connects.
     */
    package func unlockApp() async {
        do {
            passwordUnlock = store.hasPassword()
            guard let opened = try await store.open(reason: "MBM entsperren", withPassword: passwordUnlock) else {
                phase = .unpaired
                return
            }
            credentials = opened.credentials
            passwordTried = passwordUnlock
            pendingPassword = opened.password
            if opened.passwordInvalid { passwordLost("\(Biometry.name) hat sich geändert. Gib das Passwort einmal neu ein, um wieder mit \(Biometry.name) zu entsperren.") }
            await connect()
            pendingPassword = nil
        } catch CredentialError.cancelled {
            phase = .appLocked
        } catch {
            phase = .failed(error.localizedDescription)
        }
    }

    /** Locks the app: forgets token and data until Face ID opens them again. */
    package func lockApp() {
        stopEvents()
        data.clear()
        data.service = nil
        serviceRef = nil
        credentials = nil
        me = nil
        appliedStartSettings = false
        pendingPassword = nil
        passwordTried = false
        unlockNotice = nil
        passwordUnlock = store.hasPassword()
        phase = store.exists() ? .appLocked : .unpaired
    }

    // ---------- Pairing and signing in ----------

    /** Pairs with a link from the web client: gets this device's token for the code and keeps it in the keychain. */
    public func pair(_ link: PairingLink) async throws {
        let stored: Credentials
        switch link.secret {
        case let .code(code):
            let (user, token) = try await MBMService(server: link.server, token: nil, deviceClass: deviceClass).pair(code: code)
            stored = Credentials(server: link.server, token: token, userName: user.name)
        case let .token(token):
            let me = try await MBMService(server: link.server, token: token, deviceClass: deviceClass).me()
            stored = Credentials(server: link.server, token: token, userName: me.name)
        }
        try store.save(stored)
        credentials = stored
        await connect()
    }

    /**
     * Signs in with name, password and code: the server gives the app a device token of its own
     * (its client is the device class). For a new installation, or after the device was signed out.
     */
    package func signIn(server: URL, name: String, password: String, code: String?, remember: Bool = false) async throws -> UnlockOutcome {
        let service = MBMService(server: server, token: nil, deviceClass: deviceClass)
        switch try await service.login(name: name, password: password, code: code, deviceName: deviceName) {
        case .codeRequired: return .codeRequired
        case .totpSetup: throw APIError.server(status: 409, code: "totp_setup", message: "Richte zuerst im Web-Client den zweiten Faktor ein.")
        case let .ok(me, token):
            guard let token else { throw APIError.server(status: 500, code: "no_token", message: "Der Server gab kein Geräte-Token zurück.") }
            let stored = Credentials(server: server, token: token, userName: me.name)
            try store.save(stored)
            credentials = stored
            if remember { try rememberPassword(password) }
            await connect()
            return .done
        }
    }

    /**
     * Opens a locked session or a locked server with the password of the signed-in user. With
     * `remember` the password is kept behind Face ID afterwards.
     */
    package func unlock(password: String, code: String? = nil, remember: Bool = false) async throws -> UnlockOutcome {
        guard credentials != nil, userName != nil else {
            phase = .unpaired
            return .done
        }
        guard try await checkPassword(password, code: code) else { return .codeRequired }
        unlockNotice = nil
        if remember { try rememberPassword(password) }
        await connect()
        return .done
    }

    /** Sends the password with this device's token; false: the server wants the TOTP code. */
    private func checkPassword(_ password: String, code: String?) async throws -> Bool {
        guard let credentials, let name = userName else { throw CredentialError.cancelled }
        let service = MBMService(server: credentials.server, token: credentials.token, deviceClass: deviceClass)
        switch try await service.login(name: name, password: password, code: code, deviceName: deviceName) {
        case .codeRequired: return false
        case .totpSetup: throw APIError.server(status: 409, code: "totp_setup", message: "Richte zuerst im Web-Client den zweiten Faktor ein.")
        case let .ok(_, token):
            if let token {
                // The old session was gone: the server started a new one for this device
                var renewed = credentials
                renewed.token = token
                try store.save(renewed)
                self.credentials = renewed
            }
            return true
        }
    }

    // ---------- Password behind Face ID ----------

    /** Checks the password with the server and keeps it behind Face ID. */
    package func enablePasswordUnlock(password: String) async throws {
        guard try await checkPassword(password, code: nil) else {
            throw APIError.server(status: 409, code: "code_required", message: "Der Server verlangt einen Code. Melde dich mit Passwort und Code neu an.")
        }
        try rememberPassword(password)
    }

    package func disablePasswordUnlock() {
        try? store.deletePassword()
        passwordUnlock = false
    }

    private func rememberPassword(_ password: String) throws {
        try store.savePassword(password)
        passwordUnlock = true
        unlockNotice = nil
    }

    private func passwordLost(_ notice: String) {
        try? store.deletePassword()
        passwordUnlock = false
        unlockNotice = notice
    }

    /**
     * Enters the stored password again for this session, which the server asks for before a transfer.
     * false: none is stored, Face ID was cancelled, or it no longer fits; then the user types it.
     */
    package func confirmWithStoredPassword(reason: String) async throws -> Bool {
        guard passwordUnlock, let service = serviceRef else { return false }
        do {
            guard let password = try await store.loadPassword(reason: reason) else {
                passwordLost("\(Biometry.name) hat sich geändert. Gib das Passwort einmal neu ein, um wieder mit \(Biometry.name) zu entsperren.")
                return false
            }
            try await service.confirmPassword(password)
            return true
        } catch CredentialError.cancelled {
            return false
        } catch let error as APIError where error.code == "wrong_password" {
            // Deleted at once, so that it never counts towards the server's limit of failures again
            passwordLost("Das gespeicherte Passwort stimmt nicht mehr. Bitte gib es neu ein.")
            return false
        }
    }

    /**
     * The lock screen's Face ID: reads the stored password and opens the lock with it. With `auto`
     * (the screen just appeared) nothing happens when the unlock of the app has just tried it.
     */
    package func unlockWithStoredPassword(auto: Bool = false) async {
        guard passwordUnlock, phase == .sessionLocked || phase == .serverLocked else { return }
        if auto, passwordTried { return }
        passwordTried = true
        do {
            guard let password = try await store.loadPassword(reason: "MBM entsperren") else {
                passwordLost("\(Biometry.name) hat sich geändert. Gib das Passwort einmal neu ein, um wieder mit \(Biometry.name) zu entsperren.")
                return
            }
            await openLock(with: password)
        } catch CredentialError.cancelled {
            return
        } catch {
            unlockNotice = error.localizedDescription
        }
    }

    /**
     * One try with the stored password; true when the lock is open. A wrong password (changed in
     * the web client) is deleted at once, so that it never counts towards the server's limit of
     * failures, after which it signs the device out.
     */
    @discardableResult
    private func openLock(with password: String) async -> Bool {
        let lock = phase
        do {
            guard try await checkPassword(password, code: nil) else {
                phase = lock
                return false
            }
            unlockNotice = nil
            await connect()
            return true
        } catch let APIError.server(_, code, _) where code == "wrong_login" {
            passwordLost("Das gespeicherte Passwort stimmt nicht mehr. Bitte gib es neu ein.")
        } catch {
            unlockNotice = error.localizedDescription
        }
        phase = lock
        return false
    }

    /** Signs this device out at the server and forgets the token. */
    package func unpair() async {
        if let service = serviceRef { try? await service.logout() }
        stopEvents()
        try? store.delete()
        try? store.deletePassword()
        credentials = nil
        lockApp()
        data.forget()
        phase = .unpaired
    }

    /** Forgets the token without asking the server (the device is signed out there anyway). */
    package func forget() {
        try? store.delete()
        try? store.deletePassword()
        lockApp()
        data.forget()
        phase = .unpaired
    }

    package func retry() async {
        if credentials == nil { await unlockApp() } else { await connect() }
    }

    // ---------- Connection ----------

    /**
     * Runs in a task of the session's own: the call usually comes from a view's `.task` or button,
     * and the phase change takes that view away, which would cancel the requests half way.
     */
    func connect() async {
        let task = Task { await connectNow() }
        await task.value
    }

    private func connectNow() async {
        guard let credentials else { return }
        phase = .connecting
        let service = MBMService(server: credentials.server, token: credentials.token, deviceClass: deviceClass)
        serviceRef = service
        data.service = service
        do {
            let status = try await service.status()
            serverVersion = status.version
            switch AppAPI.fit(server: status.appApi.map { (level: $0.level, min: $0.min) }) {
            case .appOutdated:
                phase = .appOutdated
                return
            case .serverOlder: serverOlder = true
            case .fits: serverOlder = false
            }
            if status.state.known == .setup {
                phase = .failed("Der Server ist noch nicht eingerichtet. Richte ihn im Web-Client ein.")
                return
            }
            if status.state.known == .locked {
                enterLock(.serverLocked)
                await openWithPendingPassword()
                return
            }
            let me = try await service.me()
            self.me = me
            if me.sessionLocked {
                enterLock(.sessionLocked)
                await openWithPendingPassword()
                return
            }
            await data.reloadAll()
            applyStartSettings()
            if case .connecting = phase {
                phase = .ready
                passwordTried = false
            }
            listen(credentials)
        } catch {
            handle(error)
        }
    }

    /** The password from the unlock of the app, once: opens the lock it just ran into. */
    private func openWithPendingPassword() async {
        guard let password = pendingPassword else { return }
        pendingPassword = nil
        await openLock(with: password)
    }

    private func applyStartSettings() {
        guard !appliedStartSettings, let settings = data.profile?.settings else { return }
        appliedStartSettings = true
        amountsHidden = settings.hideAmountsOnStart
    }

    private func listen(_ credentials: Credentials) {
        stopEvents()
        let connection = EventConnection(server: credentials.server, token: credentials.token)
        events = connection
        eventTask = Task { [weak self] in
            var first = true
            for await event in connection.events() {
                guard let self else { return }
                if event == .connected {
                    // After a break, whatever changed meanwhile
                    if !first { await self.data.reloadAll() }
                    first = false
                }
                await self.receive(event)
            }
        }
    }

    private func stopEvents() {
        eventTask?.cancel()
        eventTask = nil
        if let events { Task { await events.stop() } }
        events = nil
        connected = false
    }

    func receive(_ event: ServerEvent) async {
        switch event {
        case .connected: connected = true
        case .disconnected: connected = false
        case let .changed(topics): await data.reload(Set(topics))
        case .profile: await data.reload([], profile: true)
        case let .sync(runs): data.setRuns(runs)
        case .locked: enterLock(.serverLocked)
        case .sessionLocked: enterLock(.sessionLocked)
        case .signedOut: enterLock(.signedOut)
        }
    }

    /** A lock of the session or the server, or the end of the session: the bank data leave the memory. */
    private func enterLock(_ lock: Phase) {
        stopEvents()
        data.clear()
        phase = lock
    }

    /** What every view does with an error of the server: locks lead to their screens. */
    package func handle(_ error: Error) {
        switch error {
        case APIError.sessionLocked: enterLock(.sessionLocked)
        case APIError.serverLocked: enterLock(.serverLocked)
        case APIError.signedOut: enterLock(.signedOut)
        default:
            if phase == .connecting { phase = .failed(error.localizedDescription) }
        }
    }

    // ---------- Activity and background ----------

    /** The user touched the app: keeps the session from locking (reported at most once a minute). */
    public func userActive(now: Date = Date()) {
        guard phase == .ready, now.timeIntervalSince(lastActivity) >= EventConnection.activityInterval else { return }
        lastActivity = now
        if let events { Task { await events.reportActivity(now: now) } }
    }

    public func enteredBackground(now: Date = Date()) {
        backgroundSince = now
    }

    public func becameActive(now: Date = Date()) async {
        defer { backgroundSince = nil }
        guard let since = backgroundSince else { return }
        switch phase {
        case .starting, .unpaired, .appLocked:
            return
        default:
            if now.timeIntervalSince(since) > Self.backgroundGrace {
                lockApp()
            } else if phase == .ready, !connected, let credentials {
                await data.reloadAll()
                listen(credentials)
            }
        }
    }
}
