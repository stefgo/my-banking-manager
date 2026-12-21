// Enums in the server's answers are open (scripts/contracts.ts, plans/app-kompatibilitaet.md): the
// generator turns `anyOf: [enum, string]` into a struct with `value1`, the value as this app knows it,
// and `value2`, the text. A value added on the server after this app was built arrives as text only,
// instead of failing the whole answer.

/** A generated open enum. Conform its struct with an empty extension; the members come from the generator. */
public protocol OpenEnum: Hashable, Sendable {
    associatedtype Known: RawRepresentable & Hashable & Sendable where Known.RawValue == String
    var value1: Known? { get }
    var value2: String? { get }
    init(value1: Known?, value2: String?)
}

extension OpenEnum {
    /** The value, if this app knows it; nil for one the server added later. */
    public var known: Known? { value1 }

    /** The text the server sent. */
    public var text: String { value1?.rawValue ?? value2 ?? "" }

    /** A known value, as the server would send it. */
    public init(_ known: Known) { self.init(value1: known, value2: known.rawValue) }

    /** Lets `switch x { case .pending: … }` and `x ~= .pending` match a known value. */
    public static func ~= (pattern: Known, value: Self) -> Bool { value.known == pattern }
}
