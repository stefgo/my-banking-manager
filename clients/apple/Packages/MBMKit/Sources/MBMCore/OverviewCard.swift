// The cards of the overview with their settings (shared/src/schemas/profile.ts, CARD_CONFIGS). The server
// keeps the settings of a card as a free object; here they have types and the defaults of the web client.

import Foundation

package struct OverviewCard: Identifiable, Equatable, Sendable {
    package enum Content: Equatable, Sendable {
        /** `days`: how far the line goes back, 30 or 90. */
        case balance(days: Int, forecast: Bool)
        case recent(count: Int, filter: BookingFilter)
        case groups(GroupCardConfig)
        case cashflow(ListPeriod)
        case upcoming(days: Int, count: Int)
        /** `categoryId` nil: the bookings without a category. */
        case category(ListPeriod, categoryId: Int?)
        case dates(days: Int, count: Int)
    }

    package let id: Int
    package let position: Int
    /** The own title; nil without one. */
    package let title: String?
    /** The accounts it is about; the card "Kontogruppen" has its own choice. */
    package let scope: AccountScope
    package let content: Content

    /** nil for a kind of card the server added after this app was built. */
    init?(id: Int, position: Int, kind: String, title: String?, settings: CardSettings) {
        let content: Content
        switch kind {
        case "balance": content = .balance(days: settings.int("days") == 90 ? 90 : 30, forecast: settings.bool("forecast") ?? true)
        case "recent":
            content = .recent(count: settings.int("count") ?? 8, filter: BookingFilter(category: settings.int("categoryId").map { .id($0) }, pendingOnly: settings.bool("pendingOnly") ?? false))
        case "groups":
            content = .groups(GroupCardConfig(
                groupIds: settings.ints("groupIds"),
                rootGroupId: settings.int("rootGroupId"),
                depth: settings.int("depth") ?? 3,
                empty: settings.string("empty").flatMap(GroupFilter.init) ?? .show,
                closed: settings.string("closed").flatMap(GroupFilter.init) ?? .show
            ))
        case "cashflow": content = .cashflow(ListPeriod(card: settings.string("period")))
        case "upcoming": content = .upcoming(days: settings.int("days") ?? 30, count: settings.int("count") ?? 5)
        case "category": content = .category(ListPeriod(card: settings.string("period")), categoryId: settings.int("categoryId"))
        case "dates": content = .dates(days: settings.int("days") ?? 90, count: settings.int("count") ?? 5)
        default: return nil
        }
        self.id = id
        self.position = position
        self.title = title.flatMap { $0.isEmpty ? nil : $0 }
        scope = AccountScope(query: settings.string("scope") ?? "all")
        self.content = content
    }

    /** The kinds above, for the test that no kind of the contract is missing. */
    static let kinds = ["balance", "recent", "groups", "cashflow", "upcoming", "category", "dates"]

    package var defaultTitle: String {
        switch content {
        case .balance: "Saldo mit Verlauf"
        case .recent: "Letzte Umsätze"
        case .groups: "Kontogruppen"
        case .cashflow: "Eingänge und Ausgaben"
        case .upcoming: "Demnächst"
        case .category: "Kategorie im Monat"
        case .dates: "Termine"
        }
    }

    /** The bookings the card adds up or shows, for the list it opens (web client: search of `show`). */
    package func bookings(in scope: AccountScope) -> BookingsTarget {
        switch content {
        case let .recent(_, filter): BookingsTarget(scope: scope, period: .all, filter: filter)
        case let .cashflow(period): BookingsTarget(scope: scope, period: period, filter: BookingFilter(reportableOnly: true))
        case let .category(period, id): BookingsTarget(scope: scope, period: period, filter: BookingFilter(category: id.map { .id($0) } ?? .uncategorized))
        case .balance, .groups, .upcoming, .dates: BookingsTarget(scope: scope)
        }
    }
}

/** Reads the free settings of a card; a value of another type counts as missing. */
struct CardSettings {
    let values: [String: any Sendable]

    func string(_ key: String) -> String? { values[key] as? String }
    func bool(_ key: String) -> Bool? { values[key] as? Bool }
    func int(_ key: String) -> Int? { values[key].flatMap(Self.int) }
    /** A list of ids; nil when the value is null or missing. */
    func ints(_ key: String) -> [Int]? { (values[key] as? [(any Sendable)?])?.compactMap { $0.flatMap(Self.int) } }

    private static func int(_ value: any Sendable) -> Int? { (value as? Int) ?? (value as? Double).map { Int($0) } }
}
