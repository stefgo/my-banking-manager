// The expected balance of the next 30 days, and what the balance card says about it
// (clients/web/src/pages/overview/forecast.ts). How it comes about, and its lowest balance, the web client shows only.

import Foundation

package struct Forecast: Equatable, Sendable {
    package struct Point: Equatable, Sendable {
        package let date: String
        package let balance: Int

        package init(date: String, balance: Int) {
            self.date = date
            self.balance = balance
        }
    }

    /** The balance today the forecast starts from. */
    package let start: Point
    /** One per day after today; empty without an open account. */
    package let points: [Point]
    /** Day of the oldest last fetch; nil when all accounts are up to date. */
    package let asOf: String?
    /** Everyday spending is missing, since no account has enough bookings for it. */
    package let withoutRest: Bool

    package init(start: Point, points: [Point], asOf: String?, withoutRest: Bool) {
        self.start = start
        self.points = points
        self.asOf = asOf
        self.withoutRest = withoutRest
    }

    /** A fetch older than so many days is pointed out. */
    static let staleDays = 3

    /** Day of the oldest fetch if it is too long ago. */
    package var stale: String? {
        guard let asOf, asOf < Day.adding(days: -Self.staleDays, to: start.date) else { return nil }
        return asOf
    }

    /** Whether it continues a balance line that ends with `last`: after a fetch one of the two may be newer. */
    package func continues(_ last: (date: String, balance: Int)?) -> Bool {
        guard let last, !points.isEmpty else { return false }
        return last.date == start.date && last.balance == start.balance
    }
}
