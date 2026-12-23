// What SEPA transfers allow, as the form checks it while the user types: IBAN, characters and lengths
// of the texts, amounts as people write them. The same rules as shared/src/iban.ts, sepa.ts and
// money.ts (ParityTests); the server checks everything once more.

import Foundation

extension String {
    /** Length as JavaScript counts it, so that both clients stop at the same character. */
    var length: Int { utf16.count }
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

package enum Iban {
    /** The longest IBAN there is (ISO 13616). */
    static let maxLength = 34

    /** Upper case, without spaces and anything else that is no letter or digit. */
    package static func clean(_ text: String) -> String {
        String(String.UnicodeScalarView(text.uppercased().unicodeScalars.filter { ("A"..."Z").contains($0) || ("0"..."9").contains($0) }))
    }

    /** Length of the IBAN per country code, from the SWIFT IBAN Registry (shared/src/iban.ts). */
    static let lengths: [String: Int] = [
        "AD": 24, "AE": 23, "AL": 28, "AT": 20, "AZ": 28, "BA": 20, "BE": 16, "BG": 22, "BH": 22, "BI": 27, "BR": 29, "BY": 28,
        "CH": 21, "CR": 22, "CY": 28, "CZ": 24, "DE": 22, "DJ": 27, "DK": 18, "DO": 28, "EE": 20, "EG": 29, "ES": 24, "FI": 18,
        "FK": 18, "FO": 18, "FR": 27, "GB": 22, "GE": 22, "GI": 23, "GL": 18, "GR": 27, "GT": 28, "HN": 28, "HR": 21, "HU": 28,
        "IE": 22, "IL": 23, "IQ": 23, "IS": 26, "IT": 27, "JO": 30, "KW": 30, "KZ": 20, "LB": 28, "LC": 32, "LI": 21, "LT": 20,
        "LU": 20, "LV": 21, "LY": 25, "MC": 27, "MD": 24, "ME": 22, "MK": 19, "MN": 20, "MR": 27, "MT": 31, "MU": 30, "NI": 28,
        "NL": 18, "NO": 15, "OM": 23, "PK": 24, "PL": 28, "PS": 29, "PT": 25, "QA": 29, "RO": 24, "RS": 22, "RU": 33, "SA": 24,
        "SC": 31, "SD": 18, "SE": 24, "SI": 19, "SK": 24, "SM": 27, "SO": 23, "ST": 25, "SV": 28, "TL": 23, "TN": 24, "TR": 26,
        "UA": 29, "VA": 22, "VG": 24, "XK": 20, "YE": 30,
    ]

    /** The length an IBAN of this country has; nil for a code without IBAN. */
    package static func length(_ text: String) -> Int? { lengths[String(clean(text).prefix(2))] }

    /** What is wrong with an IBAN, as a sentence for the form; nil when it is valid. */
    package static func problem(_ text: String) -> String? {
        let s = clean(text)
        let country = String(s.prefix(2))
        guard country.count == 2, country.allSatisfy(\.isLetter) else { return "Eine IBAN beginnt mit dem Länderkürzel, z. B. DE." }
        guard let length = lengths[country] else { return "Für „\(country)“ gibt es keine IBAN." }
        guard s.count == length else { return "Eine IBAN aus \(country) hat \(length) Zeichen, diese hat \(s.count)." }
        guard s.dropFirst(2).prefix(2).allSatisfy(\.isNumber), mod97(String(s.dropFirst(4) + s.prefix(4))) == 1 else {
            return "Die Prüfziffer stimmt nicht. Bitte die IBAN prüfen."
        }
        return nil
    }

    /**
     * What to say while an IBAN is still being typed: a wrong country code at once, length and check
     * digits only once the length of that country is reached.
     */
    package static func earlyProblem(_ text: String) -> String? {
        let s = clean(text)
        guard s.count >= 2, let problem = problem(s) else { return nil }
        if let length = length(s), s.count < length { return nil }
        return problem
    }

    /** ISO 7064 MOD 97-10 */
    private static func mod97(_ text: String) -> Int {
        var rest = 0
        for byte in text.utf8 {
            // Letters count as 10 to 35, in two digits
            let value = Int(byte) >= 65 ? Int(byte) - 55 : Int(byte) - 48
            rest = (value >= 10 ? rest * 100 + value : rest * 10 + value) % 97
        }
        return rest
    }

    /** As typed, in groups of four, never longer than the IBAN of its country (or 34 characters). */
    package static func asTyped(_ text: String) -> String {
        let all = clean(text)
        return formatIban(String(all.prefix(length(all) ?? maxLength)))
    }

    /** Bank code of a valid German IBAN, for the bank's name from the server's directory. */
    package static func blz(_ text: String) -> String? {
        let s = clean(text)
        guard s.hasPrefix("DE"), problem(s) == nil else { return nil }
        return String(s.dropFirst(4).prefix(8))
    }

    /** SEPA countries outside the EEA: a transfer there may need the BIC. */
    private static let nonEEA: Set<String> = ["AD", "AL", "CH", "GB", "GI", "MC", "MD", "ME", "MK", "RS", "SM", "VA"]

    package static func needsBic(_ text: String) -> Bool { nonEEA.contains(String(clean(text).prefix(2))) }

    /** 8 or 11 characters, the first six letters. */
    static func isBic(_ text: String) -> Bool {
        text.wholeMatch(of: /[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?/) != nil
    }
}

package enum Sepa {
    package static let nameMax = 70
    package static let remittanceMax = 140
    /** Largest amount MBM accepts in one transfer, in cents. */
    static let maxCents = 99_999_999_999
    /** The form writes the remittance information in lines; the bank gets them joined. */
    package static let lines = 4
    package static let lineMax = 35

    private static let allowed = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789/?:().,'+- ÄÖÜäöüß&*$%".unicodeScalars)

    /** German message for a text with characters transfers cannot carry; nil if it is fine. */
    package static func charsMessage(_ text: String) -> String? {
        var bad: [Unicode.Scalar] = []
        for c in text.unicodeScalars where !allowed.contains(c) && !bad.contains(c) { bad.append(c) }
        guard !bad.isEmpty else { return nil }
        let shown = bad.map { "„\($0)“" }.joined(separator: ", ")
        return "\(bad.count == 1 ? "Dieses Zeichen ist" : "Diese Zeichen sind") in Überweisungen nicht erlaubt: \(shown)"
    }

    /** The keyboard of iOS types curved apostrophes and long dashes on its own; SEPA has only the plain ones. */
    package static func plain(_ text: String) -> String {
        text.replacing(/[’‘]/, with: "'").replacing(/[–—]/, with: "-").replacing("…", with: "...")
    }

    /** The text a transfer carries for the lines of the form: joined with a space, without empty ones. */
    package static func join(_ lines: [String]) -> String {
        lines.map(\.trimmed).filter { !$0.isEmpty }.joined(separator: " ")
    }

    /**
     * The text a transfer carries when the form started with `stored`: that very text while its lines are
     * as `split` made them, since joining them would put a space into every word cut at the end of a line.
     * Without `stored`, or once a line was edited, the joined lines.
     */
    package static func text(_ lines: [String], stored: String?) -> String {
        guard let stored, lines.map(\.trimmed) == split(stored).map(\.trimmed) else { return join(lines) }
        // A line break is no SEPA character; anything else stays as the bank has it
        return stored.replacing(/[\r\n\t]+/, with: " ").trimmed
    }

    /** Lines of at most `width` characters, broken between words; a longer word is cut. */
    static func wrap(_ text: String, width: Int = lineMax) -> [String] {
        var out: [String] = []
        for paragraph in text.split(whereSeparator: \.isNewline) {
            var line = ""
            for part in paragraph.split(whereSeparator: \.isWhitespace) {
                var word = String(part)
                while word.count > width {
                    if !line.isEmpty { out.append(line) }
                    out.append(String(word.prefix(width)))
                    word = String(word.dropFirst(width))
                    line = ""
                }
                if word.isEmpty { continue }
                if line.isEmpty {
                    line = word
                } else if line.count + 1 + word.count <= width {
                    line += " \(word)"
                } else {
                    out.append(line)
                    line = word
                }
            }
            if !line.isEmpty { out.append(line) }
        }
        return out
    }

    /** The form's lines for a stored text; always four. */
    package static func split(_ text: String) -> [String] {
        let flat = text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        var out = wrap(flat)
        if out.count > lines {
            out = stride(from: 0, to: flat.count, by: lineMax).map { String(flat.dropFirst($0).prefix(lineMax)) }
            // Longer than four lines hold: the rest stays in the last one, where the form flags it
            if out.count > lines { out = Array(out.prefix(lines - 1)) + [out.dropFirst(lines - 1).joined()] }
        }
        return out + Array(repeating: "", count: lines - out.count)
    }

    /**
     * The lines after `text` was typed or pasted into line `index`, and the line the caret belongs in:
     * what does not fit moves on to the next lines, a line break starts one.
     */
    package static func typed(_ text: String, in lines: [String], at index: Int) -> (lines: [String], focus: Int) {
        var next = lines
        guard text.length > lineMax || text.contains(where: \.isNewline) else {
            next[index] = text
            return (next, index)
        }
        let wrapped = wrap(text)
        var tail = wrapped + lines.dropFirst(index + 1)
        let room = Self.lines - index
        while tail.count > room, let empty = tail.lastIndex(where: { $0.trimmed.isEmpty }) { tail.remove(at: empty) }
        if tail.count > room { tail = Array(tail.prefix(room - 1)) + [tail.dropFirst(room - 1).joined(separator: " ")] }
        next = Array(lines.prefix(index)) + tail
        while next.count < Self.lines { next.append("") }
        return (next, min(index + max(wrapped.count - 1, 0), Self.lines - 1))
    }

    /** The error of the lines, as the form shows it. */
    static func problem(_ lines: [String], stored: String? = nil) -> String? {
        let whole = text(lines, stored: stored)
        // An untouched text counts as it is, not as its lines
        if stored != nil, whole != join(lines), whole.length <= remittanceMax { return charsMessage(whole) }
        if let long = lines.firstIndex(where: { $0.trimmed.length > lineMax }) { return "Zeile \(long + 1) hat mehr als \(lineMax) Zeichen." }
        let text = join(lines)
        if text.length > remittanceMax { return "Höchstens \(remittanceMax) Zeichen, mit je einem Leerzeichen zwischen den Zeilen." }
        return charsMessage(text)
    }
}

extension Money {
    /** The largest whole number the server and the web client calculate with exactly. */
    private static let maxSafe = 9_007_199_254_740_991

    /** Reads an amount as people write it: "1.234,56", "12.30", "1,234.56", "−5 €"; cents, or nil when it is none. */
    package static func parse(_ input: String) -> Int? {
        var s = input.trimmed.replacing(/\s|€|EUR/.ignoresCase(), with: "").replacing(/[−–]/, with: "-")
        guard !s.isEmpty else { return nil }
        var negative = false
        if s.hasPrefix("("), s.hasSuffix(")"), s.count >= 2 {
            negative = true
            s = String(s.dropFirst().dropLast())
        }
        if s.hasPrefix("-") {
            negative.toggle()
            s.removeFirst()
        } else if s.hasPrefix("+") {
            s.removeFirst()
        } else if s.hasSuffix("-") {
            negative.toggle()
            s.removeLast()
        }
        guard s.wholeMatch(of: /[0-9.,']+/) != nil else { return nil }
        // The last separator is the decimal one; a single dot before exactly three digits groups thousands
        let decimal: Character? = switch (s.lastIndex(of: ","), s.lastIndex(of: ".")) {
        case let (comma?, dot?): comma > dot ? "," : "."
        case (_?, nil): ","
        case (nil, _?):
            { () -> Character? in
                let parts = s.split(separator: ".", omittingEmptySubsequences: false)
                return parts.count == 2 && parts[1].count != 3 ? "." : nil
            }()
        case (nil, nil): nil
        }
        var whole = s
        var fraction = ""
        if let decimal, let at = s.lastIndex(of: decimal) {
            whole = String(s[..<at])
            fraction = String(s[s.index(after: at)...])
        }
        // Separators before the decimal one group thousands: "1.3.2026" is no amount
        guard whole.wholeMatch(of: /[0-9]*|[0-9]{1,3}([.,'])[0-9]{3}(\1[0-9]{3})*/) != nil else { return nil }
        whole = whole.replacing(/[.,']/, with: "")
        guard fraction.allSatisfy(\.isNumber), fraction.count <= 2, !(whole.isEmpty && fraction.isEmpty) else { return nil }
        let padded = fraction.padding(toLength: 2, withPad: "0", startingAt: 0)
        guard let euros = Int(whole.isEmpty ? "0" : whole), let rest = Int(padded), euros <= maxSafe / 100 else { return nil }
        let cents = euros * 100 + rest
        guard cents <= maxSafe else { return nil }
        return negative ? -cents : cents
    }

    /** Cents as an editable number without currency: 123456 → "1.234,56". */
    package static func input(_ cents: Int) -> String {
        (cents < 0 ? "-" : "") + format(abs(cents)).replacing("\u{00A0}€", with: "")
    }

    /** An amount as typed, completed once it reads as one: "1" → "1,00". */
    package static func completed(_ input: String) -> String { parse(input).map(Self.input) ?? input }
}
