/**
 A value from a list the server may extend: as this app knows it, or only its text. A value added on the
 server after this app was built is shown or left out, and never fails the whole answer.
 */
public struct Open<Known: RawRepresentable & Hashable & Sendable>: Hashable, Sendable where Known.RawValue == String {
    /** The text the server sent. */
    package let text: String

    package init(text: String) { self.text = text }
    package init(_ known: Known) { text = known.rawValue }

    /** The value, if this app knows it; nil for one the server added later. */
    public var known: Known? { Known(rawValue: text) }
}
