// The event WebSocket /api/events (shared/src/events.ts, server/src/http/events.ts): what changed,
// fetch progress, locks. Reconnects after a break; tells the server about input of the user, which
// keeps the session from locking after inactivity.

import Foundation
internal import MBMAPI

package enum ServerEvent: Sendable, Equatable {
    case connected
    case disconnected
    case changed([Topic])
    case profile
    case sync([SyncRun])
    /** The server locked its database. */
    case locked
    /** This session locked after inactivity. */
    case sessionLocked
    /** This device was signed out. */
    case signedOut
}

/** Close codes of server/src/http/events.ts. */
enum CloseCode {
    static let signedOut = 4401
    static let sessionLocked = 4403
    static let locked = 4423
}

struct EventMessage: Decodable {
    let type: String
    let topics: [String]?
    let runs: [Components.Schemas.SyncRun]?

    var event: ServerEvent? {
        switch type {
        case "changed": .changed((topics ?? []).compactMap(Topic.init(rawValue:)))
        case "profile": .profile
        case "sync": .sync((runs ?? []).map(SyncRun.init))
        case "locked": .locked
        case "session_locked": .sessionLocked
        case "signed_out": .signedOut
        default: nil
        }
    }
}

package actor EventConnection {
    private let url: URL
    private let token: String
    private let session: URLSession
    private var task: URLSessionWebSocketTask?
    private var lastActivity: Date = .distantPast
    private var stopped = false

    /** Input is reported at most this often, as the browser does. */
    static let activityInterval: TimeInterval = 60

    package init(server: URL, token: String) {
        var parts = URLComponents(url: server, resolvingAgainstBaseURL: false)!
        parts.scheme = server.scheme == "http" ? "ws" : "wss"
        parts.path = "/api/events"
        url = parts.url!
        self.token = token
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        session = URLSession(configuration: configuration)
    }

    /** The events until `stop()` or until the server ends the session; reconnects in between. */
    package nonisolated func events() -> AsyncStream<ServerEvent> {
        AsyncStream { continuation in
            let runner = Task { await self.run(continuation) }
            continuation.onTermination = { _ in
                runner.cancel()
                Task { await self.stop() }
            }
        }
    }

    package func stop() {
        stopped = true
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    /** The user gave input; sent at most once a minute. */
    package func reportActivity(now: Date = Date()) async {
        guard let task, now.timeIntervalSince(lastActivity) >= Self.activityInterval else { return }
        lastActivity = now
        try? await task.send(.string(#"{"type":"active"}"#))
    }

    private func run(_ continuation: AsyncStream<ServerEvent>.Continuation) async {
        let delays: [UInt64] = [1, 2, 5, 10, 30]
        var attempt = 0
        while !stopped && !Task.isCancelled {
            var request = URLRequest(url: url)
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            let task = session.webSocketTask(with: request)
            self.task = task
            task.resume()
            var ended = false
            do {
                // The server sends nothing on its own after the upgrade; a ping shows the connection stands
                try await ping(task)
                attempt = 0
                lastActivity = .distantPast
                continuation.yield(.connected)
                while !Task.isCancelled {
                    let message = try await task.receive()
                    if case let .string(text) = message,
                       let event = try? JSONDecoder().decode(EventMessage.self, from: Data(text.utf8)).event {
                        continuation.yield(event)
                        if event == .locked || event == .sessionLocked || event == .signedOut {
                            ended = true
                            break
                        }
                    }
                }
            } catch {
                // Closed by the server with a reason, or the connection broke
            }
            if ended {
                stopped = true
            } else {
                switch task.closeCode.rawValue {
                case CloseCode.signedOut: continuation.yield(.signedOut); stopped = true
                case CloseCode.sessionLocked: continuation.yield(.sessionLocked); stopped = true
                case CloseCode.locked: continuation.yield(.locked); stopped = true
                default: break
                }
            }
            if stopped || Task.isCancelled { break }
            continuation.yield(.disconnected)
            let delay = delays[min(attempt, delays.count - 1)]
            attempt += 1
            try? await Task.sleep(nanoseconds: delay * 1_000_000_000)
        }
        self.task?.cancel(with: .goingAway, reason: nil)
        self.task = nil
        continuation.finish()
    }

    private func ping(_ task: URLSessionWebSocketTask) async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            task.sendPing { error in
                if let error { done.resume(throwing: error) } else { done.resume() }
            }
        }
    }
}
