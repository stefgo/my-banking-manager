// The expected balance of the next 30 days, and what the balance card says about it
// (clients/web/src/pages/overview/forecast.ts). How it comes about is explained in the web client only.

import Foundation

public struct Forecast: Equatable, Sendable {
    public struct Point: Equatable, Sendable {
        public let date: String
        public let balance: Int

        public init(date: String, balance: Int) {
            self.date = date
            self.balance = balance
        }
    }

    /** The balance today the forecast starts from. */
    public let start: Point
    /** One per day after today; empty without an open account. */
    public let points: [Point]
    public let lowest: Point
    /** Day of the oldest last fetch; nil when all accounts are up to date. */
    public let asOf: String?
    /** Everyday spending is missing, since no account has enough bookings for it. */
    public let withoutRest: Bool

    public init(start: Point, points: [Point], lowest: Point, asOf: String?, withoutRest: Bool) {
        self.start = start
        self.points = points
        self.lowest = lowest
        self.asOf = asOf
        self.withoutRest = withoutRest
    }

    /** A fetch older than so many days is pointed out. */
    static let staleDays = 3

    /** Day of the oldest fetch if it is too long ago. */
    public var stale: String? {
        guard let asOf, asOf < Day.adding(days: -Self.staleDays, to: start.date) else { return nil }
        return asOf
    }

    /** Whether it continues a balance line that ends with `last`: after a fetch one of the two may be newer. */
    public func continues(_ last: (date: String, balance: Int)?) -> Bool {
        guard let last, !points.isEmpty else { return false }
        return last.date == start.date && last.balance == start.balance
    }

    /** The balance does not fall below today's. */
    private var lowestToday: Bool { lowest.date == start.date }

    /** „Tiefster Stand heute,“ or „Tiefster Stand am 05.01. ca.“ */
    public var lowestLabel: String {
        lowestToday ? "Tiefster Stand heute," : "Tiefster Stand am \(Day.shortDay(lowest.date, today: start.date)) ca."
    }

    /** Today's balance is exact, a later one an estimate. */
    public var lowestAmount: String {
        lowestToday ? Money.format(lowest.balance) : Money.roughly(lowest.balance)
    }
}
