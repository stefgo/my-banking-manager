// When scheduled transfers and standing orders run, and what the bank allows for them. The same rules as
// shared/src/orders.ts (ParityTests); the server and the bank decide.

import Foundation

/** The rhythm of a standing order. */
package struct Recurrence: Codable, Hashable, Sendable {
    package enum Unit: String, Codable, Sendable { case month, week }

    package var unit: Unit
    /** Every n months or weeks. */
    package var every: Int
    /** Month: 1–30, or 97, 98, 99 for two days before, one day before and the last day. Week: 1 (Monday) – 7. */
    package var executionDay: Int
    package var firstDate: String
    /** nil: without end. */
    package var lastDate: String?

    package init(unit: Unit, every: Int, executionDay: Int, firstDate: String, lastDate: String?) {
        self.unit = unit
        self.every = every
        self.executionDay = executionDay
        self.firstDate = firstDate
        self.lastDate = lastDate
    }
}

/** How far ahead an order must and may be given, in calendar days. */
package struct LeadTime: Codable, Hashable, Sendable {
    package let minDays: Int
    package let maxDays: Int
}

/** What the bank allows for the rhythm of a standing order. */
package struct RhythmRules: Codable, Hashable, Sendable {
    package let minDays: Int
    package let maxDays: Int
    package let months: [Int]
    package let monthDays: [Int]
    package let weeks: [Int]
    package let weekDays: [Int]

    package var lead: LeadTime { LeadTime(minDays: minDays, maxDays: maxDays) }
}

/** A calendar day as a number, for calculating without time zones. */
private struct Civil: Comparable {
    /** Days since 1970-01-01, a Thursday. */
    var number: Int

    init(number: Int) { self.number = number }

    init(_ year: Int, _ month: Int, _ day: Int) {
        let y = month <= 2 ? year - 1 : year
        let era = (y >= 0 ? y : y - 399) / 400
        let yearOfEra = y - era * 400
        let dayOfYear = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1
        number = era * 146_097 + yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear - 719_468
    }

    init?(_ day: String) {
        guard day.wholeMatch(of: /[0-9]{4}-[0-9]{2}-[0-9]{2}/) != nil else { return nil }
        let p = day.split(separator: "-").compactMap { Int($0) }
        self.init(p[0], p[1], p[2])
    }

    var parts: (year: Int, month: Int, day: Int) {
        let z = number + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let dayOfEra = z - era * 146_097
        let yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36_524 - dayOfEra / 146_096) / 365
        let dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
        let mp = (5 * dayOfYear + 2) / 153
        let month = mp < 10 ? mp + 3 : mp - 9
        return (yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, dayOfYear - (153 * mp + 2) / 5 + 1)
    }

    var text: String {
        let p = parts
        return String(format: "%04d-%02d-%02d", p.year, p.month, p.day)
    }

    /** 1 = Monday … 7 = Sunday */
    var weekday: Int { ((number + 3) % 7 + 7) % 7 + 1 }

    static func < (a: Civil, b: Civil) -> Bool { a.number < b.number }
    static func + (a: Civil, days: Int) -> Civil { Civil(number: a.number + days) }

    static func daysInMonth(_ year: Int, _ month: Int) -> Int {
        Civil(month == 12 ? year + 1 : year, month == 12 ? 1 : month + 1, 1).number - Civil(year, month, 1).number
    }

    /** Easter Sunday (Gregorian calendar, anonymous algorithm). */
    static func easter(_ year: Int) -> Civil {
        let a = year % 19, b = year / 100, c = year % 100
        let d = b / 4, e = b % 4, f = (b + 8) / 25, g = (b - f + 1) / 3
        let h = (19 * a + b - d - g + 15) % 30
        let i = c / 4, k = c % 4
        let l = (32 + 2 * e + 2 * i - h - k) % 7
        let m = (a + 11 * h + 22 * l) / 451
        return Civil(year, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1)
    }

    /** Monday to Friday, except the TARGET holidays. */
    var isBankingDay: Bool {
        guard weekday <= 5 else { return false }
        let p = parts
        switch (p.month, p.day) {
        case (1, 1), (5, 1), (12, 25), (12, 26): return false
        default: break
        }
        let easter = Civil.easter(p.year)
        return number != easter.number - 2 && number != easter.number + 1
    }

    func bankingDay(_ direction: Int = 1) -> Civil {
        var day = self
        while !day.isBankingDay { day = day + direction }
        return day
    }
}

