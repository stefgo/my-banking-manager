// Errors of the server API as the apps react to them (server/src/errors.ts, shared/src/errorCodes.ts).

import Foundation

package enum APIError: Error, Equatable, Sendable, LocalizedError {
    /** 401 signed_out: the device was removed or its token is no longer valid. */
    case signedOut
    /** 423 session_locked: no input for the configured time; the password opens it again. */
    case sessionLocked
    /** 423 locked: the server's database is closed until a user signs in with the password. */
    case serverLocked
    /** Any other answer of the server with its code and German text. */
    case server(status: Int, code: String, message: String)
    /** The server could not be reached. */
    case unreachable(String)

    package var errorDescription: String? {
        switch self {
        case .signedOut: "Dieses Gerät ist abgemeldet."
        case .sessionLocked: "Die Sitzung ist gesperrt. Bitte das Passwort eingeben."
        case .serverLocked: "Der Server ist gesperrt."
        case let .server(_, _, message): message
        case let .unreachable(message): "Der Server ist nicht erreichbar. \(message)"
        }
    }

    package var code: String? {
        if case let .server(_, code, _) = self { return code }
        return nil
    }

    /** From an error answer; nil for a success. */
    static func from(status: Int, body: Data?) -> APIError? {
        guard status >= 400 else { return nil }
        struct Body: Decodable {
            let error: String
            let message: String
        }
        let decoded = body.flatMap { try? JSONDecoder().decode(Body.self, from: $0) }
        let code = decoded?.error ?? "http_\(status)"
        switch (status, code) {
        case (401, "signed_out"): return .signedOut
        case (423, "session_locked"): return .sessionLocked
        case (423, _): return .serverLocked
        default: return .server(status: status, code: code, message: decoded?.message ?? "Der Server antwortete mit \(status).")
        }
    }
}
