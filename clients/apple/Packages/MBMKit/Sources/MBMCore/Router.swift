// Where the user is in the app, as a value: the area, what is open in it, the sheet above it. The views
// only say what was chosen; the app decides how it shows, as a page pushed on a stack, a column or a
// window of its own.

import Foundation
import Observation

/** The areas of the app, as its tabs or its sidebar name them. */
public enum Area: String, CaseIterable, Hashable, Sendable {
    case overview, accounts, transfers

    public var title: String {
        switch self {
        case .overview: "Übersicht"
        case .accounts: "Konten"
        case .transfers: "Überweisen"
        }
    }

    /** Name of its SF Symbol. */
    public var symbol: String {
        switch self {
        case .overview: "square.grid.2x2"
        case .accounts: "building.columns"
        case .transfers: "paperplane"
        }
    }
}

/** What can be open in an area. Only ids and choices, never data of the bank. */
public enum Destination: Hashable, Sendable {
    /** A list of bookings. */
    case bookings(BookingsTarget)
    case booking(Int)
    /** A sent transfer, from the history. */
    case transfer(Int)
    /** An order the bank holds (BankOrder.id). */
    case order(String)
}

/** What the sheet of a transfer starts with. */
public enum TransferStart: Equatable, Sendable {
    /** A new one, or with a form that is filled in already; `atCheck`: straight to the check, if nothing is wrong. */
    case new(TransferForm?, atCheck: Bool = false)
    /** One that is on its way or over. */
    case run(Int)
    /** The deletion of an order. */
    case remove(OrderRef)
}

/**
 One per window, and only while the app is open: it goes with the main view when the app or the session
 locks, as the data does, so that afterwards nothing leads back to what was on screen.
 */
@MainActor
@Observable
public final class Router {
    public enum Sheet: Identifiable, Equatable, Sendable {
        case sync, device
        case transfer(TransferStart)

        public var id: String {
            switch self {
            case .sync: "sync"
            case .device: "device"
            case .transfer(.new): "new"
            case .transfer(.remove): "remove"
            case let .transfer(.run(id)): "run-\(id)"
            }
        }
    }

    /** What the area „Überweisen“ lists. */
    public enum TransferList: Hashable, Sendable { case transfers, orders }

    public var area = Area.overview
    public var sheet: Sheet?
    public var transferList = TransferList.transfers
    private var paths: [Area: [Destination]] = [:]

    public init() {}

    /** What is open in an area, the last one on top. */
    public subscript(path area: Area) -> [Destination] {
        get { paths[area] ?? [] }
        set { paths[area] = newValue }
    }

    /** Opens it on top of what is open in the area, in the one in sight without `area`. */
    public func open(_ destination: Destination, in area: Area? = nil) {
        if let area { self.area = area }
        self[path: self.area].append(destination)
    }

    public func start(_ transfer: TransferStart) { sheet = .transfer(transfer) }
}
