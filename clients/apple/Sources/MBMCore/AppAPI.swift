// Whether this app and a server fit together (shared/src/appApi.ts, plans/app-kompatibilitaet.md).

/** The level of the server API this app is built for, and how it fits a server's. */
public enum AppAPI {
    /** `info.x-mbm-app-api.level` of the contract this app is built from; a test keeps both the same. */
    public static let level = 1

    public enum Fit: Equatable, Sendable {
        case fits
        /** The server no longer serves this app's level: the app has to be updated. */
        case appOutdated
        /** The app may use what the server does not have yet: it works, but not everything. */
        case serverOlder
    }

    /** How an app of `app` fits a server; a server without a level (before it was introduced) counts as level 0. */
    public static func fit(app: Int = level, server: (level: Int, min: Int)?) -> Fit {
        let server = server ?? (level: 0, min: 0)
        if app < server.min { return .appOutdated }
        if app > server.level { return .serverOlder }
        return .fits
    }
}
