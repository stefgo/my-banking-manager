// What a list of bookings shows: its accounts, its period and its filters (web client: TxSearch).

import Foundation

/**
 Periods of the list. The raw values are ranges of the server (TxRange), so that the balance chart asks
 for the same days.
 */
public enum ListPeriod: String, CaseIterable, Identifiable, Sendable {
    case month, lastMonth = "last", days30 = "30", days90 = "90", year = "365", all

    /** The setting `period` of an overview card (shared/src/schemas/profile.ts, CardPeriod). */
    package init(card: String?) {
        switch card {
        case "lastMonth": self = .lastMonth
        case "30": self = .days30
        case "90": self = .days90
        case "365": self = .year
        default: self = .month
        }
    }

    public var id: String { rawValue }

    package var label: String {
        switch self {
        case .month: "Dieser Monat"
        case .lastMonth: "Letzter Monat"
        case .days30: "Letzte 30 Tage"
        case .days90: "Letzte 90 Tage"
        case .year: "Letzte 12 Monate"
        case .all: "Alle"
        }
    }

    /** "Letzter …": pending bookings dated after today do not belong to it. */
    package var looksBack: Bool {
        switch self {
        case .lastMonth, .days30, .days90, .year: true
        case .month, .all: false
        }
    }

    /** Over twelve months and more, the balance chart shows months instead of days. */
    package var grouping: SeriesGrouping {
        switch self {
        case .month, .lastMonth, .days30, .days90: .day
        case .year, .all: .month
        }
    }

    /** First and last day, as the server counts them (rangeBounds); nil is open. */
    package func bounds(today: String = Day.today()) -> (from: String?, to: String?) {
        switch self {
        case .month: return (Day.monthStart(today), nil)
        case .lastMonth:
            let last = Day.adding(days: -1, to: Day.monthStart(today))
            return (Day.monthStart(last), last)
        case .days30: return (Day.adding(days: -29, to: today), nil)
        case .days90: return (Day.adding(days: -89, to: today), nil)
        case .year: return (Day.adding(days: -364, to: today), nil)
        case .all: return (nil, nil)
        }
    }

    /** First and last day for figures, which end today. */
    package func figureDays(today: String = Day.today()) -> (from: String, to: String) {
        let bounds = bounds(today: today)
        return (bounds.from ?? today, bounds.to ?? today)
    }
}

/** What narrows a list of bookings besides its accounts, its period and the search. */
public struct BookingFilter: Hashable, Sendable {
    public enum Category: Hashable, Sendable {
        /** With its subcategories. */
        case id(Int)
        case uncategorized
    }

    public enum Direction: Hashable, Sendable { case income, expenses }

    package var category: Category?
    package var direction: Direction?
    /** Only bookings that count in figures: no returns, no own transfers. */
    package var reportableOnly: Bool
    package var pendingOnly: Bool

    public init(category: Category? = nil, direction: Direction? = nil, reportableOnly: Bool = false, pendingOnly: Bool = false) {
        self.category = category
        self.direction = direction
        self.reportableOnly = reportableOnly
        self.pendingOnly = pendingOnly
    }

    package var isActive: Bool { self != BookingFilter() }
}

/** A list of bookings to open. Without a period of its own it shows the one the user chose last. */
public struct BookingsTarget: Hashable, Sendable {
    package let scope: AccountScope
    package let period: ListPeriod?
    package let filter: BookingFilter
    /** Search the list starts with, in the search syntax of the web client. */
    package let search: String

    public init(scope: AccountScope, period: ListPeriod? = nil, filter: BookingFilter = BookingFilter(), search: String = "") {
        self.scope = scope
        self.period = period
        self.filter = filter
        self.search = search
    }
}
