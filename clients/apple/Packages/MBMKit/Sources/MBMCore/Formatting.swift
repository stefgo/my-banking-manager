// Amounts (cents) and days (JJJJ-MM-TT) as the web client shows them (clients/web/src/lib/format.ts).

import Foundation

package enum Money {
    /** What stands for an amount while amounts are hidden. */
    package static let hiddenText = "•••,•• €"

    private static let number: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "de_DE")
        f.numberStyle = .decimal
        f.minimumFractionDigits = 2
        f.maximumFractionDigits = 2
        return f
    }()

    /** `-123456` → `−1.234,56 €`, with a real minus sign and a no-break space before the currency, as the web client. */
    package static func format(_ cents: Int, currency: String = "EUR", signed: Bool = false) -> String {
        let text = number.string(from: NSNumber(value: Double(cents.magnitude) / 100)) ?? "0,00"
        let sign = cents < 0 ? "−" : (signed && cents > 0 ? "+" : "")
        return "\(sign)\(text)\u{00A0}\(symbol(currency))"
    }

    private static let whole: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "de_DE")
        f.numberStyle = .decimal
        f.maximumFractionDigits = 0
        return f
    }()

    /** Whole euros for a chart axis: `-123456` → `−1.235 €`. */
    package static func short(_ cents: Int, currency: String = "EUR") -> String {
        let euros = (Double(cents.magnitude) / 100).rounded()
        let text = whole.string(from: NSNumber(value: euros)) ?? "0"
        return "\(cents < 0 && euros > 0 ? "−" : "")\(text)\u{00A0}\(symbol(currency))"
    }

    package static func symbol(_ currency: String) -> String {
        currency == "EUR" ? "€" : currency
    }
}

/** A calendar day as the server writes it: `JJJJ-MM-TT`, without time and time zone. */
public enum Day {
    private static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "de_DE")
        c.timeZone = .current
        return c
    }()

    package static func date(_ day: String) -> Date? {
        let parts = day.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }

    package static func string(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    public static func today(_ now: Date = Date()) -> String { string(now) }

    package static func adding(days: Int, to day: String) -> String {
        guard let d = date(day), let next = calendar.date(byAdding: .day, value: days, to: d) else { return day }
        return string(next)
    }

    /** First day of the month of `day`. */
    package static func monthStart(_ day: String) -> String { String(day.prefix(8)) + "01" }

    /** Last day of the month of `day`. */
    package static func monthEnd(_ day: String) -> String {
        guard let first = date(monthStart(day)), let next = calendar.date(byAdding: .month, value: 1, to: first) else { return day }
        return adding(days: -1, to: string(next))
    }

    /** Heading of a day in a list: „Heute“, „Gestern“, else „Mo., 14. Dez.“ (with the year if not this year). */
    package static func title(_ day: String, now: Date = Date()) -> String {
        let today = string(now)
        if day == today { return "Heute" }
        if day == adding(days: -1, to: today) { return "Gestern" }
        if day == adding(days: 1, to: today) { return "Morgen" }
        guard let d = date(day) else { return day }
        let f = DateFormatter()
        f.calendar = calendar
        f.locale = calendar.locale
        f.timeZone = calendar.timeZone
        f.dateFormat = day.prefix(4) == today.prefix(4) ? "EE, d. MMM" : "EE, d. MMM yyyy"
        return f.string(from: d)
    }

    /** Day and short month for the date tile: („01“, „Dez“), the month in its standalone form „Mär“ (web client: chipDate). */
    package static func chip(_ day: String) -> (day: String, month: String) {
        guard let d = date(day) else { return (day, "") }
        let f = DateFormatter()
        f.calendar = calendar
        f.locale = calendar.locale
        f.timeZone = calendar.timeZone
        f.dateFormat = "LLL"
        return (String(day.dropFirst(8).prefix(2)), f.string(from: d).replacingOccurrences(of: ".", with: ""))
    }

    /** A day on a chart axis: „25. Okt.“ */
    package static func axis(_ date: Date) -> String {
        let f = DateFormatter()
        f.calendar = calendar
        f.locale = calendar.locale
        f.timeZone = calendar.timeZone
        f.dateFormat = "d. MMM"
        return f.string(from: date)
    }

    /** A month on a chart axis: „Okt. 26“ (web client: monthYearShort). */
    package static func monthAxis(_ date: Date) -> String {
        let f = DateFormatter()
        f.calendar = calendar
        f.locale = calendar.locale
        f.timeZone = calendar.timeZone
        f.dateFormat = "MMM yy"
        return f.string(from: date)
    }

    /** Head of a month in a list: „November 2026“ (web client: monthYearLong). */
    package static func month(_ day: String) -> String {
        guard let d = date(day) else { return day }
        let f = DateFormatter()
        f.calendar = calendar
        f.locale = calendar.locale
        f.timeZone = calendar.timeZone
        f.dateFormat = "LLLL yyyy"
        return f.string(from: d)
    }

    /** Adds whole days or months to the start of a day or month, in the calendar of the app. */
    package static func shifted(_ date: Date, by value: Int, _ component: Calendar.Component) -> Date {
        calendar.date(byAdding: component, value: value, to: date) ?? date
    }

    /** How long until a day: „heute“, „morgen“, „in 5 Tagen“; nil for a past one and beyond two weeks (web client: dueText). */
    package static func due(_ day: String, now: Date = Date()) -> String? {
        guard let from = date(string(now)), let to = date(day), let days = calendar.dateComponents([.day], from: from, to: to).day, (0...14).contains(days) else { return nil }
        return days == 0 ? "heute" : days == 1 ? "morgen" : "in \(days) Tagen"
    }

    /** Day in the margin of a list: („18“, „Mi“), in another month than today („28“, „Okt“) (web client: marginDay).
        `inMonth`: below the head of its month, which it need not name again. */
    package static func margin(_ day: String, inMonth: Bool = false, now: Date = Date()) -> (day: String, below: String) {
        guard let d = date(day) else { return (day, "") }
        let f = DateFormatter()
        f.calendar = calendar
        f.locale = calendar.locale
        f.timeZone = calendar.timeZone
        f.dateFormat = inMonth || day.prefix(7) == string(now).prefix(7) ? "EEEEEE" : "LLL"
        return (String(Int(day.suffix(2)) ?? 0), f.string(from: d).replacingOccurrences(of: ".", with: ""))
    }

    /** `2026-12-14` → `14.12.2026` */
    package static func short(_ day: String) -> String {
        let p = day.prefix(10).split(separator: "-")
        guard p.count == 3 else { return day }
        return "\(p[2]).\(p[1]).\(p[0])"
    }
}

/** A server time stamp (ISO 8601) as „14.12.2026, 09:30“. */
package enum Timestamp {
    package static func date(_ text: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: text) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: text)
    }

    package static func format(_ text: String) -> String {
        guard let d = date(text) else { return text }
        let f = DateFormatter()
        f.locale = Locale(identifier: "de_DE")
        f.dateFormat = "dd.MM.yyyy, HH:mm"
        return f.string(from: d)
    }
}

/** IBAN in groups of four, as the web client shows it. */
package func formatIban(_ iban: String) -> String {
    let plain = iban.replacingOccurrences(of: " ", with: "").uppercased()
    return stride(from: 0, to: plain.count, by: 4).map { i in
        let start = plain.index(plain.startIndex, offsetBy: i)
        let end = plain.index(start, offsetBy: 4, limitedBy: plain.endIndex) ?? plain.endIndex
        return String(plain[start..<end])
    }.joined(separator: " ")
}
