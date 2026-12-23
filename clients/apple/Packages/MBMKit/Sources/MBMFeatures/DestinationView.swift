import MBMCore
import SwiftUI

/** The page of a destination of the router. */
public struct DestinationView: View {
    private let destination: Destination

    public init(destination: Destination) {
        self.destination = destination
    }

    public var body: some View {
        switch destination {
        case let .bookings(target): TransactionsView(target: target)
        case let .booking(id): TransactionDetailView(id: id)
        case let .transfer(id): TransferDetailView(id: id)
        case let .order(id): OrderDetailView(id: id)
        }
    }
}

/** What a sheet of the router holds. */
public struct SheetView: View {
    private let sheet: Router.Sheet

    public init(sheet: Router.Sheet) {
        self.sheet = sheet
    }

    public var body: some View {
        switch sheet {
        case .sync: SyncView()
        case .device: DeviceView()
        case let .transfer(start): TransferSheet(start: start)
        }
    }
}