package enum OrderDates {
    package static func isBankingDay(_ day: String) -> Bool { Civil(day)?.isBankingDay ?? false }

    /** The day itself if it is a banking day, else the next one. */
    package static func toBankingDay(_ day: String) -> String { Civil(day)?.bankingDay().text ?? day }

    static func adding(_ days: Int, to day: String) -> String { Civil(day).map { ($0 + days).text } ?? day }

    private static func dayInMonth(_ year: Int, _ month: Int, _ executionDay: Int) -> Int {
        let last = Civil.daysInMonth(year, month)
        return executionDay >= 97 ? max(1, last - (99 - executionDay)) : min(executionDay, last)
    }

    /** Upper bound of dates worked out for one order, against rules that never end. */
    private static let maxDates = 1000

    /**
     * The dates between `from` and `to` on which a standing order runs. One that is no banking day moves
     * to the next; orders at the end of a month move back, so that they stay in their month.
     */
    package static func runs(_ r: Recurrence, from: String, to: String) -> [String] {
        guard let first = Civil(r.firstDate), let from = Civil(from), let to = Civil(to), r.every >= 1, from <= to else { return [] }
        let last = r.lastDate.flatMap { Civil($0) }
        let ultimo = r.unit == .month && r.executionDay >= 97
        var out: [String] = []
        func take(_ planned: Civil) -> Bool {
            if let last, planned > last { return false }
            let actual = planned.bankingDay(ultimo ? -1 : 1)
            if actual > to { return false }
            if actual >= from { out.append(actual.text) }
            return out.count < maxDates
        }

        if r.unit == .week {
            let step = 7 * r.every
            var day = first + ((r.executionDay - first.weekday) % 7 + 7) % 7
            // Skip ahead to just before `from` (a moved date is at most a few days late)
            let start = from + -7
            if day < start { day = day + (start.number - day.number) / step * step }
            while take(day) { day = day + step }
            return out
        }

        let f = first.parts, target = from.parts
        // Months counted from year 0, so that the turn of the year needs no care
        var month = f.year * 12 + f.month - 1
        func planned() -> Civil { Civil(month / 12, month % 12 + 1, dayInMonth(month / 12, month % 12 + 1, r.executionDay)) }
        if planned() < first { month += 1 }
        let behind = target.year * 12 + target.month - 1 - month - 1
        if behind > 0 { month += behind / r.every * r.every }
        while take(planned()) { month += r.every }
        return out
    }

    /** The next runs from today on, for the preview below the fields. */
    package static func nextRuns(_ r: Recurrence, count: Int = 3, today: String = Day.today()) -> [String] {
        Array(runs(r, from: today, to: adding(800, to: today)).prefix(count))
    }

    private static func every(_ unit: Recurrence.Unit, _ n: Int) -> String {
        if unit == .week { return n == 1 ? "wöchentlich" : "alle \(n) Wochen" }
        return switch n {
        case 1: "monatlich"
        case 3: "vierteljährlich"
        case 6: "halbjährlich"
        case 12: "jährlich"
        default: "alle \(n) Monate"
        }
    }

    /** The rhythm as text: „monatlich am 1.“, „alle 2 Wochen freitags“. */
    package static func label(_ r: Recurrence) -> String {
        if r.unit == .week {
            let days = ["montags", "dienstags", "mittwochs", "donnerstags", "freitags", "samstags", "sonntags"]
            return "\(every(.week, r.every)) \(days[(r.executionDay + 6) % 7])"
        }
        let day = switch r.executionDay {
        case 99: "am Monatsende"
        case 98: "am vorletzten Tag des Monats"
        case 97: "am drittletzten Tag des Monats"
        default: "am \(r.executionDay)."
        }
        return "\(every(.month, r.every)) \(day)"
    }

    /** The rhythm with its dates: „monatlich am 1., ab 01.12.2026, unbefristet“. */
    package static func text(_ r: Recurrence) -> String {
        "\(label(r)), ab \(Day.short(r.firstDate)), \(r.lastDate.map { "bis \(Day.short($0))" } ?? "unbefristet")"
    }

    /** A date with the banking day it would run on, if that differs. */
    package static func dateText(_ day: String) -> String {
        guard !day.isEmpty, !isBankingDay(day) else { return Day.short(day) }
        return "\(Day.short(day)) (voraussichtlich ausgeführt am \(Day.short(toBankingDay(day))))"
    }

    // ---------- What the bank allows ----------

    package struct Rhythm: Hashable, Sendable {
        package let unit: Recurrence.Unit
        package let every: Int
        package let label: String
    }

    package struct ExecutionDay: Hashable, Sendable {
        package let value: Int
        package let label: String
    }

    /** The rhythms the bank allows, as choices; `keep`, that of the order a change is about, in any case. */
    package static func rhythms(_ rules: RhythmRules?, keep: Recurrence? = nil) -> [Rhythm] {
        let out = (rules?.months ?? []).map { Rhythm(unit: .month, every: $0, label: every(.month, $0)) }
            + (rules?.weeks ?? []).map { Rhythm(unit: .week, every: $0, label: every(.week, $0)) }
        guard let keep, !out.contains(where: { $0.unit == keep.unit && $0.every == keep.every }) else { return out }
        return [Rhythm(unit: keep.unit, every: keep.every, label: every(keep.unit, keep.every))] + out
    }

    private static func dayLabel(_ unit: Recurrence.Unit, _ day: Int) -> String {
        if unit == .week {
            let names = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]
            return (1...7).contains(day) ? names[day - 1] : String(day)
        }
        return switch day {
        case 99: "am Monatsende"
        case 98: "am vorletzten Tag"
        case 97: "am drittletzten Tag"
        default: "am \(day)."
        }
    }

    /**
     * The days of execution the bank allows: „am 15.“, „am Monatsende“, „Freitag“. 97 and 98, counted from
     * the end of the month, only to `keep` them.
     */
    package static func days(_ unit: Recurrence.Unit, _ rules: RhythmRules?, keep: Int? = nil) -> [ExecutionDay] {
        let days = unit == .week ? rules?.weekDays ?? [] : (rules?.monthDays ?? []).filter { $0 <= 31 || $0 == 99 }
        let all = keep.map { days.contains($0) ? days : [$0] + days } ?? days
        return all.map { ExecutionDay(value: $0, label: dayLabel(unit, $0)) }
    }

    /** The earliest and latest date an order may be given for; never today. */
    package static func range(_ rules: LeadTime, today: String = Day.today()) -> (earliest: String, latest: String) {
        (adding(max(rules.minDays, 1), to: today), adding(rules.maxDays, to: today))
    }

    private static func rangeProblem(_ rules: LeadTime, _ date: String, _ today: String, _ what: String) -> String? {
        guard Civil(date) != nil else { return "\(what): kein gültiges Datum." }
        let (earliest, latest) = range(rules, today: today)
        if date < earliest { return "\(what): frühestens am \(Day.short(earliest))." }
        if date > latest { return "\(what): höchstens bis \(Day.short(latest))." }
        return nil
    }

    /** Why the bank would refuse this date for a scheduled transfer; nil if it fits. */
    static func scheduledProblem(_ rules: LeadTime, _ date: String, today: String) -> String? {
        rangeProblem(rules, date, today, "Ausführung")
    }

    /** Whether a standing order with this rhythm would run on `date` (before moving to a banking day). */
    static func isPlanned(_ unit: Recurrence.Unit, _ executionDay: Int, on date: String) -> Bool {
        guard let day = Civil(date) else { return false }
        if unit == .week { return day.weekday == executionDay }
        let p = day.parts
        return p.day == dayInMonth(p.year, p.month, executionDay)
    }

    /** The earliest first run of a rhythm, after the bank's lead time. */
    package static func earliestFirstRun(_ rules: RhythmRules, _ unit: Recurrence.Unit, _ executionDay: Int, today: String = Day.today()) -> String {
        var date = range(rules.lead, today: today).earliest
        for _ in 0..<62 where !isPlanned(unit, executionDay, on: date) { date = adding(1, to: date) }
        return date
    }

    /**
     * Why the bank would refuse a standing order, and at which field to say so; nil if it fits.
     * `firstDateFixed`: a change that keeps the first run, which may long be over.
     */
    static func standingProblem(_ rules: RhythmRules, _ r: Recurrence, today: String, firstDateFixed: Bool = false) -> (field: TransferField, text: String)? {
        guard (r.unit == .month ? rules.months : rules.weeks).contains(r.every) else {
            return (.rhythm, r.unit == .week && rules.weeks.isEmpty ? "Wöchentliche Daueraufträge bietet die Bank nicht an." : "Diesen Turnus bietet die Bank nicht an.")
        }
        guard (r.unit == .month ? rules.monthDays : rules.weekDays).contains(r.executionDay) else {
            return (.rhythm, "An diesem Ausführungstag führt die Bank keine Daueraufträge aus.")
        }
        if !firstDateFixed {
            if let problem = rangeProblem(rules.lead, r.firstDate, today, "Erste Ausführung") { return (.first, problem) }
            guard isPlanned(r.unit, r.executionDay, on: r.firstDate) else { return (.first, "Erste Ausführung: Das Datum passt nicht zum Ausführungstag.") }
        }
        if let last = r.lastDate {
            if Civil(last) == nil { return (.last, "Letzte Ausführung: kein gültiges Datum.") }
            if last < r.firstDate { return (.last, "Die letzte Ausführung liegt vor der ersten.") }
            if last < adding(1, to: today) { return (.last, "Die letzte Ausführung muss in der Zukunft liegen.") }
        }
        return nil
    }
}
