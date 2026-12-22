import MBMCore
import SwiftUI

/** The page of a destination of the router. */
struct DestinationView: View {
    let destination: Destination

    var body: some View {
        switch destination {
        case let .bookings(target): TransactionsView(target: target)
        case let .booking(id): TransactionDetailView(id: id)
        case let .transfer(id): TransferDetailView(id: id)
        case let .order(id): OrderDetailView(id: id)
        }
    }
}

/** What a sheet of the router holds. */
struct SheetView: View {
    let sheet: Router.Sheet

    var body: some View {
        switch sheet {
        case .sync: SyncView()
        case .device: DeviceView()
        case let .transfer(start): TransferSheet(start: start)
        }
    }
}
