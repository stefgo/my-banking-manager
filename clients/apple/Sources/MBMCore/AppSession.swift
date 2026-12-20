// Sign-in, locks and connection of the app (plans/ios-app.md): pairing with a device token, the
// app lock with Face ID, the session and server locks of the server, the event connection.

import Foundation
import Observation

@MainActor
@Observable
public final class AppSession {
    public enum Phase: Equatable, Sendable {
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
    }

    public enum UnlockOutcome: Equatable, Sendable {
        case done
        case codeRequired
    }

    /** After this time in the background the app locks again (Face ID); shorter, it goes on. */
    public static let backgroundGrace: TimeInterval = 60

    public private(set) var phase: Phase = .starting
    public private(set) var me: Me?
    public private(set) var connected = false
    public let data = BankData()
    /** Datenschutz-Knopf: all amounts as dots. */
    public var amountsHidden = false

    public var userName: String? { me?.name ?? credentials?.userName }
    public var serverHost: String? { credentials?.server.host() }
    public var service: MBMService? { serviceRef }

    @ObservationIgnored private let store: CredentialStore
    @ObservationIgnored private let deviceName: String
    @ObservationIgnored private var credentials: Credentials?
    @ObservationIgnored private var serviceRef: MBMService?
    @ObservationIgnored private var events: EventConnection?
    @ObservationIgnored private var eventTask: Task<Void, Never>?
    @ObservationIgnored private var backgroundSince: Date?
    @ObservationIgnored private var appliedStartSettings = false
    @ObservationIgnored private var lastActivity = Date.distantPast

    public init(store: CredentialStore, deviceName: String) {
        self.store = store
        self.deviceName = deviceName
        data.onError = { [weak self] error in self?.handle(error) }
    }

    // ---------- Start and app lock ----------

    public func start() {
        phase = store.exists() ? .appLocked : .unpaired
    }

    /** Face ID (or the device passcode) opens the stored credentials; then the app connects. */
    public func unlockApp() async {
        do {
            guard let stored = try await store.load(reason: "MBM entsperren") else {
                phase = .unpaired
                return
            }
            credentials = stored
            await connect()
        } catch CredentialError.cancelled {
            phase = .appLocked
        } catch {
            phase = .failed(error.localizedDescription)
        }
    }

    /** Locks the app: forgets token and data until Face ID opens them again. */
    public func lockApp() {
        stopEvents()
        data.clear()
        data.service = nil
        serviceRef = nil
        credentials = nil
        me = nil
        appliedStartSettings = false
        phase = store.exists() ? .appLocked : .unpaired
    }

    // ---------- Pairing and signing in ----------

    /** Pairs with a link from the web client: checks the token, keeps it in the keychain. */
    public func pair(_ link: PairingLink) async throws {
        let service = MBMService(server: link.server, token: link.token)
        let me = try await service.me()
        let stored = Credentials(server: link.server, token: link.token, userName: me.name)
        try store.save(stored)
        credentials = stored
        await connect()
    }

    /**
     * Signs in with name, password and code: the server gives the app a device token of its own
     * (client `ios`). For a new installation, or after the device was signed out.
     */
    public func signIn(server: URL, name: String, password: String, code: String?) async throws -> UnlockOutcome {
        let service = MBMService(server: server, token: nil)
        switch try await service.login(name: name, password: password, code: code, deviceName: deviceName) {
        case .codeRequired: return .codeRequired
        case .totpSetup: throw APIError.server(status: 409, code: "totp_setup", message: "Richte zuerst im Web-Client den zweiten Faktor ein.")
        case let .ok(me, token):
            guard let token else { throw APIError.server(status: 500, code: "no_token", message: "Der Server gab kein Geräte-Token zurück.") }
            let stored = Credentials(server: server, token: token, userName: me.name)
            try store.save(stored)
            credentials = stored
            await connect()
            return .done
        }
    }

    /** Opens a locked session or a locked server with the password of the signed-in user. */
    public func unlock(password: String, code: String? = nil) async throws -> UnlockOutcome {
        guard let credentials, let name = userName else {
            phase = .unpaired
            return .done
        }
        let service = MBMService(server: credentials.server, token: credentials.token)
        switch try await service.login(name: name, password: password, code: code, deviceName: deviceName) {
        case .codeRequired: return .codeRequired
        case .totpSetup: throw APIError.server(status: 409, code: "totp_setup", message: "Richte zuerst im Web-Client den zweiten Faktor ein.")
        case let .ok(_, token):
            if let token {
                // The old session was gone: the server started a new one for this device
                var renewed = credentials
                renewed.token = token
                try store.save(renewed)
                self.credentials = renewed
            }
            await connect()
            return .done
        }
    }

    /** Signs this device out at the server and forgets the token. */
    public func unpair() async {
        if let service = serviceRef { try? await service.logout() }
        stopEvents()
        try? store.delete()
        credentials = nil
        lockApp()
        phase = .unpaired
    }

    /** Forgets the token without asking the server (the device is signed out there anyway). */
    public func forget() {
        try? store.delete()
        lockApp()
        phase = .unpaired
    }

    public func retry() async {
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
        let service = MBMService(server: credentials.server, token: credentials.token)
        serviceRef = service
        data.service = service
        do {
            let status = try await service.status()
            if status.state == .setup {
                phase = .failed("Der Server ist noch nicht eingerichtet. Richte ihn im Web-Client ein.")
                return
            }
            if status.state == .locked {
                phase = .serverLocked
                return
            }
            let me = try await service.me()
            self.me = me
            if me.sessionLocked {
                phase = .sessionLocked
                return
            }
            await data.reloadAll()
            applyStartSettings()
            if case .connecting = phase { phase = .ready }
            listen(credentials)
        } catch {
            handle(error)
        }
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

    private func enterLock(_ lock: Phase) {
        stopEvents()
        phase = lock
    }

    /** What every view does with an error of the server: locks lead to their screens. */
    public func handle(_ error: Error) {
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
