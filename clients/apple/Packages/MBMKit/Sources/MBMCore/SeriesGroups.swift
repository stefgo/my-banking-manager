import Foundation

/** One bar of a balance chart: the balance of a day, or the average of the daily balances of a month. */
package struct BalanceBar: Equatable, Sendable {
    /** The day, or the first day of the month: `JJJJ-MM-TT`. */
    package let date: String
    /** Cents. */
    package let balance: Int
    /** A month the series cuts, such as the running month: it lacks its first or last days. */
    package let partial: Bool

    package init(date: String, balance: Int, partial: Bool = false) {
        self.date = date
        self.balance = balance
        self.partial = partial
    }
}

/** How a balance chart groups the daily balances (web client: seriesGroups, without quarter and year). */
package enum SeriesGrouping: Sendable {
    case day, month

    /** The bars of `points`, daily balances in the order of their days. */
    package func bars(_ points: [SeriesPoint]) -> [BalanceBar] {
        switch self {
        case .day: points.map { BalanceBar(date: $0.date, balance: $0.balance) }
        case .month: Self.months(points.map { ($0.date, $0.balance) })
        }
    }

    /**
     Average of the daily balances per month, rounded to cents as the web client rounds (halves up). A month
     whose first or last day is missing from the series is partial.
     */
    static func months(_ points: [(date: String, balance: Int)]) -> [BalanceBar] {
        var out: [BalanceBar] = []
        var current: (start: String, from: String, to: String, sum: Int, count: Int)?
        func flush() {
            guard let c = current else { return }
            let average = Int((Double(c.sum) / Double(c.count) + 0.5).rounded(.down))
            out.append(BalanceBar(date: c.start, balance: average, partial: c.from != c.start || c.to != Day.monthEnd(c.start)))
        }
        for p in points {
            let start = Day.monthStart(p.date)
            if current?.start != start {
                flush()
                current = (start, p.date, p.date, 0, 0)
            }
            current!.to = p.date
            current!.sum += p.balance
            current!.count += 1
        }
        flush()
        return out
    }
}
